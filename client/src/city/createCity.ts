import * as THREE from "three";
import {
  buildingDetailForId, buildingIdentityFor, busStopPositions, crosswalkPositions, factoryDetailForId, factoryGatehouseForId, factoryGatehousePosition, houseDetailForId,
  isInsideFootprint, TREE_CANOPY_COLORS, type TreeSpecies,
  houseKitDetailForId, houseWearForCondition, hydrantPositions, playgroundRect, plazaBenchPositions, plazaTreePositions, sportsCourtRect, streetLampPositions, streetSignPositions,
  trashBinPositions, treeSpeciesForSpot, vegetationScatterForSeed,
} from "../../../shared/cityDetail";
import { createCrosswalk, createFence, createHydrant, createPorch, createRoof, createSpeciesTree, createYard } from "./houseKit";
import {
  buildingSizeForLot, cityLayout, allDoors, allHouseLots, emptyLots, houseLotById, lotById, plazaPaths, queueSlotsFor, resourceSites, streets,
  HOUSE_FOOTPRINT, type FactoryLayout,
} from "../../../shared/layout";
import type { Facing, WorldState } from "../../../shared/types";
import {
  generateTerrain, hydrologyForSeed, MACRO_METERS_PER_UNIT, secondaryIslandGridForSeed, secondaryIslandSummaryForSeed,
  terrainAt, type TerrainGrid,
} from "../../../shared/terrain";
import type { ProceduralWorld, ResourceKind } from "../../../shared/procedural";
import { ALERT_COLORS, HOUSING_DEMAND_MARKER_COLOR, LAND_PRICE_COLORS, LAND_USE_COLORS, SHORTAGE_MARKER_COLOR, WORK_COLORS, housingDemandMarkersFor, landPriceTiles, landUseZones, shortageMarkersFor, transportLayer, workForHouse, worstAlertForHouse } from "../../../shared/mapLayers";
import type { HouseRecord } from "../../../shared/housing";
import type { ViewOptions } from "../../../shared/viewOptions";
import {
  cloudShadowOpacityFor, puddleOpacityFor, windAmplitudeFor, type DayWeather,
} from "../../../shared/weather";
import { detailVisibleForQuality, vegetationDensityForQuality, type GraphicsQuality, type ThemePalette } from "../../../shared/viewOptions";
import { createLabel, resetLabelRegistry, signTextureForText } from "../ui/label";
import {
  SETTLEMENT_HOUSE_SPOTS, SETTLEMENT_LAMP_SPOTS, SETTLEMENT_MARKET_SPOT, SETTLEMENT_PRODUCTION_SPOT, SETTLEMENT_SCHOOL_SPOT,
  SETTLEMENT_TOWNHALL_SPOT, SETTLEMENT_WORK_SPOTS, settlementFestivalActiveToday, settlementRoadStateFor, settlementSchoolQualityFor,
  type SecondCitySpecialization, type SettlementWorkId,
} from "../../../shared/secondCity";

/**
 * Cache de materiais por cor da paleta (Fase L do PLANO-HUD §7.2.4,
 * v2.0.0): antes cada chamada criava um MeshStandardMaterial novo —
 * milhares de programas/uniformes iguais. Quem recolore em tempo de
 * execução (parede/telhado da casa pelo desgaste, marcador de obra/
 * alerta) clona o material na criação; o fade do detalhe só mexe em
 * materiais de objetos da camada detalhe, clonados na fusão estática
 * (`mergeStaticCity`) para não apagar o resto da cidade junto.
 */
const materialCache = new Map<number, THREE.MeshStandardMaterial>();
const material = (color: number) => {
  let cached = materialCache.get(color);
  if (!cached) {
    cached = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    materialCache.set(color, cached);
  }
  return cached;
};

/**
 * Lote de geometria estática (Fase K): peças repetidas/decorativas da
 * mesma cor viram UMA malha fundida — faixas da rua, meio-fio, juntas
 * da calçada, toldos listrados e detalhes de fachada entram sem
 * explodir draw calls (instanciamento geral continua sendo a Fase L;
 * aqui é só não piorar o orçamento ao desenhar melhor).
 */
function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertexCount = 0;
  const parts = geometries.map((geometry) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    vertexCount += flat.getAttribute("position").count;
    return flat;
  });
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  let offset = 0;
  for (const part of parts) {
    const count = part.getAttribute("position").count;
    position.set(part.getAttribute("position").array as Float32Array, offset * 3);
    normal.set(part.getAttribute("normal").array as Float32Array, offset * 3);
    const partUv = part.getAttribute("uv");
    if (partUv) uv.set(partUv.array as Float32Array, offset * 2);
    offset += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return merged;
}

class GeoBatch {
  private byColor = new Map<number, THREE.BufferGeometry[]>();

  add(
    geometry: THREE.BufferGeometry, color: number,
    x = 0, y = 0, z = 0,
    rotation: { x?: number; y?: number; z?: number } = {},
    scale: { x?: number; y?: number; z?: number } = {},
  ) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation.x ?? 0, rotation.y ?? 0, rotation.z ?? 0)),
      new THREE.Vector3(scale.x ?? 1, scale.y ?? 1, scale.z ?? 1),
    );
    geometry.applyMatrix4(matrix);
    const list = this.byColor.get(color) ?? [];
    list.push(geometry);
    this.byColor.set(color, list);
    return this;
  }

  box(
    width: number, height: number, depth: number, color: number,
    x = 0, y = height / 2, z = 0,
    rotation: { x?: number; y?: number; z?: number } = {},
  ) {
    return this.add(new THREE.BoxGeometry(width, height, depth), color, x, y, z, rotation);
  }

  cylinder(
    radiusTop: number, radiusBottom: number, height: number, color: number,
    x = 0, y = height / 2, z = 0,
    rotation: { x?: number; y?: number; z?: number } = {},
    segments = 12,
  ) {
    return this.add(
      new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
      color, x, y, z, rotation);
  }

  sphere(
    radius: number, color: number, x = 0, y = radius, z = 0,
    scale: { x?: number; y?: number; z?: number } = {},
  ) {
    return this.add(new THREE.SphereGeometry(radius, 10, 7), color, x, y, z, {}, scale);
  }

  build(options: { castShadow?: boolean; receiveShadow?: boolean; layer?: string } = {}): THREE.Group {
    const group = new THREE.Group();
    if (options.layer) group.userData.viewLayer = options.layer;
    for (const [color, geometries] of this.byColor) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material(color));
      mesh.castShadow = options.castShadow ?? true;
      mesh.receiveShadow = options.receiveShadow ?? true;
      group.add(mesh);
    }
    return group;
  }
}

/** Materiais que acendem à noite (janelas acesas e postes). Compartilhados:
 *  `applyDayNight` liga/desliga os dois de uma vez, sem varrer a cena. O
 *  segundo parâmetro (v0.61.0) é o brilho dos lampiões pelo clima — com
 *  chuva ou neblina, os lampiões e postes acendem mais fracos. */
const litWindowMaterial = new THREE.MeshStandardMaterial({
  color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 0, roughness: 0.6,
});
const lampLightMaterial = new THREE.MeshStandardMaterial({
  color: 0xfff3c4, emissive: 0xffe9a8, emissiveIntensity: 0, roughness: 0.5,
});
export function applyDayNight(night: boolean, lampGlowFactor = 1) {
  const glow = typeof lampGlowFactor === "number" && Number.isFinite(lampGlowFactor)
    ? Math.min(1, Math.max(0, lampGlowFactor)) : 1;
  // Brilho contido (Fase K, §6.1): janela e poste acendem sem estourar
  // nem competir com o HUD cinza nos três temas de luz.
  litWindowMaterial.emissiveIntensity = night ? 1.05 : 0;
  lampLightMaterial.emissiveIntensity = night ? 1.25 * glow : 0;
  lampGlowMaterial.opacity = night ? 0.5 * glow : 0;
}

/** Halo dos postes à noite: um Points aditivo só (1 draw call) com
 *  textura radial suave, nas posições reais dos postes. */
const lampGlowMaterial = new THREE.PointsMaterial({
  color: 0xffdf9e, size: 4.6, sizeAttenuation: true, transparent: true,
  opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
});

function radialGlowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,240,200,0.9)");
  gradient.addColorStop(0.35, "rgba(255,220,150,0.35)");
  gradient.addColorStop(1, "rgba(255,220,150,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Luzes da cena para o tema (RF-32, v0.48.0): o sol e o hemisfério são
 *  criados em `createCity` e guardados aqui para `applyTheme` ajustar cor e
 *  intensidade sem recriar a cena (a cena é recriada ao trocar de seed, e as
 *  referências são atualizadas junto). */
let themeSun: THREE.DirectionalLight | undefined;
let themeHemi: THREE.HemisphereLight | undefined;

/** Direção do sol por tema de luz (Fase K): dia alto, dourado baixo
 *  (sombra longa), noite lua alta e fria. */
const SUN_DIRECTIONS: Record<string, THREE.Vector3> = {
  dia: new THREE.Vector3(0.45, 1, 0.32).normalize(),
  dourado: new THREE.Vector3(-0.85, 0.42, 0.35).normalize(),
  noite: new THREE.Vector3(-0.35, 1, -0.45).normalize(),
};
let sunDirection = SUN_DIRECTIONS.dia;

export function applySunTheme(theme: "dia" | "dourado" | "noite") {
  sunDirection = SUN_DIRECTIONS[theme] ?? SUN_DIRECTIONS.dia;
}

/**
 * Mapa de sombra ajustado à vista (Fase K, §6.1): o frustum ortográfico
 * segue o alvo da câmera e encolhe com o zoom — sombra suave e nítida
 * na rua, sem desperdiçar o mapa inteiro na cidade toda quando se está
 * olhando uma pessoa. Chamado pelo cliente a cada mudança de vista.
 */
export function updateSunShadow(
  target: { x: number; z: number }, viewSize: number, aspect: number,
) {
  if (!themeSun) return;
  const radius = Math.max(16, Math.min(175, viewSize * Math.max(1.15, aspect) * 1.12));
  const distance = radius * 2.4 + 60;
  themeSun.position.set(
    target.x + sunDirection.x * distance,
    sunDirection.y * distance,
    target.z + sunDirection.z * distance,
  );
  themeSun.target.position.set(target.x, 0, target.z);
  themeSun.target.updateMatrixWorld();
  const shadowCamera = themeSun.shadow.camera;
  shadowCamera.left = -radius;
  shadowCamera.right = radius;
  shadowCamera.top = radius;
  shadowCamera.bottom = -radius;
  shadowCamera.near = 1;
  shadowCamera.far = distance * 2.2;
  shadowCamera.updateProjectionMatrix();
  themeSun.shadow.bias = -0.0004;
  themeSun.shadow.normalBias = Math.max(0.08, Math.min(0.9, radius / 160));
}

/** Aplica a paleta de um tema resolvido à cena: céu/neblina, cor e
 *  intensidade do sol/lua e do hemisfério. Sem cena ou sem luzes, não faz
 *  nada (o tema é reaplicado no próximo `syncWorld`). */
export function applyTheme(scene: THREE.Scene, palette: ThemePalette) {
  if (scene.background instanceof THREE.Color) scene.background.setHex(palette.sky);
  if (scene.fog instanceof THREE.Fog) scene.fog.color.setHex(palette.sky);
  if (themeSun) {
    themeSun.color.setHex(palette.sunColor);
    themeSun.intensity = palette.sunIntensity;
  }
  if (themeHemi) {
    themeHemi.color.setHex(palette.hemiSky);
    themeHemi.groundColor.setHex(palette.hemiGround);
    themeHemi.intensity = palette.hemiIntensity;
  }
}

/** Parede+telhado de cada casa numa malha só com cor por vértice
 *  (Fase L, v2.0.0): o desgaste (Fase K) recolore os vértices da
 *  parede e do telhado sem reconstruir a cena — antes eram 2–3
 *  malhas e materiais próprios por casa. */
interface HouseWearMesh {
  mesh: THREE.Mesh;
  wall: { start: number; count: number; baseColor: THREE.Color };
  roof: Array<{ start: number; count: number; baseColor: THREE.Color }>;
  lastCondition: number;
}
const houseWearMeshes = new Map<string, HouseWearMesh>();
const wornWallColor = new THREE.Color(0x8a7f6d);
const houseStainMaterials = new Map<string, THREE.MeshStandardMaterial>();
const wornRoofColor = new THREE.Color(0x6e6259);

/** Dessatura a parede de cada casa conforme a condição (v15): casa nova
 *  mantém a cor; casa degradada lê "precisando de reforma" à distância. */
/** Placas de posse das casas (v0.23.0): material da plaquinha/caixa de
 *  correio de cada casa; verde = casa própria, cinza = alugada. */
const housePlaqueMaterials = new Map<string, THREE.MeshStandardMaterial>();

/** Andaimes de reforma por casa (v0.34.0): grupo laranja na frente da casa,
 *  ligado/desligado por `applyHouseConditions` conforme a reforma anda. */
const houseScaffoldGroups = new Map<string, THREE.Group>();

/** Marcadores de obras e alertas por lote (RF-32, v0.42.0): um cone para obra
 *  e um octaedro para alerta flutuando acima do telhado; `applyHouseAlerts`
 *  liga/desliga e colore conforme o registro da casa no save. */
const houseWorkMarkers = new Map<string, { group: THREE.Group; mesh: THREE.Mesh }>();
const houseAlertMarkers = new Map<string, { group: THREE.Group; mesh: THREE.Mesh }>();

/** Altura do marcador acima do lote: flutua um pouco acima do telhado
 *  (casa de 3,2 m + telhado de ~1 m). */
function markerHeightForLot(): number {
  return 4.6;
}

function createHouseMarker(
  lot: { id: string; x: number; z: number },
  layer: "obras" | "alertas",
): { group: THREE.Group; mesh: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(lot.x, markerHeightForLot(), lot.z);
  group.visible = false;
  group.userData.viewLayer = layer;
  // Material próprio (não o do cache): applyHouseAlerts recolore o marcador.
  const mesh = layer === "obras"
    ? new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: 0x42a5f5, roughness: 0.85 }))
    : new THREE.Mesh(new THREE.OctahedronGeometry(0.32),
      new THREE.MeshStandardMaterial({ color: 0xef5350, roughness: 0.85 }));
  // Cone de obra com a ponta para baixo, como um alfinete sobre o canteiro.
  if (layer === "obras") mesh.rotation.x = Math.PI;
  mesh.castShadow = true;
  group.add(mesh);
  return { group, mesh };
}

/** Obras e alertas (RF-32, v0.42.0): um marcador por casa — no máximo um de
 *  obra e um de alerta — com a cor do tipo (azul obra, âmbar reforma,
 *  laranja reforma pedida, vermelho atraso). Sem registro no save, o lote
 *  fica sem marcador; a visibilidade também respeita a camada ligada. */
export function applyHouseAlerts(
  houses: ReadonlyArray<Pick<HouseRecord,
    | "id" | "condition" | "rentArrears" | "condoArrears" | "financingArrears"
    | "constructionStartedDay" | "constructionProgress"
    | "renovationStartedDay" | "renovationProgress">>,
  options: ViewOptions,
) {
  const byId = new Map(houses.map((house) => [house.id, house]));
  for (const [id, marker] of houseWorkMarkers) {
    const house = byId.get(id);
    const work = house ? workForHouse(house) : null;
    marker.group.visible = options.showWorks && work !== null;
    if (work) (marker.mesh.material as THREE.MeshStandardMaterial).color.setHex(WORK_COLORS[work]);
  }
  for (const [id, marker] of houseAlertMarkers) {
    const house = byId.get(id);
    const alert = house ? worstAlertForHouse(house) : null;
    marker.group.visible = options.showAlerts && alert !== null;
    if (alert) (marker.mesh.material as THREE.MeshStandardMaterial).color.setHex(ALERT_COLORS[alert]);
  }
}

/** Marcadores de escassez e demanda de moradia (Fase F, plano §9.3): um
 *  octaedro vermelho sobre a fábrica parada por falta de material e um
 *  cone roxo sobre a casa da família que aguarda casa nova. Os marcadores
 *  nascem e morrem com o estado do mundo (a escassez fecha, a demanda é
 *  atendida) — as funções abaixo são chamadas a cada `syncWorld`, como
 *  `applyHouseAlerts`, e a visibilidade também respeita a camada ligada. */
const shortageMarkers = new Map<string, THREE.Group>();
const housingDemandMarkers = new Map<string, THREE.Group>();

function createLayerMarker(
  x: number,
  z: number,
  layer: "escassez" | "demanda-moradia",
  color: number,
  cone: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, markerHeightForLot(), z);
  group.visible = false;
  group.userData.viewLayer = layer;
  const mesh = cone
    ? new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8), material(color))
    : new THREE.Mesh(new THREE.OctahedronGeometry(0.32), material(color));
  if (cone) mesh.rotation.x = Math.PI;
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}

/** Escassez (Fase F): um marcador por escassez ativa, na fábrica parada.
 *  A escassez fechada some do mapa no `syncWorld` seguinte. */
export function applyShortageMarkers(scene: THREE.Scene, world: WorldState, options: ViewOptions) {
  const markers = shortageMarkersFor(world.economy?.shortages ?? []);
  const seen = new Set<string>();
  for (const marker of markers) {
    const key = `${marker.factoryId}:${marker.item}`;
    seen.add(key);
    let group = shortageMarkers.get(key);
    if (!group) {
      group = createLayerMarker(marker.x, marker.z, "escassez", SHORTAGE_MARKER_COLOR, false);
      scene.add(group);
      shortageMarkers.set(key, group);
    }
    group.visible = options.showShortage;
  }
  for (const [key, group] of shortageMarkers) {
    if (!seen.has(key)) {
      scene.remove(group);
      shortageMarkers.delete(key);
    }
  }
}

/** Demanda de moradia (Fase F): um marcador por demanda aguardando ou em
 *  obra, na casa da família que espera. A demanda atendida some do mapa. */
export function applyHousingDemandMarkers(scene: THREE.Scene, world: WorldState, options: ViewOptions) {
  const markers = housingDemandMarkersFor(world.growth?.demands ?? []);
  const seen = new Set<string>();
  for (const marker of markers) {
    seen.add(marker.key);
    let group = housingDemandMarkers.get(marker.key);
    if (!group) {
      group = createLayerMarker(marker.x, marker.z, "demanda-moradia", HOUSING_DEMAND_MARKER_COLOR, true);
      scene.add(group);
      housingDemandMarkers.set(marker.key, group);
    }
    group.visible = options.showHousingDemand;
  }
  for (const [key, group] of housingDemandMarkers) {
    if (!seen.has(key)) {
      scene.remove(group);
      housingDemandMarkers.delete(key);
    }
  }
}
let vegetationGroup: THREE.Group | null = null;

/** Mostra só a fração de pés de vegetação da qualidade atual (RF-32):
 *  baixo 40%, médio 70%, alto 100% — na ordem determinística do espalhamento. */
export function applyVegetationDensity(quality: GraphicsQuality) {
  if (!vegetationGroup) return;
  // Depois da fusão estática (Fase L) a vegetação vive em faixas de
  // densidade: faixa 0 = primeiros 40% dos pés, 1 = até 70%, 2 = resto.
  const tiers = vegetationGroup.children.filter(
    (child) => child.userData.vegetationTier !== undefined);
  if (tiers.length > 0) {
    const fraction = vegetationDensityForQuality(quality);
    const visibleTiers = fraction <= 0.4 ? 1 : fraction <= 0.7 ? 2 : 3;
    for (const tier of tiers) {
      tier.visible = (tier.userData.vegetationTier as number) < visibleTiers;
    }
    return;
  }
  const visibleCount = Math.round(vegetationGroup.children.length * vegetationDensityForQuality(quality));
  vegetationGroup.children.forEach((child, index) => {
    child.visible = index < visibleCount;
  });
}

