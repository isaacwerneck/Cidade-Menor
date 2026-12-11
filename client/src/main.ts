import * as THREE from "three";
import "./style.css";
import { cityLayout, condominiumUnits, factoryDoor, homeDoor, houseLotById, villageUnits, type FactoryLayout } from "../../shared/layout";
import {
  clampViewSize, distanceMeters, formatDistance, generateTerrain, terrainAt, travelTimeMinutes, walkingMinutesBetween, viewWidthMeters, zoomLevelForViewSize,
  ISLAND_DEPTH_UNITS, ISLAND_WIDTH_UNITS, TERRAIN_KIND_LABELS, type TerrainGrid,
} from "../../shared/terrain";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../shared/calendar";
import {
  appearanceForId, canWork, isEnrolledHigherEd, isHigherEdCompleted, meetsProfessionRequirement, outfitNeedsReplacement,
  OUTFIT_STYLE_LABELS, performanceBandFor, PROFESSION_LABELS, SHIFT_LABELS, stageForAge,
} from "../../shared/life";
import { itemNames, type Factory, type ItemId, type Resident, type WorldState } from "../../shared/types";
import {
  DEFAULT_VIEW_OPTIONS, GRAPHICS_QUALITY_LABELS, THEME_LABELS, detailDistanceForQuality, normalizeViewOptions, pixelRatioForQuality, resolveTheme, resolveThemePalette, shadowsEnabledForQuality, themeBlendForHour,
  type GraphicsQuality, type ViewOptions, type ViewTheme,
} from "../../shared/viewOptions";
import { ALERT_LABELS, LAND_PRICE_LABELS, LAND_USE_LABELS, WORK_LABELS, alertSummaryFor, focusPlaces, focusTargetForPlace, type FocusPlaceKind } from "../../shared/mapLayers";
import { applyBoatPosition, applyBuiltHouses, applyDayNight, applyDetailDistance, applyHouseAlerts, applyHouseConditions, applySecondCity, applyTheme, applyVegetationDensity, applyViewLayers, createCity } from "./city/createCity";
import { CONDO_FEE_PER_MONTH, houseBandFor, houseCapacityFor, houseValueFor, monthlyRentFor, RENOVATION_THRESHOLD } from "../../shared/housing";
import { councilSizeFor, monthlyServicesCostFor, monthlyTaxFor, monthlyUpkeepFor, PRODUCTION_BUILDING_LABELS, REGIONAL_PRODUCTION_ITEMS, SECOND_CITY_SPECIALIZATION_LABELS, settlementFestivalStatusFor, settlementRoadLabelFor, settlementRoadStateFor, settlementSchoolQualityFor, settlementServiceLabelFor, settlementServicesSummaryFor, settlementWorkFor, settlementWorkLabelFor, settlementWorkProgressFor, settlementWorksSummaryFor, specializationTransitionCostFor, specializationTransitionDurationFor, specializationTransitionProgressFor, specializationVoteSummaryFor, topTradeDemandFor } from "../../shared/secondCity";
import { nextDepartureDay } from "../../shared/trade";
import { reputationLabelFor } from "../../shared/reputation";
import { BOAT_LEG_LABELS, boatPositionFor, floatDayFor } from "../../shared/boat";
import { fogFactorFor, lampGlowFactorFor, rainDropCountFor, weatherForDay, type DayWeather } from "../../shared/weather";
import { createFactoryInterior } from "./interior/createFactoryInterior";
import { createWorker, type WorkerVisual } from "./workers/createWorker";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;

/** Financiamento e valorização (v0.37.0): valor de mercado da casa pelo
 *  terreno do lote — a grade do terreno é gerada uma vez por seed e reusada
 *  em cada atualização do HUD, sem regerar a ilha a cada segundo. */
let cachedTerrainSeed = -1;
let cachedTerrainGrid: TerrainGrid | null = null;
function houseMarketValue(seed: number, house: { id: string; condition: number; floors?: number }): number {
  if (cachedTerrainSeed !== seed || !cachedTerrainGrid) {
    cachedTerrainGrid = generateTerrain(seed);
    cachedTerrainSeed = seed;
  }
  const lot = houseLotById(house.id);
  const multiplier = lot ? terrainAt(cachedTerrainGrid, lot.x, lot.z).buildCostMultiplier : 1;
  return houseValueFor(house.condition, house.floors ?? 1, multiplier);
}
const details = document.querySelector<HTMLElement>("#details")!;
const events = document.querySelector<HTMLElement>("#events")!;
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;
const speedButton = document.querySelector<HTMLButtonElement>("#speed")!;
const resetButton = document.querySelector<HTMLButtonElement>("#reset")!;
const zoomInButton = document.querySelector<HTMLButtonElement>("#zoom-in")!;
const zoomOutButton = document.querySelector<HTMLButtonElement>("#zoom-out")!;
const viewResetButton = document.querySelector<HTMLButtonElement>("#view-reset")!;
const qualitySelect = document.querySelector<HTMLSelectElement>("#quality")!;
const themeSelect = document.querySelector<HTMLSelectElement>("#theme")!;
const namesCheckbox = document.querySelector<HTMLInputElement>("#layer-names")!;
const resourcesCheckbox = document.querySelector<HTMLInputElement>("#layer-resources")!;
const detailCheckbox = document.querySelector<HTMLInputElement>("#layer-detail")!;
const landUseCheckbox = document.querySelector<HTMLInputElement>("#layer-landuse")!;
const transportCheckbox = document.querySelector<HTMLInputElement>("#layer-transport")!;
const landPriceCheckbox = document.querySelector<HTMLInputElement>("#layer-landprice")!;
const worksCheckbox = document.querySelector<HTMLInputElement>("#layer-works")!;
const alertsCheckbox = document.querySelector<HTMLInputElement>("#layer-alerts")!;
const photoButton = document.querySelector<HTMLButtonElement>("#photo")!;
const photoExitButton = document.querySelector<HTMLButtonElement>("#photo-exit")!;
const followStopButton = document.querySelector<HTMLButtonElement>("#follow-stop")!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 600);
camera.position.set(30, 34, 30);
camera.lookAt(0, 0, 0);

// Zoom por níveis tipo mapa (Fase 0.5, v0.16.0): roda/botões mudam a
// viewSize; arrastar move o alvo no chão. Longe (cidade ou mais), as
// pessoas viram pontos agregados em vez de corpos detalhados.
const CAMERA_OFFSET = new THREE.Vector3(30, 34, 30);
let viewSize = window.innerWidth < 700 ? 22 : 18.5;
const viewTarget = new THREE.Vector3(0, 0, 0);
const MAX_AGGREGATE_POINTS = 512;
const aggregateGeometry = new THREE.BufferGeometry();
aggregateGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_AGGREGATE_POINTS * 3), 3));
aggregateGeometry.setDrawRange(0, 0);
const aggregatePoints = new THREE.Points(aggregateGeometry, new THREE.PointsMaterial({
  color: 0xffe9a8, size: 5, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false,
}));
aggregatePoints.frustumCulled = false;
aggregatePoints.visible = false;

// Clima visual (RF-31, v0.26.0): chuva em pontos caindo sobre a cidade e
// neblina que encurta o far fog — derivados do dia+seed (shared/weather.ts),
// sem campo no save. O fator fica guardado para o applyView (zoom) respeitar.
let currentWeather: DayWeather = weatherForDay(0, 0);
let weatherFogFactor = 1;
const MAX_RAIN_DROPS = 2000;
const rainGeometry = new THREE.BufferGeometry();
{
  const positions = new Float32Array(MAX_RAIN_DROPS * 3);
  for (let i = 0; i < MAX_RAIN_DROPS; i += 1) {
    positions[i * 3] = -32 + Math.random() * 64;
    positions[i * 3 + 1] = Math.random() * 26;
    positions[i * 3 + 2] = -32 + Math.random() * 64;
  }
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
}
rainGeometry.setDrawRange(0, 0);
const rainPoints = new THREE.Points(rainGeometry, new THREE.PointsMaterial({
  color: 0xcfe6ff, size: 0.14, transparent: true, opacity: 0.75, depthWrite: false,
}));
rainPoints.frustumCulled = false;
rainPoints.visible = false;
let lastRainFrameMs = performance.now();

