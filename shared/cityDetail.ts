import { buildingFootprints, cityLayout, doorForLot, factoryDoor, lotById, streets, STREET_HALF_CORRIDOR_M, STREET_WIDTH_M } from "./layout";
import { generateTerrain, MACRO_METERS_PER_UNIT, terrainAt } from "./terrain";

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

// --- Kit modular de casa e prédio (Fase E, §8.3) ---

/** Tipos de telhado do kit modular: duas águas, quatro águas, plano e mansarda. */
export type RoofKind = "duas-aguas" | "quatro-aguas" | "plano" | "mansarda";
export const ROOF_KINDS: RoofKind[] = ["duas-aguas", "quatro-aguas", "plano", "mansarda"];
/** Estilos de varanda do kit. */
export type PorchKind = "nenhuma" | "aberta" | "coberta" | "com-pilares";
/** Estilos de cerca do kit. */
export type FenceKind = "nenhuma" | "madeira" | "branca" | "viva";
/** Estilos de quintal/jardim do kit. */
export type YardKind = "grama" | "flores" | "horta" | "pedras";

export interface HouseKitDetail {
  /** Telhado do kit (3–4 tipos). */
  roofKind: RoofKind;
  /** Varanda do kit. */
  porchKind: PorchKind;
  /** Cerca do quintal. */
  fenceKind: FenceKind;
  /** Quintal/jardim. */
  yardKind: YardKind;
  /** Nome da paleta (cor identifica uso com forma junto, nunca só cor). */
  palette: string;
}

/** Kit modular de uma casa (Fase E, §8.3.1): paredes, telhado, varanda,
 *  porta, janelas, chaminé, quintal, cerca e jardim como peças combináveis
 *  por paleta — duas casas do mesmo tamanho não parecem clones. */
export function houseKitDetailForId(id: string): HouseKitDetail {
  const h = hashId(id);
  const palettes = ["terracota", "azul", "verde", "ocre", "rosa", "creme"] as const;
  return {
    roofKind: ROOF_KINDS[(h >>> 4) % ROOF_KINDS.length],
    porchKind: (["nenhuma", "aberta", "coberta", "com-pilares"] as const)[(h >>> 6) % 4],
    fenceKind: (["nenhuma", "madeira", "branca", "viva"] as const)[(h >>> 8) % 4],
    yardKind: (["grama", "flores", "horta", "pedras"] as const)[(h >>> 10) % 4],
    palette: palettes[(h >>> 12) % palettes.length],
  };
}

export interface BuildingDetail {
  /** Andares legíveis (1 no kit; 2–4 quando houver prédio). */
  floors: number;
  /** Sacadas por andar (determinístico). */
  balconies: number;
  /** Janelas acesas à noite, uma por unidade. */
  litUnits: readonly boolean[];
  /** Placa com o nome do edifício na fachada. */
  namePlate: string;
  /** Caixa d'água no telhado. */
  hasWaterTank: boolean;
  /** Antena no telhado. */
  hasAntenna: boolean;
}

/** Identidade de um prédio (Fase E, §8.3.2): andares legíveis, sacadas,
 *  janelas acesas à noite por unidade, portaria, placa com nome, caixa
 *  d'água e antena. No kit, os edifícios têm 1 andar; os andares e
 *  sacadas valem para os prédios que a Fase D construir. */
export function buildingDetailForId(id: string, name: string): BuildingDetail {
  const h = hashId(id);
  const floors = 1 + ((h >>> 2) % 2); // 1–2 no kit (usina é mais alta)
  const units = floors * 2;
  return {
    floors,
    balconies: (h >>> 5) % 3,
    litUnits: Array.from({ length: units }, (_, i) => ((h >>> (7 + i)) % 2) === 0),
    namePlate: name,
    hasWaterTank: ((h >>> 9) % 3) !== 0,
    hasAntenna: ((h >>> 11) % 2) === 0,
  };
}

