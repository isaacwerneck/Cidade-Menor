import {
  allDoors, buildingFootprints, cityLayout, isInsideLot, isOnPlazaPath, isOnSidewalk, isOnStreet, lotById,
} from "./layout";
import type { Position } from "./types";

/**
 * Pathfinding e circulação da cidade (Fase B do modelo final, v1.0.0).
 *
 * Grade de células de 0,5 m sobre o mapa (400×300 m), A* em 8 direções sem
 * corte de quina. Ruas e calçadas são dados, não desenho: só é caminhável
 * o que está na rua/calçada, na praça, no vão de uma porta ou num caminho
 * da praça — o miolo de lote é proibido, então ninguém mais corta pelo
 * quintal dos outros para chegar ao trabalho. A calçada custa menos que a
 * pista, e o caminho da praça menos que a grama dela. O caminho sai
 * suavizado por linha de visão amostrada na grade: cada trecho é verificado
 * ponto a ponto (a cada 0,25 m), então a rota auditável nunca entra num
 * lote nem roça um prédio. Sem estado: o caminho é transitório e
 * recalculado a cada decisão, então o save não muda de versão.
 *
 * Colisão pessoa–pessoa vive aqui também (`separateBodies`): cada pessoa
 * tem raio de 0,35–0,45 m e duas pessoas fora de fila nunca ficam a menos
 * de 0,7 m uma da outra — a separação empurra os dois lados (repulsão
 * suave, sem teleporte) e nunca empurra ninguém para dentro de lote ou
 * prédio. Quem está na fila é âncora: não se move, e os outros desviam.
 */

/** Lado da célula da grade, em metros. */
export const NAV_CELL_M = 0.5;
const CELL = NAV_CELL_M;
const COLS = Math.ceil(cityLayout.width / CELL);
const ROWS = Math.ceil(cityLayout.depth / CELL);
/** Folga além da parede do prédio para a pessoa "passar" sem encostar. */
const MARGIN = 0.35;
/** Distância mínima exigida entre duas pessoas fora de fila (plano §5). */
export const MIN_PAIR_DISTANCE_M = 0.7;
/** Alvo da separação: 0,7 m exigidos + 0,1 m de margem. */
export const MIN_SEPARATION_M = 0.8;
/** Raio da porta: o vão ao redor de cada porta é caminhável. */
const DOOR_APRON_M = 1.6;
/** Custo por metro andado, por tipo de chão (a calçada vence a pista). */
const SIDEWALK_COST = 0.6;
const ROAD_COST = 0.85;
const PLAZA_PATH_COST = 0.7;
const PLAZA_GRASS_COST = 0.9;
const APRON_COST = 1;

const footprints = buildingFootprints();
let doors = allDoors();
const plaza = cityLayout.plaza;

/** Reconstrói a grade de caminhabilidade (Fase D): a grade é pré-computada
 *  na carga do módulo a partir dos lotes — quando a Fase D muda um lote
 *  (obra encomendada, quarteirão novo aberto, casa entregue), as pegadas
 *  e as portas mudam e o A* precisa ver o mapa novo. Sem o rebuild, o
 *  pedestre atravessaria a casa nova (a grade antiga não a conhece) ou
 *  não acharia a porta dela. Barato (~480 mil células) e chamado só
 *  quando um lote muda, nunca por tick. */
export function rebuildNavigationGrid() {
  const freshFootprints = buildingFootprints();
  footprints.splice(0, footprints.length, ...freshFootprints);
  doors = allDoors();
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const center = cellCenter(col, row);
      const index = row * COLS + col;
      if (isWalkablePoint(center.x, center.z)) {
        walkableGrid[index] = 1;
        costGrid[index] = costAt(center.x, center.z);
      } else {
        walkableGrid[index] = 0;
        costGrid[index] = 0;
      }
    }
  }
}

/** Raio de colisão de uma pessoa (Fase B, plano §2.4): criança 0,35 m,
 *  adolescente 0,38 m, adulto 0,40–0,45 m (variação determinística por id). */
export function collisionRadiusFor(id: string, ageYears: number): number {
  if (ageYears < 12) return 0.35;
  if (ageYears < 18) return 0.38;
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return 0.4 + (hash % 3) * 0.025;
}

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

/** Ponto sobre o passeio da praça, com 1 m de folga na borda: é o que liga
 *  a praça às ruas vizinhas (o corredor da rua começa 0,5 m depois da
 *  borda da praça). */
function isOnPlazaGround(x: number, z: number): boolean {
  return Math.abs(x - plaza.x) <= plaza.w / 2 + 1 && Math.abs(z - plaza.z) <= plaza.d / 2 + 1;
}

