// Festa com bônus nos dias 15–16 + lampiões reagindo ao clima (v0.61.0,
// Fase 7, RF-27/RF-31): nos dias de festa os nascimentos do povoado ganham
// ×1,5 extra sobre o multiplicador dos serviços e o barco traz migrantes
// também na rolagem própria da festa; à noite, os lampiões e postes
// acendem mais fracos com chuva ou neblina (fator do clima).
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCity, advanceSecondCityGrowth, createWorld } from "./world";
import {
  migrationInBoostDueToday, migrationInDueToday, migrationInFestivalBoostDueToday,
  secondCityBirthDueToday, SECOND_CITY_BIRTH_ROLL_DAYS,
  SETTLEMENT_FESTIVAL_BIRTH_BONUS,
  settlementBirthMultiplierFor, settlementFestivalActiveToday, settlementFestivalBirthBonusFor,
} from "../../../shared/secondCity";
import { lampGlowFactorFor, type DayWeather } from "../../../shared/weather";

// Bônus de nascimentos nos dias de festa: ×1,5 só nos dias 15 e 16.
assert.equal(SETTLEMENT_FESTIVAL_BIRTH_BONUS, 1.5, "o bônus da festa é ×1,5");
assert.equal(settlementFestivalBirthBonusFor(15, ["festa"]), 1.5, "dia 15 com festa dá ×1,5");
assert.equal(settlementFestivalBirthBonusFor(16, ["festa"]), 1.5, "dia 16 com festa dá ×1,5");
assert.equal(settlementFestivalBirthBonusFor(14, ["festa"]), 1, "dia 14 não é festa — sem bônus");
assert.equal(settlementFestivalBirthBonusFor(17, ["festa"]), 1, "dia 17 já acabou a festa");
assert.equal(settlementFestivalBirthBonusFor(46, ["festa"]), 1.5, "dia 46 é 15 de fevereiro — festa");
assert.equal(settlementFestivalBirthBonusFor(15, []), 1, "sem o serviço, não há bônus");
assert.equal(settlementFestivalBirthBonusFor(15, undefined), 1);
// Contagem de nascimentos por ciclo: com os três serviços (×4,5) e o bônus
// da festa (×1,5), os dias de festa passam a 67 acertos por ciclo — mais
// que os 45 sem o bônus, e só nos dias de festa o multiplicador chega a ×6,75.
function countBirthHits(population: number, multiplier: number): number {
  let hits = 0;
  for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
    if (secondCityBirthDueToday(20261211, day, population, multiplier)) hits += 1;
  }
  return hits;
}
assert.equal(countBirthHits(10, settlementBirthMultiplierFor(["festa", "saude", "merenda"], 500)), 45,
  "sem bônus, os três serviços dão 45 acertos por ciclo para população 10");
const festivalHits = countBirthHits(10, settlementBirthMultiplierFor(["festa", "saude", "merenda"], 500)
  * SETTLEMENT_FESTIVAL_BIRTH_BONUS);
assert.ok(festivalHits > 45, `com o bônus da festa, mais de 45 acertos por ciclo (deu ${festivalHits})`);
assert.ok(festivalHits <= 67, `o teto do multiplicador ×6,75 é 67 acertos (deu ${festivalHits})`);