/** Espécies de árvore da rua (Fase E, §8.3.3): ipê, jacarandá, palmeira,
 *  pinheiro e redonda — cada uma com copa e cor próprias. */
export type TreeSpecies = "ipe" | "jacaranda" | "palmeira" | "pinheiro" | "redonda";
export const TREE_SPECIES: TreeSpecies[] = ["ipe", "jacaranda", "palmeira", "pinheiro", "redonda"];
export const TREE_CANOPY_COLORS: Record<TreeSpecies, number> = {
  ipe: 0xe6c34a,
  jacaranda: 0x9b7ebd,
  palmeira: 0x43a047,
  pinheiro: 0x2e7d32,
  redonda: 0x388e3c,
};

/** Espécie determinística por posição: a rua tem variedade, não fileira igual. */
export function treeSpeciesForSpot(x: number, z: number): TreeSpecies {
  const h = hashId(`${Math.round(x)}:${Math.round(z)}`);
  return TREE_SPECIES[h % TREE_SPECIES.length];
}

/** Hidrantes (Fase E, §8.3.3): um por quarteirão central, fora de
 *  footprints e de postes, na calçada. */
export function hydrantPositions(): StreetLampPosition[] {
  const spots: StreetLampPosition[] = [
    { x: -26, z: -15.5 },
    { x: 26, z: 15.5 },
    { x: -97, z: 25.5 },
    { x: 97, z: -25.5 },
  ];
  return spots.filter((spot) => !isInsideFootprint(spot.x, spot.z, 0.5));
}

/** Faixas de pedestre (Fase E; redesenhadas na Fase K): nos braços dos
 *  cruzamentos da praça e em frente a escola/padaria/posto/mercado —
 *  banda de ~3 m sobre a pista, não o cruzamento inteiro. `axis` é o
 *  eixo da rua atravessada ("x" = rua leste-oeste, anda-se norte-sul). */
