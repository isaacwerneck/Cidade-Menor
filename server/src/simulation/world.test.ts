import assert from "node:assert/strict";
import { createWorld, tickWorld } from "./world";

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
