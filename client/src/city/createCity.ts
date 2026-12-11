import * as THREE from "three";
import {
  busStopPositions, factoryDetailForId, factoryGatehouseForId, factoryGatehousePosition, houseDetailForId,
  pierLayout, playgroundRect, plazaBenchPositions, sportsCourtRect, streetLampPositions, streetSignPositions,
  trashBinPositions, vegetationScatterForSeed,
} from "../../../shared/cityDetail";
import { cityLayout, allHouseLots, CONDOMINIUM_UNIT_SIZE, VILLAGE_UNIT_SIZE, type ApartmentBuildingLayout, type FactoryLayout } from "../../../shared/layout";
import {
  generateTerrain, hydrologyForSeed, secondaryIslandGridForSeed, secondaryIslandSummaryForSeed,
  terrainAt, type TerrainGrid,
} from "../../../shared/terrain";
import type { ProceduralWorld, ResourceKind } from "../../../shared/procedural";
import { ALERT_COLORS, LAND_PRICE_COLORS, LAND_USE_COLORS, WORK_COLORS, landPriceTiles, landUseZones, transportLayer, workForHouse, worstAlertForHouse } from "../../../shared/mapLayers";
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

/**
 * Casas novas (v0.24.0): grupos das casas dos lotes futuros e seus terrenos
 * vazios. A casa nasce oculta (lote vazio visível); quando o save registra a
 * construção, `applyBuiltHouses` revela a casa e esconde o terreno.
 */
const futureHouseGroups = new Map<string, THREE.Group>();
const futureLotPatches = new Map<string, THREE.Object3D>();
/** Canteiros de obra por lote (v0.27.0): 3 estágios — fundação, paredes e
 *  telhado em obra — ligados/desligados pelo progresso da casa no save. */
const futureConstructionSites = new Map<string, { group: THREE.Group; stages: THREE.Group[] }>();
/** Pátio e portão comuns de cada vila (v0.29.0): só aparecem quando todas as
 *  casinhas do conjunto ficam prontas. */
const villageCommonGroups = new Map<string, THREE.Group>();
/** Pátio, muro e portaria comuns de cada condomínio (v0.30.0): só aparecem
 *  quando todas as unidades do conjunto ficam prontas. */
const condominiumCommonGroups = new Map<string, THREE.Group>();

/** Andaimes de reforma por casa (v0.34.0): grupo laranja na frente da casa,
 *  ligado/desligado por `applyHouseConditions` conforme a reforma anda. */
const houseScaffoldGroups = new Map<string, THREE.Group>();

/** Marcadores de obras e alertas por lote (RF-32, v0.42.0): um cone para obra
 *  e um octaedro para alerta flutuando acima do telhado; `applyHouseAlerts`
 *  liga/desliga e colore conforme o registro da casa no save. */
const houseWorkMarkers = new Map<string, { group: THREE.Group; mesh: THREE.Mesh }>();
const houseAlertMarkers = new Map<string, { group: THREE.Group; mesh: THREE.Mesh }>();

/** Altura do marcador acima do lote: flutua um pouco acima do telhado —
 *  prédio de andares usa a altura dele, casinha de vila/condomínio é mais
 *  baixa que a casa comum. */
function markerHeightForLot(lot: { floors?: number; villageId?: string; condominiumId?: string }): number {
  if (lot.floors && lot.floors > 1) return lot.floors * 1.15 + 1.2;
  if (lot.villageId || lot.condominiumId) return 2.9;
  return 3.1;
}