/** Casas construídas (Fase A): o kit inicial já vem com as 7 casas prontas
 *  e não há construção por demanda — a função fica como no-op de
 *  compatibilidade (main.ts a chama a cada sincronização). */
export function applyBuiltHouses(
  _houses: ReadonlyArray<string | { id: string; constructionProgress?: number }>,
) {
  void _houses;
}

/** Prédios do crescimento por demanda criados por syncWorld (Fase D): não
 *  existem na cena inicial — o grupo nasce quando o registro aparece. */
const growthHouseGroups = new Map<string, THREE.Group>();
const growthBuildingGroups = new Map<string, THREE.Group>();
/** Canteiros de obra por demanda (Fase J): andaime visível no lote da
 *  obra — antes, obra de prédio de serviço não tinha desenho nenhum e
 *  não havia o que clicar. Nasce/morre com o projeto. */
const projectSiteGroups = new Map<string, THREE.Group>();

/**
 * Limpa o estado de módulo da cena (Fase J): ao recriar a cidade
 * (troca de seed ou grade de lotes nova vinda do servidor), os mapas
 * de casas/prédios/marcadores da cena antiga não podem bloquear a
 * criação dos grupos na cena nova.
 */
export function resetCityModuleState() {
  houseWearMeshes.clear();
  houseStainMaterials.clear();
  resetLabelRegistry();
  windCanopies.length = 0;
  cloudShadowGroup = null;
  puddleMaterialRef = null;
  housePlaqueMaterials.clear();
  houseScaffoldGroups.clear();
  houseWorkMarkers.clear();
  houseAlertMarkers.clear();
  shortageMarkers.clear();
  housingDemandMarkers.clear();
  growthHouseGroups.clear();
  growthBuildingGroups.clear();
  projectSiteGroups.clear();
  vegetationGroup = null;
}

/** Canteiro: fundação, postes de andaime, tábuas e pilha de material.
 *  A altura da estrutura parcial segue a etapa da obra. */
function createProjectSite(
  lot: { x: number; z: number; w: number; d: number },
  stageIndex: number,
  label: string,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(lot.x, 0, lot.z);
  const w = Math.min(lot.w - 3, 11);
  const d = Math.min(lot.d - 5, 13);
  const wallH = [0.35, 1.6, 2.6, 3.2][Math.min(3, Math.max(0, stageIndex))];
  // Laje/fundação e paredes parciais (frente aberta para ler o canteiro).
  group.add(box(w, 0.22, d, 0xbcaaa4, 0, 0.11, 0));
  group.add(box(w, wallH, 0.35, 0xd7ccc8, 0, wallH / 2, -d / 2));
  group.add(box(0.35, wallH, d, 0xd7ccc8, -w / 2, wallH / 2, 0));
  group.add(box(0.35, wallH, d, 0xcfc4bb, w / 2, wallH / 2, 0));
  if (stageIndex >= 2) {
    // Telhado começando: duas águas parciais.
    const roofL = box(w / 2 + 0.4, 0.14, d + 0.4, 0x8d6e63, -w / 4, wallH + 0.55, 0);
    roofL.rotation.z = 0.42;
    group.add(roofL);
    const roofR = box(w / 2 + 0.4, 0.14, d + 0.4, 0x795548, w / 4, wallH + 0.55, 0);
    roofR.rotation.z = -0.42;
    group.add(roofR);
  }
  // Andaime laranja na frente + tábuas.
  for (const x of [-w / 2, 0, w / 2]) {
    group.add(box(0.12, 3.4, 0.12, 0xe65100, x, 1.7, d / 2 + 0.7));
  }
  group.add(box(w + 0.4, 0.09, 0.5, 0x8d6e63, 0, 2.2, d / 2 + 0.7));
  group.add(box(w + 0.4, 0.09, 0.5, 0x8d6e63, 0, 3.35, d / 2 + 0.7));
  // Pilhas de madeira e pedra do material comprado.
  group.add(box(1.8, 0.5, 0.9, 0xa1887f, -w / 2 + 1.2, 0.25, d / 2 + 1.8));
  group.add(box(1.4, 0.6, 1.0, 0x90a4ae, w / 2 - 1.1, 0.3, d / 2 + 1.8));
  const sign = createLabel(`Obra: ${label}`, 0.62, "obra");
  sign.position.set(0, 4.1, 0);
  group.add(sign);
  return group;
}

/** Cor do prédio de serviço por tipo (Fase D). */
const GROWTH_BUILDING_COLORS: Record<string, number> = {
  hospital: 0xe57373,
  prefeitura: 0x64b5f6,
  faculdade: 0xba68c8,
  templo: 0xffd54f,
  delegacia: 0x4db6ac,
  bombeiros: 0xef5350,
};

/**
 * Crescimento por demanda (Fase D, PLANO-FINAL §7): casas novas (canteiro
 * com andaime visível pelo progresso da obra, casa pronta na entrega) e
 * prédios de serviço (hospital, prefeitura, faculdade, templo, delegacia,
 * bombeiros). Chamado a cada syncWorld; cria o grupo só na primeira vez
 * que o registro aparece — sem recriar a cena. O andaime do canteiro some
 * na entrega; depois disso a reforma (applyHouseConditions) assume.
 */
export function applyGrowthBuildings(scene: THREE.Scene, world: WorldState): boolean {
  let createdGroup = false;
  const kitHouseIds = new Set<string>(cityLayout.houses.map((house) => house.id));
  for (const house of world.houses ?? []) {
    if (kitHouseIds.has(house.id)) continue;
    const lot = houseLotById(house.id);
    if (!lot) continue;
    if (!growthHouseGroups.has(house.id)) {
      const group = createHouse({ id: house.id, x: lot.x, z: lot.z }, growthHouseGroups.size, {
        width: HOUSE_FOOTPRINT.w, depth: HOUSE_FOOTPRINT.d, height: 3.2,
      });
      group.name = `casa-crescimento-${house.id}`;
      scene.add(group);
      growthHouseGroups.set(house.id, group);
      createdGroup = true;
    }
    if ((house.constructionProgress ?? 100) < 100) {
      const scaffold = houseScaffoldGroups.get(house.id);
      if (scaffold) scaffold.visible = true;
    }
  }
  // Canteiros das obras ativas (Fase J): um andaime por projeto no
  // lote dele; some na entrega (o prédio/casa assume o lugar).
  const activeProjects = (world.growth?.projects ?? []).filter(
    (project) => project.stageIndex < 4,
  );
  const seenProjects = new Set<string>();
  for (const project of activeProjects) {
    seenProjects.add(project.id);
    const lot = lotById(project.lotId);
    if (!lot) continue;
    const existing = projectSiteGroups.get(project.id);
    const stageKey = `stage-${project.stageIndex}`;
    if (existing && existing.userData.stageKey === stageKey) continue;
    if (existing) scene.remove(existing);
    const label = project.kind === "casa" ? "casa nova" : project.kind;
    const group = createProjectSite(lot, project.stageIndex, label);
    group.userData.stageKey = stageKey;
    scene.add(group);
    projectSiteGroups.set(project.id, group);
    createdGroup = true;
  }
  for (const [id, group] of projectSiteGroups) {
    if (!seenProjects.has(id)) {
      scene.remove(group);
      projectSiteGroups.delete(id);
    }
  }
  for (const building of world.growth?.buildings ?? []) {
    if (growthBuildingGroups.has(building.id)) continue;
    const lot = lotById(building.lotId);
    if (!lot) continue;
    const layout = {
      id: building.id, name: building.name, x: lot.x, z: lot.z,
      color: GROWTH_BUILDING_COLORS[building.kind] ?? 0x90a4ae,
      kind: building.kind,
    } as FactoryLayout & { kind: string };
    const group = createFactory(layout, buildingSizeForLot(lot));
    scene.add(group);
    growthBuildingGroups.set(building.id, group);
    createdGroup = true;
  }
  // Casa/prédio/canteiro novo entra fundido como o resto (Fase L): a
  // fusão pula o que já está fundido, então rodar de novo é barato e
  // só acontece quando um grupo nasce — nunca por sincronização.
  if (createdGroup) mergeStaticCity(scene);
  return createdGroup;
}

export function applyHouseConditions(houses: Array<{ id: string; condition: number; ownerId?: string | null; renovationStartedDay?: number; renovationProgress?: number }>) {
  for (const house of houses) {
    const wear = houseWearForCondition(house.condition);
    const entry = houseWearMeshes.get(house.id);
    if (entry && entry.lastCondition !== house.condition) {
      entry.lastCondition = house.condition;
      const colorAttr = entry.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      const paint = (
        range: { start: number; count: number; baseColor: THREE.Color },
        worn: THREE.Color, lerp: number,
      ) => {
        const color = range.baseColor.clone().lerp(worn, lerp);
        for (let i = 0; i < range.count; i += 1) {
          colorAttr.setXYZ(range.start + i, color.r, color.g, color.b);
        }
      };
      paint(entry.wall, wornWallColor, wear.wallLerp);
      for (const roof of entry.roof) paint(roof, wornRoofColor, wear.roofLerp);
      colorAttr.needsUpdate = true;
    }
    const stain = houseStainMaterials.get(house.id);
    if (stain) stain.opacity = wear.stainOpacity;
    const plaque = housePlaqueMaterials.get(house.id);
    if (plaque && house.ownerId !== undefined) {
      plaque.color.setHex(house.ownerId ? 0x2e7d32 : 0x9e9e9e);
    }
    // Andaime da reforma (v0.34.0): aparece enquanto a casa estiver em
    // reforma e some quando a obra termina (ou quando não há reforma).
    const scaffold = houseScaffoldGroups.get(house.id);
    if (scaffold) {
      scaffold.visible = (house.renovationStartedDay ?? 0) > 0 && (house.renovationProgress ?? 100) < 100;
    }
  }
}

/** Barco de comércio (Fase 7, v0.49.0): o barquinho do píer vira o barco do
 *  comércio entre cidades — o cliente move o mesmo grupo pela rota do mar
 *  a cada sincronização do mundo (posição pura de `shared/boat.ts`); sem
 *  mundo carregado ele fica atracado no píer principal. */
/** Referências cacheadas por cena (Fase L): `getObjectByName` varre a
 *  cena inteira e era chamado a cada sincronização (4×/s). */
let boatCache: { scene: THREE.Scene; boat: THREE.Object3D | undefined } | undefined;
let settlementCache: { scene: THREE.Scene; settlement: THREE.Object3D | undefined } | undefined;

export function applyBoatPosition(
  scene: THREE.Scene,
  position: { x: number; y: number; z: number; angle: number },
) {
  if (boatCache?.scene !== scene) {
    boatCache = { scene, boat: scene.getObjectByName("barco-comercio") };
  }
  const boat = boatCache.boat;
  if (!boat) return;
  boat.position.set(position.x, position.y, position.z);
  boat.rotation.y = position.angle;
}

/** Camadas das opções visuais (RF-32, v0.17.0): objetos marcados com
 *  `userData.viewLayer` ("nomes" | "recursos" | "detalhe") ligam/desligam
 *  sem recriar a cena. Objeto sem marca continua sempre visível. Na v0.41.0
 *  entram as camadas de mapa: "uso-solo", "transporte" e "preco-terra". */
/** Segunda cidade (Fase 7, v0.43.0): o povoado na Ilha da Gaivota só aparece depois da fundação.
 *  Na v0.45.0 o povoado cresce com a população: até 12 casinhas nas posições
 *  de SETTLEMENT_HOUSE_SPOTS (só as `houses` primeiras ficam visíveis),
 *  mercado com 3 casas e escolinha com 6. Na v0.47.0 o prédio de produção
 *  mostra a variante da especialização da cidade (galpão/celeiro/pousada/
 *  depósito). */
export function applySecondCity(
  scene: THREE.Scene,
  founded: boolean,
  houses = 1,
  marketDay?: number,
  schoolDay?: number,
  specialization: SecondCitySpecialization = "industrial",
  worksBuilt: readonly string[] = [],
  currentWorkId?: string,
  specializationTransition?: { from: SecondCitySpecialization; to: SecondCitySpecialization; startedDay: number; durationDays: number },
  services: readonly string[] = [],
  day = 1,
) {
  if (settlementCache?.scene !== scene) {
    settlementCache = { scene, settlement: scene.getObjectByName("segunda-cidade") };
  }
  const settlement = settlementCache.settlement;
  if (!settlement) return;
  settlement.visible = founded;
  if (!founded) return;
  const huts = settlement.children.filter((child) => child.name === "segunda-cidade-casa");
  const roofs = settlement.children.filter((child) => child.name === "segunda-cidade-telhado");
  huts.forEach((hut, index) => { hut.visible = index < houses; });
  roofs.forEach((roof, index) => { roof.visible = index < houses; });
  const market = settlement.getObjectByName("segunda-cidade-mercado");
  if (market) market.visible = marketDay !== undefined;
  const school = settlement.getObjectByName("segunda-cidade-escola");
  if (school) school.visible = schoolDay !== undefined;
  // Festa do povoado (v0.59.0, Fase 7): bandeirolas no mercado só nos dias
  // 15–16 do mês, com a festa ativa; plaquinha de merenda na escolinha só
  // quando a escolinha está com merenda (serviço ativo + escola aberta).
  const festival = settlement.getObjectByName("segunda-cidade-festa");
  if (festival) festival.visible = settlementFestivalActiveToday(day, services);
  const schoolLunch = settlement.getObjectByName("segunda-cidade-escola-merenda");
  if (schoolLunch) {
    schoolLunch.visible = settlementSchoolQualityFor(services, schoolDay) === "escola com merenda";
  }
  const production = settlement.getObjectByName("segunda-cidade-producao");
  if (production) {
    production.children.forEach((variant) => {
      variant.visible = variant.name === `segunda-cidade-producao-${specialization}`;
    });
    // Andaime da transição de vocação (v0.54.0, Fase 7): visível só
    // durante a obra de 30 dias — a variante da vocação antiga continua
    // em cena até a entrega, quando a nova variante assume.
    const scaffold = production.getObjectByName("segunda-cidade-producao-andaime");
    if (scaffold) scaffold.visible = specializationTransition !== undefined;
  }
  // Obras do povoado (v0.53.0, Fase 7): a obra pronta aparece no pátio e
  // a obra em andamento também já aparece (o canteiro é a própria obra
  // surgindo) — o HUD mostra o % de conclusão.
  const visibleWorks = new Set<string>(worksBuilt);
  if (currentWorkId) visibleWorks.add(currentWorkId);
  settlement.children.forEach((child) => {
    if (child.name.startsWith("segunda-cidade-obra-")) {
      child.visible = visibleWorks.has(child.name.slice("segunda-cidade-obra-".length));
    }
  });
  // Lampiões do povoado (v0.57.0, Fase 7): só com a iluminação pública
  // ativa — a cabeça acende à noite via lampLightMaterial (applyDayNight).
  const lamps = settlement.getObjectByName("segunda-cidade-lampioes");
  if (lamps) lamps.visible = services.includes("iluminacao");
  // Estrada mantida (v0.60.0, Fase 7): a faixa compactada só aparece
  // quando a obra existe E o serviço de manutenção está ativo — sem o
  // serviço, a estrada volta a ser só a terra batida da obra.
  const maintainedRoad = settlement.getObjectByName("segunda-cidade-estrada-mantida");
  if (maintainedRoad) {
    maintainedRoad.visible = settlementRoadStateFor({ worksBuilt, services }) === "mantida";
  }
}

export function applyViewLayers(scene: THREE.Scene, options: ViewOptions) {
  scene.traverse((object) => {
    const layer = object.userData.viewLayer as string | undefined;
    if (layer === "nomes") object.visible = options.showNames;
    else if (layer === "recursos") object.visible = options.showResources;
    else if (layer === "detalhe") object.visible = options.showDetail;
    else if (layer === "uso-solo") object.visible = options.showLandUse;
    else if (layer === "transporte") object.visible = options.showTransport;
    else if (layer === "preco-terra") object.visible = options.showLandPrice;
    else if (layer === "obras") object.visible = options.showWorks;
    else if (layer === "alertas") object.visible = options.showAlerts;
    else if (layer === "escassez") object.visible = options.showShortage;
    else if (layer === "demanda-moradia") object.visible = options.showHousingDemand;
  });
}

/** Distância de detalhe por qualidade (RF-32, v0.41.0): o detalhe some
 *  quando a vista afasta além do limite da qualidade — o cliente chama a
 *  cada mudança de zoom, sem recriar a cena. A vegetação do entorno fica de
 *  fora daqui: a camada dela é o grupo inteiro (a densidade por qualidade
 *  continua decidindo quantos pés aparecem dentro do grupo). */
export function applyDetailDistance(scene: THREE.Scene, quality: GraphicsQuality, viewSize: number, showDetail: boolean) {
  const visible = detailVisibleForQuality(quality, viewSize, showDetail);
  scene.traverse((object) => {
    if (object.userData.viewLayer === "detalhe" && object.parent !== vegetationGroup) {
      object.visible = visible;
    }
  });
  if (vegetationGroup) vegetationGroup.visible = visible;
}

/**
 * Fade do detalhe nos níveis de leitura (Fase I do PLANO-HUD §5, v1.7.0):
 * em vez de ligar/desligar de uma vez no limite da qualidade, o detalhe
 * decorativo atravessa uma faixa de zoom com opacidade cruzada. Raízes e
 * materiais são coletados 1× por sincronização (refreshDetailFadeCache),
 * nunca por frame; os materiais compartilhados de janela/poste aceso
 * ficam fora para o fade não apagar as janelas dos prédios junto.
 */
interface DetailFadeCache {
  roots: THREE.Object3D[];
  materials: Array<{ material: THREE.Material; opacity: number; transparent: boolean }>;
  lastFade: number;
}
const detailFadeCaches = new WeakMap<THREE.Scene, DetailFadeCache>();

export function refreshDetailFadeCache(scene: THREE.Scene) {
  const roots: THREE.Object3D[] = [];
  scene.traverse((object) => {
    if (object.userData.viewLayer === "detalhe" && object.parent !== vegetationGroup) {
      roots.push(object);
    }
  });
  if (vegetationGroup && vegetationGroup.parent === scene) roots.push(vegetationGroup);
  const materials: DetailFadeCache["materials"] = [];
  const seen = new Set<THREE.Material>();
  // Base preservada entre coletas: coletar no meio de um fade não pode
  // registrar a opacidade já desvanecida como se fosse a original.
  const previousBases = new Map(
    (detailFadeCaches.get(scene)?.materials ?? []).map((entry) => [entry.material, entry]),
  );
  for (const root of roots) {
    root.traverse((object) => {
      const objectMaterials = (object as THREE.Mesh).material as
        THREE.Material | THREE.Material[] | undefined;
      if (!objectMaterials) return;
      for (const material of Array.isArray(objectMaterials) ? objectMaterials : [objectMaterials]) {
        if (seen.has(material) || material === litWindowMaterial || material === lampLightMaterial) continue;
        seen.add(material);
        const previous = previousBases.get(material);
        materials.push(previous ?? {
          material, opacity: material.opacity, transparent: material.transparent,
        });
      }
    });
  }
  const previous = detailFadeCaches.get(scene);
  detailFadeCaches.set(scene, { roots, materials, lastFade: previous?.lastFade ?? -1 });
}

