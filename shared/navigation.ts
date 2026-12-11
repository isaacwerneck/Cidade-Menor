import { buildingFootprints, cityLayout } from "./layout";
import type { Position } from "./types";

/**
 * Pathfinding da cidade (Fase 0 restante, v0.13.0).
 *
 * Grade de células de 1 unidade sobre o mapa (52×38), A* em 8 direções sem
 * corte de quina (diagonal só com as duas ortogonais livres). Prédios viram
 * obstáculos inflados pela margem de passagem; ruas (z≈0 e x≈0, desenhadas no
 * cliente) custam menos, então as rotas preferem andar pela rua em vez de
 * cortar pelo miolo dos lotes. O caminho sai suavizado por linha de visão
 * amostrada: em vez de andar célula a célula em escada, a pessoa segue retas
 * que nunca entram num prédio. Se o destino cair dentro de um obstáculo
 * (ex.: centro da fonte da praça), a rota termina na célula livre mais
 * próxima — nunca dentro do prédio. Sem estado: o caminho é transitório e
 * recalculado a cada decisão, então o save não muda de versão.
 */

const CELL = 1;
const COLS = Math.ceil(cityLayout.width / CELL);
const ROWS = Math.ceil(cityLayout.depth / CELL);
/** Folga além da parede do prédio para a pessoa "passar" sem encostar. */
const MARGIN = 0.35;
const STREET_COST = 0.65;

const footprints = buildingFootprints();

const cellCenter = (col: number, row: number): Position => ({
  x: -cityLayout.width / 2 + (col + 0.5) * CELL,
  z: -cityLayout.depth / 2 + (row + 0.5) * CELL,
});

const cellOf = (position: Position) => ({
  col: Math.max(0, Math.min(COLS - 1, Math.floor((position.x + cityLayout.width / 2) / CELL))),
  row: Math.max(0, Math.min(ROWS - 1, Math.floor((position.z + cityLayout.depth / 2) / CELL))),
});

/** Ponto dentro de algum prédio (com a folga de passagem)? */
export function isPositionBlocked(x: number, z: number): boolean {
  return footprints.some((footprint) =>
    Math.abs(x - footprint.x) < footprint.halfWidth + MARGIN
    && Math.abs(z - footprint.z) < footprint.halfDepth + MARGIN);
}

function cellBlocked(col: number, row: number): boolean {
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
  const center = cellCenter(col, row);
  return isPositionBlocked(center.x, center.z);
}

/** Ruas desenhadas no cliente: faixa horizontal z≈0 e vertical x≈0 custam menos. */
function stepCost(col: number, row: number, diagonal: boolean): number {
  const center = cellCenter(col, row);
  const onStreet = Math.abs(center.z) < 1.15 || Math.abs(center.x) < 1.15;
  return (diagonal ? Math.SQRT2 : 1) * (onStreet ? STREET_COST : 1);
}

/** Célula livre mais próxima (busca em anéis) para origem/destino bloqueados. */
function nearestFreeCell(col: number, row: number): { col: number; row: number } {
  if (!cellBlocked(col, row)) return { col, row };
  for (let radius = 1; radius <= 8; radius += 1) {
    for (let dc = -radius; dc <= radius; dc += 1) {
      for (let dr = -radius; dr <= radius; dr += 1) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue;
        if (!cellBlocked(col + dc, row + dr)) return { col: col + dc, row: row + dr };
      }
    }
  }
  return { col, row };
}

/**
 * O segmento cruza o interior de algum prédio inflado? Teste analítico por
 * lajes (slab): exato inclusive para segmentos que só roçam o canto do
 * prédio — amostrar a cada 0,2 deixava passar esses roçamentos.
 */
function segmentIntersectsFootprint(from: Position, to: Position, footprint: { x: number; z: number; halfWidth: number; halfDepth: number }): boolean {
  const minX = footprint.x - footprint.halfWidth - MARGIN;
  const maxX = footprint.x + footprint.halfWidth + MARGIN;
  const minZ = footprint.z - footprint.halfDepth - MARGIN;
  const maxZ = footprint.z + footprint.halfDepth + MARGIN;
  let tMin = 0;
  let tMax = 1;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.abs(dx) < 1e-12) {
    if (from.x <= minX || from.x >= maxX) return false;
  } else {
    let t1 = (minX - from.x) / dx;
    let t2 = (maxX - from.x) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin >= tMax) return false;
  }
  if (Math.abs(dz) < 1e-12) {
    if (from.z <= minZ || from.z >= maxZ) return false;
  } else {
    let t1 = (minZ - from.z) / dz;
    let t2 = (maxZ - from.z) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin >= tMax) return false;
  }
  return tMin < tMax;
}

const segmentHitsBuilding = (from: Position, to: Position) =>
  footprints.some((footprint) => segmentIntersectsFootprint(from, to, footprint));

/** Segmento livre até `to` (destino fora de prédio e sem cruzar nenhum)? */
function segmentClear(from: Position, to: Position): boolean {
  return !isPositionBlocked(to.x, to.z) && !segmentHitsBuilding(from, to);
}

const DIRECTIONS = [
  { dc: 1, dr: 0, diagonal: false }, { dc: -1, dr: 0, diagonal: false },
  { dc: 0, dr: 1, diagonal: false }, { dc: 0, dr: -1, diagonal: false },
  { dc: 1, dr: 1, diagonal: true }, { dc: 1, dr: -1, diagonal: true },
  { dc: -1, dr: 1, diagonal: true }, { dc: -1, dr: -1, diagonal: true },
] as const;

interface OpenNode { col: number; row: number; f: number }

