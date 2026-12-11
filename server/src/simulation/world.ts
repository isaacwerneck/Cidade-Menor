import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Resident, WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, tickFactories } from "../factories/factories";
import { tickMarket } from "../economy/market";
import { generateProceduralWorld } from "../../../shared/procedural";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../../shared/calendar";
import { ageFromBirthDay, initialHealthForAge, isBirthday, lifespanForId, stageForAge } from "../../../shared/life";
import { cityLayout, houseDoor } from "../../../shared/layout";

const currentDir = dirname(fileURLToPath(import.meta.url));
const savePath = resolve(currentDir, "../../../data/world.json");

const clampHealth = (value: unknown, ageYears: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : initialHealthForAge(ageYears);

export function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function createWorld(seed = 20261211): WorldState {
  return {
    version: 4,
    mode: "observer",
    seed,
    layoutVersion: 2,
    procedural: generateProceduralWorld(seed),
    tick: 0,
    day: 1,
    year: 1,
    month: 1,
    minuteOfDay: 7 * 60,
    paused: false,
    speed: 1,
    residents: createResidents(),
    factories: createFactories(),
    events: [{ tick: 0, day: 1, time: "07:00", message: `Mundo criado com seed ${seed}. Modo observador.` }],
    startedAt: new Date().toISOString(),
  };
}

/**
 * Migração pura de save (v3 → v4 e preenchimento defensivo de campos novos).
 * Nunca apaga a cidade: completa o que falta e preserva seed, pessoas,
 * fábricas, dinheiro e relógio. Retorna null apenas se o formato for inválido.
 */
export function migrateWorld(raw: unknown): WorldState | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<WorldState> & { residents?: Resident[] };
  if (!Array.isArray(parsed.residents) || !Array.isArray(parsed.factories)) return null;
  if (!parsed.procedural || typeof parsed.seed !== "number") return null;

  const day = typeof parsed.day === "number" && parsed.day >= 1 ? Math.floor(parsed.day) : 1;
  const date = dateFromAbsoluteDay(day);
  const world: WorldState = {
    ...(parsed as WorldState),
    version: 4,
    mode: "observer",
    day,
    year: date.year,
    month: date.month,
    tick: typeof parsed.tick === "number" ? parsed.tick : 0,
    minuteOfDay: typeof parsed.minuteOfDay === "number" ? parsed.minuteOfDay : 7 * 60,
    paused: false,
    speed: ([1, 2, 4, 6].includes(parsed.speed ?? 1) ? parsed.speed : 1) as WorldState["speed"],
    events: Array.isArray(parsed.events) ? parsed.events : [],
    startedAt: parsed.startedAt ?? new Date().toISOString(),
    residents: parsed.residents,
    factories: parsed.factories,
  };

  world.residents = world.residents.map((resident, index) => {
    const fallbackAge = typeof resident.ageYears === "number" ? resident.ageYears : 25;
    const birthDay = typeof resident.birthDay === "number" && Number.isFinite(resident.birthDay)
      ? resident.birthDay
      : day - fallbackAge * 365 - ((index * 53) % 365);
    const ageYears = ageFromBirthDay(birthDay, day);
    return {
      ...resident,
      birthDay,
      ageYears,
      health: clampHealth(resident.health, ageYears),
      lifespanYears: typeof resident.lifespanYears === "number" && resident.lifespanYears > 0
        ? resident.lifespanYears
        : lifespanForId(resident.id),
      workedTicksToday: typeof resident.workedTicksToday === "number" ? resident.workedTicksToday : 0,
    };
  });

  if (world.layoutVersion !== 2) {
    world.layoutVersion = 2;
    world.procedural = generateProceduralWorld(world.seed);
    for (const resident of world.residents) {
      const house = cityLayout.houses.find((item) => item.id === resident.homeId) ?? cityLayout.houses[0];
      resident.position = houseDoor(house);
      resident.path = [];
      resident.location = "city";
      resident.state = "idle";
      resident.destination = undefined;
    }
  }
  return world;
}

export function loadWorld(): WorldState {
  if (!existsSync(savePath)) return createWorld();
  try {
    const migrated = migrateWorld(JSON.parse(readFileSync(savePath, "utf8")) as unknown);
    if (migrated) return migrated;
  } catch {
    // Save ilegível: preserva cópia para investigação antes de criar mundo novo.
    try {
      copyFileSync(savePath, `${savePath}.corrupt-${Date.now()}.bak`);
    } catch { /* sem backup não bloqueia a criação */ }
  }
  return createWorld();
}

export function saveWorld(world: WorldState) {
  mkdirSync(dirname(savePath), { recursive: true });
  // Escrita atômica: grava em temporário e renomeia, sem truncar o save bom no meio.
  const tmpPath = `${savePath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(world, null, 2));
  renameSync(tmpPath, savePath);
}

function onNewDay(world: WorldState, log: (message: string) => void) {
  const previous = { year: world.year, month: world.month };
  const date = dateFromAbsoluteDay(world.day);
  world.year = date.year;
  world.month = date.month;

  for (const resident of world.residents) {
    resident.workedTicksToday = 0;
    resident.ageYears = ageFromBirthDay(resident.birthDay, world.day);
    if (isBirthday(resident.birthDay, world.day)) {
      log(`${resident.name} fez ${resident.ageYears} anos (${stageForAge(resident.ageYears)}).`);
      if (resident.ageYears === 65) log(`${resident.name} se aposentou.`);
    }
  }

  if (date.year !== previous.year) {
    log(`Começou o ano ${date.year}.`);
  } else if (date.month !== previous.month) {
    log(`Começou ${MONTH_NAMES[date.month - 1]} — ${seasonForMonth(date.month)}.`);
  }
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
    log(`Começou o dia ${world.day}.`);
    onNewDay(world, log);
  }

  tickResidents(world, log);
  tickFactories(world, log);
  tickMarket(world, log);
}