export function applyDetailFade(
  scene: THREE.Scene, fade: number,
  focus?: { x: number; z: number }, chunkRadiusM?: number,
) {
  let cache = detailFadeCaches.get(scene);
  if (!cache) {
    refreshDetailFadeCache(scene);
    cache = detailFadeCaches.get(scene)!;
  }
  const clamped = Math.max(0, Math.min(1, fade));
  const visible = clamped > 0.02;
  for (const root of cache.roots) {
    // LOD de detalhe por chunk (Fase L, §7.2.5): detalhe fundido longe
    // do foco nem entra no frustum de sombra — só o bairro em volta da
    // câmera desenha poste, cerca e quintal. Raiz sem chunk (copa do
    // vento, andaime, vegetação) segue só o fade, como antes.
    const center = root.userData.chunkCenter as { x: number; z: number } | undefined;
    const nearFocus = !center || !focus || chunkRadiusM === undefined
      || Math.hypot(center.x - focus.x, center.z - focus.z) <= chunkRadiusM;
    root.visible = visible && nearFocus;
  }
  if (Math.abs(clamped - cache.lastFade) < 0.01 && (clamped === 1) === (cache.lastFade === 1)) return;
  cache.lastFade = clamped;
  for (const entry of cache.materials) {
    if (clamped >= 1) {
      entry.material.opacity = entry.opacity;
      if (entry.material.transparent !== entry.transparent) {
        entry.material.transparent = entry.transparent;
        entry.material.needsUpdate = true;
      }
    } else {
      if (!entry.material.transparent) {
        entry.material.transparent = true;
        entry.material.needsUpdate = true;
      }
      entry.material.opacity = entry.opacity * clamped;
    }
  }
}

/**
 * Clima com presença (Fase K, §6.1): sombra de nuvem atravessando a
 * cidade, poças com reflexo simples na rua quando chove e vento nas
 * copas das árvores. Chuva/neblina já existiam (main.ts); aqui é a
 * leitura do clima no chão e nas árvores — opacidades com teto baixo
 * (shared/weather.ts), nunca escondendo informação.
 */
let cloudShadowGroup: THREE.Group | null = null;
let cloudShadowMaterial: THREE.MeshBasicMaterial | null = null;
let puddleMaterialRef: THREE.MeshStandardMaterial | null = null;
let weatherVisual: DayWeather = { kind: "clear", intensity: 0, label: "limpo" };
let cloudOffset = { x: -70, z: -30 };
const windCanopies: Array<{
  object: THREE.Object3D; phase: number; baseRotationZ: number; baseRotationX: number;
}> = [];

function cloudShadowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d")!;
  // Três manchas suaves sobrepostas = nuvem irregular, sem borda dura.
  for (const [cx, cy, r] of [[128, 128, 105], [80, 105, 70], [180, 150, 78]] as const) {
    const gradient = context.createRadialGradient(cx, cy, 4, cx, cy, r);
    gradient.addColorStop(0, "rgba(30,40,52,0.55)");
    gradient.addColorStop(0.65, "rgba(30,40,52,0.28)");
    gradient.addColorStop(1, "rgba(30,40,52,0)");
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createWeatherVisuals(scene: THREE.Scene) {
  cloudShadowMaterial = new THREE.MeshBasicMaterial({
    map: cloudShadowTexture(), transparent: true, opacity: 0.07,
    depthWrite: false,
  });
  cloudShadowGroup = new THREE.Group();
  for (const [dx, dz, size] of [[0, 0, 95], [55, 28, 70], [-62, 34, 62]] as const) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.72), cloudShadowMaterial);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(dx, 0.24, dz);
    plane.renderOrder = 3;
    cloudShadowGroup.add(plane);
  }
  cloudShadowGroup.position.set(cloudOffset.x, 0, cloudOffset.z);
  scene.add(cloudShadowGroup);

  // Poças: elipses determinísticas sobre as pistas (fora dos
  // cruzamentos e da praça), fundidas numa malha só.
  const puddleGeometries: THREE.BufferGeometry[] = [];
  let seed = 41;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const street of streets) {
    for (let i = 0; i < 7; i += 1) {
      const along = (rand() - 0.5) * (street.axis === "x" ? cityLayout.width - 60 : cityLayout.depth - 60);
      const across = (rand() - 0.5) * 4.6;
      const x = street.axis === "x" ? along : street.at + across;
      const z = street.axis === "x" ? street.at + across : along;
      if (Math.abs(x) < 24 && Math.abs(z) < 19) continue; // praça
      const radius = 0.9 + rand() * 1.5;
      const geometry = new THREE.CircleGeometry(radius, 18);
      geometry.rotateX(-Math.PI / 2);
      geometry.scale(1.5, 1, 0.75);
      geometry.rotateY(rand() * Math.PI);
      geometry.translate(x, 0.095, z);
      puddleGeometries.push(geometry);
    }
  }
  puddleMaterialRef = new THREE.MeshStandardMaterial({
    color: 0xa8cdea, roughness: 0.12, metalness: 0.35,
    transparent: true, opacity: 0, depthWrite: false,
  });
  const puddles = new THREE.Mesh(mergeGeometries(puddleGeometries), puddleMaterialRef);
  puddles.renderOrder = 2;
  puddles.receiveShadow = true;
  scene.add(puddles);
}

/** Clima do dia (sincronização): opacidades-alvo da nuvem e das poças. */
export function applyWeatherVisuals(weather: DayWeather) {
  weatherVisual = weather;
  if (cloudShadowMaterial) cloudShadowMaterial.opacity = cloudShadowOpacityFor(weather);
  if (puddleMaterialRef) puddleMaterialRef.opacity = puddleOpacityFor(weather);
}

/** Animação do clima (1× por frame): nuvem deriva sobre a vista e
 *  recicla do outro lado; copas balançam com a amplitude do clima. */
export function animateWeatherVisuals(
  timeMs: number, dtSeconds: number,
  target: { x: number; z: number }, reduceMotion: boolean,
) {
  if (cloudShadowGroup && !reduceMotion) {
    const speed = weatherVisual.kind === "rain" ? 3.2 : 1.9;
    cloudOffset.x += speed * dtSeconds;
    cloudOffset.z += speed * 0.32 * dtSeconds;
    // Recicla em volta do alvo: a sombra sempre atravessa a vista.
    if (cloudOffset.x > target.x + 150) cloudOffset.x = target.x - 150;
    if (cloudOffset.z > target.z + 110) cloudOffset.z = target.z - 110;
    cloudShadowGroup.position.set(cloudOffset.x, 0, cloudOffset.z);
  }
  if (reduceMotion) return;
  const amplitude = windAmplitudeFor(weatherVisual);
  const t = timeMs / 1000;
  for (const canopy of windCanopies) {
    const sway = Math.sin(t * 1.35 + canopy.phase) * amplitude
      + Math.sin(t * 2.7 + canopy.phase * 1.7) * amplitude * 0.35;
    canopy.object.rotation.z = canopy.baseRotationZ + sway;
    canopy.object.rotation.x = canopy.baseRotationX + sway * 0.55;
  }
}

/** Coleta as copas marcadas (userData.canopy) fora da vegetação do
 *  entorno — o vento é leitura da rua/praça, não da floresta distante. */
function collectWindCanopies(scene: THREE.Scene) {
  windCanopies.length = 0;
  scene.traverse((object) => {
    if (!object.userData.canopy) return;
    let parent: THREE.Object3D | null = object.parent;
    while (parent) {
      if (parent === vegetationGroup) return;
      parent = parent.parent;
    }
    const worldPos = new THREE.Vector3();
    object.getWorldPosition(worldPos);
    windCanopies.push({
      object,
      phase: (worldPos.x * 0.37 + worldPos.z * 0.53) % (Math.PI * 2),
      baseRotationZ: object.rotation.z,
      baseRotationX: object.rotation.x,
    });
  });
}

function glowBox(width: number, height: number, depth: number, lit: boolean, x = 0, y = height / 2, z = 0) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    lit ? litWindowMaterial : material(0xbfefff),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createTree(kind: "round" | "pine" | "palm") {
  const group = new THREE.Group();
  if (kind === "palm") {
    // Palmeira (v0.32.0): tronco alto e curvo e 5 folhas caídas no topo.
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.5, 8), material(0x8d6e63));
    trunk.position.y = 0.75;
    trunk.rotation.z = 0.08;
    trunk.castShadow = true;
    group.add(trunk);
    for (let i = 0; i < 5; i += 1) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 6), material(0x43a047));
      const angle = (i / 5) * Math.PI * 2;
      frond.position.set(Math.cos(angle) * 0.42, 1.45, Math.sin(angle) * 0.42);
      frond.rotation.set(Math.sin(angle) * 1.1, 0, -Math.cos(angle) * 1.1);
      frond.castShadow = true;
      frond.userData.canopy = true;
      group.add(frond);
    }
    return group;
  }
  group.add(box(0.18, 0.7, 0.18, 0x795548, 0, 0.35, 0));
  if (kind === "round") {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), material(0x388e3c));
    canopy.position.y = 1.15;
    canopy.castShadow = true;
    canopy.userData.canopy = true;
    group.add(canopy);
  } else {
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), material(0x2e7d32));
    canopy.position.y = 1.25;
    canopy.castShadow = true;
    canopy.userData.canopy = true;
    group.add(canopy);
  }
  return group;
}

function createStreetLamp() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.9, 8), material(0x37474f));
  pole.position.y = 0.95;
  pole.castShadow = true;
  group.add(pole);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lampLightMaterial);
  head.position.y = 1.95;
  group.add(head);
  return group;
}

function createBench() {
  const group = new THREE.Group();
  group.add(box(1.1, 0.09, 0.38, 0x8d6e63, 0, 0.32, 0));
  group.add(box(1.1, 0.3, 0.08, 0x795548, 0, 0.58, -0.18));
  for (const x of [-0.45, 0.45]) group.add(box(0.09, 0.32, 0.3, 0x4e342e, x, 0.16, 0));
  return group;
}

function createBush(radius = 0.24, color = 0x43a047) {
  const bush = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), material(color));
  bush.castShadow = true;
  return bush;
}

function box(width: number, height: number, depth: number, color: number, x = 0, y = height / 2, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Roda um deslocamento do mundo para o referencial local de um grupo
 *  girado de `angle` (rotation.y): o grupo gira o conteúdo, então o
 *  deslocamento precisa girar ao contrário. */
function toLocal(dx: number, dz: number, angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

/** Ângulo (rotation.y) que deixa a porta do lote virada para a rua:
 *  a frente do prédio é o lado +z local. */
function facingAngle(facing: Facing): number {
  return facing === "S" ? 0 : facing === "N" ? Math.PI : facing === "E" ? Math.PI / 2 : -Math.PI / 2;
}

/** Prédio de um local de trabalho do kit, no tamanho real do lote (lote
 *  menos 2 m de recuo por lado) e virado para a sua rua. A porta, as
 *  janelas e a doca ficam no lado +z local, que é a frente. */
function createFactory(factory: FactoryLayout, size: { w: number; d: number }) {
  const lot = lotById(factory.id);
  const angle = facingAngle(lot?.facing ?? "S");
  const group = new THREE.Group();
  group.position.set(factory.x, 0, factory.z);
  group.rotation.y = angle;
  group.name = factory.id;
  group.userData.factory = factory;

  const w = size.w;
  const d = size.d;
  // Identidade de função (Fase K, §6.1): forma + placa antes do nome.
  // Prédio de crescimento traz o tipo em `kind` (hospital, templo...).
  const kind = (factory as FactoryLayout & { kind?: string }).kind ?? factory.id;
  const identity = buildingIdentityFor(kind);
  const accent = identity.accent;
  const h = kind === "usina" ? 6 : kind === "templo" || kind === "bombeiros" ? 5 : 4.5;
  const front = d / 2;
  const detail = factoryDetailForId(factory.id);
  const buildingDetail = buildingDetailForId(factory.id, factory.name);
  const batch = new GeoBatch();

  // Corpo com cor suavizada para creme (a cor cheia vira assinatura na
  // faixa/placa, não parede gritando) + embasamento + cornija.
  const wallColor = new THREE.Color(factory.color)
    .lerp(new THREE.Color(0xf3ead8), kind === "usina" || kind === "oficina" ? 0.18 : 0.42)
    .getHex();
  const building = box(w, h, d, wallColor);
  building.userData.factory = factory;
  group.add(building);
  batch.box(w + 0.3, 0.5, d + 0.3, 0x8d8578, 0, 0.25, 0); // embasamento
  // Telhado: superfície em tom quente + parapeto em moldura (Fase K) —
  // antes era uma laje escura única que lia como buraco de cima.
  const roofTone = kind === "padaria" ? 0xb5654a
    : kind === "mercado" ? 0x7a8b6f
    : kind === "usina" || kind === "oficina" ? 0x707880
    : 0x8a7a68;
  batch.box(w + 0.2, 0.14, d + 0.2, roofTone, 0, h + 0.07, 0);
  for (const side of [-1, 1]) {
    batch.box(w + 0.45, 0.42, 0.24, 0x4a423c, 0, h + 0.21, side * (d / 2 + 0.1));
    batch.box(0.24, 0.42, d + 0.45, 0x4a423c, side * (w / 2 + 0.1), h + 0.21, 0);
  }
  // Faixas de telha no telhado (textura de mapa).
  for (let rz = -d / 2 + 1.6; rz < d / 2 - 0.8; rz += 1.6) {
    batch.box(w - 0.6, 0.16, 0.14, roofTone, 0, h + 0.1, rz);
  }
  batch.box(w + 0.12, 0.42, d + 0.12, accent, 0, h - 0.55, 0); // faixa de assinatura
  // Porta com moldura e degrau.
  batch.box(1.5, 2.5, 0.14, 0xf5f0e1, 0, 1.25, front + 0.05);
  batch.box(1.2, 2.25, 0.16, 0x2c3e50, 0, 1.13, front + 0.08);
  batch.box(1.9, 0.14, 0.7, 0xbcaaa4, 0, 0.07, front + 0.4);

  // Placa de fachada com o nome (atlas compartilhado): lê de perto;
  // de longe quem manda é a forma.
  const sign = signTextureForText(factory.name);
  const signHeight = 0.72;
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(signHeight * sign.aspect, signHeight),
    new THREE.MeshBasicMaterial({ map: sign.texture, transparent: true }),
  );
  signMesh.position.set(0, h - 0.55, front + 0.14);
  group.add(signMesh);

  const isCommerce = kind === "padaria" || kind === "mercado";
  // Janelas: vitrine larga no comércio, janelas com moldura no resto.
  if (isCommerce) {
    for (const x of [-w / 4 - 0.4, w / 4 + 0.4]) {
      batch.box(2.9, 2.0, 0.12, 0xf5f0e1, x, 1.35, front + 0.04);
      const glass = glowBox(2.65, 1.75, 0.1, true, x, 1.35, front + 0.08);
      group.add(glass);
      batch.box(0.09, 1.75, 0.12, 0xf5f0e1, x, 1.35, front + 0.1);
      batch.box(2.65, 0.09, 0.12, 0xf5f0e1, x, 1.35, front + 0.1);
    }
  } else {
    for (const x of [-w / 4, w / 4]) {
      batch.box(1.1, 0.95, 0.1, 0xf5f0e1, x, h * 0.58, front + 0.04);
      group.add(glowBox(0.9, 0.75, 0.1, detail.litSideWindows[x < 0 ? 0 : 1], x, h * 0.58, front + 0.07));
      batch.box(1.2, 0.09, 0.18, 0xd7ccc8, x, h * 0.58 - 0.52, front + 0.08);
    }
  }
  for (const sideX of [-w / 2 - 0.05, w / 2 + 0.05]) {
    group.add(glowBox(0.1, 0.6, 0.85, detail.litSideWindows[sideX < 0 ? 0 : 1], sideX, h * 0.55, 0));
  }

  // Toldo listrado (padaria) / longo (mercado) sobre a vitrine.
  const awning = (width: number, y: number, striped: boolean) => {
    const segments = striped ? 9 : 1;
    for (let i = 0; i < segments; i += 1) {
      const segW = width / segments;
      const x = -width / 2 + segW * (i + 0.5);
      batch.box(segW + 0.02, 0.08, 1.5, striped && i % 2 ? 0xf5f0e1 : accent,
        x, y, front + 0.72, { x: 0.38 });
    }
    batch.box(width, 0.34, 0.06, accent, 0, y - 0.34, front + 1.38);
  };

  switch (kind) {
    case "padaria": {
      awning(Math.min(w * 0.86, 11), 2.85, true);
      // Placa-pão redonda pendurada + pão dourado na fachada.
      batch.cylinder(0.55, 0.55, 0.1, 0xf5f0e1, w / 2 - 0.8, 3.3, front + 0.55, { x: Math.PI / 2 });
      batch.sphere(0.34, 0xd9a05b, w / 2 - 0.8, 3.3, front + 0.62, { x: 1.25, y: 0.72, z: 0.5 });
      // Chaminé do forno atrás, com fumacinha parada (leitura, não efeito).
      batch.cylinder(0.34, 0.42, 2.6, 0xa1887f, -w / 4, h + 1.3, -d / 4);
      batch.cylinder(0.44, 0.44, 0.22, 0x6d4c41, -w / 4, h + 2.65, -d / 4);
      // Caixas de pão na doca.
      for (const [cx, cy] of [[-2.2, 0.32], [-1.55, 0.32], [-1.9, 0.85]] as const) {
        batch.box(0.6, 0.45, 0.55, 0xc9a06a, cx, cy, front + 1.15);
        batch.sphere(0.2, 0xe3b877, cx, cy + 0.3, front + 1.15, { x: 1.3, y: 0.6, z: 0.9 });
      }
      break;
    }
    case "mercado": {
      awning(Math.min(w * 0.9, 13), 2.95, false);
      // Caixas de produção coloridas na frente.
      const produce = [0xe53935, 0xfb8c00, 0x43a047, 0xfdd835];
      produce.forEach((color, i) => {
        const x = -3.3 + i * 2.2;
        if (Math.abs(x) < 1.2) return;
        batch.box(1.5, 0.5, 0.9, 0x8d6e63, x, 0.25, front + 1.5);
        for (let j = 0; j < 4; j += 1) {
          batch.sphere(0.21, color, x - 0.45 + (j % 2) * 0.9, 0.62, front + 1.3 + Math.floor(j / 2) * 0.42);
        }
      });
      break;
    }
    case "posto":
    case "hospital": {
      // Cruz vermelha grande na fachada + marquise da entrada.
      batch.box(1.7, 1.7, 0.12, 0xffffff, -w / 4, h - 1.7, front + 0.08);
      batch.box(0.45, 1.25, 0.16, accent, -w / 4, h - 1.7, front + 0.12);
      batch.box(1.25, 0.45, 0.16, accent, -w / 4, h - 1.7, front + 0.12);
      batch.box(3.4, 0.12, 1.5, 0xf5f5f5, 0, 2.75, front + 0.75, { x: 0.16 });
      batch.box(3.4, 0.3, 0.08, accent, 0, 2.58, front + 1.42);
      for (const x of [-1.5, 1.5]) batch.cylinder(0.06, 0.06, 2.6, 0x90a4ae, x, 1.3, front + 1.35);
      break;
    }
    case "usina": {
      // Chaminé alta listrada com fumaça, transformadores e torres.
      const chimneyX = -w / 4;
      for (let i = 0; i < 5; i += 1) {
        batch.cylinder(0.62 - i * 0.05, 0.68 - i * 0.05, 1.7,
          i % 2 ? 0xf5f5f5 : 0xc62828, chimneyX, h + 0.85 + i * 1.7, -d / 4);
      }
      const smokeMaterial = new THREE.MeshStandardMaterial({
        color: 0xcfd8dc, transparent: true, opacity: 0.4, roughness: 1,
      });
      for (let i = 0; i < 3; i += 1) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.55 + i * 0.28, 10, 8), smokeMaterial);
        puff.position.set(chimneyX + i * 0.55, h + 9.1 + i * 0.75, -d / 4);
        puff.userData.viewLayer = "detalhe";
        group.add(puff);
      }
      for (const x of [w / 4 - 1.2, w / 4 + 1.2]) {
        batch.box(1.7, 1.5, 1.3, 0x546e7a, x, 0.75, front + 1.6);
        for (let f = 0; f < 4; f += 1) {
          batch.box(0.1, 1.2, 1.36, 0x37474f, x - 0.6 + f * 0.4, 0.75, front + 1.6);
        }
      }
      // Torres de transmissão com travessa e fios até o prédio.
      for (const tx of [-w / 2 + 1.4, w / 2 - 1.4]) {
        batch.cylinder(0.09, 0.14, 5.6, 0x455a64, tx, 2.8, front + 2.6);
        batch.box(2.2, 0.14, 0.14, 0x455a64, tx, 5.2, front + 2.6);
        batch.box(1.6, 0.12, 0.12, 0x455a64, tx, 4.55, front + 2.6);
      }
      batch.box(w - 2.8, 0.045, 0.045, 0x263238, 0, 5.05, front + 2.6, { z: 0.012 });
      // Placa-raio amarela.
      batch.box(0.9, 0.9, 0.1, 0xf9a825, w / 4, h - 1.6, front + 0.08, { z: Math.PI / 4 });
      break;
    }
    case "oficina": {
      // Porta de enrolar com ripas, pilha de pneus, tambores, engrenagem.
      const doorX = -w / 4;
      batch.box(3.2, 2.9, 0.14, 0x90a4ae, doorX, 1.45, front + 0.06);
      for (let i = 0; i < 6; i += 1) {
        batch.box(3.2, 0.09, 0.18, 0x607d8b, doorX, 0.35 + i * 0.46, front + 0.08);
      }
      for (let i = 0; i < 3; i += 1) {
        batch.add(new THREE.TorusGeometry(0.42, 0.17, 8, 16), 0x263238,
          w / 4 + 1.6, 0.2 + i * 0.36, front + 1.3, { x: Math.PI / 2 });
      }
      for (const [bx, color] of [[w / 4 - 0.6, 0x1565c0], [w / 4 + 0.35, 0xc62828]] as const) {
        batch.cylinder(0.32, 0.32, 0.9, color, bx, 0.45, front + 1.25);
      }
      const gearX = w / 4;
      batch.cylinder(0.62, 0.62, 0.14, 0xf9a825, gearX, h - 1.55, front + 0.12, { x: Math.PI / 2 });
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        batch.box(0.24, 0.34, 0.14, 0xf9a825,
          gearX + Math.cos(a) * 0.68, h - 1.55 + Math.sin(a) * 0.68, front + 0.12, { z: a });
      }
      batch.cylinder(0.26, 0.26, 0.18, 0x37474f, gearX, h - 1.55, front + 0.14, { x: Math.PI / 2 });
      break;
    }
    case "prefeitura":
    case "faculdade": {
      // Colunas + frontão: prédio público lê de longe.
      for (const x of [-2.4, -0.8, 0.8, 2.4]) {
        batch.cylinder(0.22, 0.26, h - 1.1, 0xf5f0e1, x, (h - 1.1) / 2 + 0.3, front + 0.85);
      }
      batch.box(6.4, 0.4, 1.3, 0xf5f0e1, 0, h - 0.95, front + 0.85);
      batch.add(new THREE.ConeGeometry(3.4, 1.1, 4), accent, 0, h - 0.2, front + 0.85,
        { y: Math.PI / 4 }, { x: 1, y: 1, z: 0.42 });
      if (kind === "prefeitura") {
        batch.cylinder(0.05, 0.06, 3.4, 0x90a4ae, w / 2 - 1.2, 1.7, front + 2.2);
        batch.box(1.15, 0.65, 0.05, 0x2e7d32, w / 2 - 0.6, 3.05, front + 2.2);
      }
      break;
    }
    case "templo": {
      batch.box(1.7, 3.2, 1.7, wallColor, 0, h + 1.2, front - 0.6);
      batch.add(new THREE.ConeGeometry(1.45, 2.2, 4), accent, 0, h + 3.9, front - 0.6, { y: Math.PI / 4 });
      batch.box(0.14, 0.85, 0.14, 0xf5f0e1, 0, h + 5.3, front - 0.6);
      batch.box(0.55, 0.14, 0.14, 0xf5f0e1, 0, h + 5.42, front - 0.6);
      // Janela em arco (retângulo + semicírculo).
      batch.box(0.95, 1.7, 0.12, 0x8e6cc8, -w / 4, 2.2, front + 0.07);
      batch.cylinder(0.48, 0.48, 0.12, 0x8e6cc8, -w / 4, 3.05, front + 0.07, { x: Math.PI / 2 });
      break;
    }
    case "delegacia": {
      batch.box(w + 0.14, 0.85, d + 0.14, accent, 0, 1.15, 0);
      // Escudo na fachada.
      batch.box(1.0, 1.15, 0.14, 0xf9a825, -w / 4, h - 1.6, front + 0.1);
      batch.add(new THREE.ConeGeometry(0.52, 0.7, 4), 0xf9a825, -w / 4, h - 2.5, front + 0.1,
        { x: Math.PI, y: Math.PI / 4 }, { x: 1, y: 1, z: 0.3 });
      break;
    }
    case "bombeiros": {
      batch.box(4.4, 3.1, 0.16, accent, -w / 5, 1.55, front + 0.07);
      for (let i = 0; i < 4; i += 1) {
        batch.box(4.4, 0.1, 0.2, 0x8e1414, -w / 5, 0.5 + i * 0.72, front + 0.09);
      }
      batch.box(1.5, 2.6, 1.5, wallColor, w / 2 - 1.1, h + 0.9, front - 0.7);
      batch.add(new THREE.ConeGeometry(1.3, 1.6, 4), accent, w / 2 - 1.1, h + 3.0, front - 0.7, { y: Math.PI / 4 });
      break;
    }
    default:
      break;
  }

  if (detail.hasRoofVent && kind !== "usina") {
    batch.box(0.7, 0.5, 0.7, 0x90a4ae, w / 4, h + 0.55, d / 4);
  }
  if (buildingDetail.hasWaterTank && kind !== "usina") {
    batch.cylinder(0.55, 0.55, 0.9, 0x5d4037, -w / 4, h + 0.8, -d / 4);
    batch.cylinder(0.62, 0.62, 0.16, 0x4e342e, -w / 4, h + 1.3, -d / 4);
  }
  if (buildingDetail.hasAntenna) {
    batch.cylinder(0.035, 0.05, 1.7, 0x37474f, w / 4, h + 0.85, -d / 4);
    batch.box(0.7, 0.05, 0.05, 0x37474f, w / 4, h + 1.45, -d / 4);
  }
  // Doca/caixas genéricas só onde fazem sentido (indústria/comércio).
  if (kind === "oficina" || kind === "usina" || isCommerce) {
    batch.box(Math.min(w * 0.6, 6), 0.18, 0.95, 0x9e9e9e, 0, 0.09, front + 0.5);
  }
  group.add(batch.build());

  // Portaria (guarita + cancela) na camada detalhe, como antes.
  const gatehouse = factoryGatehouseForId(factory.id);
  const gatePos = factoryGatehousePosition(factory);
  const gateLocal = toLocal(gatePos.x - factory.x, gatePos.z - factory.z, angle);
  const gateBatch = new GeoBatch();
  gateBatch.box(0.95, 1.15, 0.95, 0xe8dcc3, gateLocal.x, 0.58, gateLocal.z);
  gateBatch.box(1.15, 0.12, 1.15, 0x6d4c41, gateLocal.x, 1.22, gateLocal.z);
  if (gatehouse.hasBarrier) {
    gateBatch.box(1.7, 0.08, 0.08, 0xe74c3c, gateLocal.x - gatehouse.side * 0.85, 0.95, gateLocal.z);
    gateBatch.box(0.42, 0.09, 0.09, 0xf5f5f5, gateLocal.x - gatehouse.side * 1.45, 0.95, gateLocal.z);
  }
  const gateGroup = gateBatch.build({ layer: "detalhe" });
  const boothWindow = glowBox(0.6, 0.45, 0.06, gatehouse.windowLit, gateLocal.x, 0.65, gateLocal.z + 0.5);
  boothWindow.userData.viewLayer = "detalhe";
  gateGroup.add(boothWindow);
  group.add(gateGroup);

  const label = createLabel(factory.name, .82, "predio");
  label.position.set(0, h + (kind === "usina" ? 3.4 : 1.25), 0);
  group.add(label);
  return group;
}

