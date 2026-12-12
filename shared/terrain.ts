import type { Position } from "./types";

/**
 * Mundo e escala (Fase A do modelo final, v0.66.0; RF-23/RF-24 de docs/REQUISITOS.md).
 *
 * Escala única: **1 unidade interna = 1 metro dentro da cidade**. A cidade
 * vive em metros (núcleo de ~400 × 300 m, ruas de 7 m, casas de ~8 × 10 m,
 * pessoas de 1,55–1,90 m). A pé a ~5 km/h, atravessar a cidade leva ~5 min
 * simulados — a velocidade de andar da simulação é calibrada para isso
 * (ver WALK_SPEED_PER_TICK em server/src/agents/residents.ts).
 *
 * A ilha em quilômetros é uma **camada macro separada** (o "mapa-múndi"):
 * a grade de terreno continua em unidades macro de 100 m
 * (MACRO_METERS_PER_UNIT), com a ilha de 36×26 km. O núcleo da cidade
 * (400 × 300 m) é achatado como planície construível no centro da ilha.
 * A grade macro nunca vai no save — é regenerada da seed; no save fica
 * só o resumo (TerrainSummary, save v1).
 */

/** Escala única da cidade (Fase A): 1 unidade interna = 1 metro. */
export const METERS_PER_UNIT = 1;
/** Escala da camada macro (mapa-múndi): 1 unidade da grade de terreno = 100 m. */
export const MACRO_METERS_PER_UNIT = 100;
export const ISLAND_WIDTH_UNITS = 360;
export const ISLAND_DEPTH_UNITS = 260;
export const TERRAIN_CELL_UNITS = 4;
/** Meio tamanho da área achatada da cidade na ilha (unidades macro = 600×500 m):
 *  cobre o núcleo de 400×300 m com folga para o entorno imediato. */
export const CORE_HALF_WIDTH_UNITS = 6;
export const CORE_HALF_DEPTH_UNITS = 5;

export type TerrainKind = "mar" | "praia" | "planicie" | "vale" | "colina" | "montanha";
export type SoilKind = "areia" | "fertil" | "comum" | "rochoso";
export type VegetationKind = "nenhuma" | "grama" | "floresta" | "esparsa";
export type ResourceAffinity = "pesca" | "areia" | "fertil" | "floresta" | "pedra-minerio";
export type TransportMode = "pe" | "bicicleta" | "carro" | "onibus" | "caminhao" | "barco" | "aviao";

export const TERRAIN_KIND_LABELS: Record<TerrainKind, string> = {
  mar: "mar", praia: "praia", planicie: "planície", vale: "vale", colina: "colina", montanha: "montanha",
};

/** Velocidades de referência em km/h simulados (docs/MUNDO-E-ESCALA.md §3.2).
 *  Avião é só o tempo de voo; aeroporto/embarque entram numa fase futura. */
export const TRANSPORT_SPEEDS_KMH: Record<TransportMode, number> = {
  pe: 5, bicicleta: 15, carro: 40, onibus: 35, caminhao: 35, barco: 25, aviao: 700,
};

export const TRANSPORT_LABELS: Record<TransportMode, string> = {
  pe: "a pé", bicicleta: "de bicicleta", carro: "de carro", onibus: "de ônibus",
  caminhao: "de caminhão", barco: "de barco", aviao: "de avião",
};

export interface TerrainGrid {
  seed: number;
  cols: number;
  rows: number;
  cellUnits: number;
  widthUnits: number;
  depthUnits: number;
  /** Elevação em metros por célula (row-major), negativa abaixo do mar. */
  heightsMeters: number[];
  /** Umidade 0–1 por célula (guia floresta × grama). */
  moisture: number[];
}

export interface TerrainSummary {
  seed: number;
  /** Escala da grade macro (100 m por unidade) — a cidade usa METERS_PER_UNIT = 1 m. */
  macroMetersPerUnit: number;
  islandWidthKm: number;
  islandDepthKm: number;
  cityCoreWidthKm: number;
  cityCoreDepthKm: number;
  seaPercent: number;
  buildablePercent: number;
  maxElevationMeters: number;
  peakX: number;
  peakZ: number;
  coreElevationMeters: number;
  coreKind: TerrainKind;
  /** Comprimento do rio principal, da nascente (pico) até a foz (v0.31.0). */
  riverKm: number;
  /** Foz do rio na costa, em unidades internas (v0.31.0). */
  riverMouthX: number;
  riverMouthZ: number;
  /** Área do lago, em km² (v0.31.0). */
  lakeKm2: number;
  /** Centro do lago, em unidades internas (v0.31.0). */
  lakeX: number;
  lakeZ: number;
  /** Segunda ilha do arquipélago (v0.31.0). */
  secondaryIsland: SecondaryIslandSummary;
}

export interface SecondaryIslandSummary {
  name: string;
  centerX: number;
  centerZ: number;
  widthKm: number;
  depthKm: number;
  peakMeters: number;
  buildablePercent: number;
  /** Mar entre a ilha principal e a segunda ilha, em km (v0.31.0). */
  gapKm: number;
}

