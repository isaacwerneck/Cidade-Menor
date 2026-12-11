import assert from "node:assert/strict";
import { createWorld, migrateWorld, tickWorld } from "./world";
import { dateFromAbsoluteDay, seasonForMonth } from "../../../shared/calendar";
import { ageFromBirthDay, canWork, isBirthday, lifespanForId, stageForAge } from "../../../shared/life";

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
assert.equal(migrated.version, 4);
assert.equal(migrated.seed, legacy.seed);
assert.equal(migrated.residents.length, legacy.residents.length);
assert.equal(migrated.factories.length, legacy.factories.length);
assert.ok(migrated.residents.every((r) => Number.isFinite(r.birthDay) && r.health >= 0 && r.health <= 100 && r.lifespanYears >= 68));
assert.equal(migrateWorld({ foo: 1 }), null);
assert.equal(migrateWorld(null), null);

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

assert.equal(world.residents.length, 12);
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
assert.ok(world.residents.every((resident) => resident.ageYears >= 18), "população inicial deveria ser adulta");
assert.equal(new Set(world.residents.map((resident) => resident.ageYears)).size > 3, true, "idades iniciais deveriam variar");
assert.equal(world.year, dateFromAbsoluteDay(world.day).year);
assert.equal(world.month, dateFromAbsoluteDay(world.day).month);
assert.ok(world.events.length > 0, "nenhum evento foi registrado");

console.log(JSON.stringify({
  day: world.day,
  tick: world.tick,
  seed: world.seed,
  resources: world.procedural.resources.length,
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