/** Regra pura de caminhabilidade de um ponto (sem a grade pré-computada):
 *  rua/calçada, praça (menos a fonte), vão de porta — e nada mais. O miolo
 *  de lote (casa, comércio, serviço, vazio ou sítio de recurso) não é caminho. */
export function isWalkablePoint(x: number, z: number): boolean {
  if (Number.isNaN(x) || Number.isNaN(z)) return false;
  if (Math.abs(x) > cityLayout.width / 2 || Math.abs(z) > cityLayout.depth / 2) return false;
  if (isInsideLot(x, z)) return false;
  // Sítio de recurso: a área inteira é trabalho, não caminho (a porta é a exceção).
  if (footprints.some((footprint) => lotById(footprint.id) === undefined
    && Math.abs(x - footprint.x) <= footprint.halfWidth
    && Math.abs(z - footprint.z) <= footprint.halfDepth)) return false;
  if (isOnPlazaGround(x, z)) {
    // A fonte no centro da praça é obstáculo (pegada 6×6 + folga).
    return !isPositionBlocked(x, z);
  }
  if (isOnStreet(x, z)) return true;
  return doors.some((door) => Math.hypot(x - door.x, z - door.z) <= DOOR_APRON_M);
}

/** Custo de andar por um ponto caminhável (a calçada vence a pista). */
function costAt(x: number, z: number): number {
  if (isOnPlazaGround(x, z)) return isOnPlazaPath(x, z) ? PLAZA_PATH_COST : PLAZA_GRASS_COST;
  if (isOnSidewalk(x, z)) return SIDEWALK_COST;
  if (isOnStreet(x, z)) return ROAD_COST;
  return APRON_COST;
}

/** Grade pré-computada (uma vez, na carga do módulo): 800×600 células com
 *  caminhabilidade e custo — o A* consulta a grade em O(1) em vez de varrer
 *  ruas, lotes e portas a cada passo. */
const walkableGrid = new Uint8Array(COLS * ROWS);
const costGrid = new Float32Array(COLS * ROWS);
for (let row = 0; row < ROWS; row += 1) {
  for (let col = 0; col < COLS; col += 1) {
    const center = cellCenter(col, row);
    const index = row * COLS + col;
    if (isWalkablePoint(center.x, center.z)) {
      walkableGrid[index] = 1;
      costGrid[index] = costAt(center.x, center.z);
    }
  }
}

function cellWalkable(col: number, row: number): boolean {
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
  return walkableGrid[row * COLS + col] === 1;
}

/** Custo de entrar numa célula (diagonal custa √2). */
function stepCost(col: number, row: number, diagonal: boolean): number {
  return (diagonal ? Math.SQRT2 : 1) * costGrid[row * COLS + col];
}

/** Célula livre mais próxima (busca em anéis) para origem/destino bloqueados. */
function nearestFreeCell(col: number, row: number): { col: number; row: number } {
  if (cellWalkable(col, row)) return { col, row };
  for (let radius = 1; radius <= 30; radius += 1) {
    for (let dc = -radius; dc <= radius; dc += 1) {
      for (let dr = -radius; dr <= radius; dr += 1) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue;
        if (cellWalkable(col + dc, row + dr)) return { col: col + dc, row: row + dr };
      }
    }
  }
  return { col, row };
}

/** Segmento caminhável do início ao fim? Amostrado a cada 0,25 m na grade:
 *  um atalho que cortasse o canto de um lote falha aqui, mesmo que o A*
 *  célula a célula não o pegasse. A amostragem lê a grade pré-computada
 *  (O(1) por ponto), não a regra pura — é o trecho quente do suavizador. */
function segmentWalkable(from: Position, to: Position): boolean {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(distance / 0.25));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const cell = cellOf({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
    if (!cellWalkable(cell.col, cell.row)) return false;
  }
  return true;
}

/** Segmento livre até `to` (destino caminhável e sem sair da rua/calçada/praça)? */
function segmentClear(from: Position, to: Position): boolean {
  return isWalkablePoint(to.x, to.z) && segmentWalkable(from, to);
}

const DIRECTIONS = [
  { dc: 1, dr: 0, diagonal: false }, { dc: -1, dr: 0, diagonal: false },
  { dc: 0, dr: 1, diagonal: false }, { dc: 0, dr: -1, diagonal: false },
  { dc: 1, dr: 1, diagonal: true }, { dc: 1, dr: -1, diagonal: true },
  { dc: -1, dr: 1, diagonal: true }, { dc: -1, dr: -1, diagonal: true },
] as const;

interface OpenNode { col: number; row: number; f: number; h: number }

/** Heap mínimo por (custo estimado, heurística): entre nós empatados em
 *  custo, o mais perto do destino sai primeiro — num corredor largo de rua,
 *  isso evita varrer a largura inteira do corredor. */
function heapLess(a: OpenNode, b: OpenNode): boolean {
  return a.f < b.f || (a.f === b.f && a.h < b.h);
}