export function crosswalkPositions(): Array<{ x: number; z: number; axis: "x" | "z" }> {
  return [
    { x: -19, z: -21, axis: "x" },
    { x: 19, z: 21, axis: "x" },
    { x: -26, z: -14, axis: "z" },
    { x: 26, z: 14, axis: "z" },
    { x: 46, z: -21, axis: "x" },
    { x: 48, z: 21, axis: "x" },
    { x: -61, z: -21, axis: "x" },
    { x: -62, z: 21, axis: "x" },
  ];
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

/** Posição mundial da portaria de uma fábrica: ao lado da porta (2,9 m
 *  ao longo da rua) e 1 m para dentro do lote — na borda do lote, fora do
 *  footprint do edifício. */
export function factoryGatehousePosition(factory: { id: string; x: number; z: number }): { x: number; z: number } {
  const { side } = factoryGatehouseForId(factory.id);
  const lot = lotById(factory.id);
  if (!lot) {
    // Sítio de recurso: a guarita fica ao lado da porta do sítio, sem recuar
    // para dentro dele — o sítio inteiro é obstáculo, sem recuo de edifício.
    const door = factoryDoor(factory);
    return { x: door.x + side * 2.9, z: door.z };
  }
  const door = doorForLot(lot);
  const alongStreet = lot.facing === "N" || lot.facing === "S"
    ? { x: side * 2.9, z: 0 }
    : { x: 0, z: side * 2.9 };
  const towardBuilding = lot.facing === "S" ? { x: 0, z: -1 }
    : lot.facing === "N" ? { x: 0, z: 1 }
    : lot.facing === "E" ? { x: -1, z: 0 }
    : { x: 1, z: 0 };
  return { x: door.x + alongStreet.x + towardBuilding.x, z: door.z + alongStreet.z + towardBuilding.z };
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
/** Espaçamento mínimo entre pés de vegetação, em metros. */
export const VEGETATION_MIN_SPACING_M = 14;

/** Vegetação do entorno por seed (RF-31, v0.32.0): relevo/vegetação conforme
 *  altitude e umidade — palmeira na praia, pinheiro na colina/montanha,
 *  redonda no vale e na planície úmida (floresta), arbusto na planície seca.
 *  Anel ao redor da laje da cidade (400×300 m) até ~3 km, sem cair em
 *  footprint, mar, rio ou lago, com espaçamento mínimo entre pés. As
 *  coordenadas são metros da cidade; o terreno macro é amostrado em
 *  unidades de 100 m (MACRO_METERS_PER_UNIT).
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
    const x = Math.round((rng() * 6000 - 3000) * 10) / 10;
    const z = Math.round((rng() * 6000 - 3000) * 10) / 10;
    if (Math.abs(x) <= cityLayout.width / 2 + 5 && Math.abs(z) <= cityLayout.depth / 2 + 5) continue; // laje da cidade
    if (isInsideFootprint(x, z, 1)) continue;
    const sample = terrainAt(grid, x / MACRO_METERS_PER_UNIT, z / MACRO_METERS_PER_UNIT);
    if (sample.kind === "mar" || sample.waterBody !== "nenhuma") continue;
    if (items.some((item) => Math.hypot(item.x - x, item.z - z) < VEGETATION_MIN_SPACING_M)) continue;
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

/** Postes nas calçadas de todas as ruas da grade, fora de prédios e da
 *  fonte. Fileiras alternadas para não virar grade perfeita demais; a
 *  praça tem postes próprios (não entra aqui). */
export function streetLampPositions(): StreetLampPosition[] {
  const positions: StreetLampPosition[] = [];
  const offset = STREET_WIDTH_M / 2 + 1; // meio da calçada
  for (const street of streets) {
    let step = 0;
    for (let at = street.from + 12; at <= street.to - 12; at += 24, step += 1) {
      const side = step % 2 === 0 ? offset : -offset;
      if (street.axis === "x") positions.push({ x: at, z: street.at + side });
      else positions.push({ x: street.at + side, z: at });
    }
  }
  return positions.filter((lamp) => !isInsideFootprint(lamp.x, lamp.z, 0.6));
}

/** Bancos ao redor da fonte da praça (fonte de 6×6 m no centro da praça
 *  de 40×30 m), olhando para o centro. */
export function plazaBenchPositions(): { x: number; z: number; angle: number }[] {
  const { x: cx, z: cz } = cityLayout.plaza;
  return [0.6, 2.2, 3.8, 5.4].map((angle) => ({
    x: cx + Math.cos(angle) * 6,
    z: cz + Math.sin(angle) * 6,
    angle: angle + Math.PI / 2,
  }));
}

export interface BusStopPosition {
  x: number;
  z: number;
  /** Rotação do conjunto (banco de costas para fora da rua, olhando a pista). */
  angle: number;
}

/** Pontos de ônibus nas calçadas (RF-31, v0.18.0): desenhados, mas sem
 *  ônibus — o ônibus fica para depois da 1.4.0 (PLANO-FINAL.md §13).
 *  `angle` gira o banco para olhar a pista. */
export function busStopPositions(): BusStopPosition[] {
  const stops: BusStopPosition[] = [
    { x: -60, z: -25.5, angle: Math.PI },
    { x: 60, z: 25.5, angle: 0 },
    { x: -30.5, z: -60, angle: -Math.PI / 2 },
  ];
  return stops.filter((stop) => !isInsideFootprint(stop.x, stop.z, 0.8));
}

/** Lixeiras (RF-31, v0.18.0): cantos da praça e um ao lado de cada ponto de
 *  ônibus. Fora dos footprints, como os postes. */
export function trashBinPositions(): StreetLampPosition[] {
  const { x: cx, z: cz } = cityLayout.plaza;
  const bins: StreetLampPosition[] = [
    { x: cx - 18, z: cz - 13 },
    { x: cx + 18, z: cz - 13 },
    { x: cx - 18, z: cz + 13 },
    { x: cx + 18, z: cz + 13 },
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

/** Quadra na metade oeste da praça (RF-31, v0.18.0): retângulo livre
 *  dentro da praça de 40×30 m, sem encostar na fonte nem sair da praça
 *  (o cliente desenha piso e marcações). */
export function sportsCourtRect(): SportsCourtRect {
  return { x: -11.5, z: 0, width: 15, depth: 10 };
}

export interface StreetSignPosition {
  x: number;
  z: number;
  /** Rotação da placa (olhando para o cruzamento/rua). */
  angle: number;
}

/** Placas de rua nos 4 cantos do cruzamento da Rua da Matriz com a
 *  Rua da Praça Norte (RF-31, v0.25.0): poste + chapa verde nas calçadas,
 *  fora dos postes de luz e dos prédios. */
export function streetSignPositions(): StreetSignPosition[] {
  const signs: StreetSignPosition[] = [
    { x: -31.5, z: -26.5, angle: Math.PI / 4 },
    { x: -20.5, z: -26.5, angle: -Math.PI / 4 },
    { x: -31.5, z: -15.5, angle: (3 * Math.PI) / 4 },
    { x: -20.5, z: -15.5, angle: Math.PI + Math.PI / 4 },
  ];
  return signs.filter((sign) => !isInsideFootprint(sign.x, sign.z, 0.5));
}

export interface PlaygroundRect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Parquinho na metade leste da praça (RF-31, v0.25.0): retângulo livre
 *  dentro da praça de 40×30 m, sem encostar na fonte nem sair da praça —
 *  o cliente desenha piso emborrachado, escorregador, balanço e gangorra. */
export function playgroundRect(): PlaygroundRect {
  return { x: 11.5, z: 0, width: 13, depth: 10 };
}

// Píer e barco: removidos na Fase A — o porto e o comércio entre cidades
// ficam para depois da 1.4.0 (PLANO-FINAL.md §13). O barco de comércio
// (shared/boat.ts) segue existindo para o povoado, sem píer na cidade.

export function isInsideFootprint(x: number, z: number, margin: number): boolean {
  return buildingFootprints().some((footprint) =>
    Math.abs(x - footprint.x) <= footprint.halfWidth + margin
    && Math.abs(z - footprint.z) <= footprint.halfDepth + margin);
}

// --- Fase K (PLANO-HUD §6): identidade de função, desgaste e praça ---

/** Função legível de um prédio: o que a forma precisa dizer antes do
 *  rótulo. `features` são as peças que o cliente desenha (toldo, vitrine,
 *  chaminé, cruz, quadra...); duas funções nunca têm o mesmo conjunto. */
export type BuildingFunction =
  | "padaria" | "mercado" | "escola" | "posto" | "usina" | "oficina"
  | "fazenda" | "mata" | "pedreira" | "hospital" | "prefeitura"
  | "faculdade" | "templo" | "delegacia" | "bombeiros" | "generico";

export interface BuildingIdentity {
  fn: BuildingFunction;
  /** Cor de assinatura da fachada/placa (sempre com forma junto). */
  accent: number;
  features: readonly string[];
}

const BUILDING_IDENTITIES: Record<BuildingFunction, BuildingIdentity> = {
  padaria: { fn: "padaria", accent: 0xc0392b, features: ["toldo-listrado", "vitrine-quente", "placa-pao", "chamine-forno", "caixas-pao"] },
  mercado: { fn: "mercado", accent: 0x2e7d32, features: ["toldo-longo", "vitrine-larga", "caixas-producao", "placa-verde"] },
  escola: { fn: "escola", accent: 0x1565c0, features: ["mastro-bandeira", "relogio-fachada", "marquise-entrada", "cerca-baixa", "quadra-patio"] },
  posto: { fn: "posto", accent: 0xd32f2f, features: ["cruz-vermelha", "faixa-branca", "marquise-entrada", "placa-cruz"] },
  usina: { fn: "usina", accent: 0xf9a825, features: ["chamine-listrada", "torres-transmissao", "transformadores", "placa-raio"] },
  oficina: { fn: "oficina", accent: 0x546e7a, features: ["porta-enrolar", "pilha-pneus", "placa-engrenagem", "tambores"] },
  fazenda: { fn: "fazenda", accent: 0x7cb342, features: ["celeiro", "silo", "cerca-campo", "fileiras-plantio"] },
  mata: { fn: "mata", accent: 0x2e7d32, features: ["arvores", "pilha-troncos", "tocos"] },
  pedreira: { fn: "pedreira", accent: 0x90a4ae, features: ["rochas", "rampa-trasbordo", "faixas-alerta"] },
  hospital: { fn: "hospital", accent: 0xd32f2f, features: ["cruz-vermelha", "faixa-branca", "marquise-entrada"] },
  prefeitura: { fn: "prefeitura", accent: 0x1565c0, features: ["colunas", "mastro-bandeira", "frontao"] },
  faculdade: { fn: "faculdade", accent: 0x6a1b9a, features: ["colunas", "frontao", "relogio-fachada"] },
  templo: { fn: "templo", accent: 0xf9a825, features: ["torre-sino", "janela-arco"] },
  delegacia: { fn: "delegacia", accent: 0x283593, features: ["faixa-azul", "placa-escudo", "cerca-baixa"] },
  bombeiros: { fn: "bombeiros", accent: 0xc62828, features: ["portao-largo-vermelho", "torre-sino"] },
  generico: { fn: "generico", accent: 0x607d8b, features: ["placa-nome", "vitrine"] },
};

/** Identidade pelo id do kit ou pelo tipo do prédio de crescimento. */
export function buildingIdentityFor(idOrKind: string): BuildingIdentity {
  return BUILDING_IDENTITIES[idOrKind as BuildingFunction] ?? BUILDING_IDENTITIES.generico;
}

/**
 * Desgaste visível da casa conforme a condição (Fase K, §6.1): a
 * dessaturação antiga (máx. 0,55) não lia de longe. Agora a parede e o
 * telhado cinzentam mais e manchas de umidade aparecem na fachada —
 * casa a 60 de condição já lê "precisando de reforma" do bairro, casa
 * nova (100) não muda nada. Curva pura, testável sem navegador.
 */
export interface HouseWear {
  /** 0 = nova, 1 = degradada. */
  amount: number;
  /** Quanto a cor da parede mistura para o cinza-marrom (0–0,85). */
  wallLerp: number;
  /** Quanto a cor do telhado mistura para o cinza (0–0,7). */
  roofLerp: number;
  /** Opacidade das manchas da fachada (0 abaixo de 75 de condição). */
  stainOpacity: number;
}

export function houseWearForCondition(condition: number): HouseWear {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(condition) ? condition : 100));
  const amount = (100 - clamped) / 100;
  return {
    amount,
    wallLerp: Math.min(0.85, amount * 1.15),
    roofLerp: Math.min(0.7, amount * 0.95),
    stainOpacity: clamped >= 75 ? 0 : Math.min(0.55, (75 - clamped) / 75),
  };
}

/** Árvores da praça (Fase K): cantos e meios de borda, fora dos caminhos
 *  em cruz, da fonte, da quadra (oeste) e do parquinho (leste) — sombra
 *  desenhada como lugar, com banco embaixo de duas delas. */
export function plazaTreePositions(): Array<{ x: number; z: number; species: TreeSpecies }> {
  const { x: cx, z: cz } = cityLayout.plaza;
  const spots: Array<[number, number, TreeSpecies]> = [
    [-17, -12, "ipe"], [17, -12, "jacaranda"], [-17, 12, "jacaranda"], [17, 12, "ipe"],
    [-8, -12.5, "redonda"], [8, 12.5, "redonda"], [-8, 12.5, "palmeira"], [8, -12.5, "palmeira"],
  ];
  return spots.map(([dx, dz, species]) => ({ x: cx + dx, z: cz + dz, species }));
}
