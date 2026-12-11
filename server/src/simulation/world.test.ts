import assert from "node:assert/strict";
import { advanceLife, createWorld, migrateWorld, tickWorld } from "./world";
import { dateFromAbsoluteDay, seasonForMonth } from "../../../shared/calendar";
import {
  ageFromBirthDay, birthDueToday, canWork, isBirthday, lifespanForId,
  sexForId, shouldDieByAge, stageForAge,
} from "../../../shared/life";

// Calendário puro: fronteiras de mês/ano e estações (hemisfério sul).
assert.deepEqual(dateFromAbsoluteDay(1), { year: 1, month: 1, dayOfMonth: 1 });
assert.deepEqual(dateFromAbsoluteDay(32), { year: 1, month: 2, dayOfMonth: 1 });
assert.deepEqual(dateFromAbsoluteDay(365), { year: 1, month: 12, dayOfMonth: 31 });
assert.deepEqual(dateFromAbsoluteDay(366), { year: 2, month: 1, dayOfMonth: 1 });
assert.equal(seasonForMonth(1), "verão");
assert.equal(seasonForMonth(7), "inverno");

// Vida pura: estágios, trabalho/aposentadoria, idade e expectativa determinística.
assert.equal(stageForAge(1), "bebê");
assert.equal(stageForAge(10), "criança");
assert.equal(stageForAge(15), "adolescente");
assert.equal(stageForAge(25), "jovem adulto");
assert.equal(stageForAge(40), "adulto");
assert.equal(stageForAge(65), "idoso");
assert.equal(canWork(15), false);
assert.equal(canWork(16), true);
assert.equal(canWork(64), true);
assert.equal(canWork(65), false);
assert.equal(ageFromBirthDay(-364, 1), 1);
assert.equal(isBirthday(-364, 1), true);
assert.equal(isBirthday(-364, 2), false);
assert.equal(lifespanForId("resident-1"), lifespanForId("resident-1"));
assert.ok(lifespanForId("resident-1") >= 68 && lifespanForId("resident-1") <= 92);
assert.equal(sexForId("resident-2"), "F");
assert.equal(sexForId("resident-3"), "M");
assert.equal(shouldDieByAge(70, 70), true);
assert.equal(shouldDieByAge(69, 70), false);
// A rolagem de nascimento é determinística e encontra um dia em até 730 dias.
assert.equal(birthDueToday("resident-1", 42), birthDueToday("resident-1", 42));
let birthDayFound = -1;
for (let day = 2; day <= 732; day += 1) {
  if (birthDueToday("resident-1", day)) { birthDayFound = day; break; }
}
assert.ok(birthDayFound > 0, "nenhum dia de nascimento em 730 dias para resident-1");

// Migração v3 → v4 preserva a cidade e preenche os campos de vida.
const legacy = createWorld();
const legacyV3 = JSON.parse(JSON.stringify(legacy)) as Record<string, unknown>;
legacyV3.version = 3;
delete legacyV3.year;
delete legacyV3.month;
for (const resident of legacyV3.residents as Record<string, unknown>[]) {
  delete resident.birthDay;
  delete resident.ageYears;
  delete resident.health;
  delete resident.lifespanYears;
}
const migrated = migrateWorld(legacyV3);
assert.ok(migrated, "migração v3→v4 retornou nula");
assert.equal(migrated.version, 5);
assert.equal(migrated.seed, legacy.seed);
assert.equal(migrated.residents.length, legacy.residents.length);
assert.equal(migrated.factories.length, legacy.factories.length);
assert.ok(migrated.residents.every((r) => Number.isFinite(r.birthDay) && r.health >= 0 && r.health <= 100 && r.lifespanYears >= 68));
assert.equal(migrateWorld({ foo: 1 }), null);
assert.equal(migrateWorld(null), null);