export interface TerrainSample {
  x: number;
  z: number;
  elevationMeters: number;
  kind: TerrainKind;
  soil: SoilKind;
  vegetation: VegetationKind;
  /** Risco de inundação 0–1 (1 = mar/terra baixa alagável). */
  floodRisk: number;
  /** Água doce no ponto: rio ou lago (v0.31.0); "nenhuma" fora deles. */
  waterBody: "nenhuma" | "rio" | "lago";
  /** Declividade (subida/caminhamento horizontal, adimensional). */
  slope: number;
  buildable: boolean;
  /** Multiplicador de custo/preparo da obra; 0 quando não construível. */
  buildCostMultiplier: number;
  resourceAffinity: ResourceAffinity[];
}

function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Ruído de valor multi-octava determinístico: mesma seed, mesmo campo.
 *  As grades de cada octava são geradas uma vez por campo (não por célula). */
function makeNoiseField(seed: number): (u: number, v: number) => number {
  const octaves: { cellsX: number; cellsY: number; values: number[] }[] = [];
  for (let octave = 0; octave < 4; octave += 1) {
    const cellsX = 3 * 2 ** octave;
    const cellsY = 3 * 2 ** octave;
    const rng = makeRng((seed ^ (0x9e3779b9 + octave * 0x85ebca6b)) >>> 0);
    const values: number[] = [];
    for (let i = 0; i < (cellsX + 1) * (cellsY + 1); i += 1) values.push(rng());
    octaves.push({ cellsX, cellsY, values });
  }
  return (u: number, v: number) => {
    const uu = Math.max(0, Math.min(1, u));
    const vv = Math.max(0, Math.min(1, v));
    let total = 0;
    let amplitude = 1;
    let weight = 0;
    for (const { cellsX, cellsY, values } of octaves) {
      const gx = uu * cellsX;
      const gy = vv * cellsY;
      const x0 = Math.min(cellsX - 1, Math.floor(gx));
      const y0 = Math.min(cellsY - 1, Math.floor(gy));
      const tx = smoothstep(0, 1, gx - x0);
      const ty = smoothstep(0, 1, gy - y0);
      const at = (x: number, y: number) => values[y * (cellsX + 1) + x];
      const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
      const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      total += (top * (1 - ty) + bottom * ty) * amplitude;
      weight += amplitude;
      amplitude *= 0.5;
    }
    return total / weight;
  };
}

/** Cache por seed: a grade é determinística e nunca mutada pelos chamadores;
 *  sem isso, criar mundo/teste repetiria o ruído de milhares de células. */
const terrainCache = new Map<number, TerrainGrid>();

export function generateTerrain(seed = 20261211): TerrainGrid {
  const cached = terrainCache.get(seed);
  if (cached) return cached;
  const grid = generateTerrainUncached(seed);
  if (terrainCache.size >= 16) terrainCache.clear();
  terrainCache.set(seed, grid);
  return grid;
}

function generateTerrainUncached(seed = 20261211): TerrainGrid {
  const cols = Math.round(ISLAND_WIDTH_UNITS / TERRAIN_CELL_UNITS);
  const rows = Math.round(ISLAND_DEPTH_UNITS / TERRAIN_CELL_UNITS);
  const heightsMeters: number[] = new Array(cols * rows);
  const moisture: number[] = new Array(cols * rows);
  const reliefField = makeNoiseField(seed);
  const peakField = makeNoiseField((seed ^ 0x51ab3d) >>> 0);
  const coreField = makeNoiseField((seed ^ 0x1234abcd) >>> 0);
  const moistureField = makeNoiseField((seed ^ 0x77c3) >>> 0);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const u = (col + 0.5) / cols;
      const v = (row + 0.5) / rows;
      const nx = u * 2 - 1;
      const nz = v * 2 - 1;
      const distance = Math.hypot(nx * 0.92, nz);
      const falloffT = clamp01((1 - distance) / 0.45);
      const falloff = falloffT * falloffT * (3 - 2 * falloffT);
      const reliefNoise = reliefField(u, v) - 0.5;
      const peakNoise = peakField(u + 0.37, v + 0.11);
      const peakMask = smoothstep(0.62, 0.85, peakNoise) * falloff;
      let elevation = -48 + falloff * 150 + reliefNoise * 2 * (30 + falloff * 130) + peakMask * peakMask * 320;
      // Núcleo da cidade atual: planície suave e construível no centro da ilha.
      const wx = (col + 0.5) * TERRAIN_CELL_UNITS - ISLAND_WIDTH_UNITS / 2;
      const wz = (row + 0.5) * TERRAIN_CELL_UNITS - ISLAND_DEPTH_UNITS / 2;
      const coreDx = Math.max(0, Math.abs(wx) - CORE_HALF_WIDTH_UNITS);
      const coreDz = Math.max(0, Math.abs(wz) - CORE_HALF_DEPTH_UNITS);
      const coreBlend = smoothstep(0, 18, Math.hypot(coreDx, coreDz));
      if (coreBlend < 1) {
        const coreElevation = 14 + (coreField(u, v) - 0.5) * 8;
        elevation = coreElevation * (1 - coreBlend) + elevation * coreBlend;
      }
      const index = row * cols + col;
      heightsMeters[index] = Math.round(elevation * 100) / 100;
      moisture[index] = Math.round(moistureField(u + 0.19, v + 0.53) * 1000) / 1000;
    }
  }
  return {
    seed, cols, rows, cellUnits: TERRAIN_CELL_UNITS,
    widthUnits: ISLAND_WIDTH_UNITS, depthUnits: ISLAND_DEPTH_UNITS,
    heightsMeters, moisture,
  };
}