function applyView() {
  viewSize = clampViewSize(viewSize);
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.left = -viewSize * aspect;
  camera.right = viewSize * aspect;
  camera.top = viewSize;
  camera.bottom = -viewSize;
  camera.updateProjectionMatrix();
  viewTarget.x = Math.max(-ISLAND_WIDTH_UNITS / 2, Math.min(ISLAND_WIDTH_UNITS / 2, viewTarget.x));
  viewTarget.z = Math.max(-ISLAND_DEPTH_UNITS / 2, Math.min(ISLAND_DEPTH_UNITS / 2, viewTarget.z));
  camera.position.copy(viewTarget).add(CAMERA_OFFSET);
  camera.lookAt(viewTarget);
  const aggregate = zoomLevelForViewSize(viewSize).aggregate;
  aggregatePoints.visible = aggregate && !selectedFactory;
  for (const visual of cityWorkers.values()) {
    if (aggregate) visual.group.visible = false;
  }
  if (cityScene.fog instanceof THREE.Fog) {
    cityScene.fog.near = viewSize * 1.4 * weatherFogFactor;
    cityScene.fog.far = (viewSize * 3 + 80) * weatherFogFactor;
  }
  // RF-32 (v0.41.0): a distância de detalhe segue o zoom — afastou além do
  // limite da qualidade, o detalhe some sem recriar a cena.
  applyDetailDistance(cityScene, viewOptions.quality, viewSize, viewOptions.showDetail);
}

function resetView() {
  followedResidentId = undefined;
  followBoat = false;
  updateFollowButton();
  viewTarget.set(0, 0, 0);
  viewSize = window.innerWidth < 700 ? 22 : 18.5;
  applyView();
}

// Opções visuais do observador (RF-32, v0.17.0): preferência da tela guardada
// no localStorage — nunca no save. Qualidade mexe em pixel ratio/sombras;
// camadas ligam/desligam nomes, recursos e detalhe sem recriar a cena.
const VIEW_OPTIONS_STORAGE_KEY = "cidade-menor:view-options:v1";
function loadViewOptions(): ViewOptions {
  try {
    const raw = window.localStorage.getItem(VIEW_OPTIONS_STORAGE_KEY);
    return raw ? normalizeViewOptions(JSON.parse(raw)) : { ...DEFAULT_VIEW_OPTIONS };
  } catch {
    return { ...DEFAULT_VIEW_OPTIONS };
  }
}
let viewOptions: ViewOptions = loadViewOptions();
let followedResidentId: string | undefined;
// Seguir veículo (RF-32, v0.49.0): a câmera acompanha o barco de comércio.
let followBoat = false;
let photoMode = false;

function applyShadowsToScene(scene: THREE.Scene, enabled: boolean) {
  scene.traverse((object) => {
    const light = object as THREE.DirectionalLight;
    if (light.isDirectionalLight) light.castShadow = enabled;
    const materials = (object as THREE.Mesh).material;
    if (materials) {
      for (const material of Array.isArray(materials) ? materials : [materials]) material.needsUpdate = true;
    }
  });
}

// Tema de luz (RF-32, v0.48.0; transição gradual v0.51.0): resolve a escolha
// do observador para a hora simulada atual (sem mundo, meio-dia) e aplica a
// paleta na cena — no automático a paleta já vem mesclada com a transição
// gradual ao redor dos limites do relógio. `syncWorld` reaplica a cada
// sincronização, então o automático acompanha o relógio sem precisar de
// temporizador próprio.
function applyThemeNow() {
  const hour = world ? world.minuteOfDay / 60 : 12;
  applyTheme(cityScene, resolveThemePalette(viewOptions.theme, hour));
}

function applyViewOptions() {
  viewOptions = normalizeViewOptions(viewOptions);
  renderer.setPixelRatio(pixelRatioForQuality(viewOptions.quality, window.devicePixelRatio || 1));
  const shadows = shadowsEnabledForQuality(viewOptions.quality);
  renderer.shadowMap.enabled = shadows;
  applyShadowsToScene(cityScene, shadows);
  if (interiorScene) applyShadowsToScene(interiorScene, shadows);
  applyThemeNow();
  applyViewLayers(cityScene, viewOptions);
  if (interiorScene) applyViewLayers(interiorScene, viewOptions);
  // RF-32 (v0.42.0): marcadores de obras/alertas seguem o save e a camada.
  if (world) applyHouseAlerts(world.houses ?? [], viewOptions);
  // RF-32 (v0.32.0): a qualidade também poda a vegetação do entorno.
  applyVegetationDensity(viewOptions.quality);
  qualitySelect.value = viewOptions.quality;
  themeSelect.value = viewOptions.theme;
  namesCheckbox.checked = viewOptions.showNames;
  resourcesCheckbox.checked = viewOptions.showResources;
  detailCheckbox.checked = viewOptions.showDetail;
  landUseCheckbox.checked = viewOptions.showLandUse;
  transportCheckbox.checked = viewOptions.showTransport;
  landPriceCheckbox.checked = viewOptions.showLandPrice;
  worksCheckbox.checked = viewOptions.showWorks;
  alertsCheckbox.checked = viewOptions.showAlerts;
  try {
    window.localStorage.setItem(VIEW_OPTIONS_STORAGE_KEY, JSON.stringify(viewOptions));
  } catch {
    // localStorage indisponível: a preferência vale só nesta sessão.
  }
  resize();
}

function updateFollowButton() {
  followStopButton.hidden = !followedResidentId && !followBoat;
}

// Focar prédio (RF-32, v0.41.0): sai do interior se estiver dentro de uma
// fábrica, solta o seguir pessoa e leva a câmera ao centro do lugar com a
// vista fechada no tamanho do prédio.
function focusPlace(kind: FocusPlaceKind, x: number, z: number) {
  if (selectedFactory) leaveFactory();
  followedResidentId = undefined;
  followBoat = false;
  updateFollowButton();
  const target = focusTargetForPlace({ kind, x, z });
  viewTarget.set(target.x, 0, target.z);
  viewSize = clampViewSize(target.viewSize);
  applyView();
}

function setPhotoMode(on: boolean) {
  photoMode = on;
  document.body.classList.toggle("photo-mode", on);
  photoExitButton.hidden = !on;
}

let cityScene = createCity();
let citySeed: number | undefined;
let activeScene: THREE.Scene = cityScene;
let selectedFactory: FactoryLayout | undefined;
let interiorScene: THREE.Scene | undefined;
let interiorWorkers = new THREE.Group();
let world: WorldState | undefined;
let lastInteriorRefresh = 0;

const cityWorkers = new Map<string, WorkerVisual>();
const interiorWorkerVisuals = new Map<string, WorkerVisual>();
interface PositionSample {
  time: number;
  position: THREE.Vector3;
  state: Resident["state"];
  location: Resident["location"];
}

const positionSamples = new Map<string, PositionSample[]>();
const INTERPOLATION_DELAY_MS = 650;

function pushPositionSample(key: string, resident: Resident) {
  const now = performance.now();
  const samples = positionSamples.get(key) ?? [];
  const position = new THREE.Vector3(resident.position.x, 0, resident.position.z);
  const previous = samples[samples.length - 1];
  // Teleporte real de cena (porta/casa/fábrica): limpa o histórico para não deslizar pelo mapa.
  if (previous && (previous.location !== resident.location || previous.position.distanceTo(position) > 3)) {
    samples.length = 0;
  }
  samples.push({ time: now, position, state: resident.state, location: resident.location });
  while (samples.length > 2 && samples[1].time < now - 2000) samples.shift();
  positionSamples.set(key, samples);
}

function samplePosition(key: string, renderTime: number) {
  const samples = positionSamples.get(key);
  if (!samples?.length) return undefined;
  if (samples.length === 1 || renderTime <= samples[0].time) {
    return { position: samples[0].position, moving: samples[0].state === "walking" };
  }
  for (let index = 1; index < samples.length; index += 1) {
    const next = samples[index];
    if (renderTime <= next.time) {
      const previous = samples[index - 1];
      const span = Math.max(1, next.time - previous.time);
      const alpha = Math.max(0, Math.min(1, (renderTime - previous.time) / span));
      return {
        position: previous.position.clone().lerp(next.position, alpha),
        moving: previous.state === "walking" || next.state === "walking",
      };
    }
  }
  const latest = samples[samples.length - 1];
  return { position: latest.position, moving: latest.state === "walking" };
}

function ensureWorker(map: Map<string, WorkerVisual>, resident: Resident, parent: THREE.Object3D) {
  let visual = map.get(resident.id);
  if (!visual) {
    visual = createWorker(resident.color, resident.name, appearanceForId(resident.id), resident.outfit);
    visual.group.position.set(resident.position.x, 0, resident.position.z);
    map.set(resident.id, visual);
    parent.add(visual.group);
  }
  visual.setHappiness(resident.happiness);
  visual.setSenior(resident.ageYears >= 60);
  visual.setOutfit(resident.outfit.top, resident.outfit.bottom, resident.outfit.shoes);
  return visual;
}

function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function inventoryText(factory: Factory) {
  return (Object.entries(factory.inventory) as [ItemId, number][])
    .filter(([, amount]) => amount > 0)
    .map(([item, amount]) => `${itemNames[item]} ${amount}`)
    .join(" · ") || "estoque vazio";
}

