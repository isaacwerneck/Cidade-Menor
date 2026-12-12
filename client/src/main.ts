import * as THREE from "three";
import "./style.css";
import {
  cityLayout, doorForLot, factoryDoor, houseDoor, houseLotById, lotById, lots,
  resetLots, resourceSites, schoolDoor, type FactoryLayout,
} from "../../shared/layout";
import { formatDistance, viewWidthMeters } from "../../shared/terrain";
import {
  bodyFadeFor, detailFadeFor, groundBasis, groundToScreen,
  MapCamera, scaleBarFor, screenToGround,
  CAMERA_HEIGHT_M, CAMERA_HORIZONTAL_M,
  type CityBounds, type GroundPoint,
} from "./camera";
import { Minimap } from "./ui/minimap";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../shared/calendar";
import { appearanceForId } from "../../shared/life";
import type { Resident, WorldState } from "../../shared/types";
import {
  DEFAULT_VIEW_OPTIONS, detailDistanceForQuality, normalizeViewOptions,
  pixelRatioForQuality, resolveTheme, resolveThemePalette, shadowsEnabledForQuality,
  type GraphicsQuality, type UiScale, type ViewOptions, type ViewTheme,
} from "../../shared/viewOptions";
import { focusTargetForPlace, type FocusPlaceKind } from "../../shared/mapLayers";
import {
  animateWeatherVisuals, applyBoatPosition, applyBuiltHouses, applyDayNight,
  applyDetailFade, applyGrowthBuildings, applyHouseAlerts, applyHouseConditions,
  applyHousingDemandMarkers, applySecondCity, applyShortageMarkers, applySunTheme,
  applyTheme, applyVegetationDensity, applyViewLayers, applyWeatherVisuals,
  createCity, refreshDetailFadeCache, resetCityModuleState, updateSunShadow,
} from "./city/createCity";
import { labelStats, updateLabels } from "./ui/label";
import type { WorkGesture } from "../../shared/life";
import { boatPositionFor, floatDayFor } from "../../shared/boat";
import { fogFactorFor, lampGlowFactorFor, rainDropCountFor, weatherForDay, type DayWeather } from "../../shared/weather";
import { createFactoryInterior } from "./interior/createFactoryInterior";
import { createWorker, lodForDistance, type WorkerVisual } from "./workers/createWorker";
import { PerfPanel } from "./ui/perf";
import { setTextIfChanged } from "./ui/shell";
import { buildWorldIndex, type WorldIndex } from "./ui/worldIndex";
import { ClientSeries } from "./ui/series";
import { dashboardHtml, summaryLineText } from "./ui/dashboard";
import {
  classifyEvents, escapeHtml, eventFilterChipsHtml, eventListHtml, type EventKind,
} from "./ui/events";
import {
  emptySearchHtml, filterResidents, MAP_FILTERS, searchEntries, searchResultsHtml,
  type MapFilter,
} from "./ui/search";
import {
  decisionFor, inspectorSkeletonHtml, updateInspector, type Selection,
} from "./ui/inspector";
import {
  pickAt, personScreenPos, selectionAnchor, selectionKey,
  type PickCamera, type PickResult,
} from "./picking";
import { activeAlertCount, layersPanelHtml, legendHtml, type LayerKey } from "./ui/layers";
import { optionsPanelHtml, resetConfirmHtml } from "./ui/options";
import { morphHtml } from "./ui/morph";

// Fase G (PLANO-HUD §7.1): `?perf=1` abre o painel de performance;
// `?scene=20|200|500` observa uma cena de referência fixa (somente
// leitura) em vez do mundo real — medição reproduzível sem tocar no save.
// Fase H: `?dashboard=1`, `?panel=busca|camadas|opcoes`,
// `?filter=atencao|desempregados|carregando` e `?q=texto` abrem o HUD
// num estado conhecido (prints/medição headless reproduzíveis).
const urlParams = new URLSearchParams(window.location.search);
const sceneParam = Number(urlParams.get("scene"));
const referenceScene = [20, 200, 500].includes(sceneParam) ? sceneParam : undefined;
const perfPanel = new PerfPanel(urlParams.get("perf") === "1");

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const panel = document.querySelector<HTMLElement>("#panel")!;
const eventsSection = document.querySelector<HTMLElement>("#events")!;
const eventsList = document.querySelector<HTMLElement>("#events-list")!;
const eventsFilters = document.querySelector<HTMLElement>("#events-filters")!;
const eventsCount = document.querySelector<HTMLElement>("#events-count")!;
const eventsToggle = document.querySelector<HTMLButtonElement>("#events-toggle")!;
const legend = document.querySelector<HTMLElement>("#legend")!;
const modal = document.querySelector<HTMLElement>("#modal")!;
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;
const advanceButton = document.querySelector<HTMLButtonElement>("#advance-day")!;
const speedButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-speed]")];
const zoomInButton = document.querySelector<HTMLButtonElement>("#zoom-in")!;
const zoomOutButton = document.querySelector<HTMLButtonElement>("#zoom-out")!;
const viewResetButton = document.querySelector<HTMLButtonElement>("#view-reset")!;
const summaryButton = document.querySelector<HTMLButtonElement>("#zone-summary")!;
const summaryLine = document.querySelector<HTMLElement>("#summary-line")!;
const toolbarButtons = {
  dashboard: document.querySelector<HTMLButtonElement>("#tool-dashboard")!,
  search: document.querySelector<HTMLButtonElement>("#tool-search")!,
  layers: document.querySelector<HTMLButtonElement>("#tool-layers")!,
  options: document.querySelector<HTMLButtonElement>("#tool-options")!,
  photo: document.querySelector<HTMLButtonElement>("#tool-photo")!,
};
const layersAlertCount = document.querySelector<HTMLElement>("#layers-alert-count")!;
const filterChip = document.querySelector<HTMLElement>("#filter-chip")!;
const filterChipLabel = document.querySelector<HTMLElement>("#filter-chip-label")!;
const filterClearButton = document.querySelector<HTMLButtonElement>("#filter-clear")!;
const photoExitButton = document.querySelector<HTMLButtonElement>("#photo-exit")!;
const followChip = document.querySelector<HTMLElement>("#follow-chip")!;
const followLabel = document.querySelector<HTMLElement>("#follow-label")!;
const followResumeButton = document.querySelector<HTMLButtonElement>("#follow-resume")!;
const followStopButton = document.querySelector<HTMLButtonElement>("#follow-stop")!;
const scaleBarLine = document.querySelector<HTMLElement>("#scale-bar-line")!;
const scaleBarLabel = document.querySelector<HTMLElement>("#scale-bar-label")!;
const rotateLeftButton = document.querySelector<HTMLButtonElement>("#rotate-left")!;
const rotateRightButton = document.querySelector<HTMLButtonElement>("#rotate-right")!;
const minimapCanvas = document.querySelector<HTMLCanvasElement>("#minimap")!;
const minimapNorth = document.querySelector<HTMLElement>("#minimap-north")!;
const hoverTip = document.querySelector<HTMLElement>("#hover-tip")!;
const decisionBalloon = document.querySelector<HTMLElement>("#decision-balloon")!;
const selectedLabel = document.querySelector<HTMLElement>("#selected-label")!;
const clockTime = document.querySelector<HTMLElement>("#clock-time")!;
const clockDate = document.querySelector<HTMLElement>("#clock-date")!;
const clockWeather = document.querySelector<HTMLElement>("#clock-weather")!;
const zoomLabel = document.querySelector<HTMLElement>("#zoom-label")!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
// Sombras suaves (Fase K, §6.1) e tom neutro: cor fiel sem estourar
// nos três temas de luz, combinando com o HUD cinza.
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.12;

const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 600);
camera.position.set(30, 34, 30);
camera.lookAt(0, 0, 0);

// Câmera de mapa (Fase I do PLANO-HUD §4.2/§5, v1.7.0): zoom contínuo
// ancorado no cursor/pinça com easing, pan por arrasto/WASD/setas com
// inércia, voo suave, giro em passos de 45° (Q/E), seguir com zona
// morta e níveis de leitura com fade cruzado (cidade/bairro/rua/pessoa).
// A matemática mora em client/src/camera.ts; aqui só posicionamos a
// câmera ortográfica e ligamos gestos/teclas/HUD.
const mapCamera = new MapCamera(window.innerWidth < 700 ? 22 : 18.5);
let minimap: Minimap | undefined;
/** Fades atuais dos níveis de leitura (suavizados no tempo, ~200 ms). */
let currentBodyFade = bodyFadeFor(mapCamera.viewSize);
let currentDetailFade = 1;

/** Limites urbanos reais: lotes construídos + prédios do crescimento.
 *  É o que "ver cidade inteira" enquadra — cresce com a cidade. */
function urbanBounds(nextWorld?: WorldState): CityBounds {
  let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
  const include = (x: number, z: number, w: number, d: number) => {
    minX = Math.min(minX, x - w / 2); maxX = Math.max(maxX, x + w / 2);
    minZ = Math.min(minZ, z - d / 2); maxZ = Math.max(maxZ, z + d / 2);
  };
  for (const lot of lots) {
    if (lot.use !== "vazio") include(lot.x, lot.z, lot.w, lot.d);
  }
  for (const building of nextWorld?.growth?.buildings ?? []) {
    const lot = lotById(building.lotId);
    if (lot) include(lot.x, lot.z, lot.w, lot.d);
  }
  for (const house of nextWorld?.houses ?? []) {
    const lot = houseLotById(house.id);
    if (lot) include(lot.x, lot.z, lot.w, lot.d);
  }
  if (!Number.isFinite(minX)) return { minX: -90, maxX: 90, minZ: -60, maxZ: 60 };
  return { minX, maxX, minZ, maxZ };
}

/** Limites de navegação/minimapa: núcleo urbano + sítios de recurso
 *  (fazenda/mata/pedreira são lugares de trabalho — dá para ir até lá,
 *  mas o pan não passeia pela ilha inteira). */
function navigationBounds(nextWorld?: WorldState): CityBounds {
  const bounds = urbanBounds(nextWorld);
  for (const site of resourceSites) {
    bounds.minX = Math.min(bounds.minX, site.x - site.w / 2);
    bounds.maxX = Math.max(bounds.maxX, site.x + site.w / 2);
    bounds.minZ = Math.min(bounds.minZ, site.z - site.d / 2);
    bounds.maxZ = Math.max(bounds.maxZ, site.z + site.d / 2);
  }
  return bounds;
}
let frameBounds: CityBounds = urbanBounds();
mapCamera.bounds = navigationBounds();
mapCamera.frameBounds = frameBounds;

const MAX_AGGREGATE_POINTS = 512;
const aggregateGeometry = new THREE.BufferGeometry();
aggregateGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_AGGREGATE_POINTS * 3), 3));
aggregateGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_AGGREGATE_POINTS * 3), 3));
aggregateGeometry.setDrawRange(0, 0);
const aggregateMaterial = new THREE.PointsMaterial({
  size: 6, sizeAttenuation: false, transparent: true, opacity: 0,
  depthWrite: false, vertexColors: true,
});
const aggregatePoints = new THREE.Points(aggregateGeometry, aggregateMaterial);
aggregatePoints.frustumCulled = false;
aggregatePoints.visible = false;
/** Cor do ponto agregado por estado (§5: pontos coloridos por estado). */
const AGGREGATE_STATE_COLORS: Record<string, THREE.Color> = {
  walking: new THREE.Color(0xffd54f),
  working: new THREE.Color(0x69f0ae),
  building: new THREE.Color(0xffb74d),
  studying: new THREE.Color(0x64b5f6),
  waiting: new THREE.Color(0xf48fb1),
  shopping: new THREE.Color(0xce93d8),
  leisure: new THREE.Color(0x4db6ac),
  socializing: new THREE.Color(0xfff176),
  eating: new THREE.Color(0xaed581),
  idle: new THREE.Color(0x90caf9),
  sleeping: new THREE.Color(0x9fa8da),
};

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

/** Neblina a partir da distância real da câmera (~54 m do alvo): a
 *  fórmula antiga (viewSize×1,4) engolia a cena no zoom de pessoa. */
