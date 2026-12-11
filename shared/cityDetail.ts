import { buildingFootprints, cityLayout } from "./layout";
import { generateTerrain, terrainAt } from "./terrain";

/** Detalhe visual determinístico da cidade (RF-31, v0.14.0).
 *  Tudo é derivado do id/posição — mesma casa, mesma decoração em qualquer
 *  carregamento, sem campo novo no save. O cliente (createCity.ts) só desenha;
 *  as regras ficam aqui para poderem ser testadas. */

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Finalizador (splitmix-like): ids parecidos ("casa-1", "casa-2") não podem
  // compartilhar os mesmos bits baixos, senão todas as casas sairiam iguais.
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

export const HOUSE_WALL_COLORS = [0xf5e6ca, 0xdfe8f5, 0xf2d5c4, 0xdce8d0, 0xf5e0e6, 0xe8ddc8, 0xd5e8e0, 0xf0e2b6] as const;
export const HOUSE_ROOF_COLORS = [0xc0392b, 0x7d4a2d, 0x455a64, 0x8e44ad, 0x2e7d6b, 0xb9770e, 0x5d6d7e, 0xa93226] as const;
export const FENCE_COLORS = [0x8d6e63, 0xf5f0e1, 0x6d4c41, 0x7f8c8d] as const;
/** Cores de toldo de janela/porta (RF-31, v0.25.0). */
export const AWNING_COLORS = [0xc0392b, 0x2e7d6b, 0x1565c0, 0xe67e22, 0x7d4a2d, 0x546e7a] as const;

export type TreeKind = "round" | "pine" | "none";

export interface HouseDetail {
  wallColor: number;
  roofColor: number;
  fenceColor: number;
  hasChimney: boolean;
  hasPorch: boolean;
  hasGarden: boolean;
  treeKind: TreeKind;
  /** Quais das 2 janelas da frente acendem à noite (determinístico). */
  litWindows: readonly [boolean, boolean];
  /** RF-31 (v0.18.0): garagem ao lado da casa (~40% das casas). */
  hasGarage: boolean;
  /** Lado da garagem: -1 esquerda, +1 direita (relativo à casa). */
  garageSide: -1 | 1;
  /** Pintura gasta (~25%): o cliente desenha a parede desbotada. */
  paintWorn: boolean;
  /** RF-31 (v0.25.0): toldo sobre a janela da frente (~40% das casas). */
  hasAwning: boolean;
  /** Cor do toldo (só tem leitura quando hasAwning; sempre da paleta). */
  awningColor: number;
  /** RF-31 (v0.25.0): caixa de ar-condicionado na parede lateral (~1/3). */
  hasAirConditioner: boolean;
}

export function houseDetailForId(id: string): HouseDetail {
  const h = hashId(id);
  return {
    wallColor: HOUSE_WALL_COLORS[(h >>> 0) % HOUSE_WALL_COLORS.length],
    roofColor: HOUSE_ROOF_COLORS[(h >>> 5) % HOUSE_ROOF_COLORS.length],
    fenceColor: FENCE_COLORS[(h >>> 10) % FENCE_COLORS.length],
    hasChimney: ((h >>> 14) % 5) < 3,
    hasPorch: ((h >>> 17) % 2) === 0,
    hasGarden: ((h >>> 19) % 4) !== 0,
    treeKind: (((h >>> 22) % 4) === 0 ? "none" : ((h >>> 23) % 2) === 0 ? "round" : "pine") as TreeKind,
    litWindows: [((h >>> 25) % 2) === 0, ((h >>> 26) % 3) !== 0],
    hasGarage: ((h >>> 27) % 5) < 2,
    garageSide: (((h >>> 29) % 2) === 0 ? -1 : 1) as -1 | 1,
    paintWorn: ((h >>> 28) % 4) === 0,
    hasAwning: ((h >>> 15) % 5) < 2,
    awningColor: AWNING_COLORS[(h >>> 8) % AWNING_COLORS.length],
    hasAirConditioner: ((h >>> 30) % 3) === 0,
  };
}

export interface FactoryDetail {
  crateCount: number;
  hasBarrel: boolean;
  hasRoofVent: boolean;
  /** Quais das janelas laterais acendem à noite. */
  litSideWindows: readonly [boolean, boolean];
}

export function factoryDetailForId(id: string): FactoryDetail {
  const h = hashId(id);
  return {
    crateCount: 2 + ((h >>> 3) % 2),
    hasBarrel: ((h >>> 6) % 3) !== 0,
    hasRoofVent: ((h >>> 8) % 2) === 0,
    litSideWindows: [((h >>> 11) % 2) === 0, ((h >>> 12) % 2) !== 0],
  };
}

export interface FactoryGatehouse {
  /** Lado da guarita em relação à porta da fábrica: -1 esquerda, +1 direita. */
  side: -1 | 1;
  /** Cancela/barreira na entrada da fábrica. */
  hasBarrier: boolean;
  /** Janela da guarita acesa à noite. */
  windowLit: boolean;
}