function createHouseMarker(
  lot: { id: string; x: number; z: number; floors?: number; villageId?: string; condominiumId?: string },
  layer: "obras" | "alertas",
): { group: THREE.Group; mesh: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(lot.x, markerHeightForLot(lot), lot.z);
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

/** Vegetação do entorno (v0.32.0): pés espalhados por seed; a qualidade
 *  (RF-32) decide quantos ficam visíveis, sem reconstruir a cena. */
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

export function applyBuiltHouses(
  houses: ReadonlyArray<string | { id: string; constructionProgress?: number }>,
) {
  const byId = new Map<string, number>();
  for (const entry of houses) {
    if (typeof entry === "string") byId.set(entry, 100);
    else byId.set(entry.id, entry.constructionProgress ?? 100);
  }
  for (const [id, group] of futureHouseGroups) {
    const progress = byId.get(id);
    group.visible = progress !== undefined && progress >= 100;
  }
  for (const [id, patch] of futureLotPatches) {
    patch.visible = !byId.has(id);
  }
  for (const [id, site] of futureConstructionSites) {
    const progress = byId.get(id);
    const underConstruction = progress !== undefined && progress < 100;
    site.group.visible = underConstruction;
    if (underConstruction) {
      site.stages[0].visible = true;
      site.stages[1].visible = progress >= 34;
      site.stages[2].visible = progress >= 67;
    }
  }
  // Pátio e portão da vila (v0.29.0): só com todas as casinhas prontas.
  for (const village of cityLayout.villages) {
    const group = villageCommonGroups.get(village.id);
    if (!group) continue;
    group.visible = village.units.every((unit) => (byId.get(unit.id) ?? 0) >= 100);
  }
  // Pátio, muro e portaria do condomínio (v0.30.0): só com todas as unidades prontas.
  for (const condominium of cityLayout.condominiums) {
    const group = condominiumCommonGroups.get(condominium.id);
    if (!group) continue;
    group.visible = condominium.units.every((unit) => (byId.get(unit.id) ?? 0) >= 100);
  }
}

/** Canteiro de obra de um lote futuro (v0.27.0), nos tamanhos da casa final.
 *  Prédios (v0.28.0) passam as dimensões do bloco alto via `dims`. */
function createConstructionSite(
  lot: { id: string; x: number; z: number },
  index: number,
  dims?: { width: number; depth: number; height: number },
) {
  const group = new THREE.Group();
  group.position.set(lot.x, 0, lot.z);
  const width = dims?.width ?? 2.05 + (index % 3) * 0.5;
  const depth = dims?.depth ?? 1.9 + (index % 2) * 0.5;
  const height = dims?.height ?? 1.55 + (index % 4) * 0.25;

  const stage1 = new THREE.Group();
  stage1.add(box(width + 0.35, 0.22, depth + 0.35, 0xbdbdbd, 0, 0.11, 0));
  stage1.add(box(0.75, 0.4, 0.55, 0xb5654d, width / 2 + 0.55, 0.2, depth / 2 - 0.3));
  const sandPile = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 10), material(0xd9c08a));
  sandPile.position.set(-width / 2 - 0.5, 0.25, depth / 2 - 0.2);
  sandPile.castShadow = true;
  stage1.add(sandPile);

  const stage2 = new THREE.Group();
  const wallHeight = height * 0.55;
  stage2.add(box(width, wallHeight, 0.12, 0xc08552, 0, wallHeight / 2, -depth / 2));
  stage2.add(box(width, wallHeight, 0.12, 0xc08552, 0, wallHeight / 2, depth / 2));
  stage2.add(box(0.12, wallHeight, depth, 0xc08552, -width / 2, wallHeight / 2, 0));
  stage2.add(box(0.12, wallHeight, depth, 0xc08552, width / 2, wallHeight / 2, 0));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      stage2.add(box(0.09, height * 1.15, 0.09, 0x8d6e63, sx * (width / 2 + 0.28), (height * 1.15) / 2, sz * (depth / 2 + 0.28)));
    }
  }
  stage2.add(box(width + 0.7, 0.07, 0.4, 0xa1887f, 0, height * 1.05, -(depth / 2 + 0.28)));

  const stage3 = new THREE.Group();
  stage3.add(box(width, height, 0.12, 0xcfa06f, 0, height / 2, -depth / 2));
  stage3.add(box(width, height, 0.12, 0xcfa06f, 0, height / 2, depth / 2));
  stage3.add(box(0.12, height, depth, 0xcfa06f, -width / 2, height / 2, 0));
  stage3.add(box(0.12, height, depth, 0xcfa06f, width / 2, height / 2, 0));
  for (const offset of [-width / 3, 0, width / 3]) {
    const beam = box(0.14, 0.12, Math.max(width, depth) * 1.15, 0x6d4c41, offset, height + 0.35, 0);
    beam.rotation.x = 0.5;
    stage3.add(beam);
    const beam2 = box(Math.max(width, depth) * 1.15, 0.12, 0.14, 0x6d4c41, 0, height + 0.35, offset);
    beam2.rotation.z = -0.5;
    stage3.add(beam2);
  }

  group.add(stage1, stage2, stage3);
  group.visible = false;
  return { group, stages: [stage1, stage2, stage3] };
}