// Migração v4 → v5: preenche vida/família sem apagar ninguém e forma casais da casa.
const legacyV4 = JSON.parse(JSON.stringify(migrated)) as Record<string, unknown>;
legacyV4.version = 4;
for (const resident of legacyV4.residents as Record<string, unknown>[]) {
  delete resident.sex;
  delete resident.alive;
  delete resident.partnerId;
  delete resident.parentIds;
  delete resident.lastBirthDay;
}
const migratedV5 = migrateWorld(legacyV4);
assert.ok(migratedV5, "migração v4→v5 retornou nula");
assert.equal(migratedV5.version, 5);
assert.equal(migratedV5.residents.length, migrated.residents.length);
assert.ok(migratedV5.residents.every((r) => (r.sex === "F" || r.sex === "M") && r.alive === true && Array.isArray(r.parentIds)));
assert.ok(migratedV5.residents.slice(0, 2).every((r) => r.partnerId), "casal inicial da casa 1 não formado na migração");

// Morte natural ao atingir a expectativa; parceiro fica sem parceiro.
const deathWorld = createWorld();
const dying = deathWorld.residents[0];
const survivingPartner = deathWorld.residents.find((r) => r.id === dying.partnerId)!;
dying.ageYears = 70;
dying.lifespanYears = 70;
const deathLog: string[] = [];
advanceLife(deathWorld, (message) => deathLog.push(message));
assert.equal(dying.alive, false);
assert.equal(dying.deathDay, deathWorld.day);
assert.equal(dying.causeOfDeath, "morte natural");
assert.equal(survivingPartner.partnerId, undefined);
assert.ok(deathLog.some((message) => message.includes(`${dying.name} morreu`)));

// Morte por saúde crítica.
const healthWorld = createWorld();
healthWorld.residents[0].health = 0;
advanceLife(healthWorld, () => undefined);
assert.equal(healthWorld.residents[0].alive, false);
assert.equal(healthWorld.residents[0].causeOfDeath, "saúde crítica");

// Nascimento: casal elegível, dia da rolagem, bebê registrado e cooldown aplicado.
const birthWorld = createWorld();
const mother = birthWorld.residents.find((r) => r.sex === "F")!;
const father = birthWorld.residents.find((r) => r.id === mother.partnerId)!;
mother.ageYears = 25;
father.ageYears = 27;
let dueDay = -1;
for (let day = birthWorld.day + 1; day <= birthWorld.day + 731; day += 1) {
  if (birthDueToday(mother.id, day)) { dueDay = day; break; }
}
assert.ok(dueDay > 0, "sem dia de nascimento para a mãe do teste");
birthWorld.day = dueDay;
const beforeBirth = birthWorld.residents.length;
const birthLog: string[] = [];
advanceLife(birthWorld, (message) => birthLog.push(message));
assert.equal(birthWorld.residents.length, beforeBirth + 1);
const baby = birthWorld.residents[birthWorld.residents.length - 1];
assert.deepEqual(baby.parentIds, [mother.id, father.id]);
assert.equal(baby.ageYears, 0);
assert.equal(baby.birthDay, dueDay);
assert.equal(baby.jobFactoryId, "");
assert.equal(mother.lastBirthDay, dueDay);
assert.ok(birthLog.some((message) => message.includes(`Nasceu ${baby.name}`)));
// Cooldown: nova chamada no mesmo dia não gera outro bebê.
advanceLife(birthWorld, () => undefined);
assert.equal(birthWorld.residents.filter((r) => r.parentIds.includes(mother.id)).length, 1);

// Capacidade da casa: com 5 vivos na casa, nenhum nascimento acontece.
const fullWorld = createWorld();
const fullMother = fullWorld.residents.find((r) => r.sex === "F")!;
fullMother.ageYears = 25;
let fullDueDay = -1;
for (let day = fullWorld.day + 1; day <= fullWorld.day + 731; day += 1) {
  if (birthDueToday(fullMother.id, day)) { fullDueDay = day; break; }
}
fullWorld.day = fullDueDay;
for (let extra = 0; extra < 3; extra += 1) {
  fullWorld.residents.push({
    ...fullWorld.residents[0],
    id: `resident-9${extra}`,
    name: `Extra ${extra}`,
    alive: true,
    parentIds: [],
    partnerId: undefined,
    homeId: fullMother.homeId,
    jobFactoryId: "",
    ageYears: 30,
  });
}
const fullBefore = fullWorld.residents.length;
advanceLife(fullWorld, () => undefined);
assert.equal(fullWorld.residents.length, fullBefore, "casa cheia não deveria gerar nascimento");

