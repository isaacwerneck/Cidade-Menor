import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, tickFactories } from "../factories/factories";
import { tickMarket } from "../economy/market";
import { createObjectives, createUnlocks, tickObjectives } from "./objectives";

const currentDir = dirname(fileURLToPath(import.meta.url));
const savePath = resolve(currentDir, "../../../data/world.json");

export function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function createWorld(): WorldState {
  return {
    version: 2,
    tick: 0,
    day: 1,
    minuteOfDay: 7 * 60,
    money: 1500,
    paused: false,
    speed: 1,
    residents: createResidents(),
    factories: createFactories(),
    objectives: createObjectives(),
    unlocks: createUnlocks(),
    events: [],
    startedAt: new Date().toISOString(),
  };
}

export function loadWorld(): WorldState {
  if (!existsSync(savePath)) return createWorld();
  try {
    const parsed = JSON.parse(readFileSync(savePath, "utf8")) as WorldState;
    if (parsed.version !== 2 || !Array.isArray(parsed.residents) || !Array.isArray(parsed.factories)) {
      return createWorld();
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
  world.minuteOfDay += 2;
  if (world.minuteOfDay >= 24 * 60) {
    world.minuteOfDay -= 24 * 60;
    world.day += 1;
    for (const resident of world.residents) resident.workedTicksToday = 0;
    log(`Começou o dia ${world.day}.`);
  }

  tickResidents(world, log);
  tickFactories(world, log);
  tickMarket(world, log);
  tickObjectives(world, log);
  world.money = Math.round(world.factories.find((factory) => factory.id === "sua-fabrica")!.money);
}