const cellIndex = (grid: TerrainGrid, col: number, row: number) => row * grid.cols + col;
const clampCell = (value: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor(value)));

/** Elevação bilinear no ponto (metros); fora da ilha, mar aberto. */
export function elevationAt(grid: TerrainGrid, x: number, z: number): number {
  const gx = (x + grid.widthUnits / 2) / grid.cellUnits - 0.5;
  const gy = (z + grid.depthUnits / 2) / grid.cellUnits - 0.5;
  if (gx < -0.5 || gy < -0.5 || gx > grid.cols - 0.5 || gy > grid.rows - 0.5) return -48;
  const x0 = Math.max(0, Math.min(grid.cols - 2, Math.floor(gx)));
  const y0 = Math.max(0, Math.min(grid.rows - 2, Math.floor(gy)));
  const tx = clamp01(gx - x0);
  const ty = clamp01(gy - y0);
  const h = (col: number, row: number) => grid.heightsMeters[cellIndex(grid, col, row)];
  const top = h(x0, y0) * (1 - tx) + h(x0 + 1, y0) * tx;
  const bottom = h(x0, y0 + 1) * (1 - tx) + h(x0 + 1, y0 + 1) * tx;
  return Math.round((top * (1 - ty) + bottom * ty) * 100) / 100;
}

function classify(elevationMeters: number, reliefMeters: number): TerrainKind {
  if (elevationMeters < 0) return "mar";
  if (elevationMeters < 4) return "praia";
  if (elevationMeters >= 180) return "montanha";
  if (elevationMeters >= 65) return "colina";
  if (reliefMeters > 28) return "vale";
  return "planicie";
}

const BASE_BUILD_COST: Record<TerrainKind, number> = {
  mar: 0, praia: 1.35, planicie: 1, vale: 1.15, colina: 1.45, montanha: 2.4,
};

/** Terreno completo num ponto: tipo, solo, vegetação, inundação e custo de obra. */
export function terrainAt(grid: TerrainGrid, x: number, z: number): TerrainSample {
  const elevationMeters = elevationAt(grid, x, z);
  const col = clampCell((x + grid.widthUnits / 2) / grid.cellUnits, grid.cols);
  const row = clampCell((z + grid.depthUnits / 2) / grid.cellUnits, grid.rows);
  const h = (c: number, r: number) => grid.heightsMeters[cellIndex(
    grid, Math.max(0, Math.min(grid.cols - 1, c)), Math.max(0, Math.min(grid.rows - 1, r)),
  )];
  const cellMeters = grid.cellUnits * MACRO_METERS_PER_UNIT;
  const slopeX = (h(col + 1, row) - h(col - 1, row)) / (2 * cellMeters);
  const slopeZ = (h(col, row + 1) - h(col, row - 1)) / (2 * cellMeters);
  const slope = Math.hypot(slopeX, slopeZ);
  const reliefMeters = Math.max(
    h(col + 1, row), h(col - 1, row), h(col, row + 1), h(col, row - 1),
  ) - h(col, row);
  const kind = classify(elevationMeters, reliefMeters);
  const moisture = grid.moisture[cellIndex(grid, col, row)];
  // Hidrologia (v0.31.0): rio/lago só existem na ilha principal — a grade da
  // segunda ilha tem outras dimensões e nunca passa por aqui.
  const isMainIsland = grid.widthUnits === ISLAND_WIDTH_UNITS && grid.depthUnits === ISLAND_DEPTH_UNITS;
  const hydro = isMainIsland ? hydrologyForSeed(grid.seed) : null;
  let waterBody: "nenhuma" | "rio" | "lago" = "nenhuma";
  if (hydro) {
    if (Math.hypot(x - hydro.lakeX, z - hydro.lakeZ) < hydro.lakeRadiusUnits) waterBody = "lago";
    else if (distanceToPolyline(x, z, hydro.river) < RIVER_HALF_WIDTH_UNITS) waterBody = "rio";
  }
  const floodRisk = waterBody === "lago"
    ? 1
    : waterBody === "rio"
      ? 0.9
      : elevationMeters < 0
        ? 1
        : clamp01(1 - elevationMeters / 18) * (1 - Math.min(slope, 1) * 0.5);
  const buildable = elevationMeters >= 3 && slope < 0.6 && kind !== "mar" && waterBody === "nenhuma";
  const buildCostMultiplier = buildable
    ? Math.round((BASE_BUILD_COST[kind] + slope * 1.2 + floodRisk * 0.3) * 100) / 100
    : 0;

  let soil: SoilKind = "comum";
  if (kind === "mar" || kind === "praia") soil = "areia";
  else if (kind === "montanha") soil = "rochoso";
  else if ((kind === "planicie" || kind === "vale") && elevationMeters < 40) soil = "fertil";

  let vegetation: VegetationKind = "grama";
  if (kind === "mar") vegetation = "nenhuma";
  else if (kind === "montanha") vegetation = elevationMeters > 260 ? "esparsa" : "floresta";
  else if (kind === "colina") vegetation = moisture > 0.55 ? "floresta" : "esparsa";
  else if (kind === "vale") vegetation = moisture > 0.5 ? "floresta" : "grama";
  else if (kind === "planicie") vegetation = moisture > 0.62 ? "floresta" : "grama";

  const resourceAffinity: ResourceAffinity[] = [];
  if (kind === "mar") resourceAffinity.push("pesca");
  if (kind === "praia") resourceAffinity.push("pesca", "areia");
  if (waterBody === "lago") resourceAffinity.push("pesca");
  if (soil === "fertil") resourceAffinity.push("fertil");
  if (vegetation === "floresta") resourceAffinity.push("floresta");
  if (kind === "montanha" || kind === "colina") resourceAffinity.push("pedra-minerio");

  return {
    x, z, elevationMeters, kind, soil, vegetation,
    floodRisk: Math.round(floodRisk * 100) / 100,
    waterBody,
    slope: Math.round(slope * 1000) / 1000,
    buildable, buildCostMultiplier, resourceAffinity,
  };
}