function renderDetails() {
  if (!world) return;
  const aliveResidents = world.residents.filter((resident) => resident.alive);
  const averageHappiness = aliveResidents.length
    ? Math.round(aliveResidents.reduce((sum, resident) => sum + resident.happiness, 0) / aliveResidents.length)
    : 0;
  const childCount = aliveResidents.filter((resident) => resident.ageYears < 16).length;
  const studentCount = aliveResidents.filter((resident) => resident.educationLevel === "fundamental" || resident.educationLevel === "medio").length;
  const studyingSchoolNow = aliveResidents.filter((resident) => resident.state === "studying" && resident.location === "school").length;
  const studyingCollegeNow = aliveResidents.filter((resident) => resident.state === "studying" && resident.location === "college").length;
  const higherEnrolled = aliveResidents.filter((resident) => isEnrolledHigherEd(resident)).length;
  const higherDone = aliveResidents.filter((resident) => isHigherEdCompleted(resident.higherTrack, resident.higherDays)).length;
  const unemployedCount = aliveResidents.filter((resident) => canWork(resident.ageYears) && resident.jobFactoryId === "").length;
  const openSlots = world.factories.reduce((total, factory) => {
    const staff = aliveResidents.filter((resident) => resident.jobFactoryId === factory.id
      && meetsProfessionRequirement(resident.profession, factory.requiredProfession)).length;
    return total + Math.max(0, factory.machines.length - staff);
  }, 0);
  const educationLabel = (level: Resident["educationLevel"]) =>
    level === "concluido" ? "estudos concluídos" : level === "medio" ? "ensino médio" : level === "fundamental" ? "ensino fundamental" : "sem escola ainda";
  const higherLabel = (resident: Resident) => {
    if (isHigherEdCompleted(resident.higherTrack, resident.higherDays)) {
      return resident.higherTrack === "tecnico" ? "curso técnico concluído" : "faculdade concluída";
    }
    if (isEnrolledHigherEd(resident)) {
      return resident.higherTrack === "tecnico" ? "cursando técnico" : "cursando faculdade";
    }
    return "";
  };
  const deathCount = world.residents.length - aliveResidents.length;
  const householdCount = new Set(aliveResidents.map((resident) => resident.homeId)).size;
  const movedOutCount = aliveResidents.filter((resident) => resident.movedOutDay !== undefined).length;
  const wornOutfitCount = aliveResidents.filter((resident) => outfitNeedsReplacement(resident.outfit)).length;
  const employedResidents = aliveResidents.filter((resident) => resident.jobFactoryId !== "");
  const averagePerformance = employedResidents.length
    ? Math.round(employedResidents.reduce((sum, resident) => sum + resident.performance, 0) / employedResidents.length)
    : 0;
  const warnedCount = employedResidents.filter((resident) => resident.performanceWarnings > 0).length;
  const coupleCount = aliveResidents.filter((resident) => resident.partnerId).length / 2;
  // Conservação das moradias (v0.21.0): condição média e casas pedindo reforma.
  const houseRecords = world.houses ?? [];
  // Obra por etapas (v0.27.0): canteiro não entra na média de condição.
  const builtHouseRecords = houseRecords.filter((house) => (house.constructionProgress ?? 100) >= 100);
  const underConstructionHouses = houseRecords.filter((house) => (house.constructionProgress ?? 100) < 100);
  const averageHouseCondition = builtHouseRecords.length
    ? Math.round(builtHouseRecords.reduce((sum, house) => sum + house.condition, 0) / builtHouseRecords.length)
    : 0;
  const housesNeedingRenovation = builtHouseRecords.filter((house) => house.condition <= RENOVATION_THRESHOLD).length;
  const totalRenovations = houseRecords.reduce((sum, house) => sum + house.renovations, 0);
  // Reforma com material e mão de obra (v0.34.0): casas com obra em andamento.
  const housesUnderRenovation = houseRecords.filter(
    (house) => (house.renovationStartedDay ?? 0) > 0 && (house.renovationProgress ?? 100) < 100,
  );
  // Aluguel mensal (v0.22.0): soma das cobranças do mês e o atraso total.
  // Compra (v0.23.0): casa própria sai da soma do aluguel.
  const ownedHouses = houseRecords.filter((house) => house.ownerId);
  // Financiamento e valorização (v0.37.0): valor de mercado das casas prontas
  // e o que ainda falta pagar dos financiamentos ativos.
  const financedHouses = houseRecords.filter((house) => (house.installmentsLeft ?? 0) > 0 && house.ownerId);
  const financedRemainingTotal = houseRecords.reduce((sum, house) => sum + (house.financedTotal ?? 0), 0);
  const marketValueTotal = builtHouseRecords.reduce((sum, house) => sum + houseMarketValue(world!.seed, house), 0);
  // Casas novas (v0.24.0): construídas em lote futuro e lotes ainda livres.
  const newlyBuiltHouses = houseRecords.filter((house) => house.builtDay > 0);
  const freeLots = cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length - newlyBuiltHouses.length - underConstructionHouses.length;
  const constructionTotal = newlyBuiltHouses.reduce((sum, house) => sum + house.constructionCost, 0);
  const monthlyRentTotal = houseRecords.reduce((sum, house) => sum + (house.ownerId ? 0 : monthlyRentFor(house.condition, house.floors ?? 1)), 0);
  // Prédios com andares (v0.28.0): bloco pronto ou em obra na fila da cidade.
  const builtBuildings = houseRecords.filter((house) => house.id.startsWith("predio-") && (house.constructionProgress ?? 100) >= 100);
  const buildingText = builtBuildings.map((house) => ` · prédio ${house.id.replace("predio-", "")} com ${house.floors ?? 1} andares (capacidade ${houseCapacityFor(house)} moradores)`).join("");
  // Vilas (v0.29.0): casinhas prontas do conjunto, com capacidade pequena.
  const builtVillageUnits = houseRecords.filter((house) => house.id.startsWith("vila-") && (house.constructionProgress ?? 100) >= 100);
  const villageText = cityLayout.villages.map((village) => {
    const built = builtVillageUnits.filter((house) => village.units.some((unit) => unit.id === house.id)).length;
    return ` · ${village.name}: ${built}/${village.units.length} casinhas prontas (capacidade 3 cada)`;
  }).join("");
  // Condomínios (v0.30.0): unidades prontas do conjunto e a taxa mensal.
  const builtCondoUnits = houseRecords.filter((house) => house.id.startsWith("cond-") && (house.constructionProgress ?? 100) >= 100);
  const condoText = cityLayout.condominiums.map((condominium) => {
    const built = builtCondoUnits.filter((house) => condominium.units.some((unit) => unit.id === house.id)).length;
    return ` · ${condominium.name}: ${built}/${condominium.units.length} unidades prontas (capacidade 4 cada, taxa R$ ${CONDO_FEE_PER_MONTH}/mês)`;
  }).join("");
  const condoArrearsTotal = houseRecords.reduce((sum, house) => sum + (house.condoArrears ?? 0), 0);
  const condoFeePaidTotal = houseRecords.reduce((sum, house) => sum + (house.condoFeePaidTotal ?? 0), 0);
  const rentArrearsTotal = houseRecords.reduce((sum, house) => sum + house.rentArrears, 0);
  const housesInArrears = houseRecords.filter((house) => house.rentArrears > 0).length;
  const houseText = (resident: Resident) => {
    const house = houseRecords.find((item) => item.id === resident.homeId);
    if (!house) return "";
    const arrears = house.rentArrears > 0 ? ` · aluguel em atraso R$ ${house.rentArrears}` : "";
    const condoArrears = (house.condoArrears ?? 0) > 0 ? ` · taxa de condomínio em atraso R$ ${house.condoArrears}` : "";
    const ownerName = house.ownerId ? world!.residents.find((item) => item.id === house.ownerId)?.name : undefined;
    const ownText = house.ownerId
      ? ` · ${house.kind === "village" ? "casinha própria" : house.kind === "condominium" ? "unidade própria" : "casa própria"}${ownerName ? ` de ${ownerName}` : ""}${house.boughtDay ? ` (comprada dia ${house.boughtDay} por R$ ${house.purchaseTotal})` : ""}`
      : "";
    // Financiamento e valorização (v0.37.0): valor de mercado da casa e, se
    // financiada, as parcelas que faltam e o atraso das parcelas.
    const valueText = ` · valor R$ ${houseMarketValue(world!.seed, house)}`;
    const financingText = (house.installmentsLeft ?? 0) > 0 && house.ownerId
      ? ` · financiamento: ${(house.installmentsLeft ?? 0)} parcela(s) de R$ ${house.monthlyInstallment ?? 0}/mês (falta R$ ${house.financedTotal ?? 0})${(house.financingArrears ?? 0) > 0 ? ` · atraso R$ ${house.financingArrears}` : ""}`
      : "";
    const builtText = house.builtDay > 0 ? ` · construída no dia ${house.builtDay} (obra R$ ${house.constructionCost})` : "";
    const floorsText = (house.floors ?? 1) > 1 ? ` · prédio de ${house.floors} andares` : "";
    const condoText = house.kind === "condominium" ? ` · taxa de condomínio R$ ${CONDO_FEE_PER_MONTH}/mês` : "";
    const label = house.id.startsWith("predio-") ? `prédio ${house.id.replace("predio-", "")}` : house.id.startsWith("vila-") ? `casinha vila ${house.id.replace("vila-", "")}` : house.id.startsWith("cond-") ? `unidade condomínio ${house.id.replace("cond-", "")}` : `casa ${house.id.replace("casa-", "")}`;
    return ` · ${label} ${Math.round(house.condition)} (${houseBandFor(house.condition)})${floorsText}${ownText}${valueText}${financingText}${arrears}${condoArrears}${condoText}${builtText}`;
  };
  const singleAdultCount = aliveResidents.filter((resident) => resident.ageYears >= 18 && !resident.partnerId).length;
  const parentName = (id: string) => world!.residents.find((resident) => resident.id === id)?.name ?? "?";
  // Candidatura/prova (v14): texto do desempregado com a última prova e a espera.
  const examText = (resident: Resident) => {
    if (resident.jobFactoryId !== "" || !canWork(resident.ageYears)) return "";
    if (world!.day < resident.examCooldownUntilDay) {
      const factoryName = world!.factories.find((item) => item.id === resident.lastExamFactoryId)?.name;
      return ` · reprovou na prova${factoryName ? ` da ${factoryName}` : ""} (${resident.lastExamScore}/100) — nova candidatura no dia ${resident.examCooldownUntilDay}`;
    }
    if (resident.lastExamScore > 0) {
      const factoryName = world!.factories.find((item) => item.id === resident.lastExamFactoryId)?.name;
      return ` · última prova ${resident.lastExamScore}/100${factoryName ? ` na ${factoryName}` : ""} (${resident.examAttempts} tentativa(s))`;
    }
    return "";
  };
  const examCooldownCount = aliveResidents.filter(
    (resident) => resident.jobFactoryId === "" && canWork(resident.ageYears) && world!.day < resident.examCooldownUntilDay,
  ).length;
  // Pedreiro formal (v0.39.0): ofício reconhecido após 3 reformas concluídas.
  const formalBuilderCount = aliveResidents.filter((resident) => resident.profession === "pedreiro").length;
  // Venda de casa própria (v0.38.0): casas vendidas e valor realizado —
  // conta todo mundo, inclusive quem já morreu, para o total não sumir.
  const totalHousesSold = world!.residents.reduce((sum, resident) => sum + (resident.housesSold ?? 0), 0);
  const totalSaleValue = world!.residents.reduce((sum, resident) => sum + (resident.saleTotal ?? 0), 0);
  const saleText = (resident: Resident) => (resident.housesSold ?? 0) > 0
    ? ` · vendeu ${resident.housesSold} casa(s) (R$ ${resident.saleTotal ?? 0} realizados)`
    : "";
  // Segunda e terceira moradia (v0.40.0/v0.64.0): quem tem 2+ casas
  // (própria + investimento) e quanto de aluguel já recebeu dos
  // inquilinos das casas de investimento.
  const ownedCountByResident = new Map<string, number>();
  for (const house of houseRecords) {
    if (house.ownerId) ownedCountByResident.set(house.ownerId, (ownedCountByResident.get(house.ownerId) ?? 0) + 1);
  }
  const secondHomeOwners = [...ownedCountByResident.values()].filter((count) => count >= 2).length;
  const thirdHomeOwners = [...ownedCountByResident.values()].filter((count) => count >= 3).length;
  const totalRentalIncome = world!.residents.reduce((sum, resident) => sum + (resident.rentalIncomeTotal ?? 0), 0);
  const secondHomeText = (resident: Resident) => {
    const owned = ownedCountByResident.get(resident.id) ?? 0;
    const income = resident.rentalIncomeTotal ?? 0;
    if (owned >= 2) return ` · dono(a) de ${owned} casas (${owned - 1} investimento${owned > 2 ? "s" : ""})${income > 0 ? ` · já recebeu R$ ${income} de aluguel` : ""}`;
    if (income > 0) return ` · já recebeu R$ ${income} de aluguel (segunda moradia vendida)`;
    return "";
  };
  const builderText = (resident: Resident) => {
    const buildingNow = world!.houses?.some(
      (house) => (house.renovationBuilderId ?? null) === resident.id
        && (house.renovationStartedDay ?? 0) > 0 && (house.renovationProgress ?? 100) < 100,
    );
    // Pedreiro formal (v0.39.0): profissão reconhecida após 3 reformas.
    if (resident.profession === "pedreiro") {
      return ` · pedreiro(a) formal · ${resident.builderRenovations} reforma(s) feita(s)${buildingNow ? " (em obra agora)" : ""}`;
    }
    if (resident.builderRenovations > 0) {
      return ` · pedreiro: ${resident.builderRenovations} reforma(s) feita(s)${buildingNow ? " (em obra agora)" : ""}`;
    }
    return buildingNow ? " · pedreiro em obra agora" : "";
  };
  // Distância casa→trabalho na escala da Fase 0.5 (v0.15.0): metros/km + tempo a pé.
  const commuteText = (resident: Resident) => {
    if (!resident.jobFactoryId) return "";
    const house = houseLotById(resident.homeId);
    const factoryLayout = cityLayout.factories.find((item) => item.id === resident.jobFactoryId);
    if (!house || !factoryLayout) return "";
    const from = homeDoor(house);
    const to = factoryDoor(factoryLayout);
    return ` · casa→trabalho ${formatDistance(distanceMeters(from, to))} (~${walkingMinutesBetween(from, to)} min a pé)`;
  };
  const factory = selectedFactory
    ? world.factories.find((item) => item.id === selectedFactory!.id)
    : world.factories.find((item) => item.id === "sua-fabrica");
  // Barco de comércio (Fase 7, v0.49.0): posição pura do dia flutuante —
  // o texto do HUD usa a mesma função que move o barco na cena.
  const boat = boatPositionFor(floatDayFor(world.day, world.minuteOfDay), world.trade);
  const boatText = `${BOAT_LEG_LABELS[boat.leg]}${boat.leg === "moored" ? "" : ` · ${Math.round(boat.progress * 100)}% da travessia`}${world.trade?.inTransit ? ` · carga: ${world.trade.inTransit.exports.map((lot) => `${lot.units} ${itemNames[lot.item]}`).join(", ") || "nada"} · volta com ${world.trade.inTransit.imports.map((lot) => `${lot.units} ${itemNames[lot.item]}`).join(", ") || "nada"}` : ""}`;
  const residents = selectedFactory
    ? aliveResidents.filter((resident) => resident.jobFactoryId === selectedFactory!.id)
    : [...aliveResidents].sort((a, b) => a.happiness - b.happiness).slice(0, 5);

  const date = dateFromAbsoluteDay(world.day);
  details.innerHTML = `
    <h2>${selectedFactory ? selectedFactory.name : "Resumo da cidade"}</h2>
    <div>Ano ${date.year} · ${MONTH_NAMES[date.month - 1]} · ${seasonForMonth(date.month)} · dia ${date.dayOfMonth} (${formatTime(world.minuteOfDay)}) · felicidade média ${averageHappiness}</div>
    ${factory ? `<div><strong>${factory.name}</strong> (exige ${PROFESSION_LABELS[factory.requiredProfession]}+): R$ ${Math.round(factory.money)} · ${factory.status} · reputação ${factory.reputation}/100 (${reputationLabelFor(factory.reputation)})</div>
    <div class="muted">${inventoryText(factory)}</div>` : ""}
    <h3>${selectedFactory ? "Empregados" : "Quem precisa de atenção"}</h3>
    <ul>${residents.map((resident) => `<li><strong>${resident.name}</strong> · ${resident.ageYears} anos (${stageForAge(resident.ageYears)}) · saúde ${Math.round(resident.health)} · felicidade ${resident.happiness} · ${educationLabel(resident.educationLevel)} · ${PROFESSION_LABELS[resident.profession]}${higherLabel(resident) ? ` · ${higherLabel(resident)}` : ""}${builderText(resident)}${saleText(resident)}${secondHomeText(resident)}${canWork(resident.ageYears) && resident.jobFactoryId === "" ? " · desempregado(a)" : ""}${examText(resident)}${resident.jobFactoryId !== "" ? ` · turno ${SHIFT_LABELS[resident.shift]} · desempenho ${resident.performance}/100 (${performanceBandFor(resident.performance)})${resident.performanceWarnings > 0 ? ` · ${resident.performanceWarnings} advertência(s)` : ""} · R$ ${resident.wagePerHour}/h` : ""}${commuteText(resident)}${houseText(resident)} · roupa ${OUTFIT_STYLE_LABELS[resident.outfit.style]} (${resident.outfit.quality})${outfitNeedsReplacement(resident.outfit) ? " · gasta" : ""} · ${resident.thought}${resident.parentIds.length ? ` · filho(a) de ${resident.parentIds.map(parentName).join(" e ")}` : ""}${resident.partnerId ? ` · parceiro(a): ${parentName(resident.partnerId)}${resident.relationshipDay !== undefined ? ` (juntos desde o dia ${resident.relationshipDay})` : ""}` : ""}${resident.movedOutDay !== undefined ? ` · saiu da casa dos pais (dia ${resident.movedOutDay})` : ""}<button type="button" data-follow="${resident.id}">seguir</button></li>`).join("")}</ul>
    <h3>Prédios</h3>
    <ul>${focusPlaces().map((place) => `<li>${place.label} <button type="button" data-focus-kind="${place.kind}" data-focus-x="${place.x}" data-focus-z="${place.z}">focar</button></li>`).join("")}</ul>
    <h3>Mundo</h3>
    <div>Modo observador · seed ${world.seed} · ${aliveResidents.length} pessoas vivas (${childCount} menores de 16 · ${deathCount} mortes registradas) · ${householdCount} moradias ocupadas (${movedOutCount} saíram da casa dos pais) · ${world.procedural.resources.length} pontos de recurso</div>
    ${world.terrain ? `<div>Ilha: ${world.terrain.islandWidthKm}×${world.terrain.islandDepthKm} km (1 unidade = 100 m) · núcleo ${world.terrain.cityCoreWidthKm}×${world.terrain.cityCoreDepthKm} km em ${TERRAIN_KIND_LABELS[world.terrain.coreKind]} (${world.terrain.coreElevationMeters} m) · ponto mais alto ${world.terrain.maxElevationMeters} m · mar ${world.terrain.seaPercent}% · ${world.terrain.buildablePercent}% construível</div>
    <div>Rio: ${world.terrain.riverKm.toFixed(1).replace(".", ",")} km da nascente à foz · lago ${world.terrain.lakeKm2.toFixed(1).replace(".", ",")} km² · ${world.terrain.secondaryIsland.name} (${world.terrain.secondaryIsland.widthKm}×${world.terrain.secondaryIsland.depthKm} km, pico ${world.terrain.secondaryIsland.peakMeters} m) a ${world.terrain.secondaryIsland.gapKm} km de mar — travessia de barco ~${travelTimeMinutes(world.terrain.secondaryIsland.gapKm * 1000, "barco")} min</div>
    <div>Segunda cidade: ${world.secondCity ? `${world.secondCity.name} (${SECOND_CITY_SPECIALIZATION_LABELS[world.secondCity.specialization]}) · fundada no dia ${world.secondCity.foundedDay} por ${world.secondCity.founders.join(", ")} · ${world.secondCity.population} moradores · ${world.secondCity.houses} casa(s) no povoado${(world.secondCity.births ?? 0) > 0 ? ` · ${world.secondCity.births} nascimento(s) no povoado` : ""}${world.secondCity.marketDay !== undefined ? ` · mercado desde o dia ${world.secondCity.marketDay}` : ""}${world.secondCity.schoolDay !== undefined ? ` · escolinha desde o dia ${world.secondCity.schoolDay} (${settlementSchoolQualityFor(world.secondCity.services, world.secondCity.schoolDay)})` : ""}${world.secondCity.services?.includes("festa") ? (() => { const festival = settlementFestivalStatusFor(world.day, world.secondCity.services); return festival.active ? " · festa do povoado hoje! (dias 15 e 16 deste mês)" : ` · próxima festa dia ${festival.nextStartDay} (daqui a ${festival.daysUntilNext} dia(s))`; })() : ""} · ${world.secondCity.migrantsIn} chegada(s) de barco · ${world.secondCity.migrantsOut} saída(s) de barco · prefeito(a) ${world.secondCity.mayorName} desde o dia ${world.secondCity.mayorSinceDay} · ${world.secondCity.electionsHeld} eleição(ões) · tesouraria R$ ${world.secondCity.treasury} (imposto R$ ${monthlyTaxFor(world.secondCity.population)}/mês, manutenção R$ ${monthlyUpkeepFor(world.secondCity.houses)}/mês, R$ ${world.secondCity.taxCollectedTotal} arrecadados) · transição de vocação custa R$ ${specializationTransitionCostFor(world.secondCity.population, world.secondCity.houses)} (base R$ 200 + R$ 10/morador + R$ 20/casa) e leva ${specializationTransitionDurationFor(world.secondCity.population, world.secondCity.houses)} dias (base 24 + 1 dia/5 moradores + 1 dia/casa, teto 60) · conselho com ${councilSizeFor(world.secondCity.population)} vereador(es) · vocação ${SECOND_CITY_SPECIALIZATION_LABELS[world.secondCity.specialization]} desde o dia ${world.secondCity.specializationSinceDay ?? world.secondCity.foundedDay}${(world.secondCity.specializationChanges ?? 0) > 0 ? ` · ${world.secondCity.specializationChanges} mudança(s) de vocação` : ""} · demanda do ciclo: ${topTradeDemandFor(world.secondCity.tradeDemand).points > 0 ? `${SECOND_CITY_SPECIALIZATION_LABELS[topTradeDemandFor(world.secondCity.tradeDemand).specialization]} com ${topTradeDemandFor(world.secondCity.tradeDemand).points} pts` : "ainda sem comércio no ciclo"} · produção regional: ${PRODUCTION_BUILDING_LABELS[world.secondCity.specialization]} · estoque: ${REGIONAL_PRODUCTION_ITEMS.map((item) => `${world?.secondCity?.productionStock?.[item] ?? 0} ${itemNames[item]}`).join(" · ")}${(world.secondCity.salesRevenueTotal ?? 0) > 0 ? ` · já vendeu R$ ${world.secondCity.salesRevenueTotal} no comércio` : ""}${world.secondCity.lastSpecializationVote ? ` · última decisão do conselho dia ${world.secondCity.lastSpecializationVote.day}: ${SECOND_CITY_SPECIALIZATION_LABELS[world.secondCity.lastSpecializationVote.winner]} venceu (${specializationVoteSummaryFor(world.secondCity.lastSpecializationVote.votes)}${world.secondCity.lastSpecializationVote.mayorTiebreak ? ", prefeito desempatou" : ""})${world.secondCity.lastSpecializationVote.costPaid > 0 ? `, transição custou R$ ${world.secondCity.lastSpecializationVote.costPaid}` : ""}` : ""}${(world.secondCity.specializationTransitionCostTotal ?? 0) > 0 ? ` · R$ ${world.secondCity.specializationTransitionCostTotal} gastos em transições de vocação` : ""}${world.secondCity.specializationTransition ? ` · em transição de vocação: de ${SECOND_CITY_SPECIALIZATION_LABELS[world.secondCity.specializationTransition.from]} para ${SECOND_CITY_SPECIALIZATION_LABELS[world.secondCity.specializationTransition.to]} — ${specializationTransitionProgressFor(world.secondCity.specializationTransition.startedDay, world.day, world.secondCity.specializationTransition.durationDays)}% (pronta no dia ${world.secondCity.specializationTransition.startedDay + world.secondCity.specializationTransition.durationDays})` : ""}${world.secondCity.currentWork ? ` · em obra: ${settlementWorkLabelFor(world.secondCity.currentWork.id)} ${settlementWorkProgressFor(world.secondCity.currentWork.startedDay, world.day, settlementWorkFor(world.secondCity.currentWork.id)?.durationDays ?? 1)}% (desde o dia ${world.secondCity.currentWork.startedDay})` : ""}${(world.secondCity.worksBuiltTotal ?? 0) > 0 ? ` · obras prontas: ${settlementWorksSummaryFor(world.secondCity.worksBuilt)}` : ""}${(world.secondCity.worksSpentTotal ?? 0) > 0 ? ` · R$ ${world.secondCity.worksSpentTotal} gastos em obras do povoado` : ""} · serviços do povoado: ${settlementServicesSummaryFor(world.secondCity.services)} (R$ ${monthlyServicesCostFor(world.secondCity.services, world.secondCity.population, world.secondCity.houses)}/mês)${(world.secondCity.servicesSpentTotal ?? 0) > 0 ? ` · R$ ${world.secondCity.servicesSpentTotal} gastos em serviços` : ""} · estrada do povoado: ${settlementRoadLabelFor(settlementRoadStateFor({ worksBuilt: world.secondCity.worksBuilt, services: world.secondCity.services }))}` : "ainda não fundada — precisa de 1 ano de cidade, 18 moradores vivos e todas as casas construídas ocupadas"}</div>
    <div>Comércio entre cidades: ${world.secondCity ? (world.trade?.inTransit ? `barco no mar — partiu no dia ${world.trade.inTransit.departedDay}, chega no dia ${world.trade.inTransit.arrivalDay} com ${world.trade.inTransit.exports.map((lot) => `${lot.units} ${itemNames[lot.item]}`).join(", ") || "nada"} · volta com ${world.trade.inTransit.imports.map((lot) => `${lot.units} ${itemNames[lot.item]}`).join(", ") || "nada"}${world.trade.inTransit.storm ? " · tempestade no mar (10% da carga se perde)" : ""}` : `${world.trade?.shipmentsCompleted ?? 0} viagem(ns) · ${world.trade?.unitsExported ?? 0} unidades exportadas · ${world.trade?.unitsImported ?? 0} importadas · receita R$ ${world.trade?.exportRevenueTotal ?? 0} · custo R$ ${world.trade?.importCostTotal ?? 0} · tarifas R$ ${world.trade?.tariffTotal ?? 0}${(world.trade?.lostUnitsTotal ?? 0) > 0 ? ` · ${world.trade!.lostUnitsTotal} unidade(s) perdida(s) no mar` : ""} · próxima partida dia ${nextDepartureDay(world.day, world.secondCity.foundedDay)}`) : "começa uma semana depois da fundação da segunda cidade — barco semanal de 24 unidades, tarifa de 10% e atraso com chuva"}</div>` : ""}
    <div>Barco de comércio: ${boatText} <button type="button" data-follow-boat>seguir barco</button></div>
    <div>Escola: ${studentCount} estudantes matriculados (${studyingSchoolNow} na aula agora, 8h–12h)</div>
    <div>Faculdade/técnico: ${higherEnrolled} cursando (${studyingCollegeNow} na aula agora, 13h–17h) · ${higherDone} formados</div>
    <div>Mercado de trabalho: ${unemployedCount} desempregados · ${openSlots} vagas abertas (1 posto por máquina, por qualificação) · candidatura espontânea com prova${examCooldownCount ? ` · ${examCooldownCount} aguardando nova prova` : ""} · turnos manhã/tarde/noite com prêmio salarial${formalBuilderCount ? ` · ${formalBuilderCount} pedreiro(s) formal(is)` : ""}</div>
    <div>Desempenho: média ${averagePerformance}/100 entre ${employedResidents.length} empregados${warnedCount ? ` · ${warnedCount} com advertência` : ""} (revisão a cada 90 dias)</div>
    <div>Relacionamentos: ${coupleCount} casais · ${singleAdultCount} adultos solteiros</div>
    <div>Roupas: ${aliveResidents.length - wornOutfitCount} conjuntos em uso · ${wornOutfitCount} gastos aguardando reposição</div>
    <div>Moradias: condição média ${averageHouseCondition}/100 · ${housesNeedingRenovation} precisando de reforma (≤${RENOVATION_THRESHOLD})${housesUnderRenovation.length ? ` · em reforma: ${housesUnderRenovation.map((house) => {
      const builderName = house.renovationBuilderId ? world!.residents.find((item) => item.id === house.renovationBuilderId)?.name : undefined;
      return `${house.id.replace("casa-", "casa ")} (${house.renovationProgress}%, ${house.renovationMaterialMetal} metal + ${house.renovationMaterialComponents} componentes${builderName ? `, pedreiro ${builderName}` : ""})`;
    }).join(", ")}` : ""} · ${totalRenovations} reformas feitas · aluguéis R$ ${monthlyRentTotal}/mês${rentArrearsTotal > 0 ? ` · em atraso R$ ${rentArrearsTotal} (${housesInArrears} casa(s))` : " · nenhum atraso"} · taxas de condomínio R$ ${CONDO_FEE_PER_MONTH}/unidade/mês${condoFeePaidTotal > 0 ? ` · já pagas R$ ${condoFeePaidTotal}` : ""}${condoArrearsTotal > 0 ? ` · em atraso R$ ${condoArrearsTotal}` : ""} · ${ownedHouses.length} casa(s) própria(s)${ownedHouses.length ? ` (compradas por R$ ${ownedHouses.reduce((sum, house) => sum + house.purchaseTotal, 0)} no total)` : ""} · valor de mercado total R$ ${marketValueTotal}${financedHouses.length ? ` · ${financedHouses.length} casa(s) financiada(s) (falta pagar R$ ${financedRemainingTotal})` : ""}${totalHousesSold ? ` · ${totalHousesSold} casa(s) vendida(s) (R$ ${totalSaleValue} realizados)` : ""}${secondHomeOwners ? ` · ${secondHomeOwners} morador(es) com segunda moradia${thirdHomeOwners ? ` (${thirdHomeOwners} com terceira)` : ""}${totalRentalIncome > 0 ? ` (aluguéis recebidos R$ ${totalRentalIncome})` : ""}` : ""} · ${houseRecords.length} casa(s) construída(s)${newlyBuiltHouses.length ? ` (${newlyBuiltHouses.length} nova(s) em lote, obras R$ ${constructionTotal})` : ""}${underConstructionHouses.length ? ` · obra em andamento: ${underConstructionHouses.map((house) => `${house.id.startsWith("predio-") ? `prédio ${house.id.replace("predio-", "")}` : house.id.startsWith("vila-") ? `casinha vila ${house.id.replace("vila-", "")}` : house.id.startsWith("cond-") ? `unidade condomínio ${house.id.replace("cond-", "")}` : `casa ${house.id.replace("casa-", "")}`} (${house.constructionProgress}%)`).join(", ")}` : ""}${buildingText}${villageText}${condoText}${freeLots > 0 ? ` · ${freeLots} lote(s) livre(s) para construir quando encher` : " · todos os lotes já construídos"}</div>
    <div>Obras e alertas: ${(() => { const s = alertSummaryFor(world.houses ?? []); const parts: string[] = []; if (s.byKind["precisa-reforma"]) parts.push(`${s.byKind["precisa-reforma"]} precisando de reforma`); if (s.byKind["aluguel-atrasado"]) parts.push(`${s.byKind["aluguel-atrasado"]} com aluguel em atraso`); if (s.byKind["condominio-atrasado"]) parts.push(`${s.byKind["condominio-atrasado"]} com taxa de condomínio em atraso`); if (s.byKind["financiamento-atrasado"]) parts.push(`${s.byKind["financiamento-atrasado"]} com parcela em atraso`); return `${s.works} obra(s) em andamento · ${s.alerts} casa(s) com alerta${parts.length ? ` (${parts.join(" · ")})` : " · nenhum alerta"}`; })()} — ligue as camadas Obras e Alertas no painel de vista para ver os marcadores no mapa</div>
    <div>Vista: nível ${zoomLevelForViewSize(viewSize).label} · a tela cobre ~${formatDistance(viewWidthMeters(viewSize, window.innerWidth / Math.max(1, window.innerHeight)))} de largura${zoomLevelForViewSize(viewSize).aggregate ? " · pessoas agregadas em pontos (detalhe volta ao aproximar)" : ""}</div>
    <div>Detalhe visível até vista ${detailDistanceForQuality(viewOptions.quality)} (qualidade ${GRAPHICS_QUALITY_LABELS[viewOptions.quality]})${viewOptions.showDetail ? "" : " · camada de detalhe desligada"}</div>
    <div>Tema: ${THEME_LABELS[viewOptions.theme]}${viewOptions.theme === "automatico" ? (() => { const blend = themeBlendForHour(world.minuteOfDay / 60); return blend.from === blend.to ? ` — agora ${THEME_LABELS[blend.to]}` : ` — agora ${THEME_LABELS[blend.from]} → ${THEME_LABELS[blend.to]} (${Math.round(blend.t * 100)}%)`; })() : ""}</div>
    ${viewOptions.showLandUse ? `<div>Uso do solo: verde ${LAND_USE_LABELS.residencial} · laranja ${LAND_USE_LABELS.industrial} · azul ${LAND_USE_LABELS.institucional} · roxo ${LAND_USE_LABELS.lazer} · cinza ${LAND_USE_LABELS.transporte}</div>` : ""}
    ${viewOptions.showTransport ? `<div>Transporte: ruas principal e transversal destacadas · 3 pontos de ônibus marcados</div>` : ""}
    ${viewOptions.showLandPrice ? `<div>Preço da terra: verde ${LAND_PRICE_LABELS.barato} · amarelo ${LAND_PRICE_LABELS.medio} · vermelho ${LAND_PRICE_LABELS.caro} (pelo custo de obra do terreno do lote)</div>` : ""}
    ${viewOptions.showWorks ? `<div>Obras: cone azul ${WORK_LABELS.construcao} · cone âmbar ${WORK_LABELS.reforma}</div>` : ""}
    ${viewOptions.showAlerts ? `<div>Alertas: octaedro laranja ${ALERT_LABELS["precisa-reforma"]} · octaedro vermelho atraso de aluguel, condomínio ou financiamento</div>` : ""}
    <div class="muted">1× = 1 minuto simulado por segundo real · roda do mouse aproxima/afasta · arrastar move a vista</div>
  `;
  events.innerHTML = world.events.slice(0, 5)
    .map((event) => `<div>Dia ${event.day} ${event.time} — ${event.message}</div>`)
    .join("") || "<div>A cidade está acordando…</div>";
}

