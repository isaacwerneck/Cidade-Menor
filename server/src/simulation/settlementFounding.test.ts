// Fundação da segunda cidade com pressão sustentada (v0.65.0, Fase 7, RF-27):
// o gatilho antigo ("nenhuma vaga") nunca disparava no mundo padrão porque
// a construção abria lote no mesmo dia em que as casas enchiam. Agora a
// fundação acontece com 85% das vagas ocupadas por 30 dias seguidos —
// antes do esgotamento total, mas sem criar povoado do nada: continua
// exigindo 1 ano de cidade, 18 moradores vivos, fundadores elegíveis
// (18–40 anos, que atravessam de barco) e a pressão contada dia a dia.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCity, createWorld, migrateWorld } from "./world";
import {
  SECOND_CITY_FOUNDERS_MIN, SECOND_CITY_MIN_DAY, SECOND_CITY_MIN_POPULATION,
  SECOND_CITY_OCCUPANCY_THRESHOLD, SECOND_CITY_PRESSURE_DAYS,
} from "../../../shared/secondCity";

// Mundo sob pressão de fundação: 3 casas construídas (15 vagas) e 18
// moradores vivos de 25 anos — ocupação 120%, acima do limiar de 85%.
function makePressuredWorld(day: number) {
  const world = createWorld();
  world.day = day;
  world.houses = world.houses.slice(0, 3);
  const houseIds = world.houses.map((house) => house.id);
  for (const resident of world.residents) {
    resident.ageYears = 25;
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
  }
  for (let i = 0; i < 6; i += 1) {
    const clone = JSON.parse(JSON.stringify(world.residents[i])) as typeof world.residents[number];
    clone.id = `resident-${300 + i}`;
    clone.name = `Pressao${i}`;
    clone.ageYears = 25;
    clone.partnerId = undefined;
    clone.relationshipDay = undefined;
    world.residents.push(clone);
  }
  world.residents.forEach((resident, index) => {
    resident.homeId = houseIds[index % houseIds.length];
  });
  return world;
}

// Pressão sustentada: 29 dias de aperto não fundam; no 30º dia funda.
const pressureWorld = makePressuredWorld(SECOND_CITY_MIN_DAY);
assert.equal(pressureWorld.secondCityPressureDays, 0, "mundo novo começa sem pressão");
const pressureLog: string[] = [];
for (let day = 0; day < SECOND_CITY_PRESSURE_DAYS - 1; day += 1) {
  advanceSecondCity(pressureWorld, (message) => pressureLog.push(message));
  pressureWorld.day += 1;
  assert.equal(pressureWorld.secondCity, undefined, `dia ${day + 1} de aperto não funda`);
}
assert.equal(pressureWorld.secondCityPressureDays, SECOND_CITY_PRESSURE_DAYS - 1, "29 dias de aperto contados");
advanceSecondCity(pressureWorld, (message) => pressureLog.push(message));
assert.ok(pressureWorld.secondCity, "no 30º dia de aperto a segunda cidade funda");
assert.equal(pressureWorld.secondCity!.foundedDay, SECOND_CITY_MIN_DAY + SECOND_CITY_PRESSURE_DAYS - 1);
assert.ok(pressureLog.some((message) => message.includes("Fundada a segunda cidade")));
assert.equal(pressureWorld.secondCity!.population, pressureWorld.secondCity!.founders.length);
assert.ok(pressureWorld.secondCity!.population >= SECOND_CITY_FOUNDERS_MIN);

// Alívio zera a pressão: 15 dias de aperto, depois casas novas prontas
// derrubam a ocupação — o contador volta a zero e nada funda.
const reliefWorld = makePressuredWorld(SECOND_CITY_MIN_DAY);
reliefWorld.secondCityPressureDays = 15;
reliefWorld.houses = createWorld().houses;
advanceSecondCity(reliefWorld, () => {});
assert.equal(reliefWorld.secondCityPressureDays, 0, "alívio zera a pressão");
assert.equal(reliefWorld.secondCity, undefined, "alívio não funda");

// Sem fundadores não funda do nada: 30 dias de aperto com 18 moradores
// todos fora da janela de idade — a pressão conta, mas ninguém pode
// atravessar de barco para fundar o povoado.
const noFoundersWorld = makePressuredWorld(SECOND_CITY_MIN_DAY);
for (const resident of noFoundersWorld.residents) resident.ageYears = 50;
noFoundersWorld.secondCityPressureDays = SECOND_CITY_PRESSURE_DAYS - 1;
advanceSecondCity(noFoundersWorld, () => {});
assert.equal(noFoundersWorld.secondCity, undefined, "sem fundadores elegíveis não funda");
assert.equal(noFoundersWorld.secondCityPressureDays, SECOND_CITY_PRESSURE_DAYS, "a pressão contou mesmo sem fundadores");

// Ocupação abaixo do limiar não conta pressão nem funda.
const lowOccupancyWorld = makePressuredWorld(SECOND_CITY_MIN_DAY);
lowOccupancyWorld.houses = createWorld().houses;
assert.equal(lowOccupancyWorld.residents.filter((resident) => resident.alive).length,
  SECOND_CITY_MIN_POPULATION, "18 moradores com 6 casas");
advanceSecondCity(lowOccupancyWorld, () => {});
assert.equal(lowOccupancyWorld.secondCityPressureDays, 0, "60% de ocupação não conta pressão");
assert.equal(lowOccupancyWorld.secondCity, undefined, "60% de ocupação não funda");

// Migração v43 → v44: save antigo ganha o contador de pressão zerado;
// contador guardado é preservado e valor inválido é descartado.
const legacyV43 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV43.version = 43;
delete legacyV43.secondCityPressureDays;
const migratedV44 = migrateWorld(legacyV43);
assert.ok(migratedV44, "save v43 migra para v44");
assert.equal(migratedV44.version, 44);
assert.equal(migratedV44.secondCityPressureDays, 0, "save antigo começa sem pressão acumulada");
const withPressure = JSON.parse(JSON.stringify(migratedV44)) as Record<string, unknown>;
withPressure.secondCityPressureDays = 12;
assert.equal(migrateWorld(withPressure)?.secondCityPressureDays, 12, "contador guardado é preservado");
const badPressure = JSON.parse(JSON.stringify(migratedV44)) as Record<string, unknown>;
badPressure.secondCityPressureDays = -5;
assert.equal(migrateWorld(badPressure)?.secondCityPressureDays, 0, "contador inválido é descartado");

assert.equal(SECOND_CITY_OCCUPANCY_THRESHOLD, 0.85, "limiar de ocupação é 85%");

console.log("settlement founding test passed");