export function summarizeTerrain(grid: TerrainGrid): TerrainSummary {
  let sea = 0;
  let buildable = 0;
  let peak = -Infinity;
  let peakIndex = 0;
  for (let index = 0; index < grid.heightsMeters.length; index += 1) {
    const elevation = grid.heightsMeters[index];
    if (elevation < 0) sea += 1;
    if (elevation > peak) { peak = elevation; peakIndex = index; }
  }
  // Construível amostrado por célula com a regra completa de terrainAt.
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const wx = (col + 0.5) * grid.cellUnits - grid.widthUnits / 2;
      const wz = (row + 0.5) * grid.cellUnits - grid.depthUnits / 2;
      if (terrainAt(grid, wx, wz).buildable) buildable += 1;
    }
  }
  const peakCol = peakIndex % grid.cols;
  const peakRow = Math.floor(peakIndex / grid.cols);
  const core = terrainAt(grid, 0, 0);
  const total = grid.cols * grid.rows;
  // Hidrologia e segunda ilha (v0.31.0): derivados da mesma seed, sem ir no save.
  const hydro = hydrologyForSeed(grid.seed);
  const secondaryIsland = secondaryIslandSummaryForSeed(grid.seed);
  return {
    seed: grid.seed,
    macroMetersPerUnit: MACRO_METERS_PER_UNIT,
    islandWidthKm: Math.round((grid.widthUnits * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    islandDepthKm: Math.round((grid.depthUnits * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    cityCoreWidthKm: Math.round((CORE_HALF_WIDTH_UNITS * 2 * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    cityCoreDepthKm: Math.round((CORE_HALF_DEPTH_UNITS * 2 * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    seaPercent: Math.round((sea / total) * 1000) / 10,
    buildablePercent: Math.round((buildable / total) * 1000) / 10,
    maxElevationMeters: Math.round(peak * 10) / 10,
    peakX: Math.round(((peakCol + 0.5) * grid.cellUnits - grid.widthUnits / 2) * 100) / 100,
    peakZ: Math.round(((peakRow + 0.5) * grid.cellUnits - grid.depthUnits / 2) * 100) / 100,
    coreElevationMeters: core.elevationMeters,
    coreKind: core.kind,
    riverKm: hydro.riverLengthKm,
    riverMouthX: hydro.mouthX,
    riverMouthZ: hydro.mouthZ,
    lakeKm2: hydro.lakeKm2,
    lakeX: hydro.lakeX,
    lakeZ: hydro.lakeZ,
    secondaryIsland,
  };
}

const summaryCache = new Map<number, TerrainSummary>();

export function terrainSummaryForSeed(seed: number): TerrainSummary {
  const cached = summaryCache.get(seed);
  if (cached) return { ...cached, secondaryIsland: { ...cached.secondaryIsland } };
  const summary = summarizeTerrain(generateTerrain(seed));
  if (summaryCache.size >= 16) summaryCache.clear();
  summaryCache.set(seed, summary);
  // Cópia defensiva: quem recebe o resumo pode completar/apagar campos (como
  // a migração de save antigo) sem mutilar o cache da seed para todo mundo.
  return { ...summary, secondaryIsland: { ...summary.secondaryIsland } };
}

const TERRAIN_KINDS: TerrainKind[] = ["mar", "praia", "planicie", "vale", "colina", "montanha"];

export function isValidTerrainSummary(value: unknown, seed: number): value is TerrainSummary {
  if (!value || typeof value !== "object") return false;
  const summary = value as Partial<TerrainSummary>;
  const island = summary.secondaryIsland as Partial<SecondaryIslandSummary> | undefined;
  return summary.seed === seed
    && summary.macroMetersPerUnit === MACRO_METERS_PER_UNIT
    && typeof summary.islandWidthKm === "number" && Number.isFinite(summary.islandWidthKm)
    && typeof summary.seaPercent === "number" && Number.isFinite(summary.seaPercent)
    && typeof summary.buildablePercent === "number" && Number.isFinite(summary.buildablePercent)
    && typeof summary.maxElevationMeters === "number" && Number.isFinite(summary.maxElevationMeters)
    && typeof summary.coreElevationMeters === "number" && Number.isFinite(summary.coreElevationMeters)
    && TERRAIN_KINDS.includes(summary.coreKind as TerrainKind)
    // v0.31.0: rio/lago/segunda ilha — resumo antigo sem eles é regenerado da seed.
    && typeof summary.riverKm === "number" && Number.isFinite(summary.riverKm) && summary.riverKm > 0
    && typeof summary.riverMouthX === "number" && Number.isFinite(summary.riverMouthX)
    && typeof summary.riverMouthZ === "number" && Number.isFinite(summary.riverMouthZ)
    && typeof summary.lakeKm2 === "number" && Number.isFinite(summary.lakeKm2) && summary.lakeKm2 > 0
    && typeof summary.lakeX === "number" && Number.isFinite(summary.lakeX)
    && typeof summary.lakeZ === "number" && Number.isFinite(summary.lakeZ)
    && !!island && typeof island.name === "string" && island.name.length > 0
    && typeof island.centerX === "number" && Number.isFinite(island.centerX)
    && typeof island.centerZ === "number" && Number.isFinite(island.centerZ)
    && typeof island.widthKm === "number" && Number.isFinite(island.widthKm) && island.widthKm > 0
    && typeof island.depthKm === "number" && Number.isFinite(island.depthKm) && island.depthKm > 0
    && typeof island.peakMeters === "number" && Number.isFinite(island.peakMeters) && island.peakMeters > 0
    && typeof island.buildablePercent === "number" && Number.isFinite(island.buildablePercent)
    && typeof island.gapKm === "number" && Number.isFinite(island.gapKm) && island.gapKm > 0;
}

// --- Hidrologia e arquipélago (Fase 0.5, RF-23; v0.31.0) ---
// O rio nasce no pico da ilha e desce pela maior inclinação até o mar; o lago
// é uma depressão úmida fora do núcleo da cidade. A segunda ilha tem grade
// própria (não entra na grade principal) para o formato da ilha principal não
// mudar. Tudo é derivado da seed: nada disso vai no save, só o resumo.

export const RIVER_HALF_WIDTH_UNITS = 2.2;
export const LAKE_RADIUS_CELLS = 3;
export const SECONDARY_ISLAND_NAME = "Ilha da Gaivota";
export const SECONDARY_ISLAND_CENTER_X = 300;
export const SECONDARY_ISLAND_CENTER_Z = 40;
export const SECONDARY_ISLAND_WIDTH_UNITS = 120;
export const SECONDARY_ISLAND_DEPTH_UNITS = 90;

export interface RiverPoint {
  x: number;
  z: number;
}

export interface Hydrology {
  seed: number;
  /** Nascente (pico) até a foz (mar), em coordenadas do mundo. */
  river: RiverPoint[];
  riverLengthKm: number;
  mouthX: number;
  mouthZ: number;
  lakeX: number;
  lakeZ: number;
  lakeRadiusUnits: number;
  lakeKm2: number;
}

/** Distância de um ponto à polilinha do rio, em unidades internas. */
export function distanceToPolyline(x: number, z: number, points: RiverPoint[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  return best;
}

const hydrologyCache = new Map<number, Hydrology>();

/** Altura suavizada (média 3×3) cacheada por grade: o rio desce por ela para
 *  não travar em poço de ruído; exportada para os testes conferirem a descida. */
const smoothedHeightsCache = new WeakMap<TerrainGrid, number[]>();

export function smoothedHeights(grid: TerrainGrid): number[] {
  const cached = smoothedHeightsCache.get(grid);
  if (cached) return cached;
  const cols = grid.cols;
  const rows = grid.rows;
  const smooth: number[] = new Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let sum = 0;
      let count = 0;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const c = col + dc;
          const r = row + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          sum += grid.heightsMeters[r * cols + c];
          count += 1;
        }
      }
      smooth[row * cols + col] = sum / count;
    }
  }
  smoothedHeightsCache.set(grid, smooth);
  return smooth;
}

/** Elevação suavizada bilinear no ponto (metros); fora da ilha, mar aberto. */
export function smoothedElevationAt(grid: TerrainGrid, x: number, z: number): number {
  const smooth = smoothedHeights(grid);
  const gx = (x + grid.widthUnits / 2) / grid.cellUnits - 0.5;
  const gy = (z + grid.depthUnits / 2) / grid.cellUnits - 0.5;
  if (gx < -0.5 || gy < -0.5 || gx > grid.cols - 0.5 || gy > grid.rows - 0.5) return -48;
  const x0 = Math.max(0, Math.min(grid.cols - 2, Math.floor(gx)));
  const y0 = Math.max(0, Math.min(grid.rows - 2, Math.floor(gy)));
  const tx = clamp01(gx - x0);
  const ty = clamp01(gy - y0);
  const h = (col: number, row: number) => smooth[row * grid.cols + col];
  const top = h(x0, y0) * (1 - tx) + h(x0 + 1, y0) * tx;
  const bottom = h(x0, y0 + 1) * (1 - tx) + h(x0 + 1, y0 + 1) * tx;
  return Math.round((top * (1 - ty) + bottom * ty) * 100) / 100;
}

export function hydrologyForSeed(seed: number): Hydrology {
  const cached = hydrologyCache.get(seed);
  if (cached) return cached;
  const hydro = computeHydrology(seed);
  if (hydrologyCache.size >= 16) hydrologyCache.clear();
  hydrologyCache.set(seed, hydro);
  return hydro;
}

function computeHydrology(seed: number): Hydrology {
  const grid = generateTerrain(seed);
  const cols = grid.cols;
  const rows = grid.rows;
  const at = (col: number, row: number) => grid.heightsMeters[row * cols + col];
  const worldX = (col: number) => (col + 0.5) * grid.cellUnits - grid.widthUnits / 2;
  const worldZ = (row: number) => (row + 0.5) * grid.cellUnits - grid.depthUnits / 2;
  // Altura suavizada (média 3×3) para a descida não travar em poço de ruído.
  const smooth = smoothedHeights(grid);
  // Distância ao mar em células (BFS multi-origem): a nascente é a célula
  // mais alta fora do núcleo e longe o bastante da costa para o rio ter
  // comprimento — sem isso, uma seed com o pico na praia dá um córrego de 2 pontos.
  const distToSea = new Int32Array(cols * rows).fill(-1);
  {
    const queue: number[] = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (at(col, row) < 0) { distToSea[row * cols + col] = 0; queue.push(row * cols + col); }
      }
    }
    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head];
      const c = index % cols;
      const r = Math.floor(index / cols);
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dc === 0 && dr === 0) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const nIndex = nr * cols + nc;
          if (distToSea[nIndex] < 0) { distToSea[nIndex] = distToSea[index] + 1; queue.push(nIndex); }
        }
      }
    }
  }
  // Nascente: célula mais alta fora do núcleo achatado da cidade.
  let startCol = 0;
  let startRow = 0;
  let startHeight = -Infinity;
  for (const minDist of [12, 8, 4, 0]) {
    startHeight = -Infinity;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const wx = worldX(col);
        const wz = worldZ(row);
        if (Math.abs(wx) <= 38 && Math.abs(wz) <= 28) continue; // núcleo/cidade
        if (distToSea[row * cols + col] < minDist) continue;
        if (at(col, row) > startHeight) { startHeight = at(col, row); startCol = col; startRow = row; }
      }
    }
    if (startHeight > -Infinity) break;
  }
  // Rio pelo caminho de menor subida: Dijkstra onde cada passo custa o quanto
  // ele sobe (mais um tiquinho por passo, para preferir o caminho curto entre
  // rotas de mesma subida) — o rio desce o mais direto possível até o mar,
  // contorna bacias em vez de entrar nelas e só sobe o necessário para cruzar
  // a sela mais baixa. O núcleo da cidade é intransponível (o rio o contorna).
  const blocked = (c: number, r: number) => Math.abs(worldX(c)) <= 38 && Math.abs(worldZ(r)) <= 28;
  const river: RiverPoint[] = [];
  {
    const total = cols * rows;
    const best = new Float64Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const startIndex = startRow * cols + startCol;
    best[startIndex] = 0;
    // Fila de prioridade mínima (heap binário) de [custo, índice].
    const heap: [number, number][] = [[best[startIndex], startIndex]];
    const heapPush = (item: [number, number]) => {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const heapPop = (): [number, number] | undefined => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0 && last !== undefined) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const left = i * 2 + 1;
          const right = left + 1;
          let smallest = i;
          if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left;
          if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right;
          if (smallest === i) break;
          [heap[i], heap[smallest]] = [heap[smallest], heap[i]];
          i = smallest;
        }
      }
      return top;
    };
    let goalIndex = -1;
    while (heap.length > 0) {
      const popped = heapPop();
      if (!popped) break;
      const [cost, index] = popped;
      if (cost > best[index]) continue; // entrada obsoleta
      const c = index % cols;
      const r = Math.floor(index / cols);
      if (at(c, r) < 0) { goalIndex = index; break; } // chegou ao mar: foz
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dc === 0 && dr === 0) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          if (blocked(nc, nr)) continue;
          const nIndex = nr * cols + nc;
          const nCost = cost + Math.max(0, smooth[nIndex] - smooth[index]) + 0.1;
          if (nCost < best[nIndex]) {
            best[nIndex] = nCost;
            parent[nIndex] = index;
            heapPush([nCost, nIndex]);
          }
        }
      }
    }
    // Reconstrói da foz à nascente; sem mar alcançável (não deve acontecer),
    // o rio fica só na nascente e os testes apontam.
    const path: number[] = [];
    for (let index = goalIndex; index >= 0; index = parent[index]) {
      path.push(index);
      if (index === startIndex) break;
    }
    path.reverse();
    for (const index of path) {
      const c = index % cols;
      const r = Math.floor(index / cols);
      river.push({ x: Math.round(worldX(c) * 100) / 100, z: Math.round(worldZ(r) * 100) / 100 });
    }
  }
  const mouth = river[river.length - 1];
  // A nascente fica um passo abaixo do pico: o cume continua montanha seca
  // (com custo de obra de montanha) e o rio começa como córrego logo abaixo.
  const riverFromSpring = river.slice(1);
  let riverLengthUnits = 0;
  for (let i = 0; i + 1 < riverFromSpring.length; i += 1) {
    riverLengthUnits += Math.hypot(riverFromSpring[i + 1].x - riverFromSpring[i].x, riverFromSpring[i + 1].z - riverFromSpring[i].z);
  }
  // Lago: célula úmida de altitude baixa fora do núcleo e longe do rio.
  const farFromRiver = (wx: number, wz: number) => distanceToPolyline(wx, wz, riverFromSpring) >= LAKE_RADIUS_CELLS * 2 * grid.cellUnits;
  let lakeCol = -1;
  let lakeRow = -1;
  for (const [minMoisture, minElevation, maxElevation] of [[0.55, 6, 30], [0.45, 4, 40], [0, 4, 40]] as const) {
    let bestMoisture = -1;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const wx = worldX(c);
        const wz = worldZ(r);
        if (Math.abs(wx) <= 40 && Math.abs(wz) <= 30) continue;
        const elevation = at(c, r);
        if (elevation < minElevation || elevation > maxElevation) continue;
        const moisture = grid.moisture[r * cols + c];
        if (moisture < minMoisture) continue;
        if (!farFromRiver(wx, wz)) continue;
        if (moisture > bestMoisture) { bestMoisture = moisture; lakeCol = c; lakeRow = r; }
      }
    }
    if (lakeCol >= 0) break;
  }
  // Último recurso (não deve acontecer nas seeds testadas): lago no ponto
  // úmido mais baixo fora do núcleo, mesmo perto do rio.
  if (lakeCol < 0) {
    let bestMoisture = -1;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const wx = worldX(c);
        const wz = worldZ(r);
        if (Math.abs(wx) <= 40 && Math.abs(wz) <= 30) continue;
        if (at(c, r) < 4 || at(c, r) > 40) continue;
        const moisture = grid.moisture[r * cols + c];
        if (moisture > bestMoisture) { bestMoisture = moisture; lakeCol = c; lakeRow = r; }
      }
    }
  }
  const lakeRadiusUnits = LAKE_RADIUS_CELLS * grid.cellUnits;
  const lakeKm2 = Math.round(Math.PI * ((lakeRadiusUnits * MACRO_METERS_PER_UNIT) / 1000) ** 2 * 10) / 10;
  return {
    seed,
    river: riverFromSpring,
    riverLengthKm: Math.round((riverLengthUnits * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    mouthX: mouth.x,
    mouthZ: mouth.z,
    lakeX: lakeCol >= 0 ? Math.round(worldX(lakeCol) * 100) / 100 : 0,
    lakeZ: lakeRow >= 0 ? Math.round(worldZ(lakeRow) * 100) / 100 : 0,
    lakeRadiusUnits,
    lakeKm2,
  };
}

const secondaryIslandCache = new Map<number, TerrainGrid>();

/** Grade própria da segunda ilha (12×9 km), centrada a 6 km de mar da principal. */
export function secondaryIslandGridForSeed(seed: number): TerrainGrid {
  const cached = secondaryIslandCache.get(seed);
  if (cached) return cached;
  const islandSeed = (seed ^ 0x5eed1) >>> 0;
  const cols = Math.round(SECONDARY_ISLAND_WIDTH_UNITS / TERRAIN_CELL_UNITS);
  const rows = Math.round(SECONDARY_ISLAND_DEPTH_UNITS / TERRAIN_CELL_UNITS);
  const heightsMeters: number[] = new Array(cols * rows);
  const moisture: number[] = new Array(cols * rows);
  const reliefField = makeNoiseField(islandSeed);
  const moistureField = makeNoiseField((islandSeed ^ 0x77c3) >>> 0);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const u = (col + 0.5) / cols;
      const v = (row + 0.5) / rows;
      const nx = u * 2 - 1;
      const nz = v * 2 - 1;
      const distance = Math.hypot(nx * 0.95, nz);
      const falloffT = clamp01((1 - distance) / 0.4);
      const falloff = falloffT * falloffT * (3 - 2 * falloffT);
      const elevation = -30 + falloff * 120 + (reliefField(u, v) - 0.5) * 2 * (25 + falloff * 90);
      const index = row * cols + col;
      heightsMeters[index] = Math.round(elevation * 100) / 100;
      moisture[index] = Math.round(moistureField(u + 0.19, v + 0.53) * 1000) / 1000;
    }
  }
  const grid: TerrainGrid = {
    seed: islandSeed,
    cols, rows, cellUnits: TERRAIN_CELL_UNITS,
    widthUnits: SECONDARY_ISLAND_WIDTH_UNITS, depthUnits: SECONDARY_ISLAND_DEPTH_UNITS,
    heightsMeters, moisture,
  };
  if (secondaryIslandCache.size >= 16) secondaryIslandCache.clear();
  secondaryIslandCache.set(seed, grid);
  return grid;
}