/** Sítio de recurso do kit (fazenda, mata, pedreira): não é prédio — é o
 *  terreno de trabalho em si. O grupo leva o id da fábrica para a seleção
 *  continuar funcionando, com o rótulo do nome do local. */
function createResourceSite(factory: FactoryLayout) {
  const site = resourceSites.find((item) => item.id === factory.id);
  const group = new THREE.Group();
  group.position.set(factory.x, 0, factory.z);
  group.name = factory.id;
  group.userData.factory = factory;
  const w = site?.w ?? 40;
  const d = site?.d ?? 18;
  if (factory.id === "fazenda") {
    // Canteiros de plantio em fileiras + celeiro no canto sudoeste.
    for (let row = -1; row <= 1; row += 1) {
      group.add(box(w * 0.8, 0.12, 2.4, row === 0 ? 0x9ccc65 : 0x8d6e63, 0, 0.06, row * 4));
    }
    group.add(box(6, 3.2, 5, 0x8d5a3b, -w / 2 + 4, 1.6, -d / 2 + 2.5));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2, 4), material(0x6b4423));
    roof.position.set(-w / 2 + 4, 4.2, -d / 2 + 2.5);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);
    // Silo + cerca do campo + porta do celeiro (identidade da fazenda).
    const farmBatch = new GeoBatch();
    farmBatch.cylinder(1.15, 1.15, 5.2, 0xcfd8dc, -w / 2 + 9.5, 2.6, -d / 2 + 2.5);
    farmBatch.add(new THREE.ConeGeometry(1.35, 1.1, 12), 0x90a4ae, -w / 2 + 9.5, 5.75, -d / 2 + 2.5);
    farmBatch.box(2.2, 2.4, 0.14, 0x6b4423, -w / 2 + 4, 1.2, -d / 2 + 5.05);
    farmBatch.box(2.2, 0.18, 0.18, 0xf5f0e1, -w / 2 + 4, 2.2, -d / 2 + 5.08);
    for (let x = -w / 2 + 1; x < w / 2; x += 3.2) {
      farmBatch.box(0.12, 0.85, 0.12, 0x8d6e63, x, 0.42, d / 2 - 0.6);
    }
    farmBatch.box(w - 2, 0.09, 0.07, 0x8d6e63, 0, 0.72, d / 2 - 0.6);
    farmBatch.box(w - 2, 0.09, 0.07, 0x8d6e63, 0, 0.38, d / 2 - 0.6);
    group.add(farmBatch.build());
  } else if (factory.id === "mata") {
    // Clareira com árvores espalhadas (determinístico por seed fixa).
    let seed = 7;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 10; i += 1) {
      const tree = createTree(i % 3 === 0 ? "pine" : "round");
      tree.position.set((rand() - 0.5) * (w - 6), 0, (rand() - 0.5) * (d - 6));
      tree.userData.viewLayer = "detalhe";
      group.add(tree);
    }
    group.add(box(3, 0.1, 3, 0xd7c7a5, 0, 0.05, 0));
    // Pilha de troncos cortados + tocos (identidade da mata).
    const logBatch = new GeoBatch();
    for (const [lx, ly] of [[-0.5, 0.28], [0.1, 0.28], [0.7, 0.28], [-0.2, 0.75], [0.4, 0.75]] as const) {
      logBatch.cylinder(0.27, 0.27, 3.4, 0x8d6e63, lx + 6, ly, d / 2 - 2.4, { z: Math.PI / 2 });
    }
    for (const [sx, sz] of [[-8, 3], [3, -4], [10, 2]] as const) {
      logBatch.cylinder(0.42, 0.5, 0.45, 0xa1887f, sx, 0.22, sz);
      logBatch.cylinder(0.4, 0.4, 0.06, 0xd7b98a, sx, 0.47, sz);
    }
    group.add(logBatch.build());
  } else {
    // Pedreira: rochas e um barracão.
    let seed = 13;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 6; i += 1) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1 + rand() * 0.8), material(0x90a4ae));
      rock.position.set((rand() - 0.5) * (w - 8), 0.6, (rand() - 0.5) * (d - 6));
      rock.castShadow = true;
      group.add(rock);
    }
    group.add(box(5, 2.6, 4, 0x9a9a9a, w / 2 - 5, 1.3, -d / 2 + 4));
    group.add(box(5.3, 0.2, 4.3, 0x5a5a5a, w / 2 - 5, 2.7, -d / 2 + 4));
    // Rampa de trasbordo + faixas de alerta (identidade da pedreira).
    const quarryBatch = new GeoBatch();
    quarryBatch.box(9, 0.35, 2.2, 0x607d8b, -4, 2.2, -2, { z: 0.32 });
    for (const lx of [-7.5, -4, -0.5]) {
      quarryBatch.box(0.22, 2.6, 0.22, 0x455a64, lx, 1.3, -2.8);
      quarryBatch.box(0.22, 2.6, 0.22, 0x455a64, lx, 1.3, -1.2);
    }
    for (let i = 0; i < 6; i += 1) {
      quarryBatch.box(1.1, 0.5, 0.3, i % 2 ? 0x263238 : 0xf9a825, -9 + i * 1.15, 0.25, d / 2 - 1.2);
    }
    group.add(quarryBatch.build());
  }
  const label = createLabel(factory.name, .82, "predio");
  label.position.set(0, 4, 0);
  group.add(label);
  return group;
}

