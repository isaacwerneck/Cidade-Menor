import * as THREE from "three";
import {
  buildingDetailForId, busStopPositions, crosswalkPositions, factoryDetailForId, factoryGatehouseForId, factoryGatehousePosition, houseDetailForId,
  houseKitDetailForId, hydrantPositions, playgroundRect, plazaBenchPositions, sportsCourtRect, streetLampPositions, streetSignPositions,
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
import { detailVisibleForQuality, vegetationDensityForQuality, type GraphicsQuality, type ThemePalette } from "../../../shared/viewOptions";
import { createLabel } from "../ui/label";
import {
  SETTLEMENT_HOUSE_SPOTS, SETTLEMENT_LAMP_SPOTS, SETTLEMENT_MARKET_SPOT, SETTLEMENT_PRODUCTION_SPOT, SETTLEMENT_SCHOOL_SPOT,
  SETTLEMENT_TOWNHALL_SPOT, SETTLEMENT_WORK_SPOTS, settlementFestivalActiveToday, settlementRoadStateFor, settlementSchoolQualityFor,
  type SecondCitySpecialization, type SettlementWorkId,
} from "../../../shared/secondCity";

const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });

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
  litWindowMaterial.emissiveIntensity = night ? 1.35 : 0;
  lampLightMaterial.emissiveIntensity = night ? 1.6 * glow : 0;
}

/** Luzes da cena para o tema (RF-32, v0.48.0): o sol e o hemisfério são
 *  criados em `createCity` e guardados aqui para `applyTheme` ajustar cor e
 *  intensidade sem recriar a cena (a cena é recriada ao trocar de seed, e as
 *  referências são atualizadas junto). */
let themeSun: THREE.DirectionalLight | undefined;
let themeHemi: THREE.HemisphereLight | undefined;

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

/** Paredes das casas por id (v0.21.0): material e cor-base de cada casa,
 *  para a conservação dessaturar a parede sem reconstruir a cena. */
const houseWallMaterials = new Map<string, { material: THREE.MeshStandardMaterial; baseColor: THREE.Color }>();
const wornWallColor = new THREE.Color(0x8a7f6d);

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
  const mesh = layer === "obras"
    ? new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8), material(0x42a5f5))
    : new THREE.Mesh(new THREE.OctahedronGeometry(0.32), material(0xef5350));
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
export function applyGrowthBuildings(scene: THREE.Scene, world: WorldState) {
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
    }
    if ((house.constructionProgress ?? 100) < 100) {
      const scaffold = houseScaffoldGroups.get(house.id);
      if (scaffold) scaffold.visible = true;
    }
  }
  for (const building of world.growth?.buildings ?? []) {
    if (growthBuildingGroups.has(building.id)) continue;
    const lot = lotById(building.lotId);
    if (!lot) continue;
    const layout = {
      id: building.id, name: building.name, x: lot.x, z: lot.z,
      color: GROWTH_BUILDING_COLORS[building.kind] ?? 0x90a4ae,
    } as FactoryLayout;
    const group = createFactory(layout, buildingSizeForLot(lot));
    scene.add(group);
    growthBuildingGroups.set(building.id, group);
  }
}