function heapPush(heap: OpenNode[], node: OpenNode) {
  heap.push(node);
  let index = heap.length - 1;
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (!heapLess(heap[index], heap[parent])) break;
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
    if (left < heap.length && heapLess(heap[left], heap[smallest])) smallest = left;
    if (right < heap.length && heapLess(heap[right], heap[smallest])) smallest = right;
    if (smallest === index) break;
    [heap[smallest], heap[index]] = [heap[index], heap[smallest]];
    index = smallest;
  }
  return top;
}

/**
 * Estado do A* em arrays tipados com carimbo de geração: sem Map/Set por
 * consulta (o gargalo do tick quando vários moradores decidem juntos) e
 * sem zerar 480 mil células a cada rota — só as células tocadas ganham o
 * carimbo da consulta atual.
 */
const astarG = new Float64Array(COLS * ROWS);
const astarCameFrom = new Int32Array(COLS * ROWS);
const astarStamp = new Int32Array(COLS * ROWS);
const astarClosed = new Int32Array(COLS * ROWS);
let astarGeneration = 0;

function astar(start: { col: number; row: number }, goal: { col: number; row: number }): Position[] | null {
  astarGeneration += 1;
  const generation = astarGeneration;
  const key = (col: number, row: number) => row * COLS + col;
  const heuristic = (col: number, row: number) => Math.hypot(goal.col - col, goal.row - row);
  const startKey = key(start.col, start.row);
  astarStamp[startKey] = generation;
  astarG[startKey] = 0;
  const open: OpenNode[] = [{ col: start.col, row: start.row, f: heuristic(start.col, start.row), h: heuristic(start.col, start.row) }];

  while (open.length > 0) {
    const current = heapPop(open)!;
    const currentKey = key(current.col, current.row);
    if (astarClosed[currentKey] === generation) continue;
    astarClosed[currentKey] = generation;
    if (current.col === goal.col && current.row === goal.row) {
      const cells: Position[] = [];
      let nodeKey: number | undefined = currentKey;
      while (nodeKey !== undefined) {
        cells.push(cellCenter(nodeKey % COLS, Math.floor(nodeKey / COLS)));
        nodeKey = nodeKey === startKey ? undefined : astarCameFrom[nodeKey];
      }
      return cells.reverse();
    }
    for (const { dc, dr, diagonal } of DIRECTIONS) {
      const col = current.col + dc;
      const row = current.row + dr;
      if (!cellWalkable(col, row)) continue;
      // Sem corte de quina: diagonal exige as duas ortogonais livres.
      if (diagonal && (!cellWalkable(current.col + dc, current.row) || !cellWalkable(current.col, current.row + dr))) continue;
      const neighborKey = key(col, row);
      if (astarClosed[neighborKey] === generation) continue;
      const tentative = (astarStamp[currentKey] === generation ? astarG[currentKey] : Infinity) + stepCost(col, row, diagonal);
      if (astarStamp[neighborKey] !== generation || tentative < astarG[neighborKey]) {
        astarStamp[neighborKey] = generation;
        astarG[neighborKey] = tentative;
        astarCameFrom[neighborKey] = currentKey;
        const h = heuristic(col, row);
        heapPush(open, { col, row, f: tentative + h, h });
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
 * Rota andando da origem ao destino só por rua, calçada, praça e vão de
 * porta. O primeiro ponto é o próximo passo de quem anda; o último é o
 * destino exato quando ele é caminhável, ou o centro da célula livre mais
 * próxima quando o destino está dentro de um obstáculo. Origem dentro de
 * prédio (ex.: saindo do posto de trabalho) resolve para a célula livre
 * mais próxima — o trecho porta a dentro é perna de porta, não rota.
 */
export function findPath(from: Position, to: Position): Position[] {
  const startCell = nearestFreeCell(cellOf(from).col, cellOf(from).row);
  const goalCell = nearestFreeCell(cellOf(to).col, cellOf(to).row);
  const targetWalkable = isWalkablePoint(to.x, to.z);

  if (startCell.col === goalCell.col && startCell.row === goalCell.row) {
    return targetWalkable ? [{ ...to }] : [cellCenter(goalCell.col, goalCell.row)];
  }

  const cells = astar(startCell, goalCell);
  if (!cells) return [cellCenter(goalCell.col, goalCell.row)];

  // Suaviza: do ponto atual, salta para o ponto mais distante visível em linha reta.
  const waypoints: Position[] = [...cells];
  if (targetWalkable) waypoints.push({ ...to });
  const route: Position[] = [];
  // Origem fora da grade caminhável: começa no centro da célula livre.
  let anchor: Position = isWalkablePoint(from.x, from.z)
    ? { ...from }
    : cellCenter(startCell.col, startCell.row);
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
  // Se o trecho final até o ponto exato sair da rua, termina no centro da
  // célula do destino (aresta já validada pelo A*), não fora do caminho.
  if (targetWalkable && route.length > 0) {
    const last = route[route.length - 1];
    if (last.x === to.x && last.z === to.z) {
      const beforeLast = route.length > 1 ? route[route.length - 2] : from;
      if (!segmentWalkable(beforeLast, last)) {
        route[route.length - 1] = cellCenter(goalCell.col, goalCell.row);
      }
    }
  }
  // Descarta um primeiro ponto colado na origem (evita micro-recuo ao virar).
  if (route.length > 1 && Math.hypot(route[0].x - from.x, route[0].z - from.z) < 0.3) route.shift();
  return route;
}

/** Auditoria de rota (para testes e HUD): cada trecho, amostrado a cada
 *  0,25 m, fica só em rua, calçada, praça ou vão de porta. */
export function isRouteWalkable(from: Position, points: Position[]): boolean {
  let previous = from;
  for (const point of points) {
    if (!segmentWalkable(previous, point)) return false;
    previous = point;
  }
  return true;
}

/** Um corpo na separação: posição mutável, raio e se é âncora (fila). */
export interface SeparationBody {
  x: number;
  z: number;
  radius: number;
  anchored: boolean;
}

/**
 * Separação pessoa–pessoa (Fase B, plano §5.2): repulsão suave entre
 * corpos próximos, sem teleporte. Pares a menos de `minDistance` se
 * afastam até ela — os dois lados quando nenhum é âncora, só o lado livre
 * quando um está na fila. Um empurrão que cairia fora do caminho (lote,
 * prédio, fora do mapa) é recusado e o outro lado assume o empurrão todo;
 * se nenhum lado pode se mover, o par fica para a próxima passada (o
 * retorno conta quantos pares ainda violam a distância mínima).
 */
export function separateBodies(
  bodies: SeparationBody[],
  isWalkable: (x: number, z: number) => boolean,
  minDistance: number = MIN_SEPARATION_M,
): number {
  const tryMove = (body: SeparationBody, dx: number, dz: number): boolean => {
    const nx = body.x + dx;
    const nz = body.z + dz;
    if (!isWalkable(nx, nz)) return false;
    body.x = nx;
    body.z = nz;
    return true;
  };
  // Passadas até convergir (máx. 10): resolver um par pode empurrar um
  // terceiro para cima de outro, então a passada seguinte reexamina todos
  // os pares. A comparação é direta O(n²) por passada — sem grade espacial:
  // a grade ficava obsoleta no meio da passada (corpos já movidos) e pares
  // que se formavam ali não eram reexaminados até a próxima passada.
  // Com 20 pessoas são 190 pares por passada; com 500, 125 mil — barato
  // perto do A*, e a saída antecipada corta as passadas quando está limpo.
  // O loop só sai quando todos os pares estão a `minDistance` (0,8 m) —
  // não ao bater 0,7 m: sair a 0,7 deixava pares "no limite", e na
  // passada seguinte o movimento os fechava para baixo de 0,7.
  const countBelow = (threshold: number) => {
    let count = 0;
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        if (Math.hypot(bodies[i].x - bodies[j].x, bodies[i].z - bodies[j].z) < threshold) {
          count += 1;
        }
      }
    }
    return count;
  };
  for (let pass = 0; pass < 10; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= minDistance) continue;
        // Coincidência exata (mesma porta, mesmo instante): sem direção
        // não há para onde empurrar — usa um ângulo determinístico por
        // par (espiral dourada), para os dois nunca ficarem grudados.
        const angle = distance < 1e-9
          ? ((i * 7 + j * 13) * 2.39996) % (Math.PI * 2)
          : Math.atan2(dz, dx);
        const ux = Math.cos(angle);
        const uz = Math.sin(angle);
        const overlap = minDistance - distance;
        if (a.anchored && b.anchored) continue;
        if (a.anchored) {
          tryMove(b, ux * overlap, uz * overlap);
        } else if (b.anchored) {
          tryMove(a, -ux * overlap, -uz * overlap);
        } else {
          // Os dois lados desviam; se um lado não pode (parede/lote),
          // o outro assume o empurrão todo.
          const movedA = tryMove(a, -ux * overlap / 2, -uz * overlap / 2);
          const movedB = tryMove(b, ux * overlap / 2, uz * overlap / 2);
          if (movedA && !movedB) tryMove(a, -ux * overlap / 2, -uz * overlap / 2);
          if (movedB && !movedA) tryMove(b, ux * overlap / 2, uz * overlap / 2);
        }
      }
    }
    if (countBelow(minDistance) === 0) break;
  }
  return countBelow(MIN_PAIR_DISTANCE_M);
}