function fogRangeFor(viewSize: number): { near: number; far: number } {
  const cameraDistance = Math.hypot(CAMERA_HORIZONTAL_M, CAMERA_HEIGHT_M);
  return {
    near: (cameraDistance + viewSize * 1.2) * weatherFogFactor,
    far: (cameraDistance + viewSize * 4 + 80) * weatherFogFactor,
  };
}

function applyView() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  mapCamera.setAspect(aspect);
  const { target, viewSize, azimuthDeg } = mapCamera;
  camera.left = -viewSize * aspect;
  camera.right = viewSize * aspect;
  camera.top = viewSize;
  camera.bottom = -viewSize;
  camera.updateProjectionMatrix();
  const { toward } = groundBasis(azimuthDeg);
  camera.position.set(
    target.x + toward.x * CAMERA_HORIZONTAL_M,
    CAMERA_HEIGHT_M,
    target.z + toward.z * CAMERA_HORIZONTAL_M,
  );
  camera.lookAt(target.x, 0, target.z);
  // Fade cruzado ponto↔corpo: os pontos assumem conforme os corpos somem.
  aggregateMaterial.opacity = Math.max((1 - currentBodyFade) * 0.95, 0.85);
  aggregateMaterial.size = Math.max(3, Math.min(7, viewSize * 0.16));
  aggregatePoints.visible = !selectedFactory;
  if (cityScene.fog instanceof THREE.Fog) {
    const fog = fogRangeFor(viewSize);
    cityScene.fog.near = fog.near;
    cityScene.fog.far = fog.far;
  }
  // LOD de detalhe por chunk (Fase L): detalhe fundido só perto do foco.
  applyDetailFade(cityScene, currentDetailFade, target, viewSize * 2.4 + 70);
  // Frustum de sombra seguindo a vista/zoom (Fase K).
  updateSunShadow(target, viewSize, aspect);
  setTextIfChanged(zoomLabel,
    `${mapCamera.level.label} · ${formatDistance(viewWidthMeters(viewSize, aspect))}`);
  const scale = scaleBarFor(viewSize, canvas.clientHeight || window.innerHeight);
  const width = `${scale.widthPx}px`;
  if (scaleBarLine.style.width !== width) scaleBarLine.style.width = width;
  setTextIfChanged(scaleBarLabel, `0—${scale.meters} m`);
  minimap?.draw({
    target, viewSize, aspect, azimuthDeg,
    bounds: mapCamera.bounds, followedId: followedResidentId,
  }, world);
}

/** "Ver cidade inteira" (botão, 0 ou Home): voo até enquadrar o núcleo
 *  urbano atual, que cresce com a cidade. Solta o seguir. */
function resetView() {
  stopFollow();
  if (selectedFactory) leaveFactory();
  mapCamera.flyToCity();
}

// Opções visuais do observador: preferência da tela guardada no
// localStorage — nunca no save. Qualidade mexe em pixel ratio/sombras;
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
/** Arrastar/WASD/minimapa pausa o seguir (com aviso + "voltar a seguir"). */
let followPaused = false;
let photoMode = false;

// Estado do HUD da Fase H: um painel sob demanda por vez, seleção do
// inspetor mínimo, filtro de destaque no mapa e filtro de eventos.
type PanelKind = "dashboard" | "search" | "layers" | "options" | "inspector";
let openPanelKind: PanelKind | undefined;
let selection: Selection | undefined;
let eventFilter: EventKind | "todos" = "todos";
let eventsExpanded = false;
let mapFilter: MapFilter | undefined;
let searchQuery = urlParams.get("q") ?? "";
const series = new ClientSeries();
let lastPanelHtml = "";
let inspectorRenderedKey = "";
/** Casa que a obra selecionada vai entregar (para converter na entrega). */
let selectedProjectHouseId: string | undefined;
let lastPanelRenderAt = 0;
let lastEventsHtml = "";
let lastLegendHtml = "";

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

function applyThemeNow() {
  const hour = world ? world.minuteOfDay / 60 : 12;
  applyTheme(cityScene, resolveThemePalette(viewOptions.theme, hour));
}

function renderLegend() {
  const html = legendHtml(viewOptions);
  if (html === lastLegendHtml) return;
  lastLegendHtml = html;
  morphHtml(legend, html);
  legend.hidden = html === "";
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
  if (world) applyHouseAlerts(world.houses ?? [], viewOptions);
  applyVegetationDensity(viewOptions.quality);
  document.body.classList.toggle("ui-compacto", viewOptions.uiScale === "compacto");
  document.body.classList.toggle("ui-grande", viewOptions.uiScale === "grande");
  document.body.classList.toggle("reduce-motion", viewOptions.reduceMotion);
  mapCamera.reduceMotion = viewOptions.reduceMotion;
  renderLegend();
  try {
    window.localStorage.setItem(VIEW_OPTIONS_STORAGE_KEY, JSON.stringify(viewOptions));
  } catch {
    // localStorage indisponível: a preferência vale só nesta sessão.
  }
  resize();
}

/** Artigo do nome do lugar para o selo "dentro da padaria" (§4.2). */
function insideLabelFor(name: string): string {
  const feminine = ["Padaria", "Oficina", "Escola", "Usina", "Fazenda", "Mata", "Pedreira"];
  const masculine = ["Mercado", "Posto"];
  if (feminine.some((word) => name.startsWith(word))) return `dentro da ${name}`;
  if (masculine.some((word) => name.startsWith(word))) return `dentro do ${name}`;
  return `dentro de ${name}`;
}

/** Onde a pessoa seguida está quando some da rua: rótulo real do lugar
 *  e a porta onde a câmera espera por ela. Undefined = está fora. */
function insideInfoFor(resident: Resident): { label: string; door: GroundPoint } | undefined {
  if (resident.location === "city" || resident.location === "plaza") return undefined;
  if (resident.location === "home") {
    const lot = houseLotById(resident.homeId);
    return { label: "dentro de casa", door: lot ? houseDoor(lot) : resident.position };
  }
  const layout = resident.insideId ? factoryLayoutById.get(resident.insideId) : undefined;
  if (layout) return { label: insideLabelFor(layout.name), door: factoryDoor(layout) };
  const building = world?.growth?.buildings?.find((entry) => entry.id === resident.insideId);
  if (building) {
    const lot = lotById(building.lotId);
    return {
      label: insideLabelFor(building.name),
      door: lot ? houseDoor(lot) : resident.position,
    };
  }
  if (resident.location === "school") {
    return { label: insideLabelFor("Escola"), door: schoolDoor() };
  }
  return { label: "dentro de um prédio", door: resident.position };
}

/** Selo de seguir perto do foco: quem, onde (se dentro de um prédio) e
 *  o botão de voltar quando o arrasto pausou o acompanhamento. */
function updateFollowChip() {
  const followed = followedResidentId
    ? worldIndex.residentById.get(followedResidentId)
    : undefined;
  followChip.hidden = !followedResidentId || !followed;
  if (!followed) return;
  const inside = insideInfoFor(followed);
  setTextIfChanged(followLabel, followPaused
    ? `Seguir ${followed.name} pausado${inside ? ` · ${inside.label}` : ""}`
    : `Seguindo ${followed.name}${inside ? ` · ${inside.label}` : ""}`);
  followResumeButton.hidden = !followPaused;
  followStopButton.setAttribute("aria-label", `Parar de seguir ${followed.name}`);
}

function stopFollow() {
  followedResidentId = undefined;
  followPaused = false;
  updateFollowChip();
}

/** Arrastar/WASD/minimapa pausa o seguir — nunca cancela em silêncio. */
function pauseFollow() {
  if (!followedResidentId || followPaused) return;
  followPaused = true;
  updateFollowChip();
}

// Voo suave até um alvo (busca, cartão, evento, foco): sai do interior
// e, salvo pedido contrário, solta o seguir de forma previsível.
function flyTo(x: number, z: number, targetViewSize: number, keepFollow = false) {
  if (selectedFactory) leaveFactory();
  if (!keepFollow) stopFollow();
  mapCamera.flyTo(x, z, targetViewSize);
}

function focusPlace(kind: FocusPlaceKind, x: number, z: number) {
  const target = focusTargetForPlace({ kind, x, z });
  flyTo(target.x, target.z, target.viewSize);
}

function setPhotoMode(on: boolean) {
  photoMode = on;
  if (on) closePanel();
  document.body.classList.toggle("photo-mode", on);
  photoExitButton.hidden = !on;
}

let cityScene = createCity();
let citySeed: number | undefined;
/** Assinatura da grade de lotes aplicada (Fase J): obra renomeia lote
 *  no servidor e a grade atual vem em `layoutLots` no transporte. */
let layoutSignature = "";
let activeScene: THREE.Scene = cityScene;
let selectedFactory: FactoryLayout | undefined;
let interiorScene: THREE.Scene | undefined;
let interiorWorkers = new THREE.Group();
let world: WorldState | undefined;
// Índices id → entidade (Fase G, §7.2.2): reconstruídos 1× por sincronização.
let worldIndex: WorldIndex = buildWorldIndex({
  residents: [], houses: [], factories: [],
} as unknown as WorldState);
const factoryLayoutById = new Map<string, FactoryLayout>(
  cityLayout.factories.map((factory) => [factory.id, factory]),
);
let lastInteriorRefresh = 0;

const cityWorkers = new Map<string, WorkerVisual>();
const interiorWorkerVisuals = new Map<string, WorkerVisual>();
/** Fade de porta (Fase B, v1.0.0): ao entrar/sair de um edifício, o boneco
 *  some/aparece com um fade curto na porta (~400 ms). */
const doorFades = new Map<string, { start: number; entering: boolean }>();
const wasOutside = new Map<string, boolean>();
const DOOR_FADE_MS = 400;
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
    return { position: samples[0].position, moving: samples[0].state === "walking", state: samples[0].state };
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
        state: next.state,
      };
    }
  }
  const latest = samples[samples.length - 1];
  return { position: latest.position, moving: latest.state === "walking", state: latest.state };
}

/** Modo de animação a partir do estado da simulação (Fase K: carga
 *  registrada manda no modo, não só o pensamento). */
function animationModeForState(
  state: Resident["state"], thought = "", carrying = false,
): "parado" | "andar" | "carregar" | "trabalhar" | "cansado" {
  if (state === "walking") {
    return carrying || thought.startsWith("voltando com") ? "carregar" : "andar";
  }
  if (state === "working" || state === "building" || state === "studying") return "trabalhar";
  return "parado";
}

/** Gesto do ofício pelo local (Fase K, §6.2): assar na padaria, vender
 *  no mercado, ensinar na escola, cuidar no posto, colher na fazenda. */
function gestureForResident(resident: Resident): WorkGesture | undefined {
  if (resident.state === "building") return "martelar";
  if (resident.state === "studying") return "geral";
  switch (resident.jobFactoryId) {
    case "padaria": return "assar";
    case "mercado": return "vender";
    case "escola": return "ensinar";
    case "posto": return "cuidar";
    case "fazenda": return "colher";
    case "mata": case "pedreira": return "colher";
    case "usina": case "oficina": return "operar";
    default: return undefined;
  }
}

function ensureWorker(map: Map<string, WorkerVisual>, resident: Resident, parent: THREE.Object3D) {
  let visual = map.get(resident.id);
  if (!visual) {
    visual = createWorker(resident.color, resident.name, resident.appearance ?? appearanceForId(resident.id), resident.outfit,
      { ageYears: resident.ageYears, profession: resident.profession });
    visual.group.position.set(resident.position.x, 0, resident.position.z);
    map.set(resident.id, visual);
    parent.add(visual.group);
  }
  visual.setHappiness(resident.happiness);
  visual.setSenior(resident.ageYears >= 60);
  visual.setOutfit(resident.outfit.top, resident.outfit.bottom, resident.outfit.shoes);
  visual.setOutfitFull(resident.outfit);
  visual.setAnimationState(
    animationModeForState(resident.state, resident.thought, Boolean(resident.carrying)),
    { tired: resident.needs.energy < 30, profession: resident.profession, gesture: gestureForResident(resident) });
  visual.setCarrying(resident.carrying?.item);
  return visual;
}

