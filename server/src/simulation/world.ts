import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, tickFactories } from "../factories/factories";
import { tickMarket } from "../economy/market";
import { generateProceduralWorld } from "../../../shared/procedural";
import { cityLayout, houseDoor } from "../../../shared/layout";

const currentDir = dirname(fileURLToPath(import.meta.url));
const savePath = resolve(currentDir, "../../../data/world.json");

export function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function createWorld(seed = 20261211): WorldState {
  return {
    version: 3,
    mode: "observer",
    seed,
    layoutVersion: 2,
    procedural: generateProceduralWorld(seed),
    tick: 0,
    day: 1,
    minuteOfDay: 7 * 60,
    paused: false,
    speed: 1,
    residents: createResidents(),
    factories: createFactories(),
    events: [{ tick: 0, day: 1, time: "07:00", message: `Mundo criado com seed ${seed}. Modo observador.` }],
    startedAt: new Date().toISOString(),
  };
}

export function loadWorld(): WorldState {
  if (!existsSync(savePath)) return createWorld();
  try {
    const parsed = JSON.parse(readFileSync(savePath, "utf8")) as WorldState;
    if (parsed.version !== 3 || !Array.isArray(parsed.residents) || !Array.isArray(parsed.factories)) {
      return createWorld();
    }
    if (parsed.layoutVersion !== 2) {
      parsed.layoutVersion = 2;
      parsed.procedural = generateProceduralWorld(parsed.seed);
      for (const resident of parsed.residents) {
        const house = cityLayout.houses.find((item) => item.id === resident.homeId) ?? cityLayout.houses[0];
        resident.position = houseDoor(house);
        resident.path = [];
        resident.location = "city";
        resident.state = "idle";
        resident.destination = undefined;
      }
    }
    return parsed;
  } catch {
    return createWorld();
  }
}

export function saveWorld(world: WorldState) {
  mkdirSync(dirname(savePath), { recursive: true });
  writeFileSync(savePath, JSON.stringify(world, null, 2));
}

export function tickWorld(world: WorldState) {
  if (world.paused) return;
  const log = (message: string) => {
    world.events.unshift({ tick: world.tick, day: world.day, time: formatTime(world.minuteOfDay), message });
    world.events = world.events.slice(0, 30);
  };

  world.tick += 1;
  world.minuteOfDay += 0.25;
  if (world.minuteOfDay >= 24 * 60) {
    world.minuteOfDay -= 24 * 60;
    world.day += 1;
    for (const resident of world.residents) resident.workedTicksToday = 0;
    log(`Começou o dia ${world.day}.`);
  }

  tickResidents(world, log);
  tickFactories(world, log);
  tickMarket(world, log);
}