export function applyHouseConditions(houses: Array<{ id: string; condition: number; ownerId?: string | null; renovationStartedDay?: number; renovationProgress?: number }>) {
  for (const house of houses) {
    const entry = houseWallMaterials.get(house.id);
    if (entry) {
      const wear = Math.max(0, Math.min(1, (100 - house.condition) / 100)) * 0.55;
      entry.material.color.copy(entry.baseColor).lerp(wornWallColor, wear);
    }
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
export function applyBoatPosition(
  scene: THREE.Scene,
  position: { x: number; y: number; z: number; angle: number },
) {
  const boat = scene.getObjectByName("barco-comercio");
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
  const settlement = scene.getObjectByName("segunda-cidade");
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
      group.add(frond);
    }
    return group;
  }
  group.add(box(0.18, 0.7, 0.18, 0x795548, 0, 0.35, 0));
  if (kind === "round") {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), material(0x388e3c));
    canopy.position.y = 1.15;
    canopy.castShadow = true;
    group.add(canopy);
  } else {
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), material(0x2e7d32));
    canopy.position.y = 1.25;
    canopy.castShadow = true;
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
  const h = factory.id === "usina" ? 6 : 4.5;
  const front = d / 2;
  const building = box(w, h, d, factory.color);
  building.userData.factory = factory;
  group.add(building);
  group.add(box(w + 0.4, 0.32, d + 0.4, 0x34495e, 0, h + 0.16, 0));
  group.add(box(0.65, 2.9, 0.65, 0xbdc3c7, -w / 2 + 0.7, h + 1.45, -d / 2 + 0.7));
  group.add(box(1.15, 1.6, 0.12, 0x2c3e50, 0, 0.8, front + 0.06));
  // RF-31 (v0.14.0): janelas da frente e das laterais, algumas acesas à noite.
  const detail = factoryDetailForId(factory.id);
  for (const x of [-w / 4, w / 4]) {
    group.add(glowBox(0.85, 0.7, 0.1, detail.litSideWindows[x < 0 ? 0 : 1], x, h * 0.6, front + 0.05));
  }
  for (const sideX of [-w / 2 - 0.05, w / 2 + 0.05]) {
    group.add(glowBox(0.1, 0.6, 0.85, detail.litSideWindows[sideX < 0 ? 0 : 1], sideX, h * 0.55, 0));
  }
  if (detail.hasRoofVent) {
    group.add(box(0.7, 0.5, 0.7, 0x90a4ae, w / 4, h + 0.45, d / 4));
  }
  // Doca de carga no lado da porta: plataforma, caixas e barril.
  group.add(box(Math.min(w * 0.6, 6), 0.18, 0.95, 0x9e9e9e, 0, 0.09, front + 0.5));
  const crateSpots = [[-1.15, 0.35], [1.2, 0.35], [-1.1, 0.75]] as const;
  for (let i = 0; i < detail.crateCount; i += 1) {
    const [cx, cy] = crateSpots[i % crateSpots.length];
    group.add(box(0.55, 0.5, 0.55, i % 2 ? 0xa1887f : 0x8d6e63, cx, 0.18 + cy * 0.5, front + 0.5));
  }
  if (detail.hasBarrel) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.62, 12), material(0x607d8b));
    barrel.position.set(1.85, 0.31, front + 0.45);
    barrel.castShadow = true;
    group.add(barrel);
  }
  // RF-31 (v0.32.0): portaria na entrada — guarita ao lado da porta, com
  // janela (acesa à noite quando windowLit), telhado e cancela. A posição
  // vem do layout (mundo) e é convertida para o referencial local do grupo.
  const gatehouse = factoryGatehouseForId(factory.id);
  const gatePos = factoryGatehousePosition(factory);
  const gateLocal = toLocal(gatePos.x - factory.x, gatePos.z - factory.z, angle);
  const booth = box(0.95, 1.15, 0.95, 0xe8dcc3, gateLocal.x, 0.58, gateLocal.z);
  booth.userData.viewLayer = "detalhe";
  group.add(booth);
  const boothRoof = box(1.15, 0.12, 1.15, 0x6d4c41, gateLocal.x, 1.22, gateLocal.z);
  boothRoof.userData.viewLayer = "detalhe";
  group.add(boothRoof);
  const boothWindow = glowBox(0.6, 0.45, 0.06, gatehouse.windowLit, gateLocal.x, 0.65, gateLocal.z + 0.5);
  boothWindow.userData.viewLayer = "detalhe";
  group.add(boothWindow);
  if (gatehouse.hasBarrier) {
    const arm = box(1.7, 0.08, 0.08, 0xe74c3c, gateLocal.x - gatehouse.side * 0.85, 0.95, gateLocal.z);
    arm.userData.viewLayer = "detalhe";
    group.add(arm);
  }
  const label = createLabel(factory.name, .82);
  label.position.set(0, h + 1.1, 0);
  group.add(label);
  // Fase E (§8.3.2): prédio com cara de prédio — placa com nome na fachada
  // (forma + texto), caixa d'água e antena no telhado, por unidade.
  const buildingDetail = buildingDetailForId(factory.id, factory.name);
  const plate = box(Math.min(w * 0.6, 3.4), 0.45, 0.08, 0x37474f, 0, h - 0.5, front + 0.06);
  plate.userData.viewLayer = "detalhe";
  group.add(plate);
  if (buildingDetail.hasWaterTank) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 12), material(0x5d4037));
    tank.position.set(-w / 4, h + 0.65, -d / 4);
    tank.castShadow = true;
    tank.userData.viewLayer = "detalhe";
    group.add(tank);
  }
  if (buildingDetail.hasAntenna) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), material(0x37474f));
    mast.position.set(w / 4, h + 0.8, -d / 4);
    mast.userData.viewLayer = "detalhe";
    group.add(mast);
  }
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
  }
  const label = createLabel(factory.name, .82);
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
  const wall = box(width, height, depth, wallColor);
  // v0.21.0: guarda material+cor-base para a conservação (applyHouseConditions).
  houseWallMaterials.set(house.id, {
    material: wall.material as THREE.MeshStandardMaterial,
    baseColor: new THREE.Color(wallColor),
  });
  group.add(wall);
  const roof = createRoof(kit.roofKind, width, depth, height, detail.roofColor);
  group.add(roof);
  if (detail.hasChimney) {
    group.add(box(0.28, 0.75, 0.28, 0x90a4ae, width * 0.28, height + 0.55, 0.15));
  }
  const frontZ = -depth / 2 - 0.03;
  group.add(box(0.45, 0.85, 0.08, 0x6d4c41, 0, 0.43, frontZ));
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
    group.add(glowBox(0.45, 0.5, 0.08, detail.litWindows[windowIndex], x, height * 0.55, frontZ));
  });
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
  group.userData.viewLayer = "detalhe";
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

  // RF-32 (v0.41.0): a grade do terreno é gerada uma vez aqui e reusada pela
  // camada de preço da terra, sem regerar a ilha.
  const terrainGrid = seed !== undefined ? generateTerrain(seed) : undefined;
  if (terrainGrid) addIslandSurroundings(scene, terrainGrid);
  scene.add(box(cityLayout.width, 0.25, cityLayout.depth, 0x77b255, 0, -0.13, 0));
  // Grade de ruas (Fase A): 12 ruas nomeadas — pista de 7 m com calçadas
  // de 2 m nas laterais e faixa central tracejada. As ruas norte-sul ficam
  // 0,005 m acima das leste-oeste para não brigarem no cruzamento.
  for (const street of streets) {
    const isEW = street.axis === "x";
    const length = isEW ? cityLayout.width : cityLayout.depth;
    const roadY = isEW ? 0.03 : 0.035;
    const road = box(isEW ? length : 7, 0.06, isEW ? 7 : length, 0x3d454d,
      isEW ? 0 : street.at, roadY, isEW ? street.at : 0);
    scene.add(road);
    const sidewalkY = isEW ? 0.04 : 0.045;
    for (const side of [-4.5, 4.5]) {
      const sidewalk = box(isEW ? length : 2, 0.05, isEW ? 2 : length, 0xb0bec5,
        isEW ? 0 : street.at + side, sidewalkY, isEW ? street.at + side : 0);
      sidewalk.castShadow = false;
      scene.add(sidewalk);
    }
    // Faixa central tracejada ao longo da rua.
    const dashCount = Math.floor((length - 10) / 12);
    for (let i = 0; i < dashCount; i += 1) {
      const along = -length / 2 + 8 + i * 12;
      scene.add(box(isEW ? 5 : 0.14, 0.08, isEW ? 0.14 : 5, 0xffffff,
        isEW ? along : street.at, 0.08, isEW ? street.at : along));
    }
    // Nome da rua na ponta da via.
    const nameLabel = createLabel(street.name, 0.8);
    nameLabel.position.set(isEW ? -length / 2 + 12 : street.at, 1.2, isEW ? street.at : -length / 2 + 12);
    nameLabel.userData.viewLayer = "detalhe";
    scene.add(nameLabel);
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
  scene.add(createPlayground());
  // RF-31 (v0.18.0): quadrazinha com piso, linhas de contorno, meio-campo e círculo central.
  {
    const court = sportsCourtRect();
    const courtGroup = new THREE.Group();
    courtGroup.position.set(court.x, 0, court.z);
    courtGroup.userData.viewLayer = "detalhe";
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

  // Praça onde moradores relaxam e socializam: laje retangular de 40×30 m
  // com fonte circular de 6 m no centro (o obstáculo do caminho).
  const plaza = box(cityLayout.plaza.w, 0.12, cityLayout.plaza.d, 0xd7c7a5, cityLayout.plaza.x, 0.06, cityLayout.plaza.z);
  plaza.receiveShadow = true;
  scene.add(plaza);
  // Caminhos internos da praça (Fase B): cruz de passeio de 2 m ligando as
  // quatro bordas — é por onde se anda dentro da praça.
  for (const path of plazaPaths()) {
    const walk = box(path.w, 0.05, path.d, 0xcbbf9f, path.x, 0.09, path.z);
    walk.castShadow = false;
    scene.add(walk);
  }
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 0.55, 24), material(0x4fc3f7));
  fountain.position.set(cityLayout.plaza.x, 0.34, cityLayout.plaza.z);
  fountain.castShadow = true;
  scene.add(fountain);
  const plazaLabel = createLabel("Praça", .62);
  plazaLabel.position.set(cityLayout.plaza.x, 1.55, cityLayout.plaza.z);
  scene.add(plazaLabel);
  // RF-31 (v0.14.0): bancos olhando para a fonte, arbustos e postes da praça.
  for (const benchPos of plazaBenchPositions()) {
    const bench = createBench();
    bench.position.set(benchPos.x, 0.12, benchPos.z);
    bench.rotation.y = Math.atan2(cityLayout.plaza.x - benchPos.x, cityLayout.plaza.z - benchPos.z);
    bench.userData.viewLayer = "detalhe";
    scene.add(bench);
  }
  for (const angle of [0.15, 1.7, 3.3, 4.9]) {
    const bush = createBush(0.3, 0x2e7d32);
    bush.position.set(
      cityLayout.plaza.x + Math.cos(angle) * 5,
      0.26,
      cityLayout.plaza.z + Math.sin(angle) * 5,
    );
    bush.userData.viewLayer = "detalhe";
    scene.add(bush);
  }
  for (const [dx, dz] of [[-17, -12], [17, 12]] as const) {
    const lampGroup = createStreetLamp();
    lampGroup.position.set(cityLayout.plaza.x + dx, 0, cityLayout.plaza.z + dz);
    lampGroup.userData.viewLayer = "detalhe";
    scene.add(lampGroup);
  }

  // Escola (v0.7.0): prédio de 1 sala no lote de 18×20 m, com pátio em
  // frente, onde os estudantes ficam visíveis. A porta fica no lado +z
  // (o lote é de frente para o sul, Rua da Praça Sul).
  {
    const school = cityLayout.school;
    const schoolLot = lotById(school.id)!;
    const schoolSize = buildingSizeForLot(schoolLot);
    const w = schoolSize.w;
    const d = schoolSize.d;
    const h = 3.5;
    const group = new THREE.Group();
    group.position.set(school.x, 0, school.z);
    group.name = school.id;
    group.add(box(w, h, d, school.color));
    group.add(box(w + 0.4, 0.32, d + 0.4, 0x34495e, 0, h + 0.16, 0));
    group.add(box(1.15, 1.7, 0.12, 0x2c3e50, 0, 0.85, d / 2 + 0.06));
    group.add(box(1.6, 0.14, 0.5, 0xbcaaa4, 0, 0.07, d / 2 + 0.25));
    [-w / 4, w / 4].forEach((x, windowIndex) => {
      group.add(glowBox(0.95, 0.75, 0.1, windowIndex === 0, x, h * 0.55, d / 2 + 0.05));
    });
    for (const x of [-w / 2 - 0.5, w / 2 + 0.5]) {
      const bush = createBush(0.3);
      bush.position.set(x, 0.26, d / 2 + 0.9);
      bush.userData.viewLayer = "detalhe";
      group.add(bush);
    }
    const schoolTree = createTree("round");
    schoolTree.position.set(w / 2 - 1, 0, d / 2 + 1.5);
    schoolTree.userData.viewLayer = "detalhe";
    group.add(schoolTree);
    const yard = box(w + 0.4, 0.05, 1.8, 0xd7c7a5, 0, 0.03, d / 2 + 0.9);
    yard.castShadow = false;
    group.add(yard);
    const schoolLabel = createLabel(school.name, .82);
    schoolLabel.position.set(0, h + 1.1, 0);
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
    const queueLabel = createLabel(label, 0.55);
    queueLabel.position.set(first.x, 1.1, first.z);
    queueLabel.userData.viewLayer = "detalhe";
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