function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

// Marcadores do filtro de destaque (§4.4) e anel de seleção: pool de
// octaedros sobre quem se encaixa no filtro (um filtro por vez) e um
// anel no chão sob o selecionado. Posições atualizadas em animate().
const MAX_FILTER_MARKERS = 64;
const markerGroup = new THREE.Group();
const markerGeometry = new THREE.OctahedronGeometry(0.55);
const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xf2d492, depthTest: false, transparent: true, opacity: 0.95 });
const filterMarkers: THREE.Mesh[] = [];
for (let i = 0; i < MAX_FILTER_MARKERS; i += 1) {
  const marker = new THREE.Mesh(markerGeometry, markerMaterial);
  marker.visible = false;
  marker.renderOrder = 10;
  markerGroup.add(marker);
  filterMarkers.push(marker);
}
const selectionRing = new THREE.Mesh(
  new THREE.RingGeometry(0.94, 1.0, 48),
  new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
);
selectionRing.rotation.x = -Math.PI / 2;
selectionRing.position.y = 0.06;
selectionRing.renderOrder = 9;
selectionRing.visible = false;
markerGroup.add(selectionRing);
cityScene.add(markerGroup);
let filterResidentIds: string[] = [];

function refreshFilterMarkers() {
  if (!world || !mapFilter) {
    filterResidentIds = [];
    filterChip.hidden = true;
    return;
  }
  const residents = filterResidents(worldIndex, mapFilter);
  filterResidentIds = residents.slice(0, MAX_FILTER_MARKERS).map((resident) => resident.id);
  const def = MAP_FILTERS.find((entry) => entry.id === mapFilter);
  if (def) markerMaterial.color.setHex(def.color);
  filterChip.hidden = false;
  setTextIfChanged(filterChipLabel,
    `${def?.label ?? "Filtro"} · ${residents.length} no mapa${residents.length > MAX_FILTER_MARKERS ? ` (mostrando ${MAX_FILTER_MARKERS})` : ""}`);
}

function setMapFilter(filter: MapFilter | undefined) {
  mapFilter = filter;
  refreshFilterMarkers();
}

// --- Painéis sob demanda (um por vez) --------------------------------

function updateToolbarActive() {
  toolbarButtons.dashboard.classList.toggle("tool-active", openPanelKind === "dashboard");
  toolbarButtons.search.classList.toggle("tool-active", openPanelKind === "search");
  toolbarButtons.layers.classList.toggle("tool-active", openPanelKind === "layers");
  toolbarButtons.options.classList.toggle("tool-active", openPanelKind === "options");
}

function openPanel(kind: PanelKind) {
  openPanelKind = kind;
  panel.hidden = false;
  panel.className = kind === "dashboard" ? "panel panel-dashboard" : "panel panel-side";
  panel.setAttribute("aria-label",
    kind === "dashboard" ? "Dashboard da cidade"
    : kind === "search" ? "Busca"
    : kind === "layers" ? "Camadas do mapa"
    : kind === "options" ? "Opções" : "Inspetor");
  lastPanelHtml = "";
  renderPanel(true);
  updateToolbarActive();
  if (kind === "search") {
    const input = panel.querySelector<HTMLInputElement>("#search-input");
    input?.focus();
    input?.select();
  }
}

function closePanel() {
  openPanelKind = undefined;
  panel.hidden = true;
  updateToolbarActive();
}

function togglePanel(kind: PanelKind) {
  if (openPanelKind === kind) closePanel();
  else openPanel(kind);
}

function searchPanelHtml(): string {
  return `<div class="inspector-head"><h2>Buscar</h2>
      <button type="button" class="panel-close" data-close-panel aria-label="Fechar busca">✕ fechar</button>
      <span class="muted">pessoa, família, empresa, rua ou lugar — Enter voa até o primeiro resultado</span></div>
    <div class="search-box">
      <input type="search" id="search-input" placeholder="nome… (ex.: Sofia, padaria, Rua do Comércio)"
        autocomplete="off" value="${escapeHtml(searchQuery)}" aria-label="Buscar na cidade" />
    </div>
    <h4 class="card-subtitle">Destacar no mapa</h4>
    <div class="chip-row">${MAP_FILTERS.map((def) => `
      <button type="button" class="chip${mapFilter === def.id ? " chip-active" : ""}"
        data-map-filter="${def.id}" aria-pressed="${mapFilter === def.id}">${def.label}</button>`).join("")}
      ${mapFilter ? `<button type="button" class="chip" data-map-filter-clear>Limpar destaque (Esc)</button>` : ""}
    </div>
    <div id="search-results"></div>`;
}

let lastSearchHtml = "";
function renderSearchResults() {
  const container = panel.querySelector<HTMLElement>("#search-results");
  if (!container || !world) return;
  const query = searchQuery.trim();
  const html = query
    ? searchResultsHtml(searchEntries(world, worldIndex, query))
    : emptySearchHtml(world, worldIndex);
  if (html === lastSearchHtml) return;
  lastSearchHtml = html;
  morphHtml(container, html);
}

/**
 * Renderiza o painel aberto. Incremental de verdade (§7.2.1, revisão
 * pós-Fase L): dashboard/camadas/opções reconciliam o HTML novo com o
 * DOM vivo via morphHtml — nós reusados, só valores mudam; foco,
 * rolagem e clique em andamento sobrevivem às sincronizações. Busca
 * só atualiza a lista de resultados (o input nunca é recriado
 * enquanto digita). No máximo a cada 500 ms a partir dos syncs.
 */
function renderPanel(force = false) {
  if (!openPanelKind || !world) return;
  const nowMs = performance.now();
  if (!force && nowMs - lastPanelRenderAt < 500) return;
  lastPanelRenderAt = nowMs;
  const startedAt = performance.now();
  if (openPanelKind === "search") {
    if (force || !panel.querySelector("#search-input")) {
      panel.innerHTML = searchPanelHtml();
      lastPanelHtml = "search";
      lastSearchHtml = "";
    }
    renderSearchResults();
    perfPanel.recordRenderDetails(performance.now() - startedAt);
    return;
  }
  if (openPanelKind === "inspector" && selection) {
    // Inspetor completo (Fase J): esqueleto uma vez por seleção e
    // atualização nó a nó — sem reescrever innerHTML a cada sync,
    // rolagem e foco sobrevivem (§7.2.1).
    const key = selectionKey(selection);
    if (key !== inspectorRenderedKey || !panel.querySelector("[data-inspector]")) {
      inspectorRenderedKey = key;
      panel.innerHTML = inspectorSkeletonHtml(selection);
      panel.scrollTop = 0;
    }
    updateInspector(panel, world, worldIndex, selection, followedResidentId);
    perfPanel.recordRenderDetails(performance.now() - startedAt);
    return;
  }
  let html = "";
  if (openPanelKind === "dashboard") {
    html = dashboardHtml(world, worldIndex, series, { eventFilter });
  } else if (openPanelKind === "layers") {
    html = layersPanelHtml(viewOptions, world);
  } else if (openPanelKind === "options") {
    html = optionsPanelHtml(viewOptions, world, {
      fps: perfPanel.snapshot().fps,
      viewLabel: mapCamera.level.label,
      viewWidthMeters: viewWidthMeters(mapCamera.viewSize, window.innerWidth / Math.max(1, window.innerHeight)),
    });
  }
  if (html && html !== lastPanelHtml) {
    lastPanelHtml = html;
    // Morph: nós vivos reusados — rolagem/foco/clique sobrevivem.
    morphHtml(panel, html);
  }
  perfPanel.recordRenderDetails(performance.now() - startedAt);
}

// --- Ir até (busca, cartão, evento, história) -------------------------

function gotoResident(id: string) {
  const resident = worldIndex.residentById.get(id);
  if (!resident) return;
  selection = { type: "resident", id };
  if (resident.alive) {
    if (resident.location === "home") {
      const lot = houseLotById(resident.homeId);
      if (lot) flyTo(lot.x, lot.z, 12);
    } else if (resident.insideId && factoryLayoutById.has(resident.insideId)) {
      const layout = factoryLayoutById.get(resident.insideId)!;
      flyTo(layout.x, layout.z, 15);
    } else if (resident.location === "school") {
      flyTo(cityLayout.school.x, cityLayout.school.z, 15);
    } else {
      flyTo(resident.position.x, resident.position.z, 8);
    }
  }
  openPanel("inspector");
}

function gotoFactory(id: string) {
  const layout = factoryLayoutById.get(id);
  selection = { type: "factory", id };
  if (layout) flyTo(layout.x, layout.z, 15);
  openPanel("inspector");
}

function gotoHouse(id: string) {
  const lot = houseLotById(id);
  selection = { type: "house", id };
  if (lot) flyTo(lot.x, lot.z, 12);
  openPanel("inspector");
}

function gotoProject(id: string) {
  const project = (world?.growth?.projects ?? []).find((entry) => entry.id === id);
  selection = { type: "project", id };
  const lot = project ? lotById(project.lotId) : undefined;
  if (lot) flyTo(lot.x, lot.z, 16);
  openPanel("inspector");
}

function gotoBuilding(id: string) {
  const building = (world?.growth?.buildings ?? []).find((entry) => entry.id === id);
  selection = { type: "building", id };
  const lot = building ? lotById(building.lotId) : undefined;
  if (lot) flyTo(lot.x, lot.z, 15);
  openPanel("inspector");
}

function gotoLot(id: string) {
  const lot = lotById(id);
  selection = { type: "lot", id };
  if (lot) flyTo(lot.x, lot.z, 16);
  openPanel("inspector");
}

function gotoPlace(kind: string, x: number, z: number, label: string, streetId?: string) {
  // Lugar que na verdade é empresa/escola abre o inspetor da empresa
  // (busca, cartão e evento passam a abrir o inspetor completo, §8J).
  if (kind === "fabrica" || kind === "escola" || kind === "posto" || kind === "recurso") {
    const layout = cityLayout.factories.find(
      (factory) => Math.hypot(factory.x - x, factory.z - z) < 1,
    );
    if (layout) {
      gotoFactory(layout.id);
      return;
    }
  }
  selection = { type: "place", kind, x, z, label, streetId };
  const viewSizes: Record<string, number> = {
    fabrica: 15, casa: 12, escola: 15, posto: 12, praca: 32, recurso: 24, rua: 36,
  };
  flyTo(x, z, viewSizes[kind] ?? 18);
  openPanel("inspector");
}

/** Clique no mundo: seleciona e abre o inspetor sem mover a câmera —
 *  quem clicou já está olhando para o alvo. */
function selectAndOpen(next: Selection) {
  selection = next;
  openPanel("inspector");
}

/**
 * Seguir pessoa (duplo clique nela, botão no inspetor ou F com ela
 * selecionada): voa até ela num zoom de leitura de rua/pessoa e trava
 * a câmera com zona morta. Se ela está dentro de um prédio, voa até a
 * porta e o selo diz onde ela está.
 */
function followResident(id: string) {
  const resident = worldIndex.residentById.get(id);
  if (!resident || !resident.alive) return;
  followedResidentId = id;
  followPaused = false;
  selection = { type: "resident", id };
  const inside = insideInfoFor(resident);
  const point = inside?.door ?? resident.position;
  const targetViewSize = Math.max(6, Math.min(mapCamera.viewSize, 12));
  flyTo(point.x, point.z, targetViewSize, true);
  updateFollowChip();
}

function resumeFollow() {
  if (!followedResidentId) return;
  followPaused = false;
  const resident = worldIndex.residentById.get(followedResidentId);
  if (resident) {
    const inside = insideInfoFor(resident);
    const point = inside?.door ?? resident.position;
    flyTo(point.x, point.z, Math.max(6, Math.min(mapCamera.viewSize, 12)), true);
  }
  updateFollowChip();
}