const secondarySummaryCache = new Map<number, SecondaryIslandSummary>();

export function secondaryIslandSummaryForSeed(seed: number): SecondaryIslandSummary {
  const cached = secondarySummaryCache.get(seed);
  if (cached) return cached;
  const grid = secondaryIslandGridForSeed(seed);
  let peak = -Infinity;
  let buildable = 0;
  for (let index = 0; index < grid.heightsMeters.length; index += 1) {
    if (grid.heightsMeters[index] > peak) peak = grid.heightsMeters[index];
  }
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const lx = (col + 0.5) * grid.cellUnits - grid.widthUnits / 2;
      const lz = (row + 0.5) * grid.cellUnits - grid.depthUnits / 2;
      if (terrainAt(grid, lx, lz).buildable) buildable += 1;
    }
  }
  const total = grid.cols * grid.rows;
  const gapKm = Math.round(
    ((SECONDARY_ISLAND_CENTER_X - SECONDARY_ISLAND_WIDTH_UNITS / 2) - ISLAND_WIDTH_UNITS / 2)
    * MACRO_METERS_PER_UNIT / 1000 * 10,
  ) / 10;
  const summary: SecondaryIslandSummary = {
    name: SECONDARY_ISLAND_NAME,
    centerX: SECONDARY_ISLAND_CENTER_X,
    centerZ: SECONDARY_ISLAND_CENTER_Z,
    widthKm: Math.round((SECONDARY_ISLAND_WIDTH_UNITS * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    depthKm: Math.round((SECONDARY_ISLAND_DEPTH_UNITS * MACRO_METERS_PER_UNIT / 1000) * 10) / 10,
    peakMeters: Math.round(peak * 10) / 10,
    buildablePercent: Math.round((buildable / total) * 1000) / 10,
    gapKm,
  };
  if (secondarySummaryCache.size >= 16) secondarySummaryCache.clear();
  secondarySummaryCache.set(seed, summary);
  return summary;
}

/** Distância em metros entre dois pontos da cidade (escala única: 1u = 1 m). */
export function distanceMeters(a: Position, b: Position): number {
  return Math.round(Math.hypot(b.x - a.x, b.z - a.z) * METERS_PER_UNIT);
}

/** "350 m" na rua, "1,8 km" na ilha — formato pt-BR para o HUD. */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

/** Tempo de viagem em minutos simulados pela velocidade de referência do meio. */
export function travelTimeMinutes(meters: number, mode: TransportMode): number {
  return Math.round(((meters / 1000) / TRANSPORT_SPEEDS_KMH[mode]) * 60 * 10) / 10;
}

export function walkingMinutesBetween(a: Position, b: Position): number {
  return travelTimeMinutes(distanceMeters(a, b), "pe");
}

// --- Zoom contínuo com níveis de leitura (Fase I do PLANO-HUD §5, v1.7.0) ---
// O zoom é contínuo e muda só a leitura do observador, nunca a simulação.
// Os níveis são faixas de meia-altura visível (viewSize, em metros) que
// mudam o que é desenhado, com fade cruzado entre representações (o fade
// mora no cliente, em client/src/camera.ts). Os níveis antigos
// arquipélago/ilha/prédio saíram: o afastamento máximo agora enquadra a
// cidade crescida + margem (limite dinâmico calculado no cliente a partir
// dos limites urbanos reais), e o mínimo de ~3,5 m mostra a roupa.

export type ZoomLevelId = "cidade" | "bairro" | "rua" | "pessoa";

export interface ZoomLevel {
  id: ZoomLevelId;
  label: string;
  /** Metade da altura visível em metros (viewSize da câmera ortográfica). */
  minViewSize: number;
  maxViewSize: number;
  /** Longe: pessoas viram pontos coloridos por estado, sem corpo/nome. */
  aggregate: boolean;
}

/** Mínimo do zoom: ~3,5 m de meia-altura — perto o bastante para ver a roupa. */
export const MIN_VIEW_SIZE = 3.5;
/** Teto absoluto de segurança; o máximo útil é dinâmico (cidade + margem,
 *  e em tela retrato enquadrar a largura pede viewSize maior que 140). */
export const MAX_VIEW_SIZE = 340;

/** Níveis de leitura do PLANO-HUD §5: cidade 60–140 m, bairro 25–60,
 *  rua 10–25, pessoa 4–10 (o mínimo de 3,5 fica dentro de "pessoa"). */
export const ZOOM_LEVELS: ZoomLevel[] = [
  { id: "cidade", label: "cidade", minViewSize: 60, maxViewSize: MAX_VIEW_SIZE, aggregate: true },
  { id: "bairro", label: "bairro", minViewSize: 25, maxViewSize: 60, aggregate: false },
  { id: "rua", label: "rua", minViewSize: 10, maxViewSize: 25, aggregate: false },
  { id: "pessoa", label: "pessoa", minViewSize: MIN_VIEW_SIZE, maxViewSize: 10, aggregate: false },
];

/** Limita o viewSize entre o mínimo de leitura e um máximo (dinâmico no
 *  cliente: o que enquadra a cidade crescida + margem na tela atual). */
export function clampViewSize(viewSize: number, maxViewSize: number = MAX_VIEW_SIZE): number {
  if (!Number.isFinite(viewSize)) return MIN_VIEW_SIZE;
  const max = Number.isFinite(maxViewSize)
    ? Math.max(MIN_VIEW_SIZE, Math.min(MAX_VIEW_SIZE, maxViewSize))
    : MAX_VIEW_SIZE;
  return Math.max(MIN_VIEW_SIZE, Math.min(max, viewSize));
}

export function zoomLevelForViewSize(viewSize: number): ZoomLevel {
  const size = clampViewSize(viewSize);
  // Fronteiras: cada nível inclui o seu piso e exclui o teto, EXCETO o
  // nível mais afastado ("cidade"), que inclui o teto absoluto — sem
  // isso, viewSize exatamente no MAX_VIEW_SIZE (340, o que "ver cidade"
  // pede no celular retrato) caía no fallback e o HUD dizia "pessoa".
  // O fallback é "cidade" (o nível do teto), nunca "pessoa".
  return ZOOM_LEVELS.find((level, index) => size >= level.minViewSize
    && (index === 0 ? size <= level.maxViewSize : size < level.maxViewSize))
    ?? ZOOM_LEVELS[0];
}

/** Largura visível em metros para um viewSize e proporção da tela (HUD/escala). */
export function viewWidthMeters(viewSize: number, aspect: number): number {
  return Math.round(clampViewSize(viewSize) * 2 * Math.max(0.1, aspect) * METERS_PER_UNIT);
}