/**
 * Prédio residencial com andares (v0.28.0): bloco alto com uma fileira de
 * janelas por andar (algumas acesas à noite), sacadas nos andares altos,
 * caixa d'água no teto e porta com cobertura. Registra parede/plaquinha nos
 * mesmos mapas das casas para conservação e posse funcionarem igual.
 */
function createApartmentBuilding(building: ApartmentBuildingLayout) {
  const group = new THREE.Group();
  group.position.set(building.x, 0, building.z);
  group.name = building.id;
  const width = 4.8;
  const depth = 3.8;
  const floorHeight = 1.15;
  const height = building.floors * floorHeight;
  const detail = houseDetailForId(building.id);
  const wallColor = detail.paintWorn
    ? new THREE.Color(detail.wallColor).lerp(new THREE.Color(0x9c9484), 0.45).getHex()
    : detail.wallColor;
  const wall = box(width, height, depth, wallColor);
  houseWallMaterials.set(building.id, {
    material: wall.material as THREE.MeshStandardMaterial,
    baseColor: new THREE.Color(wallColor),
  });
  group.add(wall);
  group.add(box(width + 0.4, 0.3, depth + 0.4, 0x34495e, 0, height + 0.15, 0));
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.7, 12), material(0x90a4ae));
  tank.position.set(width / 2 - 0.85, height + 0.65, 0.7);
  tank.castShadow = true;
  tank.userData.viewLayer = "detalhe";
  group.add(tank);
  const frontZ = -depth / 2 - 0.03;
  group.add(box(0.95, 1.8, 0.12, 0x2c3e50, 0, 0.9, frontZ - 0.02));
  group.add(box(1.5, 0.1, 0.65, detail.roofColor, 0, 2.02, frontZ - 0.32));
  group.add(box(1.3, 0.12, 0.5, 0xbcaaa4, 0, 0.06, frontZ - 0.35));
  const plaqueMaterial = new THREE.MeshStandardMaterial({ color: 0x9e9e9e, roughness: 0.6 });
  housePlaqueMaterials.set(building.id, plaqueMaterial);
  const mailPost = box(0.08, 0.55, 0.08, 0x6d4c41, width / 2 + 0.3, 0.28, frontZ - 0.85);
  mailPost.userData.viewLayer = "detalhe";
  group.add(mailPost);
  const mailBox = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.2), plaqueMaterial);
  mailBox.position.set(width / 2 + 0.3, 0.66, frontZ - 0.85);
  mailBox.castShadow = true;
  mailBox.userData.viewLayer = "detalhe";
  group.add(mailBox);
  const windowXs = building.unitsPerFloor >= 2 ? [-1.75, -0.6, 0.6, 1.75] : [-1.4, 0, 1.4];
  for (let floor = 0; floor < building.floors; floor += 1) {
    const y = floor * floorHeight + floorHeight * 0.58;
    windowXs.forEach((x, windowIndex) => {
      group.add(glowBox(0.8, 0.62, 0.1, (floor * 3 + windowIndex) % 3 === 0, x, y, frontZ));
      // Sacadas nos andares altos, nas janelas das pontas.
      if (floor > 0 && (windowIndex === 0 || windowIndex === windowXs.length - 1)) {
        const slab = box(1.0, 0.08, 0.45, 0xb0bec5, x, y - 0.42, frontZ - 0.22);
        slab.userData.viewLayer = "detalhe";
        group.add(slab);
        const railing = box(1.0, 0.3, 0.05, 0x78909c, x, y - 0.22, frontZ - 0.42);
        railing.userData.viewLayer = "detalhe";
        group.add(railing);
      }
    });
  }
  for (const x of [-width / 2 - 0.45, width / 2 + 0.45]) {
    const bush = createBush(0.3);
    bush.position.set(x, 0.26, frontZ - 0.3);
    bush.userData.viewLayer = "detalhe";
    group.add(bush);
  }
  const label = createLabel(building.name, 0.82);
  label.position.set(0, height + 1.15, 0);
  group.add(label);
  return group;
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