/** "Ir até" do inspetor: voa até a âncora da seleção atual. */
function flyToSelection() {
  if (!world || !selection) return;
  const anchor = selectionAnchor(world, worldIndex, selection, visualPositions());
  if (!anchor) return;
  const viewSize = selection.type === "resident" ? 8
    : selection.type === "place" && selection.kind === "praca" ? 32
    : selection.type === "house" || selection.type === "lot" ? 14 : 16;
  flyTo(anchor.anchor.x, anchor.anchor.z, viewSize,
    followedResidentId !== undefined && selection.type === "resident"
      && selection.id === followedResidentId);
}

// --- Eventos (zona base-esquerda) --------------------------------------

function renderEventsZone() {
  if (!world) return;
  // Em repouso, eventos recolhidos (princípio §1.1, máximo três
  // coisas; revisão pós-Fase L): só o fato mais recente; "ver todos"
  // abre filtros + 10 registros.
  const limit = eventsExpanded ? 10 : 1;
  const events = classifyEvents(world, worldIndex, eventFilter, limit);
  setTextIfChanged(eventsCount,
    world.events.length ? `${world.events.length} registro(s) · clique vai ao lugar` : "");
  eventsFilters.hidden = !eventsExpanded;
  eventsSection.classList.toggle("events-expanded", eventsExpanded);
  eventsToggle.setAttribute("aria-expanded", String(eventsExpanded));
  setTextIfChanged(eventsToggle, eventsExpanded ? "fechar" : "ver todos");
  const html = `${eventsExpanded ? eventFilterChipsHtml(eventFilter) : ""}|${eventListHtml(events)}`;
  if (html === lastEventsHtml) return;
  lastEventsHtml = html;
  morphHtml(eventsFilters, eventsExpanded ? eventFilterChipsHtml(eventFilter) : "");
  morphHtml(eventsList, world.events.length
    ? eventListHtml(events)
    : `<p class="empty-note">A cidade está acordando…</p>`);
}

// --- Interior de fábrica (clique no prédio, como antes) ----------------

function refreshInteriorStatic(force = false) {
  if (!selectedFactory || !world) return;
  const now = performance.now();
  if (!force && now - lastInteriorRefresh < 2000) return;
  lastInteriorRefresh = now;
  const factory = worldIndex.factoryById.get(selectedFactory!.id);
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
  closePanel();
  refreshInteriorStatic(true);
}

function leaveFactory() {
  if (!selectedFactory) return;
  selectedFactory = undefined;
  activeScene = cityScene;
}

// --- Sincronização ------------------------------------------------------

function syncWorld(nextWorld: WorldState) {
  world = nextWorld;
  worldIndex = buildWorldIndex(world);
  currentWeather = weatherForDay(world.day, world.seed);
  weatherFogFactor = fogFactorFor(currentWeather);
  rainGeometry.setDrawRange(0, rainDropCountFor(currentWeather));
  rainPoints.visible = currentWeather.kind === "rain" && !selectedFactory;

  const aliveNow = worldIndex.aliveResidents;
  const avgHappiness = aliveNow.length
    ? Math.round(aliveNow.reduce((sum, resident) => sum + resident.happiness, 0) / aliveNow.length)
    : 0;
  // Série de felicidade acumulada no cliente (a simulação não guarda
  // histórico): um ponto por dia observado, persistido por seed.
  series.record(world.seed, world.day, avgHappiness, aliveNow.length);

  // Relógio + resumo de uma linha + status enxuto.
  const statusDate = dateFromAbsoluteDay(world.day);
  setTextIfChanged(clockTime, formatTime(world.minuteOfDay));
  setTextIfChanged(clockDate,
    `ano ${statusDate.year} · ${MONTH_NAMES[statusDate.month - 1]} · dia ${statusDate.dayOfMonth} · ${seasonForMonth(statusDate.month)}${world.paused ? " · pausado" : ""}${world.advancingDay ? " · avançando até a meia-noite" : ""}`);
  setTextIfChanged(clockWeather, currentWeather.label);
  setTextIfChanged(summaryLine,
    `${referenceScene ? `cena ${referenceScene} · ` : ""}${summaryLineText(world, worldIndex, series)}`);
  const followedCandidate = followedResidentId
    ? worldIndex.residentById.get(followedResidentId)
    : undefined;
  const followed = followedCandidate?.alive ? followedCandidate : undefined;
  if (followedResidentId && !followed) stopFollow();
  const followedInside = followed ? insideInfoFor(followed) : undefined;
  setTextIfChanged(status, selectedFactory
    ? `dentro de ${selectedFactory.name} · Esc ou porta para sair`
    : followed
      ? `${followPaused ? "seguir pausado" : "seguindo"} ${followed.name}${followedInside ? ` · ${followedInside.label}` : ""} · ${followed.thought}`
      : `observando · vista ${mapCamera.level.label} · clique abre o inspetor · duplo clique segue/entrar · arrastar/WASD move`);

  // Controladores de tempo segmentados: estado ativo destacado.
  setTextIfChanged(pauseButton, world.paused ? "▶ Continuar" : "⏸ Pausar");
  pauseButton.classList.toggle("paused", world.paused);
  for (const button of speedButtons) {
    const active = Number(button.dataset.speed) === world.speed && !world.advancingDay;
    button.classList.toggle("speed-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  setTextIfChanged(advanceButton, world.advancingDay ? "⏭ até 00:00…" : "⏭ dia");
  advanceButton.classList.toggle("advancing", Boolean(world.advancingDay));
  updateFollowChip();
  // Limites dinâmicos da câmera/minimapa: a cidade crescida manda.
  frameBounds = urbanBounds(world);
  mapCamera.bounds = navigationBounds(world);
  mapCamera.frameBounds = frameBounds;

  // Contador de alertas no botão Camadas.
  const alertCount = activeAlertCount(world);
  layersAlertCount.hidden = alertCount === 0;
  if (alertCount > 0) setTextIfChanged(layersAlertCount, String(alertCount));

  // Grade de lotes do servidor (Fase J): quando obra/quarteirão novo
  // muda a grade, o cliente adota os lotes reais e recria a cena —
  // sem isso a obra/prédio novo não tinha onde ser desenhado/clicado.
  const nextLayoutSignature = world.layoutLots
    ? world.layoutLots.map((lot) => `${lot.id}:${lot.use}:${lot.name ?? ""}`).join("|")
    : "";
  const layoutChanged = nextLayoutSignature !== layoutSignature;
  if (layoutChanged) {
    layoutSignature = nextLayoutSignature;
    if (world.layoutLots) {
      lots.length = 0;
      for (const lot of world.layoutLots) lots.push({ ...lot });
    } else {
      resetLots();
    }
  }
  if (citySeed !== world.seed || layoutChanged) {
    citySeed = world.seed;
    resetCityModuleState();
    cityScene = createCity(world.procedural, world.seed);
    cityScene.add(aggregatePoints);
    cityScene.add(rainPoints);
    cityScene.add(markerGroup);
    for (const visual of cityWorkers.values()) cityScene.add(visual.group);
    applyViewOptions();
    if (!selectedFactory) activeScene = cityScene;
  }

  const hour = world.minuteOfDay / 60;
  const daylight = hour > 6 && hour < 18.5;
  const resolvedTheme = resolveTheme(viewOptions.theme, hour);
  const palette = resolveThemePalette(viewOptions.theme, hour);
  applyTheme(cityScene, palette);
  const skyColor = resolvedTheme === "noite" ? palette.sky
    : currentWeather.kind === "rain" ? 0x8fa8b8
    : currentWeather.kind === "fog" ? 0xb4c6c0
    : currentWeather.kind === "cloudy" ? 0xa8c4d4
    : palette.sky;
  cityScene.background = new THREE.Color(skyColor);
  const fogRange = fogRangeFor(mapCamera.viewSize);
  cityScene.fog = new THREE.Fog(skyColor, fogRange.near, fogRange.far);
  applyDayNight(!daylight || resolvedTheme === "noite", lampGlowFactorFor(currentWeather));
  applySunTheme(resolvedTheme);
  applyWeatherVisuals(currentWeather);
  applyHouseConditions(world.houses ?? []);
  applyBuiltHouses(world.houses ?? []);
  const growthCreated = applyGrowthBuildings(cityScene, world);
  applyHouseAlerts(world.houses ?? [], viewOptions);
  applyShortageMarkers(cityScene, world, viewOptions);
  applyHousingDemandMarkers(cityScene, world, viewOptions);
  // Segunda cidade/comércio/barco: sistema dormente
  // (SECOND_CITY_ENABLED=false) — a cena segue como estava, mas o HUD
  // não mostra mais a informação dormente (Fase H, §3.4).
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
  applyBoatPosition(cityScene, boatPositionFor(floatDayFor(world.day, world.minuteOfDay), world.trade));

  for (const resident of world.residents) {
    ensureWorker(cityWorkers, resident, cityScene);
    const outside = resident.alive && (resident.location === "city" || resident.location === "plaza");
    const wasOut = wasOutside.get(resident.id) ?? outside;
    if (wasOut && !outside) doorFades.set(resident.id, { start: performance.now(), entering: true });
    else if (!wasOut && outside) doorFades.set(resident.id, { start: performance.now(), entering: false });
    wasOutside.set(resident.id, outside);
    // Visibilidade/fade/LOD dos corpos são do animate() (níveis de
    // leitura com fade cruzado, Fase I) — aqui só o estado da porta.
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
  // Obra entregue deixa de existir como obra: a seleção vira a casa ou
  // o prédio entregue, em vez de apontar para o nada.
  if (selection?.type === "project") {
    const selectedProjectId = selection.id;
    const project = (world.growth?.projects ?? []).find((entry) => entry.id === selectedProjectId);
    if (project?.houseId) selectedProjectHouseId = project.houseId;
    if (!project) {
      const deliveredHouse = selectedProjectHouseId
        ? worldIndex.houseById.get(selectedProjectHouseId)
        : undefined;
      const projectId = selectedProjectId;
      const deliveredBuilding = (world.growth?.buildings ?? []).find(
        (building) => building.id === projectId,
      );
      selection = deliveredHouse
        ? { type: "house", id: deliveredHouse.id }
        : deliveredBuilding ? { type: "building", id: deliveredBuilding.id } : undefined;
      selectedProjectHouseId = undefined;
      if (!selection && openPanelKind === "inspector") closePanel();
    }
  }
  refreshInteriorStatic();
  // Cache do fade do detalhe só quando a cena muda de verdade (recriada
  // acima ou grupo do crescimento nasceu): varrer a cena inteira a cada
  // sincronização era trabalho repetido 4×/s (Fase L). A fusão estática
  // já refresca o cache quando um grupo novo entra fundido.
  if (growthCreated) refreshDetailFadeCache(cityScene);
  refreshFilterMarkers();
  renderEventsZone();
  renderPanel();
}

let worldEtag: string | undefined;
async function refreshWorld() {
  try {
    const response = await fetch(referenceScene
      ? `/api/reference-world?people=${referenceScene}`
      : "/api/world", {
      headers: worldEtag ? { "If-None-Match": worldEtag } : undefined,
    });
    // Mundo pausado (ou cena de referência): 304 = nada mudou, sem
    // parse nem sync — o polling continua, o trabalho não (Fase L).
    if (response.status === 304) return;
    if (!response.ok) throw new Error("server error");
    worldEtag = response.headers.get("ETag") ?? undefined;
    const text = await response.text();
    const nextWorld = JSON.parse(text) as WorldState;
    perfPanel.recordSync(new Blob([text]).size, nextWorld.telemetry);
    const syncStartedAt = performance.now();
    syncWorld(nextWorld);
    perfPanel.recordHudSync(performance.now() - syncStartedAt);
  } catch {
    setTextIfChanged(status, "servidor offline — rode npm run dev");
  }
}

async function control(action: string, speed?: number, confirm?: boolean) {
  // Cena de referência (Fase G): somente leitura — medir nunca posta
  // controle no mundo real.
  if (referenceScene) return;
  const response = await fetch("/api/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, speed, confirm }),
  });
  if (response.ok) {
    const nextWorld = await response.json() as WorldState;
    worldEtag = response.headers.get("ETag") ?? undefined;
    perfPanel.recordSync(0, nextWorld.telemetry);
    syncWorld(nextWorld);
  }
}

// --- Controladores ------------------------------------------------------

pauseButton.addEventListener("click", () => void control(world?.paused ? "resume" : "pause"));
for (const button of speedButtons) {
  button.addEventListener("click", () => void control("speed", Number(button.dataset.speed)));
}
advanceButton.addEventListener("click", () => void control("advance-day"));
summaryButton.addEventListener("click", () => togglePanel("dashboard"));
toolbarButtons.dashboard.addEventListener("click", () => togglePanel("dashboard"));
toolbarButtons.search.addEventListener("click", () => togglePanel("search"));
toolbarButtons.layers.addEventListener("click", () => togglePanel("layers"));
toolbarButtons.options.addEventListener("click", () => togglePanel("options"));
toolbarButtons.photo.addEventListener("click", () => setPhotoMode(true));
photoExitButton.addEventListener("click", () => setPhotoMode(false));
followStopButton.addEventListener("click", stopFollow);
followResumeButton.addEventListener("click", resumeFollow);
// Minimapa: clicar voa suave até o ponto, arrastar desliza a câmera.
// Mover pelo minimapa pausa o seguir (com aviso), não cancela.
minimap = new Minimap(minimapCanvas, minimapNorth, {
  onFly: (x, z) => {
    pauseFollow();
    flyTo(x, z, mapCamera.viewSize, true);
  },
  onGlide: (x, z) => {
    pauseFollow();
    if (selectedFactory) leaveFactory();
    mapCamera.glideTo(x, z);
  },
});
filterClearButton.addEventListener("click", () => setMapFilter(undefined));
eventsToggle.addEventListener("click", () => {
  eventsExpanded = !eventsExpanded;
  renderEventsZone();
});

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  applyView();
}
window.addEventListener("resize", resize);
resize();

// Zoom ancorado no cursor: o ponto sob o mouse fica sob o mouse,
// com suavização/inércia curta e velocidade proporcional (log).
function ndcFromClient(clientX: number, clientY: number): { ndcX: number; ndcY: number } {
  return {
    ndcX: (clientX / Math.max(1, window.innerWidth)) * 2 - 1,
    ndcY: -((clientY / Math.max(1, window.innerHeight)) * 2 - 1),
  };
}
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
  // Ctrl+roda é a pinça do trackpad: gesto mais fino, fator maior.
  const rate = event.ctrlKey ? 0.01 : 0.0016;
  const factor = Math.exp(-event.deltaY * unit * rate);
  const { ndcX, ndcY } = ndcFromClient(event.clientX, event.clientY);
  mapCamera.zoomBy(factor, ndcX, ndcY);
}, { passive: false });
zoomInButton.addEventListener("click", () => mapCamera.zoomBy(1.4));
zoomOutButton.addEventListener("click", () => mapCamera.zoomBy(1 / 1.4));
rotateLeftButton.addEventListener("click", () => mapCamera.rotateBy(-1));
rotateRightButton.addEventListener("click", () => mapCamera.rotateBy(1));
viewResetButton.addEventListener("click", resetView);