/** Heap mínimo simples por custo estimado (grade pequena, mas sem varredura linear). */
function heapPush(heap: OpenNode[], node: OpenNode) {
  heap.push(node);
  let index = heap.length - 1;
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (heap[parent].f <= heap[index].f) break;
    [heap[parent], heap[index]] = [heap[index], heap[parent]];
    index = parent;
  }
}

function heapPop(heap: OpenNode[]): OpenNode | undefined {
  const top = heap[0];
  const last = heap.pop();
  if (last === undefined || heap.length === 0) return top;
  heap[0] = last;
  let index = 0;
  for (;;) {
    const left = index * 2 + 1;
    const right = left + 1;
    let smallest = index;
    if (left < heap.length && heap[left].f < heap[smallest].f) smallest = left;
    if (right < heap.length && heap[right].f < heap[smallest].f) smallest = right;
    if (smallest === index) break;
    [heap[smallest], heap[index]] = [heap[index], heap[smallest]];
    index = smallest;
  }
  return top;
}

function astar(start: { col: number; row: number }, goal: { col: number; row: number }): Position[] | null {
  const key = (col: number, row: number) => row * COLS + col;
  const heuristic = (col: number, row: number) => Math.hypot(goal.col - col, goal.row - row);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[key(start.col, start.row), 0]]);
  const closed = new Set<number>();
  const open: OpenNode[] = [{ col: start.col, row: start.row, f: heuristic(start.col, start.row) }];

  while (open.length > 0) {
    const current = heapPop(open)!;
    const currentKey = key(current.col, current.row);
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);
    if (current.col === goal.col && current.row === goal.row) {
      const cells: Position[] = [];
      let nodeKey: number | undefined = currentKey;
      while (nodeKey !== undefined) {
        cells.push(cellCenter(nodeKey % COLS, Math.floor(nodeKey / COLS)));
        nodeKey = cameFrom.get(nodeKey);
      }
      return cells.reverse();
    }
    for (const { dc, dr, diagonal } of DIRECTIONS) {
      const col = current.col + dc;
      const row = current.row + dr;
      if (cellBlocked(col, row)) continue;
      // Sem corte de quina: diagonal exige as duas ortogonais livres.
      if (diagonal && (cellBlocked(current.col + dc, current.row) || cellBlocked(current.col, current.row + dr))) continue;
      const neighborKey = key(col, row);
      if (closed.has(neighborKey)) continue;
      // Aresta exata: nem um passo do A* pode roçar o canto de um prédio.
      if (segmentHitsBuilding(cellCenter(current.col, current.row), cellCenter(col, row))) continue;
      const tentative = (gScore.get(currentKey) ?? Infinity) + stepCost(col, row, diagonal);
      if (tentative < (gScore.get(neighborKey) ?? Infinity)) {
        gScore.set(neighborKey, tentative);
        cameFrom.set(neighborKey, currentKey);
        heapPush(open, { col, row, f: tentative + heuristic(col, row) });
      }
    }
  }
  return null;
}

/** Comprimento total de uma rota a partir de `from` (para HUD/testes). */
export function pathLength(from: Position, points: Position[]): number {
  let total = 0;
  let previous = from;
  for (const point of points) {
    total += Math.hypot(point.x - previous.x, point.z - previous.z);
    previous = point;
  }
  return total;
}

/**
 * Rota andando da origem ao destino sem atravessar prédios.
 * O primeiro ponto é o próximo passo de quem anda; o último é o destino
 * exato quando ele é alcançável a pé livre, ou o centro da célula livre
 * mais próxima quando o destino está dentro de um obstáculo.
 */
export function findPath(from: Position, to: Position): Position[] {
  const startCell = nearestFreeCell(cellOf(from).col, cellOf(from).row);
  const goalCell = nearestFreeCell(cellOf(to).col, cellOf(to).row);
  const targetBlocked = isPositionBlocked(to.x, to.z);

  if (startCell.col === goalCell.col && startCell.row === goalCell.row) {
    return targetBlocked ? [cellCenter(goalCell.col, goalCell.row)] : [{ ...to }];
  }

  const cells = astar(startCell, goalCell);
  if (!cells) return [{ ...to }];

  // Suaviza: do ponto atual, salta para o ponto mais distante visível em linha reta.
  const waypoints: Position[] = [...cells];
  if (!targetBlocked) waypoints.push({ ...to });
  const route: Position[] = [];
  let anchor: Position = { ...from };
  let index = 0;
  while (index < waypoints.length) {
    let furthest = index;
    for (let candidate = waypoints.length - 1; candidate > index; candidate -= 1) {
      if (segmentClear(anchor, waypoints[candidate])) {
        furthest = candidate;
        break;
      }
    }
    route.push(waypoints[furthest]);
    anchor = waypoints[furthest];
    index = furthest + 1;
  }
  // Se o trecho final até o ponto exato roçar um canto, termina no centro da
  // célula do destino (aresta já validada pelo A*), não dentro do roçamento.
  if (!targetBlocked && route.length > 0) {
    const last = route[route.length - 1];
    if (last.x === to.x && last.z === to.z) {
      const beforeLast = route.length > 1 ? route[route.length - 2] : from;
      if (segmentHitsBuilding(beforeLast, last)) {
        route[route.length - 1] = cellCenter(goalCell.col, goalCell.row);
      }
    }
  }
  // Descarta um primeiro ponto colado na origem (evita micro-recuo ao virar).
  if (route.length > 1 && Math.hypot(route[0].x - from.x, route[0].z - from.z) < 0.3) route.shift();
  return route;
}