function createFactory(factory: FactoryLayout) {
  const group = new THREE.Group();
  group.position.set(factory.x, 0, factory.z);
  group.name = factory.id;
  group.userData.factory = factory;

  const building = box(4.1, 2.3, 3.1, factory.color);
  building.userData.factory = factory;
  group.add(building);
  group.add(box(4.45, 0.32, 3.45, 0x34495e, 0, 2.45, 0));
  group.add(box(0.65, 2.9, 0.65, 0xbdc3c7, -1.5, 3.55, -0.9));
  const doorZ = factory.z < 0 ? 1.58 : -1.58;
  const doorSign = factory.z < 0 ? 1 : -1;
  group.add(box(1.15, 1.6, 0.12, 0x2c3e50, 0, 0.8, doorZ));
  // RF-31 (v0.14.0): janelas da frente e das laterais, algumas acesas à noite.
  const detail = factoryDetailForId(factory.id);
  const frontXs = [-1.5, 1.5];
  frontXs.forEach((x, index) => {
    group.add(glowBox(0.85, 0.7, 0.1, detail.litSideWindows[index], x, 1.6, doorZ));
  });
  for (const sideX of [-2.06, 2.06]) {
    group.add(glowBox(0.1, 0.6, 0.85, detail.litSideWindows[sideX < 0 ? 0 : 1], sideX, 1.55, 0));
  }
  if (detail.hasRoofVent) {
    group.add(box(0.7, 0.5, 0.7, 0x90a4ae, 1.3, 2.8, 0.7));
  }
  // Doca de carga no lado da porta: plataforma, caixas e barril.
  group.add(box(2.8, 0.18, 0.95, 0x9e9e9e, 0, 0.09, doorZ + doorSign * 0.5));
  const crateSpots = [[-1.15, 0.35], [1.2, 0.35], [-1.1, 0.75]] as const;
  for (let i = 0; i < detail.crateCount; i += 1) {
    const [cx, cy] = crateSpots[i % crateSpots.length];
    group.add(box(0.55, 0.5, 0.55, i % 2 ? 0xa1887f : 0x8d6e63, cx, 0.18 + cy * 0.5, doorZ + doorSign * 0.5));
  }
  if (detail.hasBarrel) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.62, 12), material(0x607d8b));
    barrel.position.set(1.85, 0.31, doorZ + doorSign * 0.45);
    barrel.castShadow = true;
    group.add(barrel);
  }
  // RF-31 (v0.32.0): portaria na entrada — guarita ao lado da porta, com
  // janela (acesa à noite quando windowLit), telhado e cancela.
  const gatehouse = factoryGatehouseForId(factory.id);
  const gatePos = factoryGatehousePosition(factory);
  const gateX = gatePos.x - factory.x;
  const gateZ = gatePos.z - factory.z;
  const booth = box(0.95, 1.15, 0.95, 0xe8dcc3, gateX, 0.58, gateZ);
  booth.userData.viewLayer = "detalhe";
  group.add(booth);
  const boothRoof = box(1.15, 0.12, 1.15, 0x6d4c41, gateX, 1.22, gateZ);
  boothRoof.userData.viewLayer = "detalhe";
  group.add(boothRoof);
  const boothWindow = glowBox(0.6, 0.45, 0.06, gatehouse.windowLit, gateX, 0.65, gateZ + doorSign * 0.5);
  boothWindow.userData.viewLayer = "detalhe";
  group.add(boothWindow);
  if (gatehouse.hasBarrier) {
    const arm = box(1.7, 0.08, 0.08, 0xe74c3c, gateX - gatehouse.side * 0.85, 0.95, gateZ);
    arm.userData.viewLayer = "detalhe";
    group.add(arm);
  }
  const label = createLabel(factory.name, .82);
  label.position.set(0, 3.55, 0);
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
  // Tamanhos seguem o índice (mesma fórmula de buildingFootprints em shared/layout.ts).
  // Casinha de vila (v0.29.0) passa o tamanho fixo (VILLAGE_UNIT_SIZE), igual ao footprint.
  const width = dims?.width ?? 2.05 + (index % 3) * 0.5;
  const depth = dims?.depth ?? 1.9 + (index % 2) * 0.5;
  const height = dims?.height ?? 1.55 + (index % 4) * 0.25;
  // RF-31 (v0.14.0): cores e decoração determinísticos por casa (shared/cityDetail.ts).
  // v0.18.0: pintura gasta dessatura a parede; garagem ao lado em ~40% das casas.
  const detail = houseDetailForId(house.id);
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
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.78, 0.95, 4), material(detail.roofColor));
  roof.position.y = height + 0.48;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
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
  // Degrau da porta e varanda em algumas casas.
  group.add(box(0.75, 0.12, 0.4, 0xbcaaa4, 0, 0.06, frontZ - 0.18));
  if (detail.hasPorch) {
    group.add(box(width * 0.72, 0.09, 0.75, 0xd7ccc8, 0, 0.05, frontZ - 0.4));
    for (const x of [-width * 0.3, width * 0.3]) {
      group.add(box(0.12, 1.25, 0.12, 0x8d6e63, x, 0.62, frontZ - 0.7));
    }
    group.add(box(width * 0.8, 0.09, 0.95, detail.roofColor, 0, 1.32, frontZ - 0.42));
  }
  // Jardim da frente: canteiro verde, arbustos, florzinhas e cerca baixa com vão na porta.
  // Camada "detalhe" (RF-32): jardim e árvore somem juntos na opção de vista.
  if (detail.hasGarden) {
    const garden = box(width + 0.8, 0.06, 1.0, 0x558b2f, 0, 0.03, frontZ - 0.75);
    garden.castShadow = false;
    garden.userData.viewLayer = "detalhe";
    group.add(garden);
    for (const x of [-width / 2 - 0.15, width / 2 + 0.15]) {
      const bush = createBush(0.24);
      bush.position.set(x, 0.22, frontZ - 0.85);
      bush.userData.viewLayer = "detalhe";
      group.add(bush);
    }
    const flowerColors = [0xef5350, 0xffca28, 0xab47bc];
    [-0.7, 0, 0.7].forEach((offset, flowerIndex) => {
      const flower = box(0.13, 0.16, 0.13, flowerColors[(index + flowerIndex) % flowerColors.length], offset * width * 0.55, 0.14, frontZ - 1.05);
      flower.userData.viewLayer = "detalhe";
      group.add(flower);
    });
    const fenceZ = frontZ - 1.3;
    const fenceLength = width / 2 + 0.35;
    for (const fenceX of [-(0.55 + fenceLength / 2), 0.55 + fenceLength / 2]) {
      const fence = box(fenceLength, 0.34, 0.07, detail.fenceColor, fenceX, 0.17, fenceZ);
      fence.userData.viewLayer = "detalhe";
      group.add(fence);
    }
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
    const tree = createTree(detail.treeKind);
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

/** Píer com barco (RF-31, v0.25.0): tábuas sobre a praia até o mar, postes
 *  descendo à água e um barquinho ancorado no fim. Cenário por enquanto
 *  (pesca/transporte são da Fase 5); camada "detalhe". */
function createPier() {
  const pier = pierLayout();
  const group = new THREE.Group();
  group.userData.viewLayer = "detalhe";
  const length = pier.zEnd - pier.zStart;
  const deck = box(pier.width, 0.12, length, 0x8d6e63, pier.x, 0.55, pier.zStart + length / 2);
  group.add(deck);
  for (let z = pier.zStart + 0.7; z <= pier.zEnd; z += 1.6) {
    for (const sideX of [-pier.width / 2 + 0.12, pier.width / 2 - 0.12]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.15, 8), material(0x5d4037));
      post.position.set(pier.x + sideX, 0.05, z);
      post.castShadow = true;
      group.add(post);
    }
  }
  const boat = new THREE.Group();
  boat.name = "barco-comercio";
  boat.position.set(pier.boat.x, -0.15, pier.boat.z);
  boat.rotation.y = pier.boat.angle;
  boat.add(box(1.1, 0.45, 2.4, 0x6d4c41, 0, 0.22, 0));
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 4), material(0x6d4c41));
  bow.position.set(0, 0.22, 1.6);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.castShadow = true;
  boat.add(bow);
  boat.add(box(0.85, 0.5, 0.85, 0xf5f5f5, 0, 0.68, -0.5));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 8), material(0x795548));
  mast.position.set(0, 1.3, 0.45);
  mast.castShadow = true;
  boat.add(mast);
  group.add(boat);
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
  const beach = box(cityLayout.width + 7, 0.18, cityLayout.depth + 7, 0xe8d8a8, 0, -0.18, 0);
  beach.castShadow = false;
  beach.name = "praia";
  scene.add(beach);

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
  scene.add(box(cityLayout.width, 0.06, 2.3, 0x3d454d, 0, 0.03, 0));
  scene.add(box(2.3, 0.06, cityLayout.depth, 0x3d454d, 0, 0.035, 0));
  for (let x = -24; x <= 24; x += 2.4) scene.add(box(0.9, 0.08, 0.14, 0xffffff, x, 0.08, 0));
  for (let z = -17; z <= 17; z += 2.4) scene.add(box(0.14, 0.08, 0.9, 0xffffff, 0, 0.085, z));
  // RF-31 (v0.14.0): calçadas claras nas laterais das ruas e postes de luz.
  for (const side of [-1.45, 1.45]) {
    const sidewalkH = box(cityLayout.width, 0.05, 0.55, 0xb0bec5, 0, 0.04, side);
    sidewalkH.castShadow = false;
    scene.add(sidewalkH);
    const sidewalkV = box(0.55, 0.05, cityLayout.depth, 0xb0bec5, side, 0.045, 0);
    sidewalkV.castShadow = false;
    scene.add(sidewalkV);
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
  // RF-31 (v0.25.0): parquinho a leste da praça e píer com barco ao sul.
  scene.add(createPlayground());
  scene.add(createPier());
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

  // Praça onde moradores relaxam e socializam.
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, .12, 36), material(0xd7c7a5));
  plaza.position.set(cityLayout.plaza.x, .06, cityLayout.plaza.z);
  plaza.receiveShadow = true;
  scene.add(plaza);
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(.72, .85, .55, 24), material(0x4fc3f7));
  fountain.position.set(cityLayout.plaza.x, .34, cityLayout.plaza.z);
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
      cityLayout.plaza.x + Math.cos(angle) * 2.35,
      0.26,
      cityLayout.plaza.z + Math.sin(angle) * 2.35,
    );
    bush.userData.viewLayer = "detalhe";
    scene.add(bush);
  }
  for (const [dx, dz] of [[-2.15, -2.15], [2.15, 2.15]] as const) {
    const lampGroup = createStreetLamp();
    lampGroup.position.set(cityLayout.plaza.x + dx, 0, cityLayout.plaza.z + dz);
    lampGroup.userData.viewLayer = "detalhe";
    scene.add(lampGroup);
  }

  // Escola (v0.7.0): prédio simples com pátio em frente, onde os estudantes ficam visíveis.
  {
    const school = cityLayout.school;
    const group = new THREE.Group();
    group.position.set(school.x, 0, school.z);
    group.name = school.id;
    group.add(box(5.2, 2.6, 3.2, school.color));
    group.add(box(5.6, 0.32, 3.6, 0x34495e, 0, 2.75, 0));
    group.add(box(1.15, 1.7, 0.12, 0x2c3e50, 0, 0.85, 1.66));
    group.add(box(1.6, 0.14, 0.5, 0xbcaaa4, 0, 0.07, 1.85));
    [-1.8, 1.8].forEach((x, windowIndex) => {
      group.add(glowBox(0.95, 0.75, 0.1, windowIndex === 0, x, 1.7, 1.62));
    });
    for (const x of [-2.9, 2.9]) {
      const bush = createBush(0.3);
      bush.position.set(x, 0.26, 1.9);
      bush.userData.viewLayer = "detalhe";
      group.add(bush);
    }
    const schoolTree = createTree("round");
    schoolTree.position.set(3.4, 0, 2.8);
    schoolTree.userData.viewLayer = "detalhe";
    group.add(schoolTree);
    const yard = box(5.4, 0.05, 1.8, 0xd7c7a5, 0, 0.03, 2.6);
    yard.castShadow = false;
    group.add(yard);
    const schoolLabel = createLabel(school.name, .82);
    schoolLabel.position.set(0, 3.6, 0);
    group.add(schoolLabel);
    scene.add(group);
  }

  // Faculdade e Curso Técnico (v0.9.0): prédio mais alto que a escola, com
  // duas fileiras de janelas e pátio em frente, onde os universitários ficam visíveis.
  {
    const college = cityLayout.college;
    const group = new THREE.Group();
    group.position.set(college.x, 0, college.z);
    group.name = college.id;
    group.add(box(5.6, 3.4, 3.2, college.color));
    group.add(box(6.0, 0.32, 3.6, 0x34495e, 0, 3.55, 0));
    group.add(box(1.15, 1.7, 0.12, 0x2c3e50, 0, 0.85, 1.66));
    group.add(box(1.6, 0.14, 0.5, 0xbcaaa4, 0, 0.07, 1.85));
    let collegeWindow = 0;
    for (const y of [1.6, 2.6]) {
      for (const x of [-1.9, -0.65, 0.65, 1.9]) {
        group.add(glowBox(0.85, 0.7, 0.1, collegeWindow % 3 === 0, x, y, 1.62));
        collegeWindow += 1;
      }
    }
    for (const x of [-3.1, 3.1]) {
      const bush = createBush(0.3, 0x2e7d32);
      bush.position.set(x, 0.26, 1.9);
      bush.userData.viewLayer = "detalhe";
      group.add(bush);
    }
    const collegeTree = createTree("pine");
    collegeTree.position.set(-3.6, 0, 2.8);
    collegeTree.userData.viewLayer = "detalhe";
    group.add(collegeTree);
    const yard = box(5.8, 0.05, 1.8, 0xd7c7a5, 0, 0.03, 2.6);
    yard.castShadow = false;
    group.add(yard);
    const collegeLabel = createLabel(college.name, .82);
    collegeLabel.position.set(0, 4.4, 0);
    group.add(collegeLabel);
    scene.add(group);
  }

  for (const factory of cityLayout.factories) scene.add(createFactory(factory));
  cityLayout.houses.forEach((house, index) => scene.add(createHouse(house, index)));
  // Lotes futuros (v0.24.0): a casa já é montada, mas nasce oculta mostrando só
  // o terreno vazio; applyBuiltHouses revela quando o save a registra construída.
  cityLayout.futureHouseLots.forEach((lot, lotIndex) => {
    const group = createHouse(lot, cityLayout.houses.length + lotIndex);
    group.visible = false;
    futureHouseGroups.set(lot.id, group);
    scene.add(group);
    const patch = box(3.4, 0.06, 3.0, 0xcbbf9f, lot.x, 0.03, lot.z);
    patch.castShadow = false;
    patch.userData.viewLayer = "detalhe";
    futureLotPatches.set(lot.id, patch);
    scene.add(patch);
    // Obra por etapas (v0.27.0): canteiro oculto até a obra começar no save.
    const site = createConstructionSite(lot, cityLayout.houses.length + lotIndex);
    futureConstructionSites.set(lot.id, site);
    scene.add(site.group);
  });
  // Prédios com andares (v0.28.0): mesma revelação por lote — terreno vazio,
  // canteiro proporcional ao bloco e prédio pronto quando o save registra.
  cityLayout.apartmentBuildings.forEach((building) => {
    const group = createApartmentBuilding(building);
    group.visible = false;
    futureHouseGroups.set(building.id, group);
    scene.add(group);
    const patch = box(5.6, 0.06, 4.6, 0xcbbf9f, building.x, 0.03, building.z);
    patch.castShadow = false;
    patch.userData.viewLayer = "detalhe";
    futureLotPatches.set(building.id, patch);
    scene.add(patch);
    const site = createConstructionSite(
      building,
      cityLayout.houses.length + cityLayout.futureHouseLots.length,
      { width: 4.8, depth: 3.8, height: building.floors * 1.15 },
    );
    futureConstructionSites.set(building.id, site);
    scene.add(site.group);
  });
  // Vilas (v0.29.0): casinhas menores ao redor do pátio comum, com a mesma
  // revelação por lote; o pátio pavimentado e o portão de entrada só
  // aparecem quando todas as casinhas ficam prontas (applyBuiltHouses).
  for (const village of cityLayout.villages) {
    for (const unit of village.units) {
      const group = createHouse(unit, 0, VILLAGE_UNIT_SIZE);
      group.visible = false;
      futureHouseGroups.set(unit.id, group);
      scene.add(group);
      const patch = box(2.6, 0.06, 2.4, 0xcbbf9f, unit.x, 0.03, unit.z);
      patch.castShadow = false;
      patch.userData.viewLayer = "detalhe";
      futureLotPatches.set(unit.id, patch);
      scene.add(patch);
      const site = createConstructionSite(unit, 0, VILLAGE_UNIT_SIZE);
      futureConstructionSites.set(unit.id, site);
      scene.add(site.group);
    }
    const common = new THREE.Group();
    common.position.set(village.x, 0, village.z);
    common.visible = false;
    const courtyard = box(5.6, 0.05, 4.8, 0xd7c7a5, 0, 0.03, 0.2);
    courtyard.castShadow = false;
    courtyard.userData.viewLayer = "detalhe";
    common.add(courtyard);
    // Portão de entrada ao sul do pátio: dois postes e a viga, com a placa da vila.
    for (const postX of [-0.85, 0.85]) {
      common.add(box(0.18, 1.7, 0.18, 0x6d4c41, postX, 0.85, 3.0));
    }
    common.add(box(1.9, 0.18, 0.18, 0x6d4c41, 0, 1.7, 3.0));
    const villageLabel = createLabel(village.name, 0.7);
    villageLabel.position.set(0, 2.3, 3.0);
    common.add(villageLabel);
    for (const bushX of [-2.3, 2.3]) {
      const bush = createBush(0.26);
      bush.position.set(bushX, 0.24, 2.4);
      bush.userData.viewLayer = "detalhe";
      common.add(bush);
    }
    villageCommonGroups.set(village.id, common);
    scene.add(common);
  }
  // Condomínios (v0.30.0): unidades ao redor do pátio comum, com a mesma
  // revelação por lote; o pátio pavimentado, o muro e a portaria de entrada
  // só aparecem quando todas as unidades ficam prontas (applyBuiltHouses).
  for (const condominium of cityLayout.condominiums) {
    for (const unit of condominium.units) {
      const group = createHouse(unit, 0, CONDOMINIUM_UNIT_SIZE);
      group.visible = false;
      futureHouseGroups.set(unit.id, group);
      scene.add(group);
      const patch = box(2.8, 0.06, 2.6, 0xcbbf9f, unit.x, 0.03, unit.z);
      patch.castShadow = false;
      patch.userData.viewLayer = "detalhe";
      futureLotPatches.set(unit.id, patch);
      scene.add(patch);
      const site = createConstructionSite(unit, 0, CONDOMINIUM_UNIT_SIZE);
      futureConstructionSites.set(unit.id, site);
      scene.add(site.group);
    }
    const common = new THREE.Group();
    common.position.set(condominium.x, 0, condominium.z);
    common.visible = false;
    const courtyard = box(5.6, 0.05, 4.8, 0xd7c7a5, 0, 0.03, 0.2);
    courtyard.castShadow = false;
    courtyard.userData.viewLayer = "detalhe";
    common.add(courtyard);
    // Muro baixo ao redor do pátio, com abertura ao sul para a portaria.
    const wallColor = 0xb0a58e;
    common.add(box(5.6, 0.7, 0.18, wallColor, 0, 0.35, -2.2));
    for (const sideX of [-2.8, 2.8]) {
      common.add(box(0.18, 0.7, 4.6, wallColor, sideX, 0.35, 0.2));
    }
    for (const segX of [-1.95, 1.95]) {
      common.add(box(1.7, 0.7, 0.18, wallColor, segX, 0.35, 2.6));
    }
    // Portaria na entrada sul: guarita com janela acesa à noite e placa.
    const gatehouse = box(1.5, 1.15, 1.1, 0xe8dcc3, 0, 0.58, 3.4);
    gatehouse.userData.viewLayer = "detalhe";
    common.add(gatehouse);
    const gateRoof = box(1.7, 0.12, 1.3, 0x6d4c41, 0, 1.22, 3.4);
    gateRoof.userData.viewLayer = "detalhe";
    common.add(gateRoof);
    const gateWindow = box(0.7, 0.5, 0.06, 0xffd98a, 0, 0.65, 3.4 - 0.58);
    gateWindow.userData.viewLayer = "detalhe";
    common.add(gateWindow);
    const condoLabel = createLabel(condominium.name, 0.7);
    condoLabel.position.set(0, 2.0, 3.4);
    common.add(condoLabel);
    for (const bushX of [-2.3, 2.3]) {
      const bush = createBush(0.26);
      bush.position.set(bushX, 0.24, 2.4);
      bush.userData.viewLayer = "detalhe";
      common.add(bush);
    }
    condominiumCommonGroups.set(condominium.id, common);
    scene.add(common);
  }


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
  const roadH = flat(transport.horizontalRoad.width, transport.horizontalRoad.depth, 0x607d8b, 0.35, transport.horizontalRoad.x, 0.105, transport.horizontalRoad.z);
  roadH.userData.viewLayer = "transporte";
  scene.add(roadH);
  const roadV = flat(transport.verticalRoad.width, transport.verticalRoad.depth, 0x607d8b, 0.35, transport.verticalRoad.x, 0.105, transport.verticalRoad.z);
  roadV.userData.viewLayer = "transporte";
  scene.add(roadV);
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
    for (const tile of landPriceTiles((x, z) => terrainAt(grid, x, z).buildCostMultiplier)) {
      const plate = flat(tile.width, tile.depth, LAND_PRICE_COLORS[tile.band], 0.35, tile.x, 0.125, tile.z);
      plate.userData.viewLayer = "preco-terra";
      scene.add(plate);
    }
  }
}