function createHouse(
  house: { id: string; x: number; z: number },
  index = 0,
  dims?: { width: number; depth: number; height: number },
) {
  const group = new THREE.Group();
  group.position.set(house.x, 0, house.z);
  // A porta da casa fica no lado -z local; a casa gira para virar a porta
  // para a sua rua (S → π, N → 0).
  const lot = houseLotById(house.id);
  group.rotation.y = lot?.facing === "S" ? Math.PI : 0;
  // Tamanho real do kit: 8×10 m (HOUSE_FOOTPRINT), altura fixa 3,2 m.
  const width = dims?.width ?? HOUSE_FOOTPRINT.w;
  const depth = dims?.depth ?? HOUSE_FOOTPRINT.d;
  const height = dims?.height ?? 3.2;
  // RF-31 (v0.14.0): cores e decoração determinísticos por casa (shared/cityDetail.ts).
  // v0.18.0: pintura gasta dessatura a parede; garagem ao lado em ~40% das casas.
  // Fase E (§8.3.1): telhado, varanda, cerca e quintal vêm do kit modular.
  const detail = houseDetailForId(house.id);
  const kit = houseKitDetailForId(house.id);
  const wallColor = detail.paintWorn
    ? new THREE.Color(detail.wallColor).lerp(new THREE.Color(0x9c9484), 0.45).getHex()
    : detail.wallColor;
  // Parede + telhado fundidos numa malha com cor por vértice (Fase L):
  // o desgaste recolore os vértices (applyHouseConditions), sem
  // material próprio por peça. Embasamento + beiral vão no lote abaixo.
  const roof = createRoof(kit.roofKind, width, depth, height, detail.roofColor);
  roof.updateMatrixWorld(true);
  const wearGeometries: THREE.BufferGeometry[] = [];
  const wearRanges: HouseWearMesh["roof"] = [];
  let wearOffset = 0;
  const addWearPart = (
    geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, baseColor: THREE.Color,
  ) => {
    const cloned = geometry.clone();
    cloned.applyMatrix4(matrix);
    const flat = cloned.index ? cloned.toNonIndexed() : cloned;
    const count = flat.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = baseColor.r;
      colors[i * 3 + 1] = baseColor.g;
      colors[i * 3 + 2] = baseColor.b;
    }
    flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    wearGeometries.push(flat);
    const range = { start: wearOffset, count, baseColor: baseColor.clone() };
    wearOffset += count;
    return range;
  };
  const wallRange = addWearPart(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.Matrix4().makeTranslation(0, height / 2, 0),
    new THREE.Color(wallColor),
  );
  roof.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (mesh.isMesh && mat && "color" in mat) {
      // Matriz no referencial da casa (o grupo do telhado está em y=height).
      const matrix = new THREE.Matrix4().makeTranslation(0, height, 0)
        .multiply(new THREE.Matrix4().compose(mesh.position, mesh.quaternion, mesh.scale));
      wearRanges.push(addWearPart(mesh.geometry, matrix, mat.color));
    }
  });
  const wearMesh = new THREE.Mesh(
    mergeColoredGeometries(wearGeometries),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  );
  wearMesh.castShadow = true;
  wearMesh.receiveShadow = true;
  wearMesh.userData.noMerge = true; // desgaste recolore: fora da fusão estática
  group.add(wearMesh);
  houseWearMeshes.set(house.id, {
    mesh: wearMesh, wall: wallRange, roof: wearRanges, lastCondition: -1,
  });
  const houseBatch = new GeoBatch();
  houseBatch.box(width + 0.35, 0.42, depth + 0.35, 0x9a9186, 0, 0.21, 0);
  houseBatch.box(width + 0.55, 0.16, depth + 0.55, 0x5d5049, 0, height - 0.02, 0);
  if (detail.hasChimney) {
    group.add(box(0.28, 0.95, 0.28, 0x90a4ae, width * 0.28, height + 0.95, 0.15));
  }
  const frontZ = -depth / 2 - 0.03;
  // Porta maior e colorida por família + moldura clara (Fase K).
  houseBatch.box(1.15, 2.15, 0.1, 0xf5f0e1, 0, 1.08, frontZ + 0.01);
  houseBatch.box(0.95, 2.0, 0.12, detail.awningColor, 0, 1.0, frontZ - 0.01);
  houseBatch.sphere(0.055, 0xf9a825, 0.32, 1.02, frontZ - 0.1);
  // Caminho de pedras da porta até a calçada.
  for (let i = 0; i < 4; i += 1) {
    houseBatch.box(0.95, 0.07, 0.62, i % 2 ? 0xcabfa8 : 0xbfb096, 0, 0.035, frontZ - 0.75 - i * 0.78);
  }
  // Caixa de correio com plaquinha de posse (v0.23.0): a cor muda com a
  // compra — verde casa própria, cinza alugada (applyHouseConditions).
  const plaqueMaterial = new THREE.MeshStandardMaterial({ color: 0x9e9e9e, roughness: 0.6 });
  housePlaqueMaterials.set(house.id, plaqueMaterial);
  const mailPost = box(0.08, 0.55, 0.08, 0x6d4c41, width / 2 + 0.3, 0.28, frontZ - 0.85);
  mailPost.userData.viewLayer = "detalhe";
  group.add(mailPost);
  const mailBox = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.2), plaqueMaterial);
  mailBox.position.set(width / 2 + 0.3, 0.66, frontZ - 0.85);
  mailBox.castShadow = true;
  mailBox.userData.viewLayer = "detalhe";
  group.add(mailBox);
  // Janelas da frente (a porta fica no lado -z, o mesmo de houseDoor).
  [-width / 4, width / 4].forEach((x, windowIndex) => {
    houseBatch.box(1.05, 1.15, 0.09, 0xf5f0e1, x, height * 0.55, frontZ + 0.01);
    group.add(glowBox(0.85, 0.95, 0.08, detail.litWindows[windowIndex], x, height * 0.55, frontZ - 0.02));
    houseBatch.box(0.07, 0.95, 0.1, 0xf5f0e1, x, height * 0.55, frontZ - 0.03);
    // Persianas na cor do toldo da família.
    houseBatch.box(0.34, 1.05, 0.07, detail.awningColor, x - 0.72, height * 0.55, frontZ);
    houseBatch.box(0.34, 1.05, 0.07, detail.awningColor, x + 0.72, height * 0.55, frontZ);
    houseBatch.box(1.15, 0.09, 0.2, 0xd7ccc8, x, height * 0.55 - 0.62, frontZ - 0.04);
  });
  // Manchas de umidade da fachada (opacidade pela condição, Fase K).
  const stainMaterial = new THREE.MeshStandardMaterial({
    color: 0x5d5049, transparent: true, opacity: 0, roughness: 1, depthWrite: false,
  });
  houseStainMaterials.set(house.id, stainMaterial);
  for (const [sx, sy, sw, sh] of [
    [-width * 0.32, 0.75, 1.5, 1.5], [width * 0.3, height - 0.65, 1.9, 1.1],
    [width * 0.05, 0.45, 2.4, 0.8],
  ] as const) {
    const stain = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), stainMaterial);
    stain.position.set(sx, sy, frontZ - 0.045);
    stain.rotation.y = Math.PI;
    stain.renderOrder = 1;
    group.add(stain);
  }
  // RF-31 (v0.25.0): toldo inclinado sobre a janela da direita e caixa de
  // ar-condicionado com grade na parede lateral direita.
  if (detail.hasAwning) {
    const awning = box(width * 0.42, 0.07, 0.55, detail.awningColor, width / 4, height * 0.55 + 0.42, frontZ - 0.24);
    awning.rotation.x = 0.42;
    awning.userData.viewLayer = "detalhe";
    group.add(awning);
  }
  if (detail.hasAirConditioner) {
    const acGroup = new THREE.Group();
    acGroup.position.set(width / 2 + 0.14, height * 0.62, 0.2);
    acGroup.userData.viewLayer = "detalhe";
    acGroup.add(box(0.26, 0.5, 0.62, 0xcfd8dc));
    acGroup.add(box(0.05, 0.38, 0.5, 0x546e7a, 0.15, 0, 0));
    group.add(acGroup);
  }
  // Degrau da porta e varanda do kit modular (Fase E).
  group.add(box(0.75, 0.12, 0.4, 0xbcaaa4, 0, 0.06, frontZ - 0.18));
  if (detail.hasPorch || kit.porchKind !== "nenhuma") {
    group.add(createPorch(kit.porchKind === "nenhuma" ? "aberta" : kit.porchKind, width, frontZ, detail.roofColor));
  }
  // Jardim/quintal e cerca do kit modular (Fase E): o jardim antigo vira
  // peça do kit (grama/flores/horta/pedras) e a cerca tem 4 estilos.
  if (detail.hasGarden) {
    group.add(createYard(kit.yardKind, width, frontZ, index));
    for (const x of [-width / 2 - 0.15, width / 2 + 0.15]) {
      const bush = createBush(0.24);
      bush.position.set(x, 0.22, frontZ - 0.85);
      bush.userData.viewLayer = "detalhe";
      group.add(bush);
    }
    group.add(createFence(kit.fenceKind, width, frontZ - 1.3, detail.fenceColor));
  }
  if (detail.hasGarage) {
    // Garagem simples ao lado da casa: caixa baixa, telha plana e portão na frente.
    // Fica na faixa da casa (z da porta para trás), onde os caminhos não passam.
    const garageX = detail.garageSide * (width / 2 + 0.85);
    const garage = new THREE.Group();
    garage.position.set(garageX, 0, 0.15);
    garage.userData.viewLayer = "detalhe";
    garage.add(box(1.5, 1.15, depth * 0.9, detail.wallColor));
    garage.add(box(1.66, 0.14, depth * 0.9 + 0.2, detail.roofColor, 0, 1.22, 0));
    garage.add(box(1.1, 0.85, 0.08, 0x546e7a, 0, 0.43, -depth * 0.45 - 0.03));
    group.add(garage);
  }
  if (detail.treeKind !== "none") {
    // Fase E (§8.3.3): árvore por espécie, não só redonda/pinheiro.
    const tree = createSpeciesTree(treeSpeciesForSpot(house.x, house.z));
    // Com garagem à direita, a árvore muda para o lado esquerdo para não nascer dentro dela.
    const treeSide = detail.hasGarage && detail.garageSide === 1 ? -1 : 1;
    tree.position.set(treeSide * (width / 2 + 0.95), 0, -depth / 2 + 0.5);
    tree.userData.viewLayer = "detalhe";
    group.add(tree);
  }
  group.add(houseBatch.build());
  // Andaime da reforma (v0.34.0): dois postes, tábua e plaquinha laranja na
  // frente da casa; nasce oculto e só aparece enquanto houver reforma.
  const scaffold = new THREE.Group();
  scaffold.position.set(-width / 2 - 0.35, 0, frontZ - 0.35);
  scaffold.userData.viewLayer = "detalhe";
  scaffold.visible = false;
  scaffold.add(box(0.09, 1.5, 0.09, 0xe65100, 0, 0.75, 0));
  scaffold.add(box(0.09, 1.5, 0.09, 0xe65100, 0.7, 0.75, 0));
  scaffold.add(box(0.85, 0.07, 0.3, 0x8d6e63, 0.35, 1.05, 0));
  scaffold.add(box(0.5, 0.34, 0.05, 0xff9800, 0.35, 1.45, 0));
  group.add(scaffold);
  houseScaffoldGroups.set(house.id, scaffold);
  return group;
}

function createBusStop() {
  const group = new THREE.Group();
  // Placa do ponto (poste + chapa azul), banco e cobertura simples.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8), material(0x37474f));
  pole.position.set(-1.15, 1.05, -0.35);
  pole.castShadow = true;
  group.add(pole);
  group.add(box(0.55, 0.55, 0.07, 0x1565c0, -1.15, 1.95, -0.35));
  const bench = createBench();
  bench.position.set(0.25, 0, -0.3);
  group.add(bench);
  for (const x of [-0.7, 1.2]) {
    group.add(box(0.09, 1.7, 0.09, 0x37474f, x, 0.85, -0.62));
  }
  group.add(box(2.3, 0.09, 1.0, 0x90a4ae, 0.25, 1.78, -0.3));
  return group;
}

function createTrashBin() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.55, 12), material(0x2e7d32));
  body.position.y = 0.28;
  body.castShadow = true;
  group.add(body);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.09, 12), material(0x1b5e20));
  lid.position.y = 0.6;
  lid.castShadow = true;
  group.add(lid);
  return group;
}

/** Placa de rua (RF-31, v0.25.0): poste escuro + chapa verde dupla-face. */
function createStreetSign() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 8), material(0x37474f));
  pole.position.y = 0.85;
  pole.castShadow = true;
  group.add(pole);
  group.add(box(0.95, 0.34, 0.06, 0x2e7d32, 0, 1.55, 0));
  group.add(box(0.95, 0.1, 0.07, 0xf5f5f5, 0, 1.55, 0));
  return group;
}

/** Parquinho (RF-31, v0.25.0): piso emborrachado, escorregador com escada,
 *  balanço de dois assentos e gangorra. Cenário por enquanto (ninguém brinca
 *  ainda — rotina de lazer é fatia futura); fica na camada "detalhe". */
function createPlayground() {
  const rect = playgroundRect();
  const group = new THREE.Group();
  group.position.set(rect.x, 0, rect.z);
  const floor = box(rect.width, 0.05, rect.depth, 0xef9a9a, 0, 0.025, 0);
  floor.castShadow = false;
  group.add(floor);
  // Escorregador: torre com escada à esquerda e rampa vermelha inclinada.
  const slide = new THREE.Group();
  slide.position.set(-rect.width / 2 + 0.55, 0, -0.55);
  slide.add(box(0.7, 1.1, 0.7, 0x5d4037, 0, 0.55, 0));
  for (let step = 0; step < 3; step += 1) {
    slide.add(box(0.5, 0.09, 0.24, 0x8d6e63, -0.55, 0.25 + step * 0.32, 0.12));
  }
  const ramp = box(1.35, 0.09, 0.5, 0xe53935, 0.85, 0.55, 0);
  ramp.rotation.z = -0.62;
  slide.add(ramp);
  group.add(slide);
  // Balanço: dois postes, barra superior e dois assentos suspensos.
  const swing = new THREE.Group();
  swing.position.set(rect.width / 2 - 0.8, 0, -0.55);
  for (const x of [-0.65, 0.65]) {
    swing.add(box(0.09, 1.45, 0.09, 0x546e7a, x, 0.72, 0));
  }
  swing.add(box(1.45, 0.09, 0.09, 0x546e7a, 0, 1.45, 0));
  for (const x of [-0.35, 0.35]) {
    swing.add(box(0.45, 0.07, 0.22, 0xf9a825, x, 0.55, 0));
    for (const chainX of [-0.16, 0.16]) {
      swing.add(box(0.04, 0.85, 0.04, 0x90a4ae, x + chainX, 1.0, 0));
    }
  }
  group.add(swing);
  // Gangorra: fulcro triangular e prancha inclinada com assentos nas pontas.
  const seesaw = new THREE.Group();
  seesaw.position.set(0, 0, 0.75);
  const fulcrum = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.45, 4), material(0x1565c0));
  fulcrum.position.y = 0.22;
  fulcrum.rotation.y = Math.PI / 4;
  fulcrum.castShadow = true;
  seesaw.add(fulcrum);
  const plank = box(1.9, 0.08, 0.3, 0xfb8c00, 0, 0.52, 0);
  plank.rotation.z = 0.16;
  seesaw.add(plank);
  for (const x of [-0.8, 0.8]) {
    seesaw.add(box(0.3, 0.08, 0.34, 0x37474f, x, 0.52 + (x < 0 ? 0.13 : -0.13), 0));
  }
  group.add(seesaw);
  return group;
}

function createResource(kind: ResourceKind, radius: number) {
  const group = new THREE.Group();
  if (kind === "wood") {
    group.add(box(0.22, 0.8, 0.22, 0x795548, 0, 0.4, 0));
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.7, 8), material(0x2e7d32));
    leaves.position.y = 1.55; leaves.castShadow = true; group.add(leaves);
  } else if (kind === "water") {
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.08, 24), material(0x4fc3f7));
    pond.position.y = 0.05; pond.receiveShadow = true; group.add(pond);
  } else if (kind === "fertile") {
    group.add(box(radius * 1.7, 0.08, radius * 1.3, 0x9ccc65, 0, 0.05, 0));
  } else {
    const colors = { stone: 0x90a4ae, ore: 0xb87333, coal: 0x263238 } as const;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.72), material(colors[kind]));
    rock.position.y = radius * 0.45; rock.castShadow = true; group.add(rock);
  }
  return group;
}

/** Entorno da ilha (Fase 0.5, v0.15.0): mar ao redor, faixa de areia sob a
 *  cidade e os picos mais altos da grade de elevação da seed como colinas ao
 *  longe. O núcleo continua a laje atual — a ilha completa aparece quando o
 *  zoom por níveis chegar; aqui o mar/praia já lêem "ilha" na rua. */
