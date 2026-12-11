import * as THREE from "three";
import "./style.css";
import { cityLayout, type FactoryLayout } from "../../shared/layout";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../shared/calendar";
import { stageForAge } from "../../shared/life";
import { itemNames, type Factory, type ItemId, type Resident, type WorldState } from "../../shared/types";
import { createCity } from "./city/createCity";
import { createFactoryInterior } from "./interior/createFactoryInterior";
import { createWorker, type WorkerVisual } from "./workers/createWorker";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const details = document.querySelector<HTMLElement>("#details")!;
const events = document.querySelector<HTMLElement>("#events")!;
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;
const speedButton = document.querySelector<HTMLButtonElement>("#speed")!;
const resetButton = document.querySelector<HTMLButtonElement>("#reset")!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 120);
camera.position.set(30, 34, 30);
camera.lookAt(0, 0, 0);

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
    visual = createWorker(resident.color, resident.name);
    visual.group.position.set(resident.position.x, 0, resident.position.z);
    map.set(resident.id, visual);
    parent.add(visual.group);
  }
  visual.setHappiness(resident.happiness);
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
  const deathCount = world.residents.length - aliveResidents.length;
  const parentName = (id: string) => world!.residents.find((resident) => resident.id === id)?.name ?? "?";
  const factory = selectedFactory
    ? world.factories.find((item) => item.id === selectedFactory!.id)
    : world.factories.find((item) => item.id === "sua-fabrica");
  const residents = selectedFactory
    ? aliveResidents.filter((resident) => resident.jobFactoryId === selectedFactory!.id)
    : [...aliveResidents].sort((a, b) => a.happiness - b.happiness).slice(0, 5);

  const date = dateFromAbsoluteDay(world.day);
  details.innerHTML = `
    <h2>${selectedFactory ? selectedFactory.name : "Resumo da cidade"}</h2>
    <div>Ano ${date.year} · ${MONTH_NAMES[date.month - 1]} · ${seasonForMonth(date.month)} · dia ${date.dayOfMonth} (${formatTime(world.minuteOfDay)}) · felicidade média ${averageHappiness}</div>
    ${factory ? `<div><strong>${factory.name}</strong>: R$ ${Math.round(factory.money)} · ${factory.status}</div>
    <div class="muted">${inventoryText(factory)}</div>` : ""}
    <h3>${selectedFactory ? "Empregados" : "Quem precisa de atenção"}</h3>
    <ul>${residents.map((resident) => `<li><strong>${resident.name}</strong> · ${resident.ageYears} anos (${stageForAge(resident.ageYears)}) · saúde ${Math.round(resident.health)} · felicidade ${resident.happiness} · ${resident.thought}${resident.parentIds.length ? ` · filho(a) de ${resident.parentIds.map(parentName).join(" e ")}` : ""}${resident.partnerId ? ` · parceiro(a): ${parentName(resident.partnerId)}` : ""}</li>`).join("")}</ul>
    <h3>Mundo</h3>
    <div>Modo observador · seed ${world.seed} · ${aliveResidents.length} pessoas vivas (${childCount} menores de 16 · ${deathCount} mortes registradas) · ${world.procedural.resources.length} pontos de recurso</div>
    <div class="muted">1× = 1 minuto simulado por segundo real</div>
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
  pauseButton.textContent = world.paused ? "Continuar" : "Pausar";
  speedButton.textContent = `Velocidade ${world.speed}×`;
  const statusDate = dateFromAbsoluteDay(world.day);
  const statusLabel = `ano ${statusDate.year} · ${MONTH_NAMES[statusDate.month - 1]} · ${formatTime(world.minuteOfDay)}`;
  status.textContent = selectedFactory
    ? `dentro de ${selectedFactory.name} · ${statusLabel}`
    : `${statusLabel} · observando o mundo`;

  if (citySeed !== world.seed) {
    citySeed = world.seed;
    cityScene = createCity(world.procedural);
    for (const visual of cityWorkers.values()) cityScene.add(visual.group);
    if (!selectedFactory) activeScene = cityScene;
  }

  const hour = world.minuteOfDay / 60;
  const daylight = hour > 6 && hour < 18.5;
  cityScene.background = new THREE.Color(daylight ? 0x9fd8ef : 0x27324d);
  cityScene.fog = new THREE.Fog(daylight ? 0x9fd8ef : 0x27324d, 60, 120);

  for (const resident of world.residents) {
    const cityVisual = ensureWorker(cityWorkers, resident, cityScene);
    cityVisual.group.visible = resident.alive && (resident.location === "city" || resident.location === "plaza");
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
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  const aspect = width / height;
  const viewSize = width < 700 ? 22 : 18.5;
  camera.left = -viewSize * aspect;
  camera.right = viewSize * aspect;
  camera.top = viewSize;
  camera.bottom = -viewSize;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
canvas.addEventListener("click", (event) => {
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
});

void refreshWorld();
window.setInterval(refreshWorld, 250);

function animate() {
  const now = performance.now();
  const renderTime = now - INTERPOLATION_DELAY_MS;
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
  renderer.render(activeScene, camera);
  requestAnimationFrame(animate);
}
animate();