/** Portaria de fábrica (RF-31, v0.32.0): guarita determinística por fábrica,
 *  ao lado da porta, fora do footprint — o cliente desenha guarita, janela
 *  (acesa à noite quando windowLit) e cancela quando hasBarrier. */
export function factoryGatehouseForId(id: string): FactoryGatehouse {
  const h = hashId(id);
  return {
    side: (((h >>> 13) % 2) === 0 ? -1 : 1) as -1 | 1,
    hasBarrier: ((h >>> 16) % 3) !== 0,
    windowLit: ((h >>> 18) % 4) !== 0,
  };
}

/** Posição mundial da portaria de uma fábrica: ao lado da porta (2,9u) e
 *  3,28u para fora na direção da rua — fora do footprint da fábrica. */
export function factoryGatehousePosition(factory: { id: string; x: number; z: number }): { x: number; z: number } {
  const { side } = factoryGatehouseForId(factory.id);
  const doorSign = factory.z < 0 ? 1 : -1;
  return { x: factory.x + side * 2.9, z: factory.z + doorSign * 3.28 };
}

export type VegetationScatterKind = "palm" | "round" | "pine" | "bush";

export interface VegetationItem {
  x: number;
  z: number;
  kind: VegetationScatterKind;
  /** Escala do pé (0,7–1,4). */
  scale: number;
}

/** Quantidade de pés de vegetação espalhados no entorno da cidade (RF-31,
 *  v0.32.0). O cliente pode desenhar menos conforme a qualidade (RF-32). */
export const VEGETATION_SCATTER_COUNT = 140;

/** Vegetação do entorno por seed (RF-31, v0.32.0): relevo/vegetação conforme
 *  altitude e umidade — palmeira na praia, pinheiro na colina/montanha,
 *  redonda no vale e na planície úmida (floresta), arbusto na planície seca.
 *  Anel ao redor da laje da cidade (|x|≤28, |z|≤21 fora), sem cair em
 *  footprint, mar, rio ou lago, com espaçamento mínimo de 1,4u entre pés.
 *  Determinístico: mesma seed, mesmas posições e tipos, na mesma ordem. */
export function vegetationScatterForSeed(seed: number, count = VEGETATION_SCATTER_COUNT): VegetationItem[] {
  const grid = generateTerrain(seed);
  let state = (seed ^ 0x51ab3f7d) >>> 0;
  const rng = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const items: VegetationItem[] = [];
  let guard = 0;
  while (items.length < count && guard < count * 40) {
    guard += 1;
    const x = Math.round((rng() * 116 - 58) * 10) / 10;
    const z = Math.round((rng() * 96 - 48) * 10) / 10;
    if (Math.abs(x) <= 28 && Math.abs(z) <= 21) continue; // laje da cidade
    if (isInsideFootprint(x, z, 1)) continue;
    const sample = terrainAt(grid, x, z);
    if (sample.kind === "mar" || sample.waterBody !== "nenhuma") continue;
    if (items.some((item) => Math.hypot(item.x - x, item.z - z) < 1.4)) continue;
    const kind: VegetationScatterKind =
      sample.kind === "praia"
        ? "palm"
        : sample.kind === "colina" || sample.kind === "montanha"
          ? "pine"
          : sample.kind === "vale"
            ? "round"
            : sample.vegetation === "floresta"
              ? "round"
              : "bush";
    items.push({ x, z, kind, scale: Math.round((0.7 + rng() * 0.7) * 100) / 100 });
  }
  return items;
}

export interface StreetLampPosition {
  x: number;
  z: number;
}

/** Postes nas calçadas das duas ruas (z≈0 e x≈0), fora de prédios e da fonte.
 *  Fileiras alternadas para não virar grade perfeita demais. */
export function streetLampPositions(): StreetLampPosition[] {
  const positions: StreetLampPosition[] = [];
  const halfWidth = cityLayout.width / 2;
  const halfDepth = cityLayout.depth / 2;
  for (let x = -halfWidth + 4; x <= halfWidth - 4; x += 8) {
    positions.push({ x, z: -1.7 });
    positions.push({ x: x + 4, z: 1.7 });
  }
  for (let z = -halfDepth + 4; z <= halfDepth - 4; z += 8) {
    if (Math.abs(z - cityLayout.plaza.z) < 3.2) continue; // praça tem postes próprios
    positions.push({ x: -1.7, z });
    positions.push({ x: 1.7, z: z + 4 });
  }
  return positions.filter((lamp) => !isInsideFootprint(lamp.x, lamp.z, 0.6));
}