function addIslandSurroundings(scene: THREE.Scene, grid: TerrainGrid) {
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(grid.widthUnits + 240, grid.depthUnits + 240),
    material(0x2e86c1),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.45;
  sea.name = "mar";
  scene.add(sea);
  // Laje de terra sob a cidade (a "praia" antiga virou terreno: a cidade
  // não fica mais na areia; o mar só aparece no zoom de ilha/arquipélago).
  const ground = box(cityLayout.width + 7, 0.18, cityLayout.depth + 7, 0x7a9e4f, 0, -0.18, 0);
  ground.castShadow = false;
  ground.name = "terreno";
  scene.add(ground);

  // Hidrologia e segunda ilha (Fase 0.5, v0.31.0): o rio desce do pico até a
  // foz, o lago fica fora do núcleo e a Ilha da Gaivota aparece a leste, a
  // 6 km de mar — visível nos níveis ilha/arquipélago do zoom por níveis.
  const hydro = hydrologyForSeed(grid.seed);
  for (let i = 0; i + 1 < hydro.river.length; i += 1) {
    const a = hydro.river[i];
    const b = hydro.river[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z) + 0.9;
    const stretch = box(length, 0.05, 1.7, 0x3d9bd6, (a.x + b.x) / 2, 0.02, (a.z + b.z) / 2);
    stretch.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    stretch.castShadow = false;
    stretch.name = "rio";
    scene.add(stretch);
  }
  const lake = new THREE.Mesh(new THREE.CircleGeometry(hydro.lakeRadiusUnits, 24), material(0x3d9bd6));
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(hydro.lakeX, 0.02, hydro.lakeZ);
  lake.name = "lago";
  scene.add(lake);
  {
    const island = secondaryIslandSummaryForSeed(grid.seed);
    const islandGrid = secondaryIslandGridForSeed(grid.seed);
    const sand = new THREE.Mesh(new THREE.CircleGeometry(islandGrid.widthUnits / 2, 32), material(0xe8d8a8));
    sand.rotation.x = -Math.PI / 2;
    sand.scale.set(1, islandGrid.depthUnits / islandGrid.widthUnits, 1);
    sand.position.set(island.centerX, -0.3, island.centerZ);
    sand.name = "ilha-secundaria-praia";
    scene.add(sand);
    const green = new THREE.Mesh(new THREE.CircleGeometry(islandGrid.widthUnits / 2 - 4, 32), material(0x77b255));
    green.rotation.x = -Math.PI / 2;
    green.scale.set(1, (islandGrid.depthUnits - 8) / (islandGrid.widthUnits - 8), 1);
    green.position.set(island.centerX, -0.2, island.centerZ);
    green.name = "ilha-secundaria";
    scene.add(green);
    const peakHeight = Math.min(9, Math.max(2.5, island.peakMeters / 40));
    const peak = new THREE.Mesh(new THREE.ConeGeometry(9, peakHeight, 7), material(0x6d8f5a));
    peak.position.set(island.centerX, peakHeight / 2 - 0.2, island.centerZ);
    peak.castShadow = true;
    peak.name = "ilha-secundaria-pico";
    scene.add(peak);
    // Povoado da segunda cidade (Fase 7, v0.43.0): casinhas e um píer na
    // costa oeste da ilha, visíveis só depois da fundação (applySecondCity).
    // Na v0.45.0 o povoado tem até 12 casinhas (SETTLEMENT_HOUSE_SPOTS) e
    // ganha mercado (3 casas) e escolinha (6 casas) conforme cresce.
    const settlement = new THREE.Group();
    settlement.name = "segunda-cidade";
    settlement.visible = false;
    const settlementColors = [0xe8b48a, 0x9fc3e0, 0xd9e6a3, 0xe0a3a3, 0xc9b8e0, 0xa3d9c9, 0xe8c48a, 0xb8d9a3, 0xd9a3c9, 0xa3b8e0, 0xe0d9a3, 0xc9a3a3];
    for (let i = 0; i < SETTLEMENT_HOUSE_SPOTS.length; i += 1) {
      const [dx, dz] = SETTLEMENT_HOUSE_SPOTS[i];
      const hut = box(2.2, 1.6, 2, settlementColors[i % settlementColors.length], island.centerX + dx, 0.8, island.centerZ + dz);
      hut.name = "segunda-cidade-casa";
      settlement.add(hut);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 4), material(0x8d5a3b));
      roof.position.set(island.centerX + dx, 2.1, island.centerZ + dz);
      roof.rotation.y = Math.PI / 4;
      roof.name = "segunda-cidade-telhado";
      settlement.add(roof);
    }
    {
      const [mx, mz] = SETTLEMENT_MARKET_SPOT;
      const market = new THREE.Group();
      market.name = "segunda-cidade-mercado";
      market.visible = false;
      const stall = box(3.2, 1.8, 2.4, 0xd9b48a, island.centerX + mx, 0.9, island.centerZ + mz);
      stall.name = "segunda-cidade-mercado-loja";
      market.add(stall);
      const awning = box(3.6, 0.15, 1.2, 0xc0392b, island.centerX + mx, 1.9, island.centerZ + mz - 1.4);
      awning.name = "segunda-cidade-mercado-toldo";
      market.add(awning);
      settlement.add(market);
      // Bandeirolas da festa do povoado (v0.59.0, Fase 7): 4 mastros com
      // bandeira colorida nos cantos da barraca do mercado — o cliente
      // mostra/esconde em applySecondCity, só nos dias 15–16 do mês.
      const festival = new THREE.Group();
      festival.name = "segunda-cidade-festa";
      festival.visible = false;
      const festivalColors = [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12] as const;
      [[-1.7, -1.3], [1.7, -1.3], [-1.7, 1.3], [1.7, 1.3]].forEach(([dx, dz], index) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), material(0x8d8d8d));
        pole.position.set(island.centerX + mx + dx, 1.2, island.centerZ + mz + dz);
        pole.name = "segunda-cidade-festa-mastro";
        festival.add(pole);
        const flag = box(0.55, 0.35, 0.05, festivalColors[index], island.centerX + mx + dx + 0.3, 2.2, island.centerZ + mz + dz);
        flag.name = "segunda-cidade-festa-bandeira";
        festival.add(flag);
      });
      settlement.add(festival);
      const [sx, sz] = SETTLEMENT_SCHOOL_SPOT;
      const school = new THREE.Group();
      school.name = "segunda-cidade-escola";
      school.visible = false;
      const schoolHouse = box(3.4, 2, 2.6, 0xf5e6a3, island.centerX + sx, 1, island.centerZ + sz);
      schoolHouse.name = "segunda-cidade-escola-predio";
      school.add(schoolHouse);
      const schoolRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 4), material(0x5a7d8d));
      schoolRoof.position.set(island.centerX + sx, 2.6, island.centerZ + sz);
      schoolRoof.rotation.y = Math.PI / 4;
      schoolRoof.name = "segunda-cidade-escola-telhado";
      school.add(schoolRoof);
      settlement.add(school);
      // Plaquinha da merenda (v0.59.0, Fase 7): toldo verde na frente da
      // escolinha, visível só quando a merenda está ativa — o cliente
      // mostra/esconde em applySecondCity, pela qualidade da escolinha.
      const schoolLunch = new THREE.Group();
      schoolLunch.name = "segunda-cidade-escola-merenda";
      schoolLunch.visible = false;
      const lunchAwning = box(3.6, 0.15, 1.1, 0x27ae60, island.centerX + sx, 1.9, island.centerZ + sz - 1.4);
      lunchAwning.name = "segunda-cidade-escola-merenda-toldo";
      schoolLunch.add(lunchAwning);
      const lunchSign = box(1.2, 0.5, 0.08, 0x27ae60, island.centerX + sx, 1.5, island.centerZ + sz - 1.45);
      lunchSign.name = "segunda-cidade-escola-merenda-placa";
      schoolLunch.add(lunchSign);
      settlement.add(schoolLunch);
      // Prefeitura do povoado (v0.46.0, Fase 7): prédio creme de telhado azul
      // com mastro e bandeira vermelha no canto sudeste do pátio — visível
      // desde a fundação, como o governo local existe desde o primeiro dia.
      const [tx, tz] = SETTLEMENT_TOWNHALL_SPOT;
      const townhall = new THREE.Group();
      townhall.name = "segunda-cidade-prefeitura";
      const hall = box(3, 2.4, 2.6, 0xf5e6c8, island.centerX + tx, 1.2, island.centerZ + tz);
      hall.name = "segunda-cidade-prefeitura-predio";
      townhall.add(hall);
      const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.2, 4), material(0x5a7d8d));
      hallRoof.position.set(island.centerX + tx, 3, island.centerZ + tz);
      hallRoof.rotation.y = Math.PI / 4;
      hallRoof.name = "segunda-cidade-prefeitura-telhado";
      townhall.add(hallRoof);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), material(0x8d8d8d));
      pole.position.set(island.centerX + tx + 1.8, 3.2, island.centerZ + tz);
      pole.name = "segunda-cidade-prefeitura-mastro";
      townhall.add(pole);
      const flag = box(0.9, 0.5, 0.05, 0xc0392b, island.centerX + tx + 2.3, 3.8, island.centerZ + tz);
      flag.name = "segunda-cidade-prefeitura-bandeira";
      townhall.add(flag);
      settlement.add(townhall);
      // Prédio de produção do povoado (v0.47.0, Fase 7): uma variante por
      // especialização, sempre no mesmo lote — o cliente mostra só a da
      // especialização da cidade fundada (applySecondCity).
      const [px, pz] = SETTLEMENT_PRODUCTION_SPOT;
      const production = new THREE.Group();
      production.name = "segunda-cidade-producao";
      {
        const galpao = new THREE.Group();
        galpao.name = "segunda-cidade-producao-industrial";
        galpao.visible = false;
        const shed = box(3.4, 2.2, 2.6, 0x9a9a9a, island.centerX + px, 1.1, island.centerZ + pz);
        shed.name = "segunda-cidade-producao-predio";
        galpao.add(shed);
        const shedRoof = box(3.6, 0.2, 2.8, 0x5a5a5a, island.centerX + px, 2.3, island.centerZ + pz);
        shedRoof.name = "segunda-cidade-producao-telhado";
        galpao.add(shedRoof);
        const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 1.6, 8), material(0x7a4a3a));
        chimney.position.set(island.centerX + px + 1.2, 3, island.centerZ + pz - 0.8);
        chimney.name = "segunda-cidade-producao-chamine";
        galpao.add(chimney);
        production.add(galpao);
        const celeiro = new THREE.Group();
        celeiro.name = "segunda-cidade-producao-agricola";
        celeiro.visible = false;
        const barn = box(3.2, 2, 2.4, 0x8d5a3b, island.centerX + px, 1, island.centerZ + pz);
        barn.name = "segunda-cidade-producao-predio";
        celeiro.add(barn);
        const barnRoof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.3, 4), material(0x6b4423));
        barnRoof.position.set(island.centerX + px, 2.6, island.centerZ + pz);
        barnRoof.rotation.y = Math.PI / 4;
        barnRoof.name = "segunda-cidade-producao-telhado";
        celeiro.add(barnRoof);
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 10), material(0xd9d9d9));
        silo.position.set(island.centerX + px + 2.2, 1.3, island.centerZ + pz + 0.6);
        silo.name = "segunda-cidade-producao-silo";
        celeiro.add(silo);
        production.add(celeiro);
        const pousada = new THREE.Group();
        pousada.name = "segunda-cidade-producao-turistica";
        pousada.visible = false;
        const inn = box(3.4, 2.2, 2.6, 0xf5f5f5, island.centerX + px, 1.1, island.centerZ + pz);
        inn.name = "segunda-cidade-producao-predio";
        pousada.add(inn);
        const innRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 4), material(0x5a7d8d));
        innRoof.position.set(island.centerX + px, 2.8, island.centerZ + pz);
        innRoof.rotation.y = Math.PI / 4;
        innRoof.name = "segunda-cidade-producao-telhado";
        pousada.add(innRoof);
        const innAwning = box(3.6, 0.15, 1.1, 0xc0392b, island.centerX + px, 1.9, island.centerZ + pz - 1.4);
        innAwning.name = "segunda-cidade-producao-toldo";
        pousada.add(innAwning);
        production.add(pousada);
        const deposito = new THREE.Group();
        deposito.name = "segunda-cidade-producao-residencial";
        deposito.visible = false;
        const depot = box(3, 2, 2.4, 0xd9c9a3, island.centerX + px, 1, island.centerZ + pz);
        depot.name = "segunda-cidade-producao-predio";
        deposito.add(depot);
        const depotRoof = box(3.2, 0.2, 2.6, 0x8d7a5a, island.centerX + px, 2.1, island.centerZ + pz);
        depotRoof.name = "segunda-cidade-producao-telhado";
        deposito.add(depotRoof);
        const depotBox = box(1.2, 0.9, 1, 0xb8a888, island.centerX + px - 2, 0.45, island.centerZ + pz + 0.8);
        depotBox.name = "segunda-cidade-producao-caixa";
        deposito.add(depotBox);
        production.add(deposito);
        // Andaime da transição de vocação (v0.54.0, Fase 7): durante a obra
        // de 30 dias o prédio de produção fica com o andaime laranja —
        // o cliente mostra/esconde em applySecondCity.
        const scaffold = new THREE.Group();
        scaffold.name = "segunda-cidade-producao-andaime";
        scaffold.visible = false;
        for (const [dx, dz] of [[-1.9, -1.5], [1.9, -1.5], [-1.9, 1.5], [1.9, 1.5]] as const) {
          const pole = box(0.12, 3, 0.12, 0xe67e22, island.centerX + px + dx, 1.5, island.centerZ + pz + dz);
          pole.name = "segunda-cidade-producao-andaime-poste";
          scaffold.add(pole);
        }
        const plank = box(4, 0.12, 0.5, 0xe67e22, island.centerX + px, 2.6, island.centerZ + pz - 1.5);
        plank.name = "segunda-cidade-producao-andaime-prancha";
        scaffold.add(plank);
        production.add(scaffold);
      }
      settlement.add(production);
      // Obras do povoado (v0.53.0, Fase 7): um grupo por obra do catálogo,
      // oculto até a obra ficar pronta ou entrar em andamento
      // (applySecondCity) — poço, praça, ponte, mercado coberto, farol e
      // estrada de terra, nas posições de SETTLEMENT_WORK_SPOTS.
      const settlementWorkGroups: Record<SettlementWorkId, THREE.Group> = {
        poco: new THREE.Group(),
        praca: new THREE.Group(),
        ponte: new THREE.Group(),
        "mercado-coberto": new THREE.Group(),
        farol: new THREE.Group(),
        estrada: new THREE.Group(),
      };
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS.poco;
        const well = settlementWorkGroups.poco;
        well.name = "segunda-cidade-obra-poco";
        well.visible = false;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.8, 10), material(0x9e9e9e));
        ring.position.set(island.centerX + wx, 0.4, island.centerZ + wz);
        ring.castShadow = true;
        well.add(ring);
        const water = new THREE.Mesh(new THREE.CircleGeometry(0.55, 12), material(0x3d9bd6));
        water.rotation.x = -Math.PI / 2;
        water.position.set(island.centerX + wx, 0.72, island.centerZ + wz);
        well.add(water);
        for (const side of [-0.6, 0.6]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), material(0x795548));
          post.position.set(island.centerX + wx + side, 0.7, island.centerZ + wz);
          well.add(post);
        }
        const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1, 0.6, 4), material(0x8d5a3b));
        wellRoof.position.set(island.centerX + wx, 1.7, island.centerZ + wz);
        wellRoof.rotation.y = Math.PI / 4;
        well.add(wellRoof);
        settlement.add(well);
      }
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS.praca;
        const square = settlementWorkGroups.praca;
        square.name = "segunda-cidade-obra-praca";
        square.visible = false;
        const paving = box(5, 0.06, 5, 0xcfd8dc, island.centerX + wx, 0.03, island.centerZ + wz);
        paving.castShadow = false;
        square.add(paving);
        const tree = createTree("round");
        tree.position.set(island.centerX + wx - 1.6, 0, island.centerZ + wz - 1.4);
        square.add(tree);
        const bench = createBench();
        bench.position.set(island.centerX + wx + 1.4, 0, island.centerZ + wz + 1.4);
        bench.rotation.y = -Math.PI / 4;
        square.add(bench);
        settlement.add(square);
      }
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS.ponte;
        const bridge = settlementWorkGroups.ponte;
        bridge.name = "segunda-cidade-obra-ponte";
        bridge.visible = false;
        const stream = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.6), material(0x3d9bd6));
        stream.rotation.x = -Math.PI / 2;
        stream.position.set(island.centerX + wx, 0.02, island.centerZ + wz);
        bridge.add(stream);
        for (let i = 0; i < 5; i += 1) {
          const plank = box(0.7, 0.12, 1.8, 0x8d6e4a, island.centerX + wx - 1.4 + i * 0.7, 0.35, island.centerZ + wz);
          bridge.add(plank);
        }
        for (const side of [-0.8, 0.8]) {
          const rail = box(3.6, 0.08, 0.08, 0x795548, island.centerX + wx, 0.75, island.centerZ + wz + side);
          bridge.add(rail);
        }
        settlement.add(bridge);
      }
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS["mercado-coberto"];
        const cover = settlementWorkGroups["mercado-coberto"];
        cover.name = "segunda-cidade-obra-mercado-coberto";
        cover.visible = false;
        const roof = box(4.4, 0.15, 3.4, 0x5d4037, island.centerX + wx, 2.7, island.centerZ + wz);
        cover.add(roof);
        for (const [dx, dz] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]] as const) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.7, 6), material(0x795548));
          post.position.set(island.centerX + wx + dx, 1.35, island.centerZ + wz + dz);
          cover.add(post);
        }
        settlement.add(cover);
      }
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS.farol;
        const lighthouse = settlementWorkGroups.farol;
        lighthouse.name = "segunda-cidade-obra-farol";
        lighthouse.visible = false;
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 5, 10), material(0xf5f5f5));
        tower.position.set(island.centerX + wx, 2.5, island.centerZ + wz);
        tower.castShadow = true;
        lighthouse.add(tower);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.78, 0.7, 10), material(0xc0392b));
        band.position.set(island.centerX + wx, 3.8, island.centerZ + wz);
        lighthouse.add(band);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lampLightMaterial);
        lamp.position.set(island.centerX + wx, 5.3, island.centerZ + wz);
        lighthouse.add(lamp);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.7, 8), material(0xc0392b));
        cap.position.set(island.centerX + wx, 5.9, island.centerZ + wz);
        lighthouse.add(cap);
        settlement.add(lighthouse);
      }
      {
        const [wx, wz] = SETTLEMENT_WORK_SPOTS.estrada;
        const road = settlementWorkGroups.estrada;
        road.name = "segunda-cidade-obra-estrada";
        road.visible = false;
        const dirt = box(72, 0.05, 1.8, 0xa1887f, island.centerX + wx, 0.03, island.centerZ + wz);
        dirt.castShadow = false;
        road.add(dirt);
        // Estrada mantida (v0.60.0, Fase 7): só aparece quando o serviço
        // de manutenção está ativo — faixa compactada clara sobre a terra,
        // dois trilhos de roda escuros e pedras de borda nas laterais.
        // É filha da obra, então some junto quando a obra não existe
        // (applySecondCity controla a visibilidade dela pelo estado).
        const maintained = new THREE.Group();
        maintained.name = "segunda-cidade-estrada-mantida";
        maintained.visible = false;
        const compacted = box(72, 0.06, 2.4, 0xcbb59a, island.centerX + wx, 0.06, island.centerZ + wz);
        compacted.castShadow = false;
        maintained.add(compacted);
        for (const trackZ of [-0.55, 0.55]) {
          const track = box(72, 0.02, 0.4, 0x8d7b68, island.centerX + wx, 0.1, island.centerZ + wz + trackZ);
          track.castShadow = false;
          maintained.add(track);
        }
        for (let x = -33; x <= 33; x += 6) {
          for (const edgeZ of [-1.35, 1.35]) {
            const stone = box(0.3, 0.15, 0.3, 0x9e9e9e, island.centerX + wx + x, 0.08, island.centerZ + wz + edgeZ);
            stone.castShadow = false;
            maintained.add(stone);
          }
        }
        road.add(maintained);
        settlement.add(road);
      }
    }
    const pier = box(10, 0.25, 1.6, 0x8d6e4a, island.centerX - 58, 0.1, island.centerZ + 20);
    pier.name = "segunda-cidade-pier";
    settlement.add(pier);
    // Lampiões do povoado (v0.57.0, Fase 7): na faixa entre as duas fileiras
    // de casinhas — só aparecem quando a iluminação pública está ativa
    // (applySecondCity). A cabeça usa lampLightMaterial, então acende à
    // noite junto com os postes da cidade principal (applyDayNight).
    const lamps = new THREE.Group();
    lamps.name = "segunda-cidade-lampioes";
    lamps.visible = false;
    for (const [lx, lz] of SETTLEMENT_LAMP_SPOTS) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.4, 6), material(0x3d3d3d));
      pole.position.set(island.centerX + lx, 0.7, island.centerZ + lz);
      pole.name = "segunda-cidade-lampiao-poste";
      lamps.add(pole);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lampLightMaterial);
      head.position.set(island.centerX + lx, 1.55, island.centerZ + lz);
      head.name = "segunda-cidade-lampiao-luz";
      lamps.add(head);
    }
    settlement.add(lamps);
    scene.add(settlement);
  }

  const peaks: { x: number; z: number; elevationMeters: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const wx = (col + 0.5) * grid.cellUnits - grid.widthUnits / 2;
      const wz = (row + 0.5) * grid.cellUnits - grid.depthUnits / 2;
      if (Math.abs(wx) <= 38 || Math.abs(wz) <= 28) continue; // fora do núcleo/cidade
      const sample = terrainAt(grid, wx, wz);
      if (sample.kind === "montanha" || sample.kind === "colina") {
        peaks.push({ x: wx, z: wz, elevationMeters: sample.elevationMeters });
      }
    }
  }
  peaks.sort((a, b) => b.elevationMeters - a.elevationMeters);
  const placed: { x: number; z: number }[] = [];
  for (const peak of peaks) {
    if (placed.length >= 5) break;
    if (placed.some((p) => Math.hypot(p.x - peak.x, p.z - peak.z) < 24)) continue;
    placed.push(peak);
    const height = Math.min(9, Math.max(2.2, peak.elevationMeters / 45));
    const hill = new THREE.Mesh(new THREE.ConeGeometry(7, height, 7), material(0x6d8f5a));
    hill.position.set(peak.x, height / 2 - 0.4, peak.z);
    hill.castShadow = true;
    hill.name = "colina-distante";
    scene.add(hill);
  }
}


/**
 * Fusão estática da cidade (Fase L do PLANO-HUD §7.2.4, v2.0.0):
 * instanciamento e materiais compartilhados de verdade.
 *
 * A cena nasce como sempre (peças nomeadas, camadas, identidade da
 * Fase K) e, no fim da montagem, tudo que é estático e opaco vira
 * malha fundida com cor por vértice: uma malha por (camada, chunk de
 * 120 m, emite/recebe sombra, transparência). O visual é o mesmo —
 * mesma geometria, mesma cor, mesma rugosidade — mas centenas de
 * draw calls (árvores, postes, arbustos, cercas, barris, peças de
 * casa e de prédio, detalhe fundido da K) viram dezenas, e o chunk
 * permite frustum culling e LOD de detalhe por distância ao foco.
 * Cabeças de poste e janelas acesas viram InstancedMesh (o material
 * emissivo compartilhado continua ligando/desligando à noite).
 *
 * Fica fora da fusão, de propósito: o que se move ou muda de cor/
 * opacidade em tempo de execução (copas do vento, barco, segunda
 * cidade dormente, andaimes, marcadores, parede/telhado/mancha/
 * plaquinha de casa pelo desgaste, poças do clima, rótulos e placas
 * com textura). A vegetação do entorno funde por faixa de densidade
 * (40/70/100% da qualidade), então `applyVegetationDensity` continua
 * valendo sem reconstruir a cena.
 */
const STATIC_CHUNK_M = 120;
const MERGE_EXCLUDED_LAYERS = new Set(["obras", "alertas", "escassez", "demanda-moradia"]);

function mergeColoredGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertexCount = 0;
  const parts = geometries.map((geometry) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    vertexCount += flat.getAttribute("position").count;
    return flat;
  });
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const color = new Float32Array(vertexCount * 3);
  let offset = 0;
  for (const part of parts) {
    const count = part.getAttribute("position").count;
    position.set(part.getAttribute("position").array as Float32Array, offset * 3);
    normal.set(part.getAttribute("normal").array as Float32Array, offset * 3);
    const partUv = part.getAttribute("uv");
    if (partUv) uv.set(partUv.array as Float32Array, offset * 2);
    const partColor = part.getAttribute("color");
    if (partColor) color.set(partColor.array as Float32Array, offset * 3);
    offset += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  merged.setAttribute("color", new THREE.BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

interface StaticBucket {
  geometries: THREE.BufferGeometry[];
  layer?: string;
  castShadow: boolean;
  receiveShadow: boolean;
  transparent: boolean;
  opacity: number;
  roughness: number;
  metalness: number;
  depthWrite: boolean;
  renderOrder: number;
  chunkX: number;
  chunkZ: number;
  vegetationTier?: number;
}

export function mergeStaticCity(scene: THREE.Scene): void {
  scene.updateMatrixWorld(true);
  const excludedMaterials = new Set<THREE.Material>([
    ...houseStainMaterials.values(),
    ...housePlaqueMaterials.values(),
  ]);
  if (puddleMaterialRef) excludedMaterials.add(puddleMaterialRef);
  const scaffoldRoots = new Set<THREE.Object3D>(houseScaffoldGroups.values());
  const buckets = new Map<string, StaticBucket>();
  const instanced = new Map<string, {
    kind: "lamp" | "lit"; layer?: string; castShadow: boolean;
    matrices: THREE.Matrix4[];
  }>();
  const removable: THREE.Object3D[] = [];
  // Índice do pé de vegetação (para a faixa de densidade) antes de fundir.
  const vegetationIndex = new Map<THREE.Object3D, number>();
  if (vegetationGroup) {
    vegetationGroup.children.forEach((child, index) => {
      if (child.userData.vegetationTier === undefined) vegetationIndex.set(child, index);
    });
  }
  const vegetationTotal = Math.max(1, vegetationIndex.size);

  const visit = (
    object: THREE.Object3D,
    layer: string | undefined,
    excluded: boolean,
    vegetationTier: number | undefined,
  ) => {
    const ownLayer = (object.userData.viewLayer as string | undefined) ?? layer;
    const ownExcluded = excluded
      || object.name === "segunda-cidade"
      || object.name === "barco-comercio"
      || scaffoldRoots.has(object)
      || object.userData.noMerge === true;
    let tier = vegetationTier;
    if (object.parent === vegetationGroup && vegetationIndex.has(object)) {
      const fraction = vegetationIndex.get(object)! / vegetationTotal;
      tier = fraction < 0.4 ? 0 : fraction < 0.7 ? 1 : 2;
    }
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !ownExcluded && !object.userData.staticMerged) {
      const mat = mesh.material as THREE.Material;
      const inVegetation = tier !== undefined;
      if ((mat === lampLightMaterial || mat === litWindowMaterial)
        && !(ownLayer && MERGE_EXCLUDED_LAYERS.has(ownLayer))) {
        const kind = mat === lampLightMaterial ? "lamp" : "lit";
        const key = `${kind}|${ownLayer ?? ""}|${mesh.castShadow ? 1 : 0}`;
        let entry = instanced.get(key);
        if (!entry) {
          entry = { kind, layer: ownLayer, castShadow: mesh.castShadow, matrices: [] };
          instanced.set(key, entry);
        }
        // Matriz da instância: mundo × tamanho da peça (geometria unitária).
        mesh.geometry.computeBoundingBox();
        const size = new THREE.Vector3();
        mesh.geometry.boundingBox!.getSize(size);
        const matrix = mesh.matrixWorld.clone()
          .multiply(new THREE.Matrix4().makeScale(
            kind === "lamp" ? size.x / 2 : size.x,
            kind === "lamp" ? size.y / 2 : size.y,
            kind === "lamp" ? size.z / 2 : size.z,
          ));
        entry.matrices.push(matrix);
        removable.push(object);
      } else if (
        mat instanceof THREE.MeshStandardMaterial
        && !Array.isArray(mesh.material)
        && !mat.map
        && mat.emissive.getHex() === 0
        && !excludedMaterials.has(mat)
        && !(ownLayer && MERGE_EXCLUDED_LAYERS.has(ownLayer))
        && !(object.userData.canopy && !inVegetation)
        && mesh.geometry.getAttribute("position")
        && mesh.geometry.getAttribute("normal")
      ) {
        mesh.geometry.computeBoundingBox();
        const center = new THREE.Vector3();
        mesh.geometry.boundingBox!.getCenter(center).applyMatrix4(mesh.matrixWorld);
        const size = new THREE.Vector3();
        mesh.geometry.boundingBox!.getSize(size);
        const worldScale = new THREE.Vector3();
        mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), worldScale);
        const big = Math.max(size.x * Math.abs(worldScale.x), size.z * Math.abs(worldScale.z))
          > STATIC_CHUNK_M * 1.5;
        const chunkX = big ? 0 : Math.floor(center.x / STATIC_CHUNK_M);
        const chunkZ = big ? 0 : Math.floor(center.z / STATIC_CHUNK_M);
        const transparent = mat.transparent && mat.opacity < 1;
        const key = [
          ownLayer ?? "", big ? "big" : `${chunkX},${chunkZ}`,
          mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0,
          transparent ? `t${mat.opacity.toFixed(3)}` : "opaco",
          mat.roughness.toFixed(3), mat.metalness.toFixed(3),
          mat.depthWrite ? 1 : 0, mesh.renderOrder,
          tier === undefined ? "" : `veg${tier}`,
        ].join("|");
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            geometries: [], layer: ownLayer,
            castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow,
            transparent, opacity: transparent ? mat.opacity : 1,
            roughness: mat.roughness, metalness: mat.metalness,
            depthWrite: mat.depthWrite, renderOrder: mesh.renderOrder,
            chunkX, chunkZ, vegetationTier: tier,
          };
          buckets.set(key, bucket);
        }
        const geometry = mesh.geometry.clone();
        geometry.applyMatrix4(mesh.matrixWorld);
        const count = geometry.getAttribute("position").count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i += 1) {
          colors[i * 3] = mat.color.r;
          colors[i * 3 + 1] = mat.color.g;
          colors[i * 3 + 2] = mat.color.b;
        }
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        bucket.geometries.push(geometry);
        removable.push(object);
      }
    }
    for (const child of [...object.children]) {
      visit(child, ownLayer, ownExcluded, tier);
    }
  };
  visit(scene, undefined, false, undefined);
  for (const object of removable) object.parent?.remove(object);

  const vegetationTiers = new Map<number, THREE.Group>();
  const tierGroupFor = (tier: number) => {
    let group = vegetationTiers.get(tier);
    if (!group) {
      group = new THREE.Group();
      group.name = `vegetacao-faixa-${tier}`;
      group.userData.vegetationTier = tier;
      vegetationTiers.set(tier, group);
      vegetationGroup?.add(group);
    }
    return group;
  };
  for (const bucket of buckets.values()) {
    const mesh = new THREE.Mesh(
      mergeColoredGeometries(bucket.geometries),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: bucket.roughness,
        metalness: bucket.metalness,
        transparent: bucket.transparent,
        opacity: bucket.opacity,
        depthWrite: bucket.depthWrite,
      }),
    );
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.renderOrder = bucket.renderOrder;
    mesh.userData.staticMerged = true;
    if (bucket.layer) mesh.userData.viewLayer = bucket.layer;
    mesh.userData.chunkCenter = {
      x: (bucket.chunkX + 0.5) * STATIC_CHUNK_M,
      z: (bucket.chunkZ + 0.5) * STATIC_CHUNK_M,
    };
    mesh.name = `fundido-${bucket.layer ?? "base"}-${bucket.chunkX}-${bucket.chunkZ}`;
    if (bucket.vegetationTier !== undefined && vegetationGroup) {
      tierGroupFor(bucket.vegetationTier).add(mesh);
    } else {
      scene.add(mesh);
    }
  }
  for (const entry of instanced.values()) {
    const geometry = entry.kind === "lamp"
      ? new THREE.SphereGeometry(1, 10, 8)
      : new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(
      geometry,
      entry.kind === "lamp" ? lampLightMaterial : litWindowMaterial,
      entry.matrices.length,
    );
    entry.matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = entry.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.staticMerged = true;
    if (entry.layer) mesh.userData.viewLayer = entry.layer;
    mesh.name = entry.kind === "lamp" ? "postes-instanciados" : "janelas-acesas-instanciadas";
    scene.add(mesh);
  }
  // Detalhe que ficou fora da fusão (copas do vento, andaimes) não pode
  // compartilhar material do cache com o resto da cidade: o fade do
  // detalhe mexeria na opacidade de tudo que tem a mesma cor.
  scene.traverse((object) => {
    if (object.userData.viewLayer !== "detalhe" || object.userData.staticMerged) return;
    object.traverse((child) => {
      const childMesh = child as THREE.Mesh;
      if (!childMesh.isMesh || child.userData.staticMerged) return;
      const mat = childMesh.material as THREE.Material;
      if (mat === litWindowMaterial || mat === lampLightMaterial) return;
      if (child.userData.fadeMaterialOwn) return;
      childMesh.material = mat.clone();
      child.userData.fadeMaterialOwn = true;
    });
  });
  refreshDetailFadeCache(scene);
}