function refreshInteriorStatic(force = false) {
  if (!selectedFactory || !world) return;
  const now = performance.now();
  if (!force && now - lastInteriorRefresh < 2000) return;
  lastInteriorRefresh = now;
  const factory = world.factories.find((item) => item.id === selectedFactory!.id);
  const nextScene = createFactoryInterior(selectedFactory, factory);
  interiorWorkers = new THREE.Group();
  interiorWorkerVisuals.clear();
  nextScene.add(interiorWorkers);
  applyShadowsToScene(nextScene, shadowsEnabledForQuality(viewOptions.quality));
  applyViewLayers(nextScene, viewOptions);
  interiorScene = nextScene;
  activeScene = interiorScene;
}

function enterFactory(factory: FactoryLayout) {
  selectedFactory = factory;
  refreshInteriorStatic(true);
  renderDetails();
}

function leaveFactory() {
  selectedFactory = undefined;
  activeScene = cityScene;
  renderDetails();
}

function syncWorld(nextWorld: WorldState) {
  world = nextWorld;
  // Clima do dia (RF-31, v0.26.0): derivado de dia+seed, nunca do save.
  currentWeather = weatherForDay(world.day, world.seed);
  weatherFogFactor = fogFactorFor(currentWeather);
  rainGeometry.setDrawRange(0, rainDropCountFor(currentWeather));
  rainPoints.visible = currentWeather.kind === "rain" && !selectedFactory;
  pauseButton.textContent = world.paused ? "Continuar" : "Pausar";
  speedButton.textContent = `Velocidade ${world.speed}×`;
  const statusDate = dateFromAbsoluteDay(world.day);
  const statusLabel = `ano ${statusDate.year} · ${MONTH_NAMES[statusDate.month - 1]} · ${formatTime(world.minuteOfDay)}`;
  const followed = followedResidentId
    ? world.residents.find((resident) => resident.id === followedResidentId && resident.alive)
    : undefined;
  if (followedResidentId && !followed) {
    followedResidentId = undefined;
    updateFollowButton();
  }
  status.textContent = selectedFactory
    ? `dentro de ${selectedFactory.name} · ${statusLabel}`
    : `${statusLabel} · clima ${currentWeather.label} · observando o mundo · vista ${zoomLevelForViewSize(viewSize).label}${followed ? ` · seguindo ${followed.name}` : ""}${followBoat ? " · seguindo o barco de comércio" : ""}`;

  if (citySeed !== world.seed) {
    citySeed = world.seed;
    cityScene = createCity(world.procedural, world.seed);
    cityScene.add(aggregatePoints);
    cityScene.add(rainPoints);
    for (const visual of cityWorkers.values()) cityScene.add(visual.group);
    applyViewOptions();
    if (!selectedFactory) activeScene = cityScene;
  }

  const hour = world.minuteOfDay / 60;
  const daylight = hour > 6 && hour < 18.5;
  // Tema de luz (RF-32, v0.48.0): a paleta resolve pela hora simulada e
  // ajusta sol/lua e hemisfério; o céu segue o clima por cima da paleta em
  // dia/dourado (nublado/chuva/neblina cinzam a leitura) e fica no azul
  // escuro do tema à noite, só com o alcance encurtado pelo fator do clima.
  const resolvedTheme = resolveTheme(viewOptions.theme, hour);
  // Transição gradual (RF-32, v0.51.0): no automático a paleta desliza entre
  // os temas ao redor dos limites do relógio; tema fixo usa a paleta dele.
  const palette = resolveThemePalette(viewOptions.theme, hour);
  applyTheme(cityScene, palette);
  const skyColor = resolvedTheme === "noite" ? palette.sky
    : currentWeather.kind === "rain" ? 0x8fa8b8
    : currentWeather.kind === "fog" ? 0xb4c6c0
    : currentWeather.kind === "cloudy" ? 0xa8c4d4
    : palette.sky;
  cityScene.background = new THREE.Color(skyColor);
  cityScene.fog = new THREE.Fog(skyColor, viewSize * 1.4 * weatherFogFactor, (viewSize * 3 + 80) * weatherFogFactor);
  // RF-31 (v0.14.0): janelas acesas e postes de luz brilham à noite — e no
  // tema noite forçado, mesmo que o relógio simulado marque dia. Com mau
  // tempo (v0.61.0), os lampiões acendem mais fracos (fator do clima).
  applyDayNight(!daylight || resolvedTheme === "noite", lampGlowFactorFor(currentWeather));
  // Conservação (v0.21.0): parede dessatura conforme a condição da casa.
  applyHouseConditions(world.houses ?? []);
  // Casas novas (v0.24.0; obra por etapas v0.27.0): lote vazio, canteiro
  // em estágios ou casa pronta conforme o registro no save.
  applyBuiltHouses(world.houses ?? []);
  // Obras e alertas (RF-32, v0.42.0): marcadores sobre as casas conforme o save.
  applyHouseAlerts(world.houses ?? [], viewOptions);
  // Segunda cidade (Fase 7, v0.43.0): povoado na Ilha da Gaivota só depois da fundação.
  // Na v0.45.0 o povoado cresce com a população: casinhas, mercado e escolinha.
  // Na v0.47.0 o prédio de produção mostra a variante da especialização.
  applySecondCity(
    cityScene,
    Boolean(world.secondCity),
    world.secondCity?.houses ?? 1,
    world.secondCity?.marketDay,
    world.secondCity?.schoolDay,
    world.secondCity?.specialization ?? "industrial",
    world.secondCity?.worksBuilt ?? [],
    world.secondCity?.currentWork?.id,
    world.secondCity?.specializationTransition,
    world.secondCity?.services ?? [],
    world.day,
  );
  // Barco de comércio (Fase 7, v0.49.0): posição pura do dia flutuante —
  // navega na viagem, volta vazio no dia seguinte à chegada e atraca no
  // píer principal no resto da semana. O `syncWorld` roda a cada 250 ms,
  // então o barco desliza sem salto visível na velocidade do mundo.
  applyBoatPosition(cityScene, boatPositionFor(floatDayFor(world.day, world.minuteOfDay), world.trade));

  for (const resident of world.residents) {
    const cityVisual = ensureWorker(cityWorkers, resident, cityScene);
    cityVisual.group.visible = !zoomLevelForViewSize(viewSize).aggregate && resident.alive
      && (resident.location === "city" || resident.location === "plaza" || resident.location === "school" || resident.location === "college");
    if (!resident.alive) {
      const interiorVisual = interiorWorkerVisuals.get(resident.id);
      if (interiorVisual) interiorVisual.group.visible = false;
      continue;
    }
    pushPositionSample(`city:${resident.id}`, resident);

    if (selectedFactory && resident.location === "factory" && resident.jobFactoryId === selectedFactory.id) {
      const interiorVisual = ensureWorker(interiorWorkerVisuals, resident, interiorWorkers);
      interiorVisual.group.visible = true;
      pushPositionSample(`interior:${resident.id}`, resident);
    }
  }
  refreshInteriorStatic();
  renderDetails();
}