// Delegação de cliques do HUD inteiro (painel, eventos, dashboard):
// os data-* são o contrato entre os módulos de UI e o main.
document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const closest = <T extends HTMLElement>(selector: string) => target.closest<T>(selector);

  const gotoResidentButton = closest<HTMLElement>("[data-goto-resident]");
  if (gotoResidentButton?.dataset.gotoResident) {
    gotoResident(gotoResidentButton.dataset.gotoResident);
    return;
  }
  const gotoFactoryButton = closest<HTMLElement>("[data-goto-factory]");
  if (gotoFactoryButton?.dataset.gotoFactory) {
    gotoFactory(gotoFactoryButton.dataset.gotoFactory);
    return;
  }
  const gotoHouseButton = closest<HTMLElement>("[data-goto-house]");
  if (gotoHouseButton?.dataset.gotoHouse) {
    gotoHouse(gotoHouseButton.dataset.gotoHouse);
    return;
  }
  const gotoPlaceButton = closest<HTMLElement>("[data-goto-place]");
  if (gotoPlaceButton?.dataset.gotoPlace) {
    gotoPlace(
      gotoPlaceButton.dataset.gotoPlace,
      Number(gotoPlaceButton.dataset.x),
      Number(gotoPlaceButton.dataset.z),
      gotoPlaceButton.dataset.label ?? "Lugar",
      gotoPlaceButton.dataset.streetId,
    );
    return;
  }
  const gotoProjectButton = closest<HTMLElement>("[data-goto-project]");
  if (gotoProjectButton?.dataset.gotoProject) {
    gotoProject(gotoProjectButton.dataset.gotoProject);
    return;
  }
  const gotoBuildingButton = closest<HTMLElement>("[data-goto-building]");
  if (gotoBuildingButton?.dataset.gotoBuilding) {
    gotoBuilding(gotoBuildingButton.dataset.gotoBuilding);
    return;
  }
  const gotoLotButton = closest<HTMLElement>("[data-goto-lot]");
  if (gotoLotButton?.dataset.gotoLot) {
    gotoLot(gotoLotButton.dataset.gotoLot);
    return;
  }
  if (closest("[data-fly-selection]")) {
    flyToSelection();
    return;
  }
  if (closest("[data-stop-follow]")) {
    stopFollow();
    renderPanel(true);
    return;
  }
  const followButton = closest<HTMLElement>("[data-follow]");
  if (followButton?.dataset.follow) {
    followResident(followButton.dataset.follow);
    return;
  }
  const enterButton = closest<HTMLElement>("[data-enter-factory]");
  if (enterButton?.dataset.enterFactory) {
    const layout = factoryLayoutById.get(enterButton.dataset.enterFactory);
    if (layout) enterFactory(layout);
    return;
  }
  if (closest("[data-close-panel]")) {
    closePanel();
    return;
  }
  const filterButton = closest<HTMLElement>("[data-map-filter]");
  if (filterButton?.dataset.mapFilter) {
    const filter = filterButton.dataset.mapFilter as MapFilter;
    setMapFilter(mapFilter === filter ? undefined : filter);
    // Destaque é para ver no mapa: fecha o painel que cobria a cidade.
    if (openPanelKind === "dashboard") closePanel();
    else if (openPanelKind === "search") renderPanel(true);
    return;
  }
  if (closest("[data-map-filter-clear]")) {
    setMapFilter(undefined);
    if (openPanelKind === "search") renderPanel(true);
    return;
  }
  const eventFilterButton = closest<HTMLElement>("[data-event-filter]");
  if (eventFilterButton?.dataset.eventFilter) {
    eventFilter = eventFilterButton.dataset.eventFilter as EventKind | "todos";
    renderEventsZone();
    if (openPanelKind === "dashboard") renderPanel(true);
    return;
  }
  const qualityButton = closest<HTMLElement>("[data-quality]");
  if (qualityButton?.dataset.quality) {
    viewOptions.quality = qualityButton.dataset.quality as GraphicsQuality;
    applyViewOptions();
    renderPanel(true);
    return;
  }
  const themeButton = closest<HTMLElement>("[data-theme]");
  if (themeButton?.dataset.theme) {
    viewOptions.theme = themeButton.dataset.theme as ViewTheme;
    applyViewOptions();
    renderPanel(true);
    return;
  }
  const scaleButton = closest<HTMLElement>("[data-ui-scale]");
  if (scaleButton?.dataset.uiScale) {
    viewOptions.uiScale = scaleButton.dataset.uiScale as UiScale;
    applyViewOptions();
    renderPanel(true);
    return;
  }
  if (closest("[data-reset-open]")) {
    modal.innerHTML = resetConfirmHtml(world);
    modal.hidden = false;
    modal.querySelector<HTMLButtonElement>("[data-reset-cancel]")?.focus();
    return;
  }
  if (closest("[data-reset-cancel]") || target === modal) {
    modal.hidden = true;
    modal.innerHTML = "";
    return;
  }
  if (closest("[data-reset-confirm]")) {
    modal.hidden = true;
    modal.innerHTML = "";
    series.clear();
    selection = undefined;
    setMapFilter(undefined);
    closePanel();
    void control("reset", undefined, true);
  }
});

// Camadas e reduzir movimento (checkboxes do painel).
document.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.dataset?.layer) {
    const key = target.dataset.layer as LayerKey;
    viewOptions[key] = target.checked;
    applyViewOptions();
    return;
  }
  if (target.hasAttribute?.("data-reduce-motion")) {
    viewOptions.reduceMotion = target.checked;
    applyViewOptions();
  }
});

// Busca: sugestões enquanto digita; Enter voa até o primeiro resultado.
document.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id !== "search-input") return;
  searchQuery = target.value;
  renderSearchResults();
});
document.addEventListener("keydown", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id !== "search-input") return;
  if (event.key === "Enter") {
    event.preventDefault();
    if (!world) return;
    const [first] = searchEntries(world, worldIndex, searchQuery);
    if (!first) return;
    if (first.type === "resident") gotoResident(first.id);
    else if (first.type === "family") gotoHouse(first.homeId);
    else if (first.type === "factory") gotoFactory(first.id);
    else gotoPlace(first.type === "street" ? "rua" : first.kind, first.x, first.z, first.label,
      first.type === "street" ? first.id : undefined);
  }
});

// --- Gestos da câmera (Fase I) ------------------------------------------
// Arrastar (esquerdo, meio ou direito; 1 dedo) segura o chão e move a
// vista com inércia ao soltar; pinça (2 dedos) dá zoom ancorado no
// meio dos dedos + pan; toque/clique sem arrastar entra em fábrica ou
// fecha o painel; duplo clique/toque numa pessoa trava a câmera nela
// (especificação do Isaac), em outro alvo troca, no vazio solta;
// toque longo numa pessoa também segue (§4.6). Limiar de arrasto de
// 6 px: poucos px de tremida não cancelam o clique nem pausam o seguir.
const DRAG_THRESHOLD_PX = 6;
const activePointers = new Map<number, { x: number; y: number }>();
let dragState: {
  pointerId: number; startX: number; startY: number;
  lastX: number; lastY: number; lastAt: number;
  dragging: boolean; velocityX: number; velocityZ: number;
  longPressed: boolean;
} | undefined;
let pinchState: { distance: number; midX: number; midY: number } | undefined;
let lastTap: { at: number; x: number; y: number } | undefined;
let longPressTimer: number | undefined;

/**
 * Posições interpoladas dos bonecos — o picking clica no que se vê.
 * Mapa único reusado (revisão pós-Fase L): era reconstruído a cada
 * frame, 2× com balão. Quem chama usa na hora e não guarda a
 * referência entre frames.
 */
const visualPositionsCache = new Map<string, GroundPoint>();
function visualPositions(): Map<string, GroundPoint> {
  visualPositionsCache.clear();
  for (const [id, visual] of cityWorkers) {
    visualPositionsCache.set(id, { x: visual.group.position.x, z: visual.group.position.z });
  }
  return visualPositionsCache;
}

function pickCamera(): PickCamera {
  return {
    target: mapCamera.target,
    viewSize: mapCamera.viewSize,
    azimuthDeg: mapCamera.azimuthDeg,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  };
}

/** O que está sob o pixel (Fase J): pessoa, prédio, casa, obra, lugar. */
function pickAtClient(clientX: number, clientY: number, touch = false): PickResult | undefined {
  if (!world || selectedFactory) return undefined;
  return pickAt(world, worldIndex, pickCamera(), clientX, clientY, {
    visualPositions: visualPositions(), touch,
  });
}

function groundAtClient(clientX: number, clientY: number): GroundPoint {
  const { ndcX, ndcY } = ndcFromClient(clientX, clientY);
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return screenToGround(ndcX, ndcY, mapCamera.target, mapCamera.viewSize, aspect, mapCamera.azimuthDeg);
}

const raycaster = new THREE.Raycaster();
const pointerVector = new THREE.Vector2();

