/**
 * Picking do mundo (Fase J do PLANO-HUD §3.3/§8, v1.8.0): clique em
 * qualquer coisa visível abre o inspetor certo.
 *
 * Sem raycast na cena inteira (caro e imprevisível com detalhe
 * decorativo): a geometria é a mesma que a simulação usa —
 * - pessoa fora de prédio: distância na tela ao segmento pés→cabeça
 *   (corpo na rua/pessoa, ponto no nível cidade — o raio mínimo em px
 *   cobre os dois), mais perto vence; empate de poucos px vai para
 *   quem está mais perto da câmera. Fila é só gente perto uma da
 *   outra: o clique exato no corpo/ponto escolhe a pessoa certa.
 * - prédio/casa/obra: raio da câmera × caixa do edifício (pegada do
 *   lote + altura desenhada). Sobreposição isométrica se resolve como
 *   o olho vê: vence a superfície mais perto da câmera (a que está na
 *   frente), nunca a ordem da lista.
 * - pessoa atrás de prédio: se o raio do clique atravessa um prédio
 *   antes de chegar ao tronco dela, o clique é do prédio — a pessoa
 *   dentro de um edifício se alcança pelo inspetor do edifício (lista
 *   "quem está dentro agora") ou pela busca.
 * - chão: quintal/lote abre o dono do lote; praça abre a praça;
 *   corredor de rua abre a rua; grama vazia fora de lote/rua/praça
 *   não seleciona nada (clique fora fecha o painel, §3.1).
 *
 * Custo: ~20 pessoas + ~30 caixas por clique/hover — microssegundos,
 * sem custo por frame. Hover é chamado com throttle pelo main.
 */
import {
  buildingSizeForLot, cityLayout, doorForLot, factoryDoor, houseLotById,
  lotById, lots, resourceSites, schoolDoor, siteById, streetById, streets,
  STREET_HALF_CORRIDOR_M,
} from "../../shared/layout";
import {
  PROJECT_SPECS, PROJECT_STAGE_LABELS, projectProgressFor, projectStageFor,
} from "../../shared/housing";
import type { Resident, WorldState } from "../../shared/types";
import {
  CAMERA_HEIGHT_M, CAMERA_HORIZONTAL_M, groundBasis, groundToScreen,
  screenToGround, type GroundPoint,
} from "./camera";
import type { WorldIndex } from "./ui/worldIndex";

/** O que pode estar selecionado — um inspetor para cada tipo (§3.3). */
export type Selection =
  | { type: "resident"; id: string }
  | { type: "factory"; id: string }
  | { type: "house"; id: string }
  | { type: "building"; id: string }
  | { type: "project"; id: string }
  | { type: "lot"; id: string }
  | { type: "place"; kind: string; x: number; z: number; label: string; streetId?: string };