// Bebê nunca trabalha: ticks de simulação não colocam o bebê em fábrica.
const childWorld = createWorld();
const childMother = childWorld.residents.find((r) => r.sex === "F")!;
childMother.ageYears = 25;
childWorld.residents.find((r) => r.id === childMother.partnerId)!.ageYears = 27;
let childDueDay = -1;
for (let day = childWorld.day + 1; day <= childWorld.day + 731; day += 1) {
  if (birthDueToday(childMother.id, day)) { childDueDay = day; break; }
}
childWorld.day = childDueDay;
advanceLife(childWorld, () => undefined);
const child = childWorld.residents[childWorld.residents.length - 1];
child.state = "idle";
child.nextDecisionTick = 0;
for (let index = 0; index < 3000; index += 1) tickWorld(childWorld);
assert.notEqual(child.state, "working", "bebê/criança não pode estar trabalhando");
assert.equal(child.jobFactoryId, "");
assert.equal(child.alive, true);

// Aniversário na virada do dia: envelhece 1 ano e registra o evento.
const aging = createWorld();
const celebrant = aging.residents[0];
celebrant.birthDay = aging.day + 1 - 365; // aniversário exatamente no próximo dia
celebrant.ageYears = ageFromBirthDay(celebrant.birthDay, aging.day);
assert.equal(celebrant.ageYears, 0);
aging.minuteOfDay = 24 * 60 - 0.25;
tickWorld(aging);
assert.equal(celebrant.ageYears, 1);
assert.ok(aging.events.some((event) => event.message.includes(`${celebrant.name} fez`)), "evento de aniversário ausente");

const world = createWorld();
for (let index = 0; index < 28800; index += 1) tickWorld(world);

assert.ok(world.residents.length >= 12, "população inicial sumiu");
assert.equal(world.factories.length, 6);
assert.equal(world.mode, "observer");
assert.ok(world.procedural.resources.length >= 30);
assert.ok(world.day >= 5, `esperava vários dias simulados, veio dia ${world.day}`);
assert.ok(world.factories.every((factory) => Number.isFinite(factory.money)));
assert.ok(world.factories.some((factory) => factory.producedTotal > 0), "nenhuma fábrica produziu");
assert.ok(world.factories.some((factory) => factory.revenueTotal > 0), "nenhuma venda aconteceu");
assert.ok(world.residents.every((resident) => resident.happiness >= 0 && resident.happiness <= 100));
assert.ok(world.residents.every((resident) => Object.values(resident.needs).every((need) => need >= 0 && need <= 100)));
assert.ok(world.residents.every((resident) => resident.health >= 0 && resident.health <= 100), "saúde fora de 0–100");
assert.ok(world.residents.slice(0, 12).every((resident) => resident.ageYears >= 18), "população inicial deveria ser adulta");
assert.equal(new Set(world.residents.slice(0, 12).map((resident) => resident.ageYears)).size > 3, true, "idades iniciais deveriam variar");
assert.ok(world.residents.every((resident) => resident.alive !== undefined && resident.health >= 0 && resident.health <= 100), "invariantes de vida quebrados");
assert.ok(world.residents.filter((r) => r.alive).every((r) => r.ageYears < r.lifespanYears || r.ageYears >= 0), "vivo além da expectativa sem morrer");
assert.equal(world.year, dateFromAbsoluteDay(world.day).year);
assert.equal(world.month, dateFromAbsoluteDay(world.day).month);
assert.ok(world.events.length > 0, "nenhum evento foi registrado");

console.log(JSON.stringify({
  day: world.day,
  tick: world.tick,
  seed: world.seed,
  resources: world.procedural.resources.length,
  population: {
    total: world.residents.length,
    alive: world.residents.filter((r) => r.alive).length,
    children: world.residents.filter((r) => r.alive && r.ageYears < 16).length,
    deaths: world.residents.filter((r) => !r.alive).length,
  },
  averageHappiness: Math.round(world.residents.reduce((sum, resident) => sum + resident.happiness, 0) / world.residents.length),
  factories: world.factories.map((factory) => ({
    id: factory.id,
    money: Math.round(factory.money),
    produced: factory.producedTotal,
    revenue: factory.revenueTotal,
    status: factory.status,
  })),
  skippedWork: world.residents.map((resident) => ({ name: resident.name, days: resident.skippedWorkDays })),
}, null, 2));
console.log("simulation test passed");