/**
 * Clique/toque no mundo (Fase J, §3.3): abre o inspetor do que foi
 * clicado — pessoa (andando, em fila, como ponto de longe), casa,
 * empresa, obra, lote, praça ou rua — sem mover a câmera. Pessoa
 * dentro de prédio se alcança pelo inspetor do prédio (lista de quem
 * está dentro) ou pela busca. Clique em grama vazia fecha o painel e
 * limpa a seleção. Dentro de fábrica, clique numa pessoa abre o
 * inspetor dela; clique na porta sai (como antes).
 */
function handleTap(clientX: number, clientY: number, touch = false) {
  if (photoMode) {
    setPhotoMode(false);
    return;
  }
  hideHover();
  if (selectedFactory && interiorScene) {
    // Pessoa no interior: bonecos nas vagas de trabalho da cena interna.
    let best: Resident | undefined;
    let bestDistance = touch ? 44 : 34;
    for (const resident of worldIndex.aliveResidents) {
      if (resident.insideId !== selectedFactory.id) continue;
      const pos = personScreenPos(resident.position, pickCamera());
      const distance = Math.hypot(pos.x - clientX, pos.y - clientY);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = resident;
      }
    }
    if (best) {
      selectAndOpen({ type: "resident", id: best.id });
      return;
    }
    pointerVector.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    raycaster.setFromCamera(pointerVector, camera);
    const hit = raycaster.intersectObjects(interiorScene.children, true)
      .find((item) => item.object.userData.exitDoor);
    if (hit) leaveFactory();
    else if (openPanelKind) closePanel();
    return;
  }
  const pick = pickAtClient(clientX, clientY, touch);
  if (pick) {
    selectAndOpen(pick.selection);
  } else if (openPanelKind) {
    const wasInspector = openPanelKind === "inspector";
    closePanel();
    if (wasInspector) selection = undefined;
  } else {
    selection = undefined;
  }
}

/**
 * Duplo clique/toque (previsível, documentado nas opções):
 * pessoa → segue/trava a câmera (pedido do Isaac, Fase I);
 * empresa → entra no interior; casa/prédio/obra/lote/lugar → voa até
 * ele e abre o inspetor; vazio → solta o seguir.
 */
function handleDoubleTap(clientX: number, clientY: number, touch = false) {
  if (photoMode || selectedFactory) return;
  hideHover();
  const pick = pickAtClient(clientX, clientY, touch);
  if (!pick) {
    if (followedResidentId) stopFollow();
    return;
  }
  const target = pick.selection;
  if (target.type === "resident") {
    followResident(target.id);
    openPanel("inspector");
  } else if (target.type === "factory") {
    const layout = factoryLayoutById.get(target.id);
    selection = target;
    if (layout) enterFactory(layout);
    else selectAndOpen(target);
  } else {
    selection = target;
    flyToSelection();
    openPanel("inspector");
  }
}

// Hover com nome (Fase J): cursor sobre pessoa/prédio mostra nome
// discreto. Throttle de 60 ms e picking geométrico barato — sem custo
// por frame. Só mouse; toque não tem hover.
let lastHoverAt = 0;
let hoverPick: PickResult | undefined;
function hideHover() {
  hoverPick = undefined;
  hoverTip.hidden = true;
  canvas.style.cursor = "";
}
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || photoMode || selectedFactory || dragState?.dragging) {
    if (hoverPick) hideHover();
    return;
  }
  const now = performance.now();
  if (now - lastHoverAt < 60) return;
  lastHoverAt = now;
  const pick = pickAtClient(event.clientX, event.clientY);
  hoverPick = pick;
  if (!pick) {
    hoverTip.hidden = true;
    canvas.style.cursor = "";
    return;
  }
  const label = `${pick.kindLabel} · ${pick.label}`;
  if (hoverTip.textContent !== label) hoverTip.textContent = label;
  hoverTip.hidden = false;
  hoverTip.style.transform = `translate(${Math.min(event.clientX + 14, window.innerWidth - 240)}px, ${Math.min(event.clientY + 16, window.innerHeight - 48)}px)`;
  canvas.style.cursor = "pointer";
});
canvas.addEventListener("pointerleave", hideHover);

canvas.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (activePointers.size === 2) {
    const [a, b] = [...activePointers.values()];
    pinchState = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
    dragState = undefined;
    if (longPressTimer) window.clearTimeout(longPressTimer);
    return;
  }
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX, startY: event.clientY,
    lastX: event.clientX, lastY: event.clientY,
    lastAt: performance.now(),
    dragging: false, velocityX: 0, velocityZ: 0, longPressed: false,
  };
  if (event.pointerType === "touch") {
    const { clientX, clientY } = event;
    longPressTimer = window.setTimeout(() => {
      if (!dragState || dragState.dragging) return;
      const pick = pickAtClient(clientX, clientY, true);
      if (pick?.selection.type === "resident") {
        dragState.longPressed = true;
        followResident(pick.selection.id);
        openPanel("inspector");
        navigator.vibrate?.(12);
      }
    }, 550);
  }
});
canvas.addEventListener("pointermove", (event) => {
  if (!activePointers.has(event.pointerId)) return;
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pinchState && activePointers.size >= 2) {
    const [a, b] = [...activePointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    if (!selectedFactory) {
      pauseFollow();
      // Pan pelo meio dos dedos, depois zoom ancorado nele.
      const before = groundAtClient(pinchState.midX, pinchState.midY);
      const after = groundAtClient(midX, midY);
      mapCamera.panBy(before.x - after.x, before.z - after.z);
      if (pinchState.distance > 0 && distance > 0) {
        const { ndcX, ndcY } = ndcFromClient(midX, midY);
        mapCamera.zoomBy(distance / pinchState.distance, ndcX, ndcY);
      }
    }
    pinchState = { distance, midX, midY };
    return;
  }
  if (!dragState || dragState.pointerId !== event.pointerId || selectedFactory) return;
  const now = performance.now();
  const totalDistance = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
  if (!dragState.dragging && totalDistance <= DRAG_THRESHOLD_PX) return;
  if (!dragState.dragging) {
    dragState.dragging = true;
    pauseFollow();
    if (longPressTimer) window.clearTimeout(longPressTimer);
    // Reancora no ponto atual: os primeiros 6 px não viram salto.
    dragState.lastX = event.clientX;
    dragState.lastY = event.clientY;
    dragState.lastAt = now;
    return;
  }
  const before = groundAtClient(dragState.lastX, dragState.lastY);
  const after = groundAtClient(event.clientX, event.clientY);
  const dx = before.x - after.x;
  const dz = before.z - after.z;
  mapCamera.panBy(dx, dz);
  const dt = Math.max(1, now - dragState.lastAt) / 1000;
  // Velocidade do alvo suavizada, para a inércia ao soltar.
  dragState.velocityX = dragState.velocityX * 0.6 + (dx / dt) * 0.4;
  dragState.velocityZ = dragState.velocityZ * 0.6 + (dz / dt) * 0.4;
  dragState.lastX = event.clientX;
  dragState.lastY = event.clientY;
  dragState.lastAt = now;
});
function endPointer(event: PointerEvent, cancelled: boolean) {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) pinchState = undefined;
  if (longPressTimer) window.clearTimeout(longPressTimer);
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  const finished = dragState;
  dragState = undefined;
  if (cancelled) return;
  if (finished.dragging) {
    mapCamera.setPanVelocity(finished.velocityX, finished.velocityZ);
    return;
  }
  if (finished.longPressed) return;
  const now = performance.now();
  const isDouble = lastTap
    && now - lastTap.at < 550
    && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 36;
  if (isDouble) {
    lastTap = undefined;
    handleDoubleTap(event.clientX, event.clientY, event.pointerType === "touch");
  } else {
    lastTap = { at: now, x: event.clientX, y: event.clientY };
    handleTap(event.clientX, event.clientY, event.pointerType === "touch");
  }
}
canvas.addEventListener("pointerup", (event) => endPointer(event, false));
canvas.addEventListener("pointercancel", (event) => endPointer(event, true));