async function refreshWorld() {
  try {
    const response = await fetch("/api/world");
    if (!response.ok) throw new Error("server error");
    syncWorld(await response.json() as WorldState);
  } catch {
    status.textContent = "servidor offline — rode npm run dev";
  }
}

async function control(action: string, speed?: number) {
  const response = await fetch("/api/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, speed }),
  });
  if (response.ok) syncWorld(await response.json() as WorldState);
}

pauseButton.addEventListener("click", () => void control(world?.paused ? "resume" : "pause"));
speedButton.addEventListener("click", () => { const speeds = [1, 2, 4, 6]; const next = speeds[(speeds.indexOf(world?.speed ?? 1) + 1) % speeds.length]; void control("speed", next); });
resetButton.addEventListener("click", () => {
  if (window.confirm("Criar um mundo novo e apagar o save atual?")) void control("reset");
});

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  applyView();
}
window.addEventListener("resize", resize);
resize();

// Zoom por níveis (v0.16.0): roda e botões aproximam/afastam; arrastar move
// a vista no chão. Arrastar não conta como clique em fábrica.
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  viewSize = clampViewSize(viewSize * Math.exp(event.deltaY * 0.0012));
  applyView();
}, { passive: false });
zoomInButton.addEventListener("click", () => { viewSize = clampViewSize(viewSize / 1.35); applyView(); });
zoomOutButton.addEventListener("click", () => { viewSize = clampViewSize(viewSize * 1.35); applyView(); });
viewResetButton.addEventListener("click", resetView);