export function createCity(procedural?: ProceduralWorld, seed?: number) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd8ef);
  scene.fog = new THREE.Fog(0x9fd8ef, 60, 120);
  themeHemi = new THREE.HemisphereLight(0xffffff, 0x5d8a4a, 2.4);
  scene.add(themeHemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  themeSun = sun;
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  scene.add(sun.target);

  // RF-32 (v0.41.0): a grade do terreno é gerada uma vez aqui e reusada pela
  // camada de preço da terra, sem regerar a ilha.
  const terrainGrid = seed !== undefined ? generateTerrain(seed) : undefined;
  if (terrainGrid) addIslandSurroundings(scene, terrainGrid);
  scene.add(box(cityLayout.width, 0.25, cityLayout.depth, 0x74a856, 0, -0.13, 0));
  // Grade de ruas com leitura de mapa (Fase K, §6.1): pista de 7 m,
  // calçadas de 2 m com juntas, meio-fio claro, linhas de borda, faixa
  // central tracejada e o nome da rua pintado no chão (legível no
  // nível bairro, sem gastar orçamento de rótulo flutuante). Tudo
  // fundido em lotes por cor: antes cada tracejado era uma malha.
  {
    const roadBatch = new GeoBatch();
    for (const street of streets) {
      const isEW = street.axis === "x";
      const length = isEW ? cityLayout.width : cityLayout.depth;
      const roadY = isEW ? 0.03 : 0.038;
      // Pista e calçadas.
      roadBatch.box(isEW ? length : 7, 0.06, isEW ? 7 : length, 0x3a424b,
        isEW ? 0 : street.at, roadY, isEW ? street.at : 0);
      for (const side of [-4.5, 4.5]) {
        roadBatch.box(isEW ? length : 2, 0.07, isEW ? 2 : length, 0xb9c4c9,
          isEW ? 0 : street.at + side, roadY + 0.015, isEW ? street.at + side : 0);
        // Meio-fio: filete claro e alto entre pista e calçada.
        const curbAt = side > 0 ? 3.62 : -3.62;
        roadBatch.box(isEW ? length : 0.28, 0.13, isEW ? 0.28 : length, 0xdfe6ea,
          isEW ? 0 : street.at + curbAt, roadY + 0.04, isEW ? street.at + curbAt : 0);
        // Linha de borda da pista.
        const edgeAt = side > 0 ? 3.18 : -3.18;
        roadBatch.box(isEW ? length : 0.13, 0.075, isEW ? 0.13 : length, 0xe8e4d8,
          isEW ? 0 : street.at + edgeAt, roadY + 0.012, isEW ? street.at + edgeAt : 0);
      }
      // Faixa central tracejada.
      const dashCount = Math.floor((length - 10) / 12);
      for (let i = 0; i < dashCount; i += 1) {
        const along = -length / 2 + 8 + i * 12;
        roadBatch.box(isEW ? 4.6 : 0.15, 0.075, isEW ? 0.15 : 4.6, 0xf2ead2,
          isEW ? along : street.at, roadY + 0.014, isEW ? street.at : along);
      }
      // Juntas da calçada a cada 8 m (textura de mapa, sem custo de draw).
      for (let along = -length / 2 + 4; along < length / 2 - 2; along += 8) {
        for (const side of [-4.5, 4.5]) {
          roadBatch.box(isEW ? 0.09 : 2, 0.078, isEW ? 2 : 0.09, 0x93a3ab,
            isEW ? along : street.at + side, roadY + 0.016, isEW ? street.at + side : along);
        }
      }
    }
    const roadsGroup = roadBatch.build({ castShadow: false });
    scene.add(roadsGroup);

    // Nome da rua no chão: decalque de texto sobre a pista, perto do
    // centro, orientado ao longo da via.
    for (const street of streets) {
      const isEW = street.axis === "x";
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 160;
      const context = canvas.getContext("2d")!;
      context.font = "800 104px Inter, system-ui, sans-serif";
      const nameWidth = context.measureText(street.name.toUpperCase()).width;
      if (nameWidth > 940) {
        context.font = `800 ${Math.floor(104 * 940 / nameWidth)}px Inter, system-ui, sans-serif`;
      }
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "rgba(20,26,32,0.55)";
      context.fillText(street.name.toUpperCase(), 514, 86);
      context.fillStyle = "rgba(245,245,240,0.92)";
      context.fillText(street.name.toUpperCase(), 512, 80);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(19, 3),
        new THREE.MeshBasicMaterial({
          map: texture, transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2,
        }),
      );
      decal.rotation.x = -Math.PI / 2;
      decal.rotation.z = isEW ? 0 : Math.PI / 2;
      decal.position.set(isEW ? 63 : street.at, 0.085, isEW ? street.at : 63);
      decal.renderOrder = 1;
      scene.add(decal);
    }
  }
  for (const lamp of streetLampPositions()) {
    const lampGroup = createStreetLamp();
    lampGroup.position.set(lamp.x, 0, lamp.z);
    lampGroup.userData.viewLayer = "detalhe";
    scene.add(lampGroup);
  }
  // RF-31 (v0.18.0): pontos de ônibus com abrigo/banco/placa e lixeiras.
  for (const stop of busStopPositions()) {
    const stopGroup = createBusStop();
    stopGroup.position.set(stop.x, 0, stop.z);
    stopGroup.rotation.y = stop.angle;
    stopGroup.userData.viewLayer = "detalhe";
    scene.add(stopGroup);
  }
  for (const bin of trashBinPositions()) {
    const binGroup = createTrashBin();
    binGroup.position.set(bin.x, 0, bin.z);
    binGroup.userData.viewLayer = "detalhe";
    scene.add(binGroup);
  }
  // RF-31 (v0.25.0): placas de rua nos cantos do cruzamento central.
  for (const sign of streetSignPositions()) {
    const signGroup = createStreetSign();
    signGroup.position.set(sign.x, 0, sign.z);
    signGroup.rotation.y = sign.angle;
    signGroup.userData.viewLayer = "detalhe";
    scene.add(signGroup);
  }
  // Fase E (§8.3.3): hidrantes por quarteirão e faixas de pedestre nos
  // cruzamentos da grade — rua com vida, na camada "detalhe".
  for (const hydrant of hydrantPositions()) {
    const hydrantGroup = createHydrant();
    hydrantGroup.position.set(hydrant.x, 0, hydrant.z);
    scene.add(hydrantGroup);
  }
  for (const crosswalk of crosswalkPositions()) {
    const crosswalkGroup = createCrosswalk(crosswalk.axis);
    crosswalkGroup.position.set(crosswalk.x, 0.06, crosswalk.z);
    scene.add(crosswalkGroup);
  }
  // Parquinho a leste da praça (o píer com barco foi adiado para depois da 1.4.0).
  const playground = createPlayground();
  playground.position.y = 0.15;
  scene.add(playground);
  // RF-31 (v0.18.0): quadrazinha com piso, linhas de contorno, meio-campo e círculo central.
  {
    const court = sportsCourtRect();
    const courtGroup = new THREE.Group();
    courtGroup.position.set(court.x, 0.15, court.z);
    const floor = box(court.width, 0.05, court.depth, 0x2e7d6b, 0, 0.025, 0);
    floor.castShadow = false;
    courtGroup.add(floor);
    const line = (w: number, d: number, x: number, z: number) => {
      const strip = box(w, 0.07, d, 0xf5f5f5, x, 0.035, z);
      strip.castShadow = false;
      courtGroup.add(strip);
    };
    line(court.width, 0.12, 0, -court.depth / 2 + 0.06);
    line(court.width, 0.12, 0, court.depth / 2 - 0.06);
    line(0.12, court.depth, -court.width / 2 + 0.06, 0);
    line(0.12, court.depth, court.width / 2 - 0.06, 0);
    line(0.1, court.depth, 0, 0);
    const circle = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 24), material(0xf5f5f5));
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.06;
    courtGroup.add(circle);
    scene.add(courtGroup);
  }

  // Praça como lugar desenhado (Fase K, §6.1): piso em xadrez de pedra,
  // moldura, caminhos em cruz com borda, anel em volta da fonte, fonte
  // com bacia/pedestal/jato, árvores com canteiro e sombra, bancos,
  // canteiros de flores e postes nos cantos. Quadra (oeste) e
  // parquinho (leste) continuam nos lugares de sempre, agora visíveis
  // também no bairro — são parte da identidade da praça.
  {
    const px = cityLayout.plaza.x;
    const pz = cityLayout.plaza.z;
    const plazaBatch = new GeoBatch();
    // Moldura e xadrez de pedra (tons alternados, fundidos).
    plazaBatch.box(cityLayout.plaza.w + 1.2, 0.14, cityLayout.plaza.d + 1.2, 0xa89a80, px, 0.05, pz);
    const tile = 5;
    for (let ix = 0; ix < cityLayout.plaza.w / tile; ix += 1) {
      for (let iz = 0; iz < cityLayout.plaza.d / tile; iz += 1) {
        plazaBatch.box(tile - 0.12, 0.13, tile - 0.12,
          (ix + iz) % 2 ? 0xdcc9a3 : 0xd2bd94,
          px - cityLayout.plaza.w / 2 + tile * (ix + 0.5), 0.065,
          pz - cityLayout.plaza.d / 2 + tile * (iz + 0.5));
      }
    }
    // Caminhos em cruz com borda escura.
    for (const path of plazaPaths()) {
      plazaBatch.box(path.w + 0.5, 0.15, path.d + 0.5, 0x9c8b6d, path.x, 0.075, path.z);
      plazaBatch.box(path.w, 0.17, path.d, 0xe6d7b8, path.x, 0.085, path.z);
    }
    // Anel de pedra em volta da fonte.
    plazaBatch.cylinder(4.6, 4.6, 0.16, 0xb8a888, px, 0.08, pz, {}, 28);
    plazaBatch.cylinder(4.15, 4.15, 0.18, 0xdcc9a3, px, 0.09, pz, {}, 28);
    // Canteiros de flores nos quadrantes (fora de quadra/parquinho).
    for (const [dx, dz] of [[-8, -11], [8, -11], [-8, 11], [8, 11]] as const) {
      plazaBatch.box(5.4, 0.28, 1.7, 0x8d6e63, px + dx, 0.14, pz + dz);
      plazaBatch.box(5.1, 0.34, 1.4, 0x558b2f, px + dx, 0.17, pz + dz);
      const flowerColors = [0xef5350, 0xfdd835, 0xab47bc, 0xff7043];
      for (let i = 0; i < 7; i += 1) {
        plazaBatch.sphere(0.17, flowerColors[i % flowerColors.length],
          px + dx - 2.2 + i * 0.73, 0.42, pz + dz + (i % 2 ? 0.32 : -0.32));
      }
    }
    scene.add(plazaBatch.build({ castShadow: false }));

    // Fonte: bacia com borda, água, pedestal, taça e jato.
    const fountainBatch = new GeoBatch();
    fountainBatch.cylinder(3.25, 3.45, 0.62, 0xb0bec5, px, 0.31, pz, {}, 28);
    fountainBatch.cylinder(3.0, 3.0, 0.14, 0x4fc3f7, px, 0.58, pz, {}, 28);
    fountainBatch.cylinder(0.34, 0.5, 1.15, 0x90a4ae, px, 0.95, pz, {}, 14);
    fountainBatch.cylinder(1.15, 0.55, 0.34, 0xb0bec5, px, 1.62, pz, {}, 20);
    fountainBatch.cylinder(0.95, 0.95, 0.1, 0x81d4fa, px, 1.8, pz, {}, 20);
    scene.add(fountainBatch.build());
    const jetMaterial = new THREE.MeshStandardMaterial({
      color: 0xb3e5fc, transparent: true, opacity: 0.55, roughness: 0.2,
    });
    const jet = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.5, 12), jetMaterial);
    jet.position.set(px, 2.55, pz);
    scene.add(jet);
    const plazaLabel = createLabel("Praça Central", .62, "lugar");
    plazaLabel.position.set(px, 3.9, pz);
    scene.add(plazaLabel);

    // Árvores da praça com canteiro circular (sombra desenhada).
    for (const spot of plazaTreePositions()) {
      const planter = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.15, 0.3, 16), material(0xa89a80));
      planter.position.set(spot.x, 0.15, spot.z);
      planter.receiveShadow = true;
      scene.add(planter);
      const tree = createSpeciesTree(spot.species, 1.5);
      tree.position.set(spot.x, 0.28, spot.z);
      scene.add(tree);
    }
    // Bancos olhando para a fonte + dois sob as árvores dos cantos.
    for (const benchPos of plazaBenchPositions()) {
      const bench = createBench();
      bench.position.set(benchPos.x, 0.14, benchPos.z);
      bench.rotation.y = Math.atan2(px - benchPos.x, pz - benchPos.z);
      scene.add(bench);
    }
    for (const [dx, dz] of [[-15.2, -10.2], [15.2, 10.2]] as const) {
      const bench = createBench();
      bench.position.set(px + dx, 0.14, pz + dz);
      bench.rotation.y = Math.atan2(-dx, -dz);
      scene.add(bench);
    }
    for (const angle of [0.15, 1.7, 3.3, 4.9]) {
      const bush = createBush(0.34, 0x2e7d32);
      bush.position.set(px + Math.cos(angle) * 5.4, 0.3, pz + Math.sin(angle) * 5.4);
      scene.add(bush);
    }
    for (const [dx, dz] of [[-18.6, -13.6], [18.6, -13.6], [-18.6, 13.6], [18.6, 13.6]] as const) {
      const lampGroup = createStreetLamp();
      lampGroup.position.set(px + dx, 0, pz + dz);
      scene.add(lampGroup);
    }
  }

  // Escola com identidade (Fase K): faixa azul, placa, relógio na
  // fachada, marquise, mastro com bandeira, cerca baixa com portão e
  // quadra desenhada no pátio da frente.
  {
    const school = cityLayout.school;
    const schoolLot = lotById(school.id)!;
    const schoolSize = buildingSizeForLot(schoolLot);
    const w = schoolSize.w;
    const d = schoolSize.d;
    const h = 3.8;
    const front = d / 2;
    const group = new THREE.Group();
    group.position.set(school.x, 0, school.z);
    group.name = school.id;
    const wallColor = new THREE.Color(school.color)
      .lerp(new THREE.Color(0xf3ead8), 0.45).getHex();
    group.add(box(w, h, d, wallColor));
    const batch = new GeoBatch();
    batch.box(w + 0.35, 0.45, d + 0.35, 0x8d8578, 0, 0.22, 0);
    batch.box(w + 0.2, 0.14, d + 0.2, 0x7a8ba0, 0, h + 0.07, 0);
    for (const side of [-1, 1]) {
      batch.box(w + 0.45, 0.42, 0.24, 0x4a423c, 0, h + 0.21, side * (d / 2 + 0.1));
      batch.box(0.24, 0.42, d + 0.45, 0x4a423c, side * (w / 2 + 0.1), h + 0.21, 0);
    }
    batch.box(w + 0.12, 0.42, d + 0.12, 0x1565c0, 0, h - 0.55, 0);
    // Porta + marquise + degraus.
    batch.box(1.6, 2.4, 0.14, 0xf5f0e1, 0, 1.2, front + 0.05);
    batch.box(1.3, 2.2, 0.16, 0x1565c0, 0, 1.1, front + 0.08);
    batch.box(3.6, 0.12, 1.6, 0x1565c0, 0, 2.72, front + 0.8, { x: 0.14 });
    batch.box(2.2, 0.13, 0.8, 0xbcaaa4, 0, 0.07, front + 0.45);
    // Janelas de sala com moldura e peitoril.
    for (const x of [-w / 3, -w / 6, w / 6, w / 3]) {
      if (Math.abs(x) < 1.4) continue;
      batch.box(1.25, 1.35, 0.1, 0xf5f0e1, x, h * 0.56, front + 0.04);
      batch.box(1.35, 0.09, 0.2, 0xd7ccc8, x, h * 0.56 - 0.72, front + 0.08);
    }
    // Relógio da fachada.
    batch.cylinder(0.62, 0.62, 0.12, 0xffffff, 0, h - 1.55, front + 0.1, { x: Math.PI / 2 }, 24);
    batch.cylinder(0.68, 0.68, 0.08, 0x37474f, 0, h - 1.55, front + 0.05, { x: Math.PI / 2 }, 24);
    batch.box(0.07, 0.44, 0.05, 0x263238, 0, h - 1.38, front + 0.18);
    batch.box(0.34, 0.07, 0.05, 0x263238, 0.14, h - 1.55, front + 0.18);
    // Mastro com bandeira no pátio.
    batch.cylinder(0.05, 0.07, 5.4, 0x90a4ae, -w / 2 + 1.4, 2.7, front + 2.6);
    batch.box(1.5, 0.85, 0.05, 0x2e7d32, -w / 2 + 2.2, 4.85, front + 2.6);
    batch.box(1.5, 0.28, 0.06, 0xfdd835, -w / 2 + 2.2, 4.85, front + 2.6);
    // Cerca baixa do pátio com portão alinhado à porta.
    const fenceZ = front + 4.2;
    for (const [fx, fw] of [[-(w / 4 + 1.1), w / 2 - 2.2], [w / 4 + 1.1, w / 2 - 2.2]] as const) {
      batch.box(fw, 0.08, 0.07, 0xf5f0e1, fx, 0.78, fenceZ);
      batch.box(fw, 0.08, 0.07, 0xf5f0e1, fx, 0.42, fenceZ);
      const posts = Math.max(2, Math.round(fw / 1.4));
      for (let i = 0; i <= posts; i += 1) {
        batch.box(0.09, 0.92, 0.09, 0xf5f0e1, fx - fw / 2 + (fw / posts) * i, 0.46, fenceZ);
      }
    }
    // Quadra do pátio: piso e linhas à direita da entrada.
    batch.box(6.4, 0.06, 3.4, 0x2e7d6b, w / 4 + 0.6, 0.04, front + 2.5);
    batch.box(6.4, 0.075, 0.12, 0xf5f5f5, w / 4 + 0.6, 0.05, front + 0.86);
    batch.box(6.4, 0.075, 0.12, 0xf5f5f5, w / 4 + 0.6, 0.05, front + 4.14);
    batch.box(0.12, 0.075, 3.4, 0xf5f5f5, w / 4 + 0.6, 0.05, front + 2.5);
    // Identidade de cima/costas (revisão pós-Fase L): quadra pintada
    // no teto (círculo central + linhas azuis/brancas) e janelas nos
    // fundos — de cima ou por trás continua sendo a escola, não um
    // galpão cinza.
    batch.cylinder(1.5, 1.5, 0.05, 0xf5f5f5, 0, h + 0.16, 0, {}, 28);
    batch.cylinder(1.32, 1.32, 0.06, 0x1565c0, 0, h + 0.17, 0, {}, 28);
    batch.box(w - 1.6, 0.05, 0.22, 0xf5f5f5, 0, h + 0.16, 0);
    batch.box(0.22, 0.05, d - 1.6, 0xf5f5f5, 0, h + 0.16, 0);
    for (const x of [-w / 3, -w / 6, 0, w / 6, w / 3]) {
      batch.box(1.25, 1.35, 0.1, 0xf5f0e1, x, h * 0.56, -front - 0.04);
      batch.box(1.35, 0.09, 0.2, 0xd7ccc8, x, h * 0.56 - 0.72, -front - 0.08);
    }
    batch.box(1.3, 2.2, 0.16, 0x1565c0, 0, 1.1, -front - 0.08);
    group.add(batch.build());
    for (const x of [-w / 3, -w / 6, w / 6, w / 3]) {
      if (Math.abs(x) < 1.4) continue;
      group.add(glowBox(1.05, 1.15, 0.09, x < 0, x, h * 0.56, front + 0.07));
      group.add(glowBox(1.05, 1.15, 0.09, x > 0, x, h * 0.56, -front - 0.07));
    }
    const sign = signTextureForText(school.name);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72 * sign.aspect, 0.72),
      new THREE.MeshBasicMaterial({ map: sign.texture, transparent: true }),
    );
    signMesh.position.set(0, h - 0.55, front + 0.14);
    group.add(signMesh);
    const schoolTree = createSpeciesTree("ipe", 1.7);
    schoolTree.position.set(w / 2 - 1.2, 0, front + 2.4);
    group.add(schoolTree);
    const schoolLabel = createLabel(school.name, .82, "predio");
    schoolLabel.position.set(0, h + 1.25, 0);
    group.add(schoolLabel);
    scene.add(group);
  }

  // Locais de trabalho do kit: a escola tem bloco próprio acima; fazenda,
  // mata e pedreira são sítios de recurso (não prédios); os demais viram
  // prédio no tamanho real do lote, virado para a sua rua.
  for (const factory of cityLayout.factories) {
    if (factory.id === "escola") continue;
    if (resourceSites.some((site) => site.id === factory.id)) {
      scene.add(createResourceSite(factory));
      continue;
    }
    const lot = lotById(factory.id);
    scene.add(createFactory(factory, lot ? buildingSizeForLot(lot) : { w: 12, d: 10 }));
  }
  cityLayout.houses.forEach((house, index) => scene.add(createHouse(house, index, {
    width: HOUSE_FOOTPRINT.w, depth: HOUSE_FOOTPRINT.d, height: 3.2,
  })));

  if (procedural) {
    // Camada "recursos" (RF-32): lotes vazios e pontos de recurso somem juntos.
    for (const lot of procedural.emptyLots) {
      const marker = box(lot.width, 0.045, lot.depth, 0xcbbf9f, lot.x, 0.025, lot.z);
      marker.castShadow = false;
      marker.userData.viewLayer = "recursos";
      scene.add(marker);
    }
    for (const node of procedural.resources) {
      const resource = createResource(node.kind, node.radius);
      resource.position.set(node.x, 0, node.z);
      resource.userData.viewLayer = "recursos";
      scene.add(resource);
    }
  }
  // RF-31 (v0.32.0): vegetação do entorno por altitude/umidade — palmeira na
  // praia, pinheiro na colina/montanha, redonda no vale/planície úmida e
  // arbusto na planície seca; a densidade por qualidade (RF-32) é aplicada
  // por applyVegetationDensity, sem reconstruir a cena.
  if (seed !== undefined) {
    vegetationGroup = new THREE.Group();
    vegetationGroup.name = "vegetacao-entorno";
    // RF-32 (v0.41.0): a camada "detalhe" é o grupo inteiro — a distância de
    // detalhe liga/desliga o grupo e a densidade por qualidade continua
    // decidindo quantos pés aparecem dentro dele.
    vegetationGroup.userData.viewLayer = "detalhe";
    for (const item of vegetationScatterForSeed(seed)) {
      const plant = item.kind === "bush"
        ? createBush(0.42 * item.scale)
        : createTree(item.kind);
      if (item.kind === "bush") plant.position.y = 0.42 * item.scale;
      else plant.scale.setScalar(item.scale);
      plant.position.x = item.x;
      plant.position.z = item.z;
      vegetationGroup.add(plant);
    }
    scene.add(vegetationGroup);
  }
  // RF-32 (v0.41.0): camadas de mapa — uso do solo, transporte e preço da
  // terra — desenhadas no chão, desligadas por padrão.
  createMapLayerOverlays(scene, terrainGrid);
  // RF-32 (v0.42.0): marcadores de obras e alertas — um cone e um octaedro
  // por lote de moradia, apagados até `applyHouseAlerts` acender o que o
  // save pedir. Lote sem casa no save não ganha marcador.
  for (const lot of allHouseLots()) {
    const workMarker = createHouseMarker(lot, "obras");
    houseWorkMarkers.set(lot.id, workMarker);
    scene.add(workMarker.group);
    const alertMarker = createHouseMarker(lot, "alertas");
    houseAlertMarkers.set(lot.id, alertMarker);
    scene.add(alertMarker.group);
  }
  // Fase B (v1.0.0): portas, filas e terreno baldio desenhados a partir dos
  // dados (shared/layout.ts) — o que o servidor usa para andar é o que o
  // cliente mostra. Ponto de ônibus já existia (RF-31, v0.18.0); segue sem
  // ônibus, como manda o plano §13.
  for (const door of allDoors()) {
    // Tapete da porta: marca no chão onde se entra e se sai de cada edifício.
    const mat = box(1.4, 0.06, 1, 0x8d6e63, door.x, 0.1, door.z);
    mat.castShadow = false;
    mat.userData.viewLayer = "detalhe";
    scene.add(mat);
  }
  for (const [buildingId, label] of [["mercado", "Fila do mercado"], ["padaria", "Fila da padaria"], ["escola", "Fila da escola"]] as const) {
    // Vagas da fila: discos âmbar no chão da calçada, um por posição marcada.
    for (const slot of queueSlotsFor(buildingId)) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16),
        new THREE.MeshStandardMaterial({ color: 0xf9a825, transparent: true, opacity: 0.85, roughness: 0.7 }),
      );
      disc.position.set(slot.x, 0.11, slot.z);
      disc.userData.viewLayer = "detalhe";
      scene.add(disc);
    }
    const first = queueSlotsFor(buildingId)[0];
    const queueLabel = createLabel(label, 0.55, "fila");
    queueLabel.position.set(first.x, 1.1, first.z);
    scene.add(queueLabel);
  }
  // Lotes vazios como terreno baldio (Fase B): grama seca e mato esparso no
  // lugar do buraco — reserva visível para o crescimento (Fase D).
  for (const lot of emptyLots()) {
    const dry = box(lot.w, 0.05, lot.d, 0xb8a06a, lot.x, 0.03, lot.z);
    dry.castShadow = false;
    scene.add(dry);
    for (const [dx, dz] of [[-0.3, -0.25], [0.25, 0.2], [0.05, -0.05]] as const) {
      const weed = createBush(0.3, 0x9a8c5a);
      weed.position.set(lot.x + dx * lot.w, 0.28, lot.z + dz * lot.d);
      weed.userData.viewLayer = "detalhe";
      scene.add(weed);
    }
  }
  // Árvores de rua e manchas de grama (Fase K): a cidade lê como mapa
  // plantado, não como lajes verdes vazias. Fundidas por cor (vento
  // fica nas árvores da praça/casas/escola, que são objetos próprios).
  {
    const treeBatch = new GeoBatch();
    const speciesCycle: TreeSpecies[] = ["redonda", "redonda", "ipe", "redonda", "jacaranda", "redonda"];
    let treeIndex = 0;
    for (const street of streets) {
      const isEW = street.axis === "x";
      const length = isEW ? cityLayout.width : cityLayout.depth;
      for (let along = -length / 2 + 14; along < length / 2 - 8; along += 26) {
        for (const side of [-5.9, 5.9]) {
          const offsetAlong = along + (side > 0 ? 13 : 0);
          if (offsetAlong > length / 2 - 8) continue;
          const x = isEW ? offsetAlong : street.at + side;
          const z = isEW ? street.at + side : offsetAlong;
          // Longe de cruzamentos, da praça e de qualquer pegada.
          if (streets.some((other) => other.axis !== street.axis
            && Math.abs((isEW ? x : z) - other.at) < 10)) continue;
          if (Math.abs(x - cityLayout.plaza.x) < 23 && Math.abs(z - cityLayout.plaza.z) < 18) continue;
          if (isInsideFootprint(x, z, 1.2)) continue;
          const species = speciesCycle[treeIndex % speciesCycle.length];
          treeIndex += 1;
          treeBatch.cylinder(0.85, 0.95, 0.22, 0xa89a80, x, 0.11, z, {}, 12);
          treeBatch.cylinder(0.13, 0.19, 2.1, 0x6d4c41, x, 1.2, z, {}, 7);
          treeBatch.sphere(1.35, TREE_CANOPY_COLORS[species], x, 3.05, z, { y: 0.88 });
          treeBatch.sphere(0.9, TREE_CANOPY_COLORS[species], x + 0.75, 2.55, z + 0.3, { y: 0.85 });
        }
      }
    }
    // Manchas de grama nos quarteirões vazios (variação determinística).
    let patchSeed = 20261211;
    const nextPatch = () => {
      patchSeed = (patchSeed * 1103515245 + 12345) % 2147483648;
      return patchSeed / 2147483648;
    };
    for (let i = 0; i < 90; i += 1) {
      const x = (nextPatch() - 0.5) * (cityLayout.width - 16);
      const z = (nextPatch() - 0.5) * (cityLayout.depth - 16);
      if (streets.some((street) => Math.abs((street.axis === "x" ? z : x) - street.at) < 8)) continue;
      if (Math.abs(x - cityLayout.plaza.x) < 22 && Math.abs(z - cityLayout.plaza.z) < 17) continue;
      if (isInsideFootprint(x, z, 2)) continue;
      const radius = 2.6 + nextPatch() * 4.2;
      treeBatch.cylinder(radius, radius, 0.04, i % 2 ? 0x6da04e : 0x7fb35c, x, 0.02, z, {}, 14);
    }
    scene.add(treeBatch.build({ castShadow: false }));
  }

  // Halo dos postes (1 Points), clima com presença e copas do vento.
  {
    const lampPositions = [
      ...streetLampPositions(),
      ...[[-18.6, -13.6], [18.6, -13.6], [-18.6, 13.6], [18.6, 13.6]]
        .map(([dx, dz]) => ({ x: cityLayout.plaza.x + dx, z: cityLayout.plaza.z + dz })),
    ];
    const positions = new Float32Array(lampPositions.length * 3);
    lampPositions.forEach((lamp, i) => {
      positions[i * 3] = lamp.x;
      positions[i * 3 + 1] = 2.05;
      positions[i * 3 + 2] = lamp.z;
    });
    const glowGeometry = new THREE.BufferGeometry();
    glowGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    if (!lampGlowMaterial.map) lampGlowMaterial.map = radialGlowTexture();
    const glow = new THREE.Points(glowGeometry, lampGlowMaterial);
    glow.frustumCulled = false;
    glow.renderOrder = 4;
    scene.add(glow);
  }
  createWeatherVisuals(scene);
  // Fase L: funde o estático e instancia postes/janelas acesas antes de
  // coletar as copas do vento (que ficam fora da fusão, balançando).
  mergeStaticCity(scene);
  collectWindCanopies(scene);
  return scene;
}

/** Camadas de mapa do observador (RF-32, v0.41.0): placas planas e
 *  translúcidas no chão, cada uma na sua camada. A altura cresce levemente
 *  por placa (0,06 + índice×0,002) para zonas sobrepostas não brigarem no
 *  mesmo plano; transporte e preço ficam acima (0,105 e 0,125), sempre
 *  abaixo das construções. Sem o terreno (seed ausente), a camada de preço
 *  não existe — as outras duas não precisam dele. */
function createMapLayerOverlays(scene: THREE.Scene, grid: TerrainGrid | undefined) {
  const flat = (width: number, depth: number, color: number, opacity: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.03, depth),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.9 }),
    );
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    return mesh;
  };
  landUseZones().forEach((zone, index) => {
    const plate = flat(zone.width, zone.depth, LAND_USE_COLORS[zone.kind], 0.3, zone.x, 0.06 + index * 0.002, zone.z);
    plate.userData.viewLayer = "uso-solo";
    scene.add(plate);
  });
  const transport = transportLayer();
  for (const road of transport.roads) {
    const plate = flat(road.width, road.depth, 0x607d8b, 0.35, road.x, 0.105, road.z);
    plate.userData.viewLayer = "transporte";
    scene.add(plate);
  }
  for (const stop of transport.busStops) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: 0x607d8b, transparent: true, opacity: 0.5, roughness: 0.9 }),
    );
    disc.position.set(stop.x, 0.115, stop.z);
    disc.userData.viewLayer = "transporte";
    scene.add(disc);
  }
  if (grid) {
    // O terreno é amostrado em unidades macro (1u = 100 m); os lotes da
    // cidade estão em metros, então a coordenada é convertida.
    for (const tile of landPriceTiles((x, z) => terrainAt(grid, x / MACRO_METERS_PER_UNIT, z / MACRO_METERS_PER_UNIT).buildCostMultiplier)) {
      const plate = flat(tile.width, tile.depth, LAND_PRICE_COLORS[tile.band], 0.35, tile.x, 0.125, tile.z);
      plate.userData.viewLayer = "preco-terra";
      scene.add(plate);
    }
  }
}