export interface PickCamera {
  target: GroundPoint;
  viewSize: number;
  azimuthDeg: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface PickResult {
  selection: Selection;
  /** Nome para hover/rótulo do selecionado. */
  label: string;
  /** Tipo legível: Pessoa, Empresa, Casa, Obra, Rua… */
  kindLabel: string;
  /** Âncora no mundo para anel/rótulo (altura = topo aproximado). */
  anchor: { x: number; z: number; height: number };
  /** Tamanho do anel de seleção no chão, em metros. */
  ring: { w: number; d: number };
  /** Distância do clique ao alvo em px (pessoa) — diagnóstico/teste. */
  distancePx?: number;
}

interface BoxCandidate {
  selection: Selection;
  label: string;
  kindLabel: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  ring: { w: number; d: number };
}

const factoryLayoutById = new Map<string, (typeof cityLayout.factories)[number]>(
  cityLayout.factories.map((f) => [f.id, f]),
);

/** Porta onde esperar por quem está dentro (mesma regra do selo da I). */
export function insideDoorFor(
  world: WorldState,
  resident: Resident,
): { label: string; door: GroundPoint } | undefined {
  if (resident.location === "city" || resident.location === "plaza") return undefined;
  if (resident.location === "home") {
    const lot = houseLotById(resident.homeId);
    return { label: "dentro de casa", door: lot ? doorForLot(lot) : resident.position };
  }
  const layout = resident.insideId ? factoryLayoutById.get(resident.insideId) : undefined;
  if (layout) return { label: `dentro de ${layout.name}`, door: factoryDoor(layout) };
  const building = world.growth?.buildings?.find((entry) => entry.id === resident.insideId);
  if (building) {
    const lot = lotById(building.lotId);
    return { label: `dentro de ${building.name}`, door: lot ? doorForLot(lot) : resident.position };
  }
  if (resident.location === "school") {
    return { label: "dentro da Escola", door: schoolDoor() };
  }
  return { label: "dentro de um prédio", door: resident.position };
}

function houseLabelFor(index: WorldIndex, houseId: string): string {
  const household = index.residentsByHomeId.get(houseId) ?? [];
  const base = houseId.startsWith("casa-") ? `Casa ${houseId.replace("casa-", "")}` : houseId;
  return household.length
    ? `${base} · família de ${household.map((r) => r.name.split(" ")[0]).join(", ")}`
    : `${base} · livre`;
}

/** Caixas clicáveis do mundo atual (prédios, casas, obras, sítios). */
function boxCandidates(world: WorldState, index: WorldIndex): BoxCandidate[] {
  const boxes: BoxCandidate[] = [];
  const activeProjects = (world.growth?.projects ?? []).filter(
    (project) => project.stageIndex < 4,
  );
  const projectByLotId = new Map(activeProjects.map((p) => [p.lotId, p]));
  const projectByHouseId = new Map(
    activeProjects.filter((p) => p.houseId).map((p) => [p.houseId!, p]),
  );

  for (const factory of world.factories) {
    const layout = factoryLayoutById.get(factory.id);
    const lot = lotById(factory.id);
    const site = siteById(factory.id);
    if (!layout && !lot && !site) continue;
    const x = layout?.x ?? lot?.x ?? site!.x;
    const z = layout?.z ?? lot?.z ?? site!.z;
    const size = site
      ? { w: site.w, d: site.d }
      : lot ? buildingSizeForLot(lot) : { w: 12, d: 10 };
    boxes.push({
      selection: { type: "factory", id: factory.id },
      label: factory.name,
      kindLabel: site ? "Sítio de trabalho" : factory.id === "escola" ? "Escola" : "Empresa/serviço",
      x, z,
      halfW: size.w / 2, halfD: size.d / 2,
      // Sítio é terreno aberto: caixa rente ao chão para não esconder
      // quem trabalha/carrega na borda.
      height: site ? 0.25 : factory.id === "usina" ? 6.4 : factory.id === "escola" ? 3.9 : 4.9,
      ring: { w: size.w + 1.2, d: size.d + 1.2 },
    });
  }

  for (const house of world.houses ?? []) {
    const lot = houseLotById(house.id);
    if (!lot) continue;
    const project = projectByHouseId.get(house.id) ?? projectByLotId.get(lot.id);
    if (project && (house.constructionProgress ?? 100) < 100) {
      boxes.push(projectBox(world, project.id));
      continue;
    }
    boxes.push({
      selection: { type: "house", id: house.id },
      label: houseLabelFor(index, house.id),
      kindLabel: "Família/casa",
      x: lot.x, z: lot.z, halfW: 4, halfD: 5, height: 4.3,
      ring: { w: 9.2, d: 11.2 },
    });
  }

  for (const building of world.growth?.buildings ?? []) {
    const lot = lotById(building.lotId);
    if (!lot) continue;
    const size = buildingSizeForLot(lot);
    boxes.push({
      selection: { type: "building", id: building.id },
      label: building.name,
      kindLabel: "Serviço",
      x: lot.x, z: lot.z,
      halfW: size.w / 2, halfD: size.d / 2, height: 4.9,
      ring: { w: size.w + 1.2, d: size.d + 1.2 },
    });
  }

  for (const project of activeProjects) {
    // Obra em lote de casa já entrou como caixa da casa; obra na escola
    // (sala nova) fica atrás do inspetor da escola, com link para ela.
    if (project.houseId && (index.houseById.get(project.houseId)?.constructionProgress ?? 100) < 100) continue;
    if (project.lotId === "escola") continue;
    if (boxes.some((box) => box.selection.type === "project" && box.selection.id === project.id)) continue;
    boxes.push(projectBox(world, project.id));
  }
  return boxes;
}

function projectBox(world: WorldState, projectId: string): BoxCandidate {
  const project = (world.growth?.projects ?? []).find((p) => p.id === projectId)!;
  const lot = lotById(project.lotId);
  const spec = PROJECT_SPECS[project.kind];
  const label = project.kind === "casa"
    ? `Obra: casa nova${project.houseId ? ` (${project.houseId})` : ""}`
    : `Obra: ${spec.label}`;
  return {
    selection: { type: "project", id: project.id },
    label: `${label} · ${PROJECT_STAGE_LABELS[projectStageFor(project)]} ${projectProgressFor(project)}%`,
    kindLabel: "Obra/lote",
    x: lot?.x ?? 0, z: lot?.z ?? 0,
    halfW: (lot?.w ?? 14) / 2 - 1, halfD: (lot?.d ?? 20) / 2 - 1,
    height: 3.4,
    ring: { w: (lot?.w ?? 14) + 0.6, d: (lot?.d ?? 20) + 0.6 },
  };
}

/**
 * Raio da câmera pelo pixel clicado, parametrizado a partir do ponto
 * do chão: p(u) = chão + u·v, v aponta do chão para a câmera
 * (u=0 no chão, u≈1 na câmera). Superfície visível = maior u de
 * entrada na caixa.
 */
function rayBoxEntry(
  ground: GroundPoint,
  toward: GroundPoint,
  box: BoxCandidate,
): number | undefined {
  const vx = toward.x * CAMERA_HORIZONTAL_M;
  const vz = toward.z * CAMERA_HORIZONTAL_M;
  const vy = CAMERA_HEIGHT_M;
  let uMin = -Infinity;
  let uMax = Infinity;
  const slab = (origin: number, direction: number, min: number, max: number): boolean => {
    if (Math.abs(direction) < 1e-9) return origin >= min && origin <= max;
    let t1 = (min - origin) / direction;
    let t2 = (max - origin) / direction;
    if (t1 > t2) [t1, t2] = [t2, t1];
    uMin = Math.max(uMin, t1);
    uMax = Math.min(uMax, t2);
    return uMin <= uMax;
  };
  if (!slab(ground.x, vx, box.x - box.halfW, box.x + box.halfW)) return undefined;
  if (!slab(ground.z, vz, box.z - box.halfD, box.z + box.halfD)) return undefined;
  if (!slab(0, vy, 0, box.height)) return undefined;
  // uMax é a entrada vindo da câmera (maior u = mais perto dela).
  return uMax >= 0 ? uMax : undefined;
}

/** u do tronco da pessoa ao longo do mesmo raio (para oclusão). */
function personRayU(ground: GroundPoint, toward: GroundPoint, point: GroundPoint): number {
  const vx = toward.x * CAMERA_HORIZONTAL_M;
  const vz = toward.z * CAMERA_HORIZONTAL_M;
  const vy = CAMERA_HEIGHT_M;
  const dx = point.x - ground.x;
  const dz = point.z - ground.z;
  const dy = 0.95;
  return (dx * vx + dz * vz + dy * vy) / (vx * vx + vz * vz + vy * vy);
}

function segmentDistancePx(
  px: number, py: number,
  ax: number, ay: number, bx: number, by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lengthSq = abx * abx + aby * aby;
  const t = lengthSq === 0 ? 0
    : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lengthSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/** Posição na tela (px) do tronco de uma pessoa — clique/aceitação. */
export function personScreenPos(
  point: GroundPoint,
  camera: PickCamera,
  liftM = 1.1,
): { x: number; y: number } {
  const aspect = camera.viewportWidth / Math.max(1, camera.viewportHeight);
  const { ndcX, ndcY } = groundToScreen(
    point, camera.target, camera.viewSize, aspect, camera.azimuthDeg,
  );
  return {
    x: ((ndcX + 1) / 2) * camera.viewportWidth,
    y: ((1 - ndcY) / 2) * camera.viewportHeight
      - (liftM / (2 * camera.viewSize)) * camera.viewportHeight,
  };
}

export interface PickOptions {
  /** Posições interpoladas dos bonecos (o que se vê), por id. */
  visualPositions?: ReadonlyMap<string, GroundPoint>;
  /** Toque pede alvo maior que mouse. */
  touch?: boolean;
}

/**
 * O que está sob o pixel: pessoa > prédio/casa/obra (superfície da
 * frente) > lote/quintal > praça > rua > nada.
 */
export function pickAt(
  world: WorldState,
  index: WorldIndex,
  camera: PickCamera,
  clientX: number,
  clientY: number,
  options: PickOptions = {},
): PickResult | undefined {
  const aspect = camera.viewportWidth / Math.max(1, camera.viewportHeight);
  const ndcX = (clientX / Math.max(1, camera.viewportWidth)) * 2 - 1;
  const ndcY = -((clientY / Math.max(1, camera.viewportHeight)) * 2 - 1);
  const ground = screenToGround(
    ndcX, ndcY, camera.target, camera.viewSize, aspect, camera.azimuthDeg,
  );
  const { toward } = groundBasis(camera.azimuthDeg);

  // Prédio mais da frente sob o raio (para escolha e para oclusão).
  let bestBox: { box: BoxCandidate; u: number } | undefined;
  for (const box of boxCandidates(world, index)) {
    const u = rayBoxEntry(ground, toward, box);
    if (u === undefined) continue;
    if (!bestBox || u > bestBox.u) bestBox = { box, u };
  }

  // Pessoa fora de prédio mais perto do clique (corpo ou ponto).
  const pxPerMeter = camera.viewportHeight / (2 * camera.viewSize);
  const radiusPx = Math.max(options.touch ? 20 : 13, Math.min(36, 0.48 * pxPerMeter));
  interface PersonHit { resident: Resident; distance: number; gamma: number; point: GroundPoint }
  const hits: PersonHit[] = [];
  for (const resident of index.aliveResidents) {
    if (!(resident.location === "city" || resident.location === "plaza")) continue;
    const point = options.visualPositions?.get(resident.id) ?? resident.position;
    const feet = personScreenPos(point, camera, 0);
    if (feet.x < -60 || feet.x > camera.viewportWidth + 60
      || feet.y < -80 || feet.y > camera.viewportHeight + 60) continue;
    const head = personScreenPos(point, camera, 1.75);
    const distance = segmentDistancePx(clientX, clientY, feet.x, feet.y, head.x, head.y);
    if (distance > radiusPx) continue;
    const gamma = (point.x - camera.target.x) * toward.x
      + (point.z - camera.target.z) * toward.z;
    hits.push({ resident, distance, gamma, point });
  }
  hits.sort((a, b) => (Math.abs(a.distance - b.distance) <= 4
    ? b.gamma - a.gamma
    : a.distance - b.distance));
  const person = hits[0];
  if (person) {
    const uPerson = personRayU(ground, toward, person.point);
    const occluded = bestBox !== undefined && bestBox.u > uPerson + 0.02
      && bestBox.box.height > 1;
    if (!occluded) {
      return {
        selection: { type: "resident", id: person.resident.id },
        label: person.resident.name,
        kindLabel: "Pessoa",
        anchor: { x: person.point.x, z: person.point.z, height: 1.9 },
        ring: { w: 1.15, d: 1.15 },
        distancePx: person.distance,
      };
    }
  }

  if (bestBox) {
    const { box } = bestBox;
    return {
      selection: box.selection,
      label: box.label,
      kindLabel: box.kindLabel,
      anchor: { x: box.x, z: box.z, height: box.height + 0.4 },
      ring: box.ring,
    };
  }

  // Chão: lote (quintal/terreno) → praça → rua.
  for (const lot of lots) {
    if (Math.abs(ground.x - lot.x) > lot.w / 2 || Math.abs(ground.z - lot.z) > lot.d / 2) continue;
    if (lot.use === "praça") break;
    const project = (world.growth?.projects ?? []).find(
      (entry) => entry.lotId === lot.id && entry.stageIndex < 4,
    );
    if (project) {
      const box = projectBox(world, project.id);
      return {
        selection: box.selection, label: box.label, kindLabel: box.kindLabel,
        anchor: { x: lot.x, z: lot.z, height: 3.6 }, ring: box.ring,
      };
    }
    if (lot.use === "residencial" && index.houseById.has(lot.id)) {
      return {
        selection: { type: "house", id: lot.id },
        label: houseLabelFor(index, lot.id), kindLabel: "Família/casa",
        anchor: { x: lot.x, z: lot.z, height: 4.6 }, ring: { w: lot.w + 0.6, d: lot.d + 0.6 },
      };
    }
    const factory = index.factoryById.get(lot.id);
    if (factory) {
      return {
        selection: { type: "factory", id: factory.id },
        label: factory.name, kindLabel: "Empresa/serviço",
        anchor: { x: lot.x, z: lot.z, height: 5.2 }, ring: { w: lot.w + 0.6, d: lot.d + 0.6 },
      };
    }
    const building = (world.growth?.buildings ?? []).find((entry) => entry.lotId === lot.id);
    if (building) {
      return {
        selection: { type: "building", id: building.id },
        label: building.name, kindLabel: "Serviço",
        anchor: { x: lot.x, z: lot.z, height: 5.2 }, ring: { w: lot.w + 0.6, d: lot.d + 0.6 },
      };
    }
    const street = streetById(lot.street);
    return {
      selection: { type: "lot", id: lot.id },
      label: `Terreno baldio · ${street?.name ?? lot.street}, ${lot.number}`,
      kindLabel: "Lote",
      anchor: { x: lot.x, z: lot.z, height: 0.6 },
      ring: { w: lot.w + 0.6, d: lot.d + 0.6 },
    };
  }
  for (const site of resourceSites) {
    if (Math.abs(ground.x - site.x) <= site.w / 2 && Math.abs(ground.z - site.z) <= site.d / 2) {
      return {
        selection: { type: "factory", id: site.id },
        label: site.name, kindLabel: "Sítio de trabalho",
        anchor: { x: site.x, z: site.z, height: 4 }, ring: { w: site.w + 1, d: site.d + 1 },
      };
    }
  }
  const plaza = cityLayout.plaza;
  if (Math.abs(ground.x - plaza.x) <= plaza.w / 2 && Math.abs(ground.z - plaza.z) <= plaza.d / 2) {
    return {
      selection: { type: "place", kind: "praca", x: plaza.x, z: plaza.z, label: "Praça Central" },
      label: "Praça Central", kindLabel: "Praça",
      anchor: { x: plaza.x, z: plaza.z, height: 2 }, ring: { w: plaza.w + 0.6, d: plaza.d + 0.6 },
    };
  }
  let bestStreet: { id: string; name: string; offset: number } | undefined;
  for (const street of streets) {
    const offset = street.axis === "x" ? Math.abs(ground.z - street.at) : Math.abs(ground.x - street.at);
    const along = street.axis === "x" ? ground.x : ground.z;
    if (offset > STREET_HALF_CORRIDOR_M || along < street.from || along > street.to) continue;
    if (!bestStreet || offset < bestStreet.offset) {
      bestStreet = { id: street.id, name: street.name, offset };
    }
  }
  if (bestStreet) {
    return {
      selection: {
        type: "place", kind: "rua", x: ground.x, z: ground.z,
        label: bestStreet.name, streetId: bestStreet.id,
      },
      label: bestStreet.name, kindLabel: "Rua",
      anchor: { x: ground.x, z: ground.z, height: 0.6 }, ring: { w: 7, d: 7 },
    };
  }
  return undefined;
}

/** Âncora/anel/nome de uma seleção já feita (busca, cartão, clique). */
export function selectionAnchor(
  world: WorldState,
  index: WorldIndex,
  selection: Selection,
  visualPositions?: ReadonlyMap<string, GroundPoint>,
): PickResult | undefined {
  switch (selection.type) {
    case "resident": {
      const resident = index.residentById.get(selection.id);
      if (!resident) return undefined;
      const inside = insideDoorFor(world, resident);
      const point = inside?.door
        ?? visualPositions?.get(resident.id) ?? resident.position;
      return {
        selection, label: resident.name, kindLabel: "Pessoa",
        anchor: { x: point.x, z: point.z, height: inside ? 3.2 : 1.9 },
        ring: { w: 1.15, d: 1.15 },
      };
    }
    case "factory": {
      const factory = index.factoryById.get(selection.id);
      const layout = factoryLayoutById.get(selection.id);
      const lot = lotById(selection.id);
      const site = siteById(selection.id);
      if (!factory || (!layout && !lot && !site)) return undefined;
      const size = site ? { w: site.w, d: site.d }
        : lot ? buildingSizeForLot(lot) : { w: 12, d: 10 };
      return {
        selection, label: factory.name,
        kindLabel: site ? "Sítio de trabalho" : "Empresa/serviço",
        anchor: {
          x: layout?.x ?? lot?.x ?? site!.x, z: layout?.z ?? lot?.z ?? site!.z,
          height: site ? 4 : 5.4,
        },
        ring: { w: size.w + 1.2, d: size.d + 1.2 },
      };
    }
    case "house": {
      const lot = houseLotById(selection.id);
      if (!lot) return undefined;
      return {
        selection, label: houseLabelFor(index, selection.id), kindLabel: "Família/casa",
        anchor: { x: lot.x, z: lot.z, height: 4.7 }, ring: { w: 9.2, d: 11.2 },
      };
    }
    case "building": {
      const building = (world.growth?.buildings ?? []).find((b) => b.id === selection.id);
      const lot = building ? lotById(building.lotId) : undefined;
      if (!building || !lot) return undefined;
      const size = buildingSizeForLot(lot);
      return {
        selection, label: building.name, kindLabel: "Serviço",
        anchor: { x: lot.x, z: lot.z, height: 5.4 },
        ring: { w: size.w + 1.2, d: size.d + 1.2 },
      };
    }
    case "project": {
      const project = (world.growth?.projects ?? []).find((p) => p.id === selection.id);
      if (!project) return undefined;
      const box = projectBox(world, project.id);
      return {
        selection, label: box.label, kindLabel: box.kindLabel,
        anchor: { x: box.x, z: box.z, height: 3.8 }, ring: box.ring,
      };
    }
    case "lot": {
      const lot = lotById(selection.id);
      if (!lot) return undefined;
      const street = streetById(lot.street);
      return {
        selection,
        label: `Terreno baldio · ${street?.name ?? lot.street}, ${lot.number}`,
        kindLabel: "Lote",
        anchor: { x: lot.x, z: lot.z, height: 0.6 },
        ring: { w: lot.w + 0.6, d: lot.d + 0.6 },
      };
    }
    case "place": {
      const isPlaza = selection.kind === "praca";
      return {
        selection, label: selection.label,
        kindLabel: isPlaza ? "Praça" : selection.kind === "rua" ? "Rua" : "Lugar",
        anchor: { x: selection.x, z: selection.z, height: isPlaza ? 2 : 0.6 },
        ring: isPlaza
          ? { w: cityLayout.plaza.w + 0.6, d: cityLayout.plaza.d + 0.6 }
          : { w: 7, d: 7 },
      };
    }
  }
}

/** Identidade estável da seleção (para não reconstruir o inspetor). */
export function selectionKey(selection: Selection | undefined): string {
  if (!selection) return "";
  return selection.type === "place"
    ? `place:${selection.kind}:${selection.streetId ?? selection.label}:${Math.round(selection.x)},${Math.round(selection.z)}`
    : `${selection.type}:${selection.id}`;
}