// Opções visuais (RF-32, v0.17.0): qualidade, camadas, seguir pessoa e modo foto.
qualitySelect.addEventListener("change", () => {
  viewOptions.quality = qualitySelect.value as GraphicsQuality;
  applyViewOptions();
});
themeSelect.addEventListener("change", () => { viewOptions.theme = themeSelect.value as ViewTheme; applyViewOptions(); });
namesCheckbox.addEventListener("change", () => { viewOptions.showNames = namesCheckbox.checked; applyViewOptions(); });
resourcesCheckbox.addEventListener("change", () => { viewOptions.showResources = resourcesCheckbox.checked; applyViewOptions(); });
detailCheckbox.addEventListener("change", () => { viewOptions.showDetail = detailCheckbox.checked; applyViewOptions(); });
// Camadas de mapa (RF-32, v0.41.0): uso do solo, transporte e preço da terra.
landUseCheckbox.addEventListener("change", () => { viewOptions.showLandUse = landUseCheckbox.checked; applyViewOptions(); });
transportCheckbox.addEventListener("change", () => { viewOptions.showTransport = transportCheckbox.checked; applyViewOptions(); });
landPriceCheckbox.addEventListener("change", () => { viewOptions.showLandPrice = landPriceCheckbox.checked; applyViewOptions(); });
worksCheckbox.addEventListener("change", () => { viewOptions.showWorks = worksCheckbox.checked; applyViewOptions(); });
alertsCheckbox.addEventListener("change", () => { viewOptions.showAlerts = alertsCheckbox.checked; applyViewOptions(); });
photoButton.addEventListener("click", () => setPhotoMode(true));
photoExitButton.addEventListener("click", () => setPhotoMode(false));
followStopButton.addEventListener("click", () => { followedResidentId = undefined; followBoat = false; updateFollowButton(); });
// A lista do HUD é redesenhada a cada sincronização: o clique vai por delegação.
details.addEventListener("click", (event) => {
  const boatButton = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-follow-boat]");
  if (boatButton) {
    // Seguir veículo (RF-32, v0.49.0): sai do interior, solta o seguir
    // pessoa e acompanha o barco de comércio até arrastar ou parar.
    if (selectedFactory) leaveFactory();
    followedResidentId = undefined;
    followBoat = true;
    updateFollowButton();
    return;
  }
  const focusButton = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-focus-kind]");
  if (focusButton) {
    const kind = focusButton.dataset.focusKind as FocusPlaceKind | undefined;
    const x = Number(focusButton.dataset.focusX);
    const z = Number(focusButton.dataset.focusZ);
    if (kind && Number.isFinite(x) && Number.isFinite(z)) focusPlace(kind, x, z);
    return;
  }
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-follow]");
  if (!button) return;
  followBoat = false;
  followedResidentId = button.dataset.follow;
  updateFollowButton();
});