// Rolagem própria da festa para migrantes: só nos dias 15 e 16, 1 acerto
// a cada 3 dias de festa, e nunca sem o serviço.
function countFestivalMigrationHits(seed: number, services: readonly string[] | undefined): number {
  let hits = 0;
  for (let day = 1; day <= 1825; day += 1) {
    if (migrationInFestivalBoostDueToday(seed, day, services)) hits += 1;
  }
  return hits;
}
const festivalMigrationHits = countFestivalMigrationHits(20261211, ["festa"]);
assert.ok(festivalMigrationHits > 0, "a rolagem da festa acerta em alguns dias de festa");
assert.ok(festivalMigrationHits < 120, "nem todo dia de festa traz migrante");
assert.equal(countFestivalMigrationHits(20261211, []), 0, "sem o serviço, a festa não traz ninguém");
assert.equal(countFestivalMigrationHits(20261211, undefined), 0);
for (let day = 1; day <= 1825; day += 1) {
  if (migrationInFestivalBoostDueToday(20261211, day, ["festa"])) {
    assert.equal(settlementFestivalActiveToday(day, ["festa"]), true,
      `o reforço da festa só cai em dia de festa (dia ${day})`);
  }
}
// Integração: crescimento com o bônus — um dia de festa em que só o
// multiplicador ×6,75 faz nascer (e ×4,5 não faz).
function growthWorld(day: number, services: string[], schoolDay?: number) {
  const world = createWorld();
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 10, founders: ["Alice", "Bob"], houses: 6,
    migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
    tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
    specializationTransitionCostTotal: 0, services: services as never, servicesSpentTotal: 0,
    ...(schoolDay !== undefined ? { schoolDay } : {}),
  };
  world.day = day;
  return world;
}
let festivalBirthDay = -1;
for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
  if (settlementFestivalActiveToday(day, ["festa"])
    && secondCityBirthDueToday(20261211, day, 10, 6.75)
    && !secondCityBirthDueToday(20261211, day, 10, 4.5)) {
    festivalBirthDay = day;
    break;
  }
}
assert.ok(festivalBirthDay > 0, "existe um dia de festa em que só o bônus faz nascer");
{
  const world = growthWorld(festivalBirthDay, ["festa", "saude", "merenda"], 500);
  const logs: string[] = [];
  advanceSecondCityGrowth(world, (message) => logs.push(message));
  assert.equal(world.secondCity?.population, 11, "nasceu um morador no dia de festa com o bônus");
  assert.equal(world.secondCity?.births, 1);
  assert.ok(logs.some((line) => line.includes("Nasceu mais um morador")),
    "o nascimento do dia de festa entra na linha do tempo");
}
// Integração: chegada de migrante no reforço da festa — um dia de festa
// em que só a rolagem da festa traz gente (normal e reforço não caem).
let festivalMigrationDay = -1;
for (let day = 1; day <= 1825; day += 1) {
  if (migrationInFestivalBoostDueToday(20261211, day, ["festa"])
    && !migrationInDueToday(20261211, day)
    && !migrationInBoostDueToday(20261211, day)) {
    festivalMigrationDay = day;
    break;
  }
}
assert.ok(festivalMigrationDay > 0, "existe um dia de festa em que só o reforço da festa traz migrante");
{
  const world = growthWorld(festivalMigrationDay, ["festa"]);
  const before = world.secondCity?.migrantsIn ?? -1;
  const logs: string[] = [];
  advanceSecondCity(world, (message) => logs.push(message));
  assert.equal(world.secondCity?.migrantsIn, before + 1,
    "chegou um migrante de barco no dia do reforço da festa");
  assert.ok(logs.some((line) => line.includes("Chegou de barco")),
    "a chegada do dia de festa entra na linha do tempo");
}

// Lampiões reagindo ao clima (v0.61.0, RF-31): limpo brilha cheio,
// nublado quase cheio, chuva e neblina apagam parte da luz.
const weather = (kind: DayWeather["kind"], intensity: number): DayWeather =>
  ({ kind, intensity, label: kind });
assert.equal(lampGlowFactorFor(weather("clear", 0)), 1, "dia limpo: lampião cheio");
assert.equal(lampGlowFactorFor(weather("cloudy", 0)), 0.95, "nublado sem intensidade: 0,95");
assert.equal(lampGlowFactorFor(weather("cloudy", 1)), 0.85, "nublado forte: 0,85");
assert.equal(lampGlowFactorFor(weather("rain", 0.4)), 0.65, "chuva moderada: 0,65");
assert.equal(lampGlowFactorFor(weather("rain", 1)), 0.5, "chuva forte: 0,5");
assert.equal(lampGlowFactorFor(weather("fog", 0.4)), 0.48, "neblina moderada: 0,48");
assert.equal(lampGlowFactorFor(weather("fog", 1)), 0.3, "neblina forte: 0,3");
assert.ok(lampGlowFactorFor(weather("rain", 1)) < lampGlowFactorFor(weather("rain", 0.4)),
  "chuva mais forte apaga mais o lampião");
assert.ok(lampGlowFactorFor(weather("fog", 1)) < lampGlowFactorFor(weather("fog", 0.4)),
  "neblina mais forte apaga mais o lampião");
assert.equal(lampGlowFactorFor({ kind: "invalido", intensity: 0.5, label: "?" } as never), 1,
  "clima inválido brilha cheio");

console.log(JSON.stringify({
  festivalBirthDay, festivalMigrationDay, festivalMigrationHits, festivalHits,
}));
console.log("settlement festival bonus test passed");
