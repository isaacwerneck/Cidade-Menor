import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Resident, WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, tickFactories } from "../factories/factories";
import { tickMarket } from "../economy/market";
import { generateProceduralWorld } from "../../../shared/procedural";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../../shared/calendar";
import {
  ageFromBirthDay, birthDueToday, BIRTH_COOLDOWN_DAYS, BIRTH_MAX_AGE, BIRTH_MIN_AGE,
  initialHealthForAge, isBirthday, lifespanForId, MAX_CHILDREN_PER_BIRTH_PARENT,
  MAX_HOUSEHOLD_SIZE, PARTNER_MAX_BIRTH_AGE, personalityForId, sexForId,
  shouldDieByAge, stageForAge,
} from "../../../shared/life";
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

const FEMALE_NAMES = ["Alice", "Beatriz", "Clara", "Dora", "Elisa", "Flora", "Gaia", "Helena", "Íris", "Júlia"];
const MALE_NAMES = ["Arthur", "Bernardo", "Caetano", "Davi", "Elias", "Felipe", "Gabriel", "Heitor", "Igor", "Jonas"];
const NEWBORN_COLORS = [0xff8fab, 0x64b5f6, 0xffb74d, 0x81c784, 0xba68c8, 0x4db6ac, 0xf06292, 0xffd54f];

export function createWorld(seed = 20261211): WorldState {
  return {
    version: 5,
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
    version: 5,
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
      // v5: ciclo de vida completo (preenchido sem apagar ninguém).
      sex: resident.sex === "F" || resident.sex === "M" ? resident.sex : sexForId(resident.id),
      alive: typeof resident.alive === "boolean" ? resident.alive : resident.deathDay === undefined,
      partnerId: typeof resident.partnerId === "string" ? resident.partnerId : undefined,
      parentIds: Array.isArray(resident.parentIds) ? resident.parentIds.filter((item) => typeof item === "string") : [],
      deathDay: typeof resident.deathDay === "number" ? resident.deathDay : undefined,
      causeOfDeath: typeof resident.causeOfDeath === "string" ? resident.causeOfDeath : undefined,
      lastBirthDay: typeof resident.lastBirthDay === "number" ? resident.lastBirthDay : undefined,
    };
  });

  // v5: parceiro inválido (inexistente ou morto) é limpo; adultos sem parceiro
  // na mesma casa formam casal (um F + um M), como na população inicial.
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  for (const resident of world.residents) {
    const partner = resident.partnerId ? byId.get(resident.partnerId) : undefined;
    if (!partner || !partner.alive || partner.id === resident.id) resident.partnerId = undefined;
  }
  const houses = new Map<string, Resident[]>();
  for (const resident of world.residents) {
    if (!resident.alive || resident.ageYears < 18 || resident.partnerId) continue;
    const group = houses.get(resident.homeId) ?? [];
    group.push(resident);
    houses.set(resident.homeId, group);
  }
  for (const group of houses.values()) {
    const female = group.find((resident) => resident.sex === "F");
    const male = group.find((resident) => resident.sex === "M");
    if (female && male) {
      female.partnerId = male.id;
      male.partnerId = female.id;
    }
  }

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