let dragStart: { x: number; y: number } | undefined;
let dragDistance = 0;
canvas.addEventListener("pointerdown", (event) => {
  dragStart = { x: event.clientX, y: event.clientY };
  dragDistance = 0;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!dragStart || selectedFactory) return;
  const dx = event.clientX - dragStart.x;
  const dy = event.clientY - dragStart.y;
  dragDistance = Math.max(dragDistance, Math.hypot(dx, dy));
  if (dragDistance < 3) return;
  // Arrastar é o observador assumindo a câmera: solta o seguir pessoa e o seguir barco.
  if (followedResidentId) { followedResidentId = undefined; updateFollowButton(); }
  if (followBoat) { followBoat = false; updateFollowButton(); }
  const scale = (viewSize * 2) / Math.max(1, canvas.clientHeight);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  right.y = 0;
  right.normalize();
  const towardCamera = CAMERA_OFFSET.clone();
  towardCamera.y = 0;
  towardCamera.normalize();
  viewTarget.addScaledVector(right, -dx * scale).addScaledVector(towardCamera, -dy * scale);
  dragStart = { x: event.clientX, y: event.clientY };
  applyView();
});
canvas.addEventListener("pointerup", () => { dragStart = undefined; });
canvas.addEventListener("pointercancel", () => { dragStart = undefined; });

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
canvas.addEventListener("click", (event) => {
  if (dragDistance > 5) { dragDistance = 0; return; }
  pointer.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  if (selectedFactory && interiorScene) {
    const hit = raycaster.intersectObjects(interiorScene.children, true)
      .find((item) => item.object.userData.exitDoor);
    if (hit) leaveFactory();
    return;
  }
  const hit = raycaster.intersectObjects(cityScene.children, true)
    .find((item) => item.object.userData.factory || item.object.parent?.userData.factory);
  const factory = (hit?.object.userData.factory ?? hit?.object.parent?.userData.factory) as FactoryLayout | undefined;
  if (factory) enterFactory(factory);
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") leaveFactory();
  if ((event.key === "f" || event.key === "F") && !event.metaKey && !event.ctrlKey && !event.altKey) setPhotoMode(!photoMode);
  if (event.key === "+" || event.key === "=") { viewSize = clampViewSize(viewSize / 1.3); applyView(); }
  if (event.key === "-" || event.key === "_") { viewSize = clampViewSize(viewSize * 1.3); applyView(); }
  if (event.key === "0") resetView();
});