/** Bancos ao redor da fonte da praça, olhando para o centro. */
export function plazaBenchPositions(): { x: number; z: number; angle: number }[] {
  const { x: cx, z: cz } = cityLayout.plaza;
  return [0.6, 2.2, 3.8, 5.4].map((angle) => ({
    x: cx + Math.cos(angle) * 1.9,
    z: cz + Math.sin(angle) * 1.9,
    angle: angle + Math.PI / 2,
  }));
}

export interface BusStopPosition {
  x: number;
  z: number;
  /** Rotação do conjunto (banco de costas para fora da rua, olhando a pista). */
  angle: number;
}

/** Pontos de ônibus nas calçadas das duas ruas (RF-31, v0.18.0): um em cada
 *  lado da rua principal e um na rua vertical, fora dos postes e dos prédios.
 *  `angle` gira o banco para olhar a pista. */
export function busStopPositions(): BusStopPosition[] {
  const stops: BusStopPosition[] = [
    { x: -12, z: 1.7, angle: Math.PI },
    { x: 12, z: -1.7, angle: 0 },
    { x: 1.7, z: -12, angle: -Math.PI / 2 },
  ];
  return stops.filter((stop) => !isInsideFootprint(stop.x, stop.z, 0.8));
}

/** Lixeiras (RF-31, v0.18.0): cantos da praça e um ao lado de cada ponto de
 *  ônibus. Fora dos footprints, como os postes. */
export function trashBinPositions(): StreetLampPosition[] {
  const { x: cx, z: cz } = cityLayout.plaza;
  const bins: StreetLampPosition[] = [
    { x: cx - 2.85, z: cz - 2.85 },
    { x: cx + 2.85, z: cz - 2.85 },
    { x: cx - 2.85, z: cz + 2.85 },
    { x: cx + 2.85, z: cz + 2.85 },
    ...busStopPositions().map((stop) => ({ x: stop.x + 0.95, z: stop.z })),
  ];
  return bins.filter((bin) => !isInsideFootprint(bin.x, bin.z, 0.5));
}

export interface SportsCourtRect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Quadrazinha no sudoeste livre do mapa (RF-31, v0.18.0): retângulo vazio
 *  entre a Montadora, a Mina e as casas do oeste — sem encostar em nenhum
 *  footprint (o cliente desenha piso e marcações). */
export function sportsCourtRect(): SportsCourtRect {
  return { x: -19, z: 4, width: 7, depth: 4 };
}

export interface StreetSignPosition {
  x: number;
  z: number;
  /** Rotação da placa (olhando para o cruzamento/rua). */
  angle: number;
}

/** Placas de rua nos 4 cantos do cruzamento central (RF-31, v0.25.0):
 *  poste + chapa verde nas calçadas, fora dos postes de luz e dos prédios. */
export function streetSignPositions(): StreetSignPosition[] {
  const signs: StreetSignPosition[] = [
    { x: -1.95, z: -1.95, angle: Math.PI / 4 },
    { x: 1.95, z: -1.95, angle: -Math.PI / 4 },
    { x: -1.95, z: 1.95, angle: (3 * Math.PI) / 4 },
    { x: 1.95, z: 1.95, angle: Math.PI + Math.PI / 4 },
  ];
  return signs.filter((sign) => !isInsideFootprint(sign.x, sign.z, 0.5));
}

export interface PlaygroundRect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Parquinho a leste da praça (RF-31, v0.25.0): retângulo livre entre a
 *  fonte (raio 2,5 em 0,10), a rua vertical (x≈0) e a casa-4 (x≈9, z≈12) —
 *  o cliente desenha piso emborrachado, escorregador, balanço e gangorra. */
export function playgroundRect(): PlaygroundRect {
  return { x: 5.2, z: 10, width: 3.4, depth: 2.6 };
}

export interface PierLayout {
  /** Eixo do píer (corre para o sul, da areia para o mar). */
  x: number;
  width: number;
  zStart: number;
  zEnd: number;
  /** Barco ancorado no fim do píer (posição no mar). */
  boat: { x: number; z: number; angle: number };
}

/** Píer ao sul da cidade (RF-31, v0.25.0): sai da borda da laje (z=19) pela
 *  praia até o mar (a faixa de areia vai até z≈22,5; o mar está em y<0). O
 *  barco fica ancorado no fim, já sobre a água. Fora de todo footprint. */
export function pierLayout(): PierLayout {
  const x = 6;
  return {
    x,
    width: 1.6,
    zStart: cityLayout.depth / 2,
    zEnd: cityLayout.depth / 2 + 6.5,
    boat: { x: x + 2.2, z: cityLayout.depth / 2 + 8, angle: Math.PI / 5 },
  };
}

export function isInsideFootprint(x: number, z: number, margin: number): boolean {
  return buildingFootprints().some((footprint) =>
    Math.abs(x - footprint.x) <= footprint.halfWidth + margin
    && Math.abs(z - footprint.z) <= footprint.halfDepth + margin);
}