function nextResidentSeq(world: WorldState): number {
  let max = 0;
  for (const resident of world.residents) {
    const match = /(\d+)$/.exec(resident.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function killResident(world: WorldState, resident: Resident, cause: string, log: (message: string) => void) {
  resident.alive = false;
  resident.deathDay = world.day;
  resident.causeOfDeath = cause;
  resident.state = "idle";
  resident.path = [];
  resident.destination = undefined;
  if (resident.partnerId) {
    const partner = world.residents.find((item) => item.id === resident.partnerId);
    if (partner) partner.partnerId = undefined;
    resident.partnerId = undefined;
  }
  log(`${resident.name} morreu aos ${resident.ageYears} anos (${cause}).`);
}

/**
 * Eventos de vida na virada do dia: morte (expectativa de vida ou saúde 0),
 * formação de casal na mesma casa e nascimento com limites de moradia,
 * idade, cooldown e filhos. Exportado para teste direto.
 */
export function advanceLife(world: WorldState, log: (message: string) => void) {
  for (const resident of world.residents) {
    if (!resident.alive) continue;
    if (shouldDieByAge(resident.ageYears, resident.lifespanYears)) {
      killResident(world, resident, "morte natural", log);
    } else if (resident.health <= 0) {
      killResident(world, resident, "saúde crítica", log);
    }
  }

  // Casais: adultos vivos sem parceiro na mesma casa formam um casal F+M.
  const byHouse = new Map<string, Resident[]>();
  for (const resident of world.residents) {
    if (!resident.alive || resident.ageYears < 18 || resident.partnerId) continue;
    const group = byHouse.get(resident.homeId) ?? [];
    group.push(resident);
    byHouse.set(resident.homeId, group);
  }
  for (const group of byHouse.values()) {
    const female = group.find((resident) => resident.sex === "F");
    const male = group.find((resident) => resident.sex === "M");
    if (female && male) {
      female.partnerId = male.id;
      male.partnerId = female.id;
      log(`${female.name} e ${male.name} formaram um casal.`);
    }
  }

  // Nascimentos: um por casal elegível por dia, com rolagem determinística.
  for (const mother of [...world.residents]) {
    if (!mother.alive || mother.sex !== "F" || !mother.partnerId) continue;
    const partner = world.residents.find((item) => item.id === mother.partnerId);
    if (!partner || !partner.alive || partner.sex !== "M" || partner.homeId !== mother.homeId) continue;
    if (mother.ageYears < BIRTH_MIN_AGE || mother.ageYears > BIRTH_MAX_AGE) continue;
    if (partner.ageYears > PARTNER_MAX_BIRTH_AGE) continue;
    if (mother.lastBirthDay !== undefined && world.day - mother.lastBirthDay < BIRTH_COOLDOWN_DAYS) continue;
    const household = world.residents.filter((item) => item.alive && item.homeId === mother.homeId);
    if (household.length >= MAX_HOUSEHOLD_SIZE) continue;
    const children = world.residents.filter((item) => item.parentIds.includes(mother.id));
    if (children.length >= MAX_CHILDREN_PER_BIRTH_PARENT) continue;
    if (!birthDueToday(mother.id, world.day)) continue;

    const seq = nextResidentSeq(world);
    const id = `resident-${seq}`;
    const sex = sexForId(id);
    const namePool = sex === "F" ? FEMALE_NAMES : MALE_NAMES;
    const house = cityLayout.houses.find((item) => item.id === mother.homeId) ?? cityLayout.houses[0];
    const door = houseDoor(house);
    const baby: Resident = {
      id,
      name: namePool[seq % namePool.length],
      color: NEWBORN_COLORS[seq % NEWBORN_COLORS.length],
      sex,
      alive: true,
      partnerId: undefined,
      parentIds: [mother.id, partner.id],
      homeId: mother.homeId,
      jobFactoryId: "",
      position: { x: door.x + (seq % 2 ? 0.3 : -0.3), z: door.z },
      path: [],
      location: "home",
      state: "sleeping",
      thought: "bebê recém-nascido",
      needs: { energy: 80, hunger: 75, fun: 60, social: 60 },
      personality: personalityForId(id),
      happiness: 80,
      money: 0,
      wagePerHour: 0,
      actionUntilTick: world.tick + 1200,
      nextDecisionTick: world.tick + 1200,
      lastWorkDay: 0,
      skippedWorkDays: 0,
      workedTicksToday: 0,
      birthDay: world.day,
      ageYears: 0,
      health: 88,
      lifespanYears: lifespanForId(id),
      lastBirthDay: undefined,
    };
    world.residents.push(baby);
    mother.lastBirthDay = world.day;
    log(`Nasceu ${baby.name}, filho(a) de ${mother.name} e ${partner.name}.`);
  }
}

function onNewDay(world: WorldState, log: (message: string) => void) {
  const previous = { year: world.year, month: world.month };
  const date = dateFromAbsoluteDay(world.day);
  world.year = date.year;
  world.month = date.month;

  for (const resident of world.residents) {
    if (!resident.alive) continue;
    resident.workedTicksToday = 0;
    resident.ageYears = ageFromBirthDay(resident.birthDay, world.day);
    if (isBirthday(resident.birthDay, world.day)) {
      log(`${resident.name} fez ${resident.ageYears} anos (${stageForAge(resident.ageYears)}).`);
      if (resident.ageYears === 65) log(`${resident.name} se aposentou.`);
    }
  }
  advanceLife(world, log);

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