// Atalhos (§4): Espaço pausa, 1–4 velocidades, N avança o dia,
// B dashboard (D é do WASD do Isaac), / busca, C camadas, O opções,
// F seguir selecionado, P foto, +/− zoom suave, Q/E gira 45°,
// WASD/setas movem a câmera, 0/Home ver cidade, Esc fecha em camadas.
const heldPanKeys = new Set<string>();
const PAN_KEYS = new Set([
  "w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright",
]);
window.addEventListener("keyup", (event) => {
  heldPanKeys.delete(event.key.toLowerCase());
});
window.addEventListener("blur", () => heldPanKeys.clear());
window.addEventListener("keydown", (event) => {
  if (event.key === "F2") {
    event.preventDefault();
    perfPanel.toggle();
    return;
  }
  const target = event.target as HTMLElement | null;
  const typing = target instanceof HTMLInputElement
    || target instanceof HTMLSelectElement
    || target instanceof HTMLTextAreaElement;
  if (event.key === "Escape") {
    if (!modal.hidden) {
      modal.hidden = true;
      modal.innerHTML = "";
    } else if (photoMode) {
      setPhotoMode(false);
    } else if (openPanelKind) {
      closePanel();
    } else if (mapFilter) {
      setMapFilter(undefined);
    } else if (eventsExpanded) {
      eventsExpanded = false;
      renderEventsZone();
    } else if (followedResidentId) {
      stopFollow();
    } else if (selection) {
      selection = undefined;
    } else {
      leaveFactory();
    }
    if (typing) (target as HTMLElement).blur();
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  // Segurar a tecla não alterna: repetição automática do SO ignorada
  // para toggles (Espaço/N/B/C/O/F/P/Q/E/zoom) — só o pan contínuo
  // (WASD/setas, abaixo) aceita repetição, via heldPanKeys.
  if (event.repeat && !PAN_KEYS.has(event.key.toLowerCase())) return;
  const key = event.key.toLowerCase();
  if (PAN_KEYS.has(key)) {
    event.preventDefault();
    if (!heldPanKeys.has(key)) pauseFollow();
    heldPanKeys.add(key);
    return;
  }
  if (event.key === " ") {
    event.preventDefault();
    void control(world?.paused ? "resume" : "pause");
  } else if (["1", "2", "3", "4"].includes(event.key)) {
    void control("speed", [1, 2, 4, 6][Number(event.key) - 1]);
  } else if (key === "n") {
    void control("advance-day");
  } else if (key === "b") {
    togglePanel("dashboard");
  } else if (event.key === "/") {
    event.preventDefault();
    openPanel("search");
  } else if (key === "c") {
    togglePanel("layers");
  } else if (key === "o") {
    togglePanel("options");
  } else if (key === "f") {
    if (selection?.type === "resident" && followedResidentId !== selection.id) {
      followResident(selection.id);
    } else if (followedResidentId) {
      stopFollow();
    }
  } else if (key === "p") {
    setPhotoMode(!photoMode);
  } else if (event.key === "+" || event.key === "=") {
    mapCamera.zoomBy(1.35);
  } else if (event.key === "-" || event.key === "_") {
    mapCamera.zoomBy(1 / 1.35);
  } else if (key === "q") {
    if (!selectedFactory) mapCamera.rotateBy(-1);
  } else if (key === "e") {
    if (!selectedFactory) mapCamera.rotateBy(1);
  } else if (event.key === "0" || event.key === "Home") {
    event.preventDefault();
    resetView();
  }
});

applyViewOptions();
// Estado inicial por URL (prints/medição): painel e filtro conhecidos.
{
  const panelParam = urlParams.get("panel");
  if (urlParams.get("dashboard") === "1") openPanel("dashboard");
  else if (panelParam === "busca" || panelParam === "search") openPanel("search");
  else if (panelParam === "camadas" || panelParam === "layers") openPanel("layers");
  else if (panelParam === "opcoes" || panelParam === "options") openPanel("options");
  const filterParam = urlParams.get("filter");
  if (filterParam === "atencao" || filterParam === "desempregados" || filterParam === "carregando") {
    mapFilter = filterParam;
  }
  const layersParam = urlParams.get("layers");
  if (layersParam) {
    for (const name of layersParam.split(",")) {
      const key = ({
        "uso-solo": "showLandUse", "preco-terra": "showLandPrice",
        transporte: "showTransport", obras: "showWorks", alertas: "showAlerts",
        escassez: "showShortage", "demanda-moradia": "showHousingDemand",
      } as Record<string, LayerKey>)[name];
      if (key) viewOptions[key] = true;
    }
    applyViewOptions();
  }
  // Câmera por URL (prints/aceitação da Fase I): ?cam=x,z,viewSize,azimute
  // ou ?level=cidade|bairro|rua|pessoa; ?follow=1 segue a primeira
  // pessoa fora de prédio assim que o mundo chega.
  const camParam = urlParams.get("cam");
  if (camParam) {
    const [x, z, size, azimuth] = camParam.split(",").map(Number);
    if ([x, z, size].every(Number.isFinite)) {
      mapCamera.setView(x, z, size, Number.isFinite(azimuth) ? azimuth : undefined);
    }
  }
  const levelParam = urlParams.get("level");
  const levelSizes: Record<string, number> = { cidade: 96, bairro: 40, rua: 16, pessoa: 6 };
  if (levelParam && levelSizes[levelParam]) {
    mapCamera.setView(mapCamera.target.x, mapCamera.target.z, levelSizes[levelParam]);
  }
  applyView();
}
let followFromUrlPending = urlParams.get("follow") === "1";
/** ?select=tipo:id (prints/aceitação da Fase J): abre o inspetor do
 *  alvo assim que o mundo chega. Tipos: resident, factory, house,
 *  building, project, lot, praca. */
let selectFromUrlPending = urlParams.get("select") ?? undefined;

/** API de depuração/medição da câmera (como o snapshot do painel F2):
 *  prints e aceitação headless dirigem a câmera real por aqui. */
(window as unknown as { __cidadeCamera: unknown }).__cidadeCamera = {
  snapshot: () => ({
    ...mapCamera.snapshot(),
    bodyFade: currentBodyFade,
    detailFade: currentDetailFade,
    labels: labelStats(),
    sceneMeshes: (() => {
      let total = 0; let visible = 0; const byLayer: Record<string, number> = {};
      cityScene.traverse((object) => {
        if (!(object as THREE.Mesh).isMesh && !(object as THREE.Sprite).isSprite
          && !(object as THREE.Points).isPoints) return;
        total += 1;
        let node: THREE.Object3D | null = object;
        let isVisible = true;
        while (node) { if (!node.visible) { isVisible = false; break; } node = node.parent; }
        if (isVisible) {
          visible += 1;
          const layer = (object.userData.viewLayer as string) ?? "(sem camada)";
          byLayer[layer] = (byLayer[layer] ?? 0) + 1;
        }
      });
      return { total, visible, byLayer };
    })(),
    followedId: followedResidentId,
    followPaused,
    frameBounds: { ...frameBounds },
  }),
  setView: (x: number, z: number, size: number, azimuth?: number) => {
    mapCamera.setView(x, z, size, azimuth);
    applyView();
  },
  flyTo: (x: number, z: number, size?: number) => flyTo(x, z, size ?? mapCamera.viewSize),
  flyToCity: () => resetView(),
  zoomBy: (factor: number, ndcX = 0, ndcY = 0) => mapCamera.zoomBy(factor, ndcX, ndcY),
  rotateBy: (steps: number) => mapCamera.rotateBy(steps),
  follow: (id: string) => followResident(id),
  followFirstOutside: () => {
    const resident = worldIndex.aliveResidents.find(
      (entry) => entry.location === "city" || entry.location === "plaza",
    );
    if (resident) followResident(resident.id);
    return resident?.id;
  },
  stopFollow: () => stopFollow(),
  groundAtClient: (x: number, y: number) => groundAtClient(x, y),
  residentScreenPos: (id: string) => {
    const visual = cityWorkers.get(id);
    if (!visual) return undefined;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const { ndcX, ndcY } = groundToScreen(
      { x: visual.group.position.x, z: visual.group.position.z },
      mapCamera.target, mapCamera.viewSize, aspect, mapCamera.azimuthDeg,
    );
    return {
      x: ((ndcX + 1) / 2) * window.innerWidth,
      y: ((1 - ndcY) / 2) * window.innerHeight
        - (1.1 / (2 * mapCamera.viewSize)) * window.innerHeight,
    };
  },
};
/** API de depuração/medição do picking (Fase J): a aceitação headless
 *  clica nas coordenadas projetadas reais e confere a seleção. */
(window as unknown as { __cidadePicking: unknown }).__cidadePicking = {
  pickAt: (x: number, y: number) => pickAtClient(x, y),
  selection: () => selection,
  hover: () => hoverPick,
  select: (next: Selection) => selectAndOpen(next),
  screenPosOf: (next: Selection) => {
    if (!world) return undefined;
    const anchor = selectionAnchor(world, worldIndex, next, visualPositions());
    if (!anchor) return undefined;
    const lift = next.type === "resident" ? 1.1 : anchor.anchor.height / 2;
    return personScreenPos(anchor.anchor, pickCamera(), lift);
  },
  residentScreenPos: (id: string) => {
    const visual = cityWorkers.get(id);
    const resident = worldIndex.residentById.get(id);
    const point = visual
      ? { x: visual.group.position.x, z: visual.group.position.z }
      : resident?.position;
    return point ? personScreenPos(point, pickCamera()) : undefined;
  },
  outsideResidents: () => worldIndex.aliveResidents
    .filter((entry) => entry.location === "city" || entry.location === "plaza")
    .map((entry) => ({
      id: entry.id, name: entry.name, state: entry.state,
      queueBuildingId: entry.queueBuildingId, queueSlot: entry.queueSlot,
      position: { ...entry.position },
    })),
  decision: (id: string) => {
    const resident = worldIndex.residentById.get(id);
    return world && resident ? decisionFor(world, worldIndex, resident) : undefined;
  },
};
void refreshWorld();
window.setInterval(refreshWorld, 250);

// Rótulo do selecionado + balão de decisão (Fase J, §3.3/§6.2):
// nome flutuante só do selecionado e balão discreto só da pessoa
// selecionada/seguida, com o motivo atual. Posição projetada por
// frame (um nó cada); texto só troca quando a decisão muda.
let balloonTextKey = "";
function projectOverlay(
  node: HTMLElement,
  point: { x: number; z: number },
  heightM: number,
  liftPx: number,
) {
  const pos = personScreenPos(point, pickCamera(), heightM);
  const visible = pos.x > -80 && pos.x < window.innerWidth + 80
    && pos.y > -40 && pos.y < window.innerHeight + 40;
  node.hidden = !visible;
  if (!visible) return;
  // Clamp contra viewport e painel aberto (revisão pós-Fase L): o
  // balão não corta na borda nem some atrás do inspetor à direita.
  const halfWidth = node.offsetWidth / 2;
  const height = node.offsetHeight;
  let x = Math.max(halfWidth + 8, Math.min(window.innerWidth - halfWidth - 8, pos.x));
  if (!panel.hidden) {
    const panelRect = panel.getBoundingClientRect();
    if (panelRect.left > window.innerWidth / 2
      && x + halfWidth > panelRect.left - 8
      && panelRect.left - halfWidth - 8 >= halfWidth + 8) {
      x = panelRect.left - halfWidth - 8;
    }
  }
  const y = Math.max(height + 8, Math.min(window.innerHeight - 8, pos.y - liftPx));
  node.style.transform = `translate(-50%, -100%) translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function updateSelectionOverlays(
  anchor: PickResult | undefined,
  positions: Map<string, GroundPoint>,
) {
  if (!world || photoMode || selectedFactory) {
    selectedLabel.hidden = true;
    decisionBalloon.hidden = true;
    return;
  }
  // Dedupe (revisão pós-Fase L): prédio/obra/praça já têm placa +
  // rótulo sprite 3D; o nome HTML só aparece onde não há sprite
  // (pessoa, casa, lote, rua) — nada de três nomes empilhados.
  const spriteAlreadyNames = selection?.type === "factory"
    || selection?.type === "building" || selection?.type === "project"
    || (selection?.type === "place" && selection.kind === "praca");
  if (anchor && selection && !spriteAlreadyNames) {
    const label = anchor.label;
    if (selectedLabel.textContent !== label) selectedLabel.textContent = label;
    projectOverlay(selectedLabel, anchor.anchor, anchor.anchor.height, 4);
  } else {
    selectedLabel.hidden = true;
  }
  // Balão: seguida manda; senão, a pessoa selecionada. Some sem ninguém.
  const balloonId = followedResidentId
    ?? (selection?.type === "resident" ? selection.id : undefined);
  const resident = balloonId ? worldIndex.residentById.get(balloonId) : undefined;
  if (!resident?.alive) {
    decisionBalloon.hidden = true;
    balloonTextKey = "";
    return;
  }
  const key = `${resident.id}|${resident.thought}|${resident.destination ?? ""}|${resident.state}|${Math.round(resident.needs.hunger / 5)}|${Math.round(resident.needs.energy / 5)}|${Math.round(resident.money)}`;
  if (key !== balloonTextKey) {
    balloonTextKey = key;
    decisionBalloon.textContent = decisionFor(world, worldIndex, resident).short;
  }
  const residentAnchor = selectionAnchor(
    world, worldIndex, { type: "resident", id: resident.id }, positions,
  );
  if (residentAnchor) {
    // Acima do nome quando é a mesma pessoa; direto sobre ela senão.
    const sameAsSelection = selection?.type === "resident" && selection.id === resident.id;
    projectOverlay(decisionBalloon, residentAnchor.anchor,
      residentAnchor.anchor.height, sameAsSelection ? 30 : 6);
  } else {
    decisionBalloon.hidden = true;
  }
}

let lastAnimateMs = performance.now();
let bodyAllowedCache: {
  at: number; x: number; z: number; budget: number; size: number;
  allowed: Set<string>;
} | undefined;

function animate() {
  const now = performance.now();
  const dtSeconds = Math.min(0.25, Math.max(0, (now - lastAnimateMs) / 1000));
  lastAnimateMs = now;
  const renderTime = now - INTERPOLATION_DELAY_MS;

  if (selectFromUrlPending && world) {
    const [kind, id] = selectFromUrlPending.split(":");
    selectFromUrlPending = undefined;
    if (kind === "praca") {
      selection = { type: "place", kind: "praca", x: 0, z: 0, label: "Praça Central" };
      openPanel("inspector");
    } else if (kind === "resident" && id === "first-outside") {
      const resident = worldIndex.aliveResidents.find(
        (entry) => entry.location === "city" || entry.location === "plaza",
      );
      if (resident) selectAndOpen({ type: "resident", id: resident.id });
    } else if (kind && id && ["resident", "factory", "house", "building", "project", "lot"].includes(kind)) {
      selectAndOpen({ type: kind, id } as Selection);
    }
  }
  // ?follow=1 (prints/aceitação): segue a primeira pessoa fora de prédio.
  if (followFromUrlPending && world) {
    const resident = worldIndex.aliveResidents.find(
      (entry) => entry.location === "city" || entry.location === "plaza",
    );
    if (resident) {
      followFromUrlPending = false;
      followResident(resident.id);
    }
  }

  // WASD/setas: pan contínuo na orientação da tela (qualquer azimute),
  // velocidade proporcional ao zoom; Shift acelera.
  if (heldPanKeys.size > 0 && !selectedFactory && dtSeconds > 0) {
    const { toward, right } = groundBasis(mapCamera.azimuthDeg);
    let dx = 0;
    let dz = 0;
    if (heldPanKeys.has("w") || heldPanKeys.has("arrowup")) { dx -= toward.x; dz -= toward.z; }
    if (heldPanKeys.has("s") || heldPanKeys.has("arrowdown")) { dx += toward.x; dz += toward.z; }
    if (heldPanKeys.has("d") || heldPanKeys.has("arrowright")) { dx += right.x; dz += right.z; }
    if (heldPanKeys.has("a") || heldPanKeys.has("arrowleft")) { dx -= right.x; dz -= right.z; }
    const length = Math.hypot(dx, dz);
    if (length > 0) {
      const speed = mapCamera.viewSize * 1.15 * dtSeconds / length;
      mapCamera.panBy(dx * speed, dz * speed);
    }
  }

  // Seguir pessoa com zona morta e suavização: fora, o ponto é ela;
  // dentro de um prédio, a porta (o selo diz onde ela está). Pausado
  // pelo arrasto, a câmera fica onde o observador deixou.
  let followPoint: GroundPoint | undefined;
  if (followedResidentId && !followPaused && !selectedFactory && world) {
    const followed = worldIndex.residentById.get(followedResidentId);
    if (!followed || !followed.alive) {
      stopFollow();
    } else {
      const inside = insideInfoFor(followed);
      if (inside) {
        followPoint = inside.door;
      } else {
        const sample = samplePosition(`city:${followed.id}`, renderTime);
        followPoint = sample
          ? { x: sample.position.x, z: sample.position.z }
          : { x: followed.position.x, z: followed.position.z };
      }
    }
  }
  const cameraChanged = mapCamera.update(dtSeconds, now, followPoint);

  // Fades dos níveis de leitura suavizados no tempo (~200 ms): mesmo um
  // voo que cruza a fronteira de uma vez atravessa sem corte seco.
  const fadeAlpha = viewOptions.reduceMotion || dtSeconds === 0
    ? 1
    : 1 - Math.exp(-dtSeconds / 0.07);
  const bodyFadeTarget = bodyFadeFor(mapCamera.viewSize);
  const detailFadeTarget = detailFadeFor(
    mapCamera.viewSize,
    detailDistanceForQuality(viewOptions.quality),
    viewOptions.showDetail,
  );
  const previousBodyFade = currentBodyFade;
  const previousDetailFade = currentDetailFade;
  currentBodyFade += (bodyFadeTarget - currentBodyFade) * fadeAlpha;
  currentDetailFade += (detailFadeTarget - currentDetailFade) * fadeAlpha;
  if (Math.abs(bodyFadeTarget - currentBodyFade) < 0.005) currentBodyFade = bodyFadeTarget;
  if (Math.abs(detailFadeTarget - currentDetailFade) < 0.005) currentDetailFade = detailFadeTarget;
  const fadeChanged = currentBodyFade !== previousBodyFade
    || currentDetailFade !== previousDetailFade;
  if (cameraChanged || fadeChanged) applyView();
  // Minimapa também por tempo (revisão pós-Fase L): com a câmera
  // parada as pessoas não congelam — o throttle de ~12×/s mora no
  // próprio draw().
  minimap?.draw({
    target: mapCamera.target,
    viewSize: mapCamera.viewSize,
    aspect: window.innerWidth / Math.max(1, window.innerHeight),
    azimuthDeg: mapCamera.azimuthDeg,
    bounds: mapCamera.bounds,
    followedId: followedResidentId,
  }, world);

  // Orçamento de corpos desenhados por qualidade: sem instanciamento
  // (Fase L), uma multidão de 500 corpos completos/silhuetas explodiria
  // os draw calls. Os mais perto do foco ganham corpo; o resto vira
  // ponto colorido por estado (nunca some da leitura).
  const bodyBudget = viewOptions.quality === "baixo" ? 32
    : viewOptions.quality === "medio" ? 60 : 110;
  // Ranking por distância recalculado no máximo 4×/s (o que o
  // relatório da Fase L prometia; revisão pós-L): entre recálculos o
  // conjunto permitido é reusado — ninguém troca de LOD por 250 ms de
  // atraso, e o sort sai do caminho quente do frame. Seguido/
  // selecionado entram pela regra isFocus no laço abaixo, sem mutar
  // o cache.
  const cacheStale = !bodyAllowedCache
    || now - bodyAllowedCache.at >= 250
    || bodyAllowedCache.budget !== bodyBudget
    || bodyAllowedCache.size !== worldIndex.aliveResidents.length
    || Math.hypot(mapCamera.target.x - bodyAllowedCache.x,
      mapCamera.target.z - bodyAllowedCache.z) > 12;
  if (cacheStale) {
    const outsideByDistance: Array<{ id: string; distance: number }> = [];
    for (const resident of worldIndex.aliveResidents) {
      if (!(resident.location === "city" || resident.location === "plaza")) continue;
      const visual = cityWorkers.get(resident.id);
      const point = visual
        ? { x: visual.group.position.x, z: visual.group.position.z }
        : resident.position;
      outsideByDistance.push({
        id: resident.id,
        distance: Math.hypot(point.x - mapCamera.target.x, point.z - mapCamera.target.z),
      });
    }
    outsideByDistance.sort((a, b) => a.distance - b.distance);
    bodyAllowedCache = {
      at: now,
      x: mapCamera.target.x,
      z: mapCamera.target.z,
      budget: bodyBudget,
      size: worldIndex.aliveResidents.length,
      allowed: new Set(outsideByDistance.slice(0, bodyBudget).map((entry) => entry.id)),
    };
  }
  const bodyAllowed = bodyAllowedCache!.allowed;
  const lodByResidentId = new Map<string, string>();

  for (const [id, visual] of cityWorkers) {
    const resident = worldIndex.residentById.get(id);
    const sample = samplePosition(`city:${id}`, renderTime);
    const fade = doorFades.get(id);
    if (fade) {
      const progress = Math.min(1, (now - fade.start) / DOOR_FADE_MS);
      const scale = fade.entering ? 1 - progress : progress;
      visual.group.scale.setScalar(Math.max(0.01, scale));
      if (progress >= 1) {
        doorFades.delete(id);
        visual.group.scale.setScalar(1);
      }
    } else if (visual.group.scale.x !== 1) {
      visual.group.scale.setScalar(1);
    }
    const outside = Boolean(resident?.alive
      && (resident.location === "city" || resident.location === "plaza"));
    let visualSpeedMps = 0;
    if (sample) {
      const previous = visual.group.position.clone();
      visual.group.position.copy(sample.position);
      const movement = visual.group.position.clone().sub(previous);
      if (movement.lengthSq() > 0.000001) {
        visual.group.rotation.y = Math.atan2(movement.x, movement.z);
        visualSpeedMps = dtSeconds > 0 ? movement.length() / dtSeconds : 0;
      } else if (resident?.queueBuildingId) {
        // Fila virada para a porta (Fase K, §6.2), não para o nada.
        const lot = lotById(resident.queueBuildingId);
        if (lot) {
          const door = doorForLot(lot);
          visual.group.rotation.y = Math.atan2(
            door.x - visual.group.position.x, door.z - visual.group.position.z);
        }
      }
      if (resident && outside) {
        visual.setAnimationState(
          animationModeForState(sample.state, resident.thought, Boolean(resident.carrying)),
          { tired: resident.needs.energy < 30, profession: resident.profession, gesture: gestureForResident(resident) });
        visual.setCarrying(resident.carrying?.item);
      }
    }
    // LOD por nível de leitura (§5): pessoa/rua corpo completo perto do
    // foco, bairro silhueta com a cor da roupa, longe ponto. A distância
    // efetiva mistura distância ao foco e tamanho da vista — sem isso,
    // 200/500 bonecos sem instanciamento explodem os draw calls
    // (instanciamento é a Fase L).
    const focusDistance = Math.hypot(
      visual.group.position.x - mapCamera.target.x,
      visual.group.position.z - mapCamera.target.z,
    );
    let lod = lodForDistance(
      focusDistance * 0.6 + mapCamera.viewSize * 0.7,
      viewOptions.quality,
    );
    const isFocus = id === followedResidentId
      || (selection?.type === "resident" && selection.id === id);
    if (isFocus && lod === "point") lod = "silhouette";
    if (!bodyAllowed.has(id) && !isFocus) lod = "point";
    lodByResidentId.set(id, lod);
    visual.setLod(lod);
    visual.setFade(currentBodyFade);
    // Nome flutuante só do selecionado/seguido (Fase J, §3.3): o nome
    // de todo mundo na rua vira hover + clique. O rótulo HTML do
    // selecionado cobre também prédio/casa/obra.
    // Nome sprite só de quem é seguido e NÃO selecionado: o
    // selecionado já tem nome HTML + balão (dedupe, revisão pós-L).
    visual.setNameVisible(viewOptions.showNames
      && id === followedResidentId
      && !(selection?.type === "resident" && selection.id === id));
    visual.group.visible = Boolean(resident?.alive)
      && (outside || doorFades.has(id))
      && currentBodyFade > 0.02
      && lod !== "point";
    if (sample && visual.group.visible) {
      visual.animate(now, sample.moving, dtSeconds, visualSpeedMps);
    }
  }
  // Rótulos com orçamento + clima com presença (Fase K), 1× por frame.
  updateLabels(mapCamera.viewSize, viewOptions.showNames && !selectedFactory);
  animateWeatherVisuals(now, dtSeconds, mapCamera.target, viewOptions.reduceMotion);
  // Marcadores do filtro de destaque sobre quem se encaixa.
  {
    const bob = viewOptions.reduceMotion ? 0 : Math.sin(now / 320) * 0.18;
    filterMarkers.forEach((marker, index) => {
      const id = filterResidentIds[index];
      if (!id || selectedFactory) {
        marker.visible = false;
        return;
      }
      const resident = worldIndex.residentById.get(id);
      if (!resident?.alive) {
        marker.visible = false;
        return;
      }
      const sample = samplePosition(`city:${id}`, renderTime);
      const position = sample?.position
        ?? new THREE.Vector3(resident.position.x, 0, resident.position.z);
      marker.position.set(position.x, 2.7 + bob, position.z);
      marker.rotation.y = viewOptions.reduceMotion ? 0 : now / 600;
      marker.visible = true;
    });
    // Anel de seleção no chão, do tamanho da pegada do selecionado
    // (pessoa, casa, prédio, obra, lote, praça) — Fase J, §3.3.
    // Uma leitura de posições por frame serve anel, nome e balão.
    const positions = visualPositions();
    const anchor = world && selection && !selectedFactory && !photoMode
      ? selectionAnchor(world, worldIndex, selection, positions)
      : undefined;
    selectionRing.visible = Boolean(anchor);
    if (anchor) {
      selectionRing.position.set(anchor.anchor.x, 0.06, anchor.anchor.z);
      selectionRing.scale.set(anchor.ring.w / 2, anchor.ring.d / 2, 1);
    }
    updateSelectionOverlays(anchor, positions);
  }
  // Pessoas como pontos coloridos por estado: todo mundo no nível
  // cidade (opacidade cruzada com os corpos, fade da §5) e, nos outros
  // níveis, quem ficou fora do orçamento de corpos perto do foco.
  if (aggregatePoints.visible && world) {
    const positions = aggregateGeometry.getAttribute("position") as THREE.BufferAttribute;
    const colors = aggregateGeometry.getAttribute("color") as THREE.BufferAttribute;
    let count = 0;
    for (const resident of world.residents) {
      if (!resident.alive || count >= MAX_AGGREGATE_POINTS) continue;
      if (!(resident.location === "city" || resident.location === "plaza")) continue;
      if (currentBodyFade >= 0.98 && lodByResidentId.get(resident.id) !== "point") continue;
      const sample = samplePosition(`city:${resident.id}`, renderTime);
      const point = sample?.position ?? new THREE.Vector3(resident.position.x, 0, resident.position.z);
      positions.setXYZ(count, point.x, 0.6, point.z);
      const color = AGGREGATE_STATE_COLORS[sample?.state ?? resident.state]
        ?? AGGREGATE_STATE_COLORS.idle;
      colors.setXYZ(count, color.r, color.g, color.b);
      count += 1;
    }
    aggregateGeometry.setDrawRange(0, count);
    positions.needsUpdate = true;
    colors.needsUpdate = true;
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
      visual.animate(now, sample.moving, dtSeconds, 0);
    }
  }
  // Chuva (RF-31): gotas caem e renascem no topo; só na cena da cidade.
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
  perfPanel.recordFrame(performance.now(),
    renderer.info.render.calls, renderer.info.render.triangles);
  requestAnimationFrame(animate);
}
animate();