applyViewOptions();
void refreshWorld();
window.setInterval(refreshWorld, 250);

function animate() {
  const now = performance.now();
  const renderTime = now - INTERPOLATION_DELAY_MS;
  // Seguir pessoa (RF-32): a câmera acompanha a posição interpolada enquanto
  // a pessoa está na cidade; dentro de fábrica/escola a vista fica onde está.
  if (followedResidentId && !selectedFactory && world) {
    const followed = world.residents.find((resident) => resident.id === followedResidentId);
    if (!followed || !followed.alive) {
      followedResidentId = undefined;
      updateFollowButton();
    } else if (followed.location === "city" || followed.location === "plaza" || followed.location === "school" || followed.location === "college") {
      const sample = samplePosition(`city:${followed.id}`, renderTime);
      if (sample) {
        viewTarget.set(sample.position.x, 0, sample.position.z);
        applyView();
      }
    }
  }
  // Seguir veículo (RF-32, v0.49.0): a câmera acompanha o barco de comércio
  // na posição que o `syncWorld` já aplicou na cena; dentro de fábrica a
  // vista fica onde está (o barco só existe na cena da cidade).
  if (followBoat && !selectedFactory && world) {
    const boatObject = cityScene.getObjectByName("barco-comercio");
    if (boatObject) {
      viewTarget.set(boatObject.position.x, 0, boatObject.position.z);
      applyView();
    }
  }
  for (const [id, visual] of cityWorkers) {
    const sample = samplePosition(`city:${id}`, renderTime);
    if (sample && visual.group.visible) {
      const previous = visual.group.position.clone();
      visual.group.position.copy(sample.position);
      const movement = visual.group.position.clone().sub(previous);
      if (movement.lengthSq() > 0.000001) {
        visual.group.rotation.y = Math.atan2(movement.x, movement.z);
      }
      visual.animate(now, sample.moving);
    }
  }
  // Longe (cidade ou mais): pessoas agregadas em pontos na posição interpolada.
  if (aggregatePoints.visible && world) {
    const positions = aggregateGeometry.getAttribute("position") as THREE.BufferAttribute;
    let count = 0;
    for (const resident of world.residents) {
      if (!resident.alive || count >= MAX_AGGREGATE_POINTS) continue;
      if (!(resident.location === "city" || resident.location === "plaza" || resident.location === "school" || resident.location === "college")) continue;
      const sample = samplePosition(`city:${resident.id}`, renderTime);
      const point = sample?.position ?? new THREE.Vector3(resident.position.x, 0, resident.position.z);
      positions.setXYZ(count, point.x, 0.6, point.z);
      count += 1;
    }
    aggregateGeometry.setDrawRange(0, count);
    positions.needsUpdate = true;
  }
  for (const [id, visual] of interiorWorkerVisuals) {
    const sample = samplePosition(`interior:${id}`, renderTime);
    if (sample && visual.group.visible) {
      const previous = visual.group.position.clone();
      visual.group.position.copy(sample.position);
      const movement = visual.group.position.clone().sub(previous);
      if (movement.lengthSq() > 0.000001) {
        visual.group.rotation.y = Math.atan2(movement.x, movement.z);
      }
      visual.animate(now, sample.moving);
    }
  }
  // Chuva (RF-31, v0.26.0): gotas caem e renascem no topo; só na cena da cidade.
  if (rainPoints.visible && activeScene === cityScene) {
    const deltaSeconds = Math.min(0.05, (now - lastRainFrameMs) / 1000);
    const positions = rainGeometry.getAttribute("position") as THREE.BufferAttribute;
    const fallSpeed = 14 + currentWeather.intensity * 10;
    for (let i = 0; i < positions.count; i += 1) {
      let y = positions.getY(i) - fallSpeed * deltaSeconds;
      if (y < 0) y = 24 + Math.random() * 2;
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
  }
  lastRainFrameMs = now;
  renderer.render(activeScene, camera);
  requestAnimationFrame(animate);
}
animate();
