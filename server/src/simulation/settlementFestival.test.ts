// Festa do povoado e merenda na escolinha (v0.59.0, Fase 7, RF-27): a
// merenda agora tem efeito na escolinha — com a escolinha aberta, os
// nascimentos do povoado ganham +50% — e a festa tem data e duração
// visíveis: todo mês, dias 15 e 16, com evento no dia 15, bandeirolas no
// mercado e contagem para a próxima festa no HUD.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCityGrowth, createWorld } from "./world";
import {
  secondCityBirthDueToday, SECOND_CITY_BIRTH_ROLL_DAYS,
  SETTLEMENT_FESTIVAL_DAY_OF_MONTH, SETTLEMENT_FESTIVAL_DURATION_DAYS,
  settlementBirthMultiplierFor, settlementFestivalActiveToday,
  settlementFestivalDueToday, settlementFestivalStatusFor,
  settlementSchoolQualityFor,
} from "../../../shared/secondCity";

// Qualidade da escolinha: sem escola, escola simples, escola com merenda.
assert.equal(settlementSchoolQualityFor(undefined, undefined), "sem escola", "sem escolinha, sem qualidade");
assert.equal(settlementSchoolQualityFor([], undefined), "sem escola");
assert.equal(settlementSchoolQualityFor(["merenda"], undefined), "sem escola",
  "merenda sem escolinha não conta");
assert.equal(settlementSchoolQualityFor([], 500), "escola", "escolinha sem merenda é escola simples");
assert.equal(settlementSchoolQualityFor(["festa"], 500), "escola", "festa não vira merenda");
assert.equal(settlementSchoolQualityFor(["merenda"], 500), "escola com merenda",
  "merenda com escolinha aberta é escola com merenda");
assert.equal(settlementSchoolQualityFor(["espacial", "merenda"], 500), "escola com merenda",
  "id inválido não atrapalha a merenda");
// Multiplicador de nascimentos com a merenda (v0.59.0): ×1,5 só com escola.
assert.equal(settlementBirthMultiplierFor(["merenda"]), 1, "merenda sem escolinha não mexe nos nascimentos");
assert.equal(settlementBirthMultiplierFor(["merenda"], 500), 1.5, "merenda com escolinha dá +50%");
assert.equal(settlementBirthMultiplierFor(["festa", "saude", "merenda"], 500), 4.5,
  "festa ×2 · saúde ×1,5 · merenda com escola ×1,5 = ×4,5");
assert.equal(settlementBirthMultiplierFor(["festa", "saude"]), 3, "sem escolinha, festa + saúde continuam ×3");
assert.equal(settlementBirthMultiplierFor(["festa", "saude", "merenda"]), 3,
  "merenda sem o dia da escola não entra no multiplicador");
// Contagem de nascimentos por ciclo: merenda com escola dá 15 acertos para
// população 10 (como a saúde); os três serviços juntos dão 45.
function countBirthHits(population: number, multiplier: number): number {
  let hits = 0;
  for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
    if (secondCityBirthDueToday(20261211, day, population, multiplier)) hits += 1;
  }
  return hits;
}
assert.equal(countBirthHits(10, settlementBirthMultiplierFor(["merenda"], 500)), 15,
  "merenda com escolinha: 15 acertos por ciclo para população 10");
assert.equal(countBirthHits(10, settlementBirthMultiplierFor(["festa", "saude", "merenda"], 500)), 45,
  "os três serviços com escolinha: 45 acertos por ciclo para população 10");
// Festa: dias 15 e 16 de cada mês, com o dia 15 abrindo a festa.
assert.equal(SETTLEMENT_FESTIVAL_DAY_OF_MONTH, 15, "a festa abre no dia 15 do mês");
assert.equal(SETTLEMENT_FESTIVAL_DURATION_DAYS, 2, "a festa dura 2 dias (15 e 16)");
assert.equal(settlementFestivalActiveToday(15, ["festa"]), true, "dia 15 é festa");
assert.equal(settlementFestivalActiveToday(16, ["festa"]), true, "dia 16 é festa");
assert.equal(settlementFestivalActiveToday(14, ["festa"]), false, "dia 14 ainda não é festa");
assert.equal(settlementFestivalActiveToday(17, ["festa"]), false, "dia 17 já acabou a festa");
assert.equal(settlementFestivalActiveToday(46, ["festa"]), true, "dia 46 é 15 de fevereiro — festa");
assert.equal(settlementFestivalActiveToday(47, ["festa"]), true, "dia 47 é 16 de fevereiro — festa");
assert.equal(settlementFestivalActiveToday(48, ["festa"]), false, "dia 48 é 17 de fevereiro — sem festa");
assert.equal(settlementFestivalActiveToday(349, ["festa"]), true, "dia 349 é 15 de dezembro — festa");
assert.equal(settlementFestivalActiveToday(15, []), false, "sem o serviço, não há festa");
assert.equal(settlementFestivalActiveToday(15, undefined), false);
assert.equal(settlementFestivalDueToday(15, ["festa"]), true, "dia 15 abre a festa (evento)");
assert.equal(settlementFestivalDueToday(16, ["festa"]), false, "dia 16 encerra sem novo evento");
assert.equal(settlementFestivalDueToday(15, ["saude"]), false, "sem festa ativa, nada abre");
// Status da festa para o HUD: ativa, próxima e contagem.
let status = settlementFestivalStatusFor(14, ["festa"]);
assert.equal(status.active, false);
assert.equal(status.nextStartDay, 15, "dia 14: a próxima festa começa no dia 15");
assert.equal(status.nextEndDay, 16, "a festa termina no dia 16");
assert.equal(status.daysUntilNext, 1, "dia 14: falta 1 dia para a festa");
status = settlementFestivalStatusFor(15, ["festa"]);
assert.equal(status.active, true, "dia 15: festa acontecendo");
assert.equal(status.nextStartDay, 15);
assert.equal(status.nextEndDay, 16);
assert.equal(status.daysUntilNext, 0, "na festa, faltam 0 dias");
status = settlementFestivalStatusFor(16, ["festa"]);
assert.equal(status.active, true, "dia 16: festa ainda acontecendo");
assert.equal(status.daysUntilNext, 0);
status = settlementFestivalStatusFor(17, ["festa"]);
assert.equal(status.active, false);
assert.equal(status.nextStartDay, 46, "dia 17: a próxima festa é 15 de fevereiro (dia 46)");
assert.equal(status.daysUntilNext, 29, "dia 17: faltam 29 dias para a próxima festa");
status = settlementFestivalStatusFor(351, ["festa"]);
assert.equal(status.nextStartDay, 380, "dia 351: a próxima festa é 15 de janeiro do ano 2 (dia 380)");
assert.equal(status.daysUntilNext, 29);
status = settlementFestivalStatusFor(0, ["festa"]);
assert.equal(status.nextStartDay, 15, "dia inválido conta como dia 1");
assert.equal(status.daysUntilNext, 14);
status = settlementFestivalStatusFor(14, []);
assert.equal(status.active, false, "sem o serviço, a festa não está ativa");
assert.equal(status.nextStartDay, 15, "mas a data da próxima continua no calendário");
// Integração: crescimento com merenda + escolinha usa o multiplicador ×1,5
// (o dia da rolagem é o mesmo da contagem pura com ×1,5), e a festa gera
// evento só no dia 15.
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
// Um dia em que só o multiplicador ×1,5 faz nascer (e ×1 não faz).
let lunchBirthDay = -1;
for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
  if (secondCityBirthDueToday(20261211, day, 10, 1.5)
    && !secondCityBirthDueToday(20261211, day, 10, 1)) {
    lunchBirthDay = day;
    break;
  }
}
assert.ok(lunchBirthDay > 0, "há um dia em que só a merenda com escola faz nascer");
const lunchWorld = growthWorld(lunchBirthDay, ["merenda"], 500);
const lunchLog: string[] = [];
advanceSecondCityGrowth(lunchWorld, (message) => lunchLog.push(message));
assert.equal(lunchWorld.secondCity!.population, 11, "merenda com escolinha: nasceu no dia da rolagem");
assert.equal(lunchWorld.secondCity!.births, 1);
const noLunchWorld = growthWorld(lunchBirthDay, ["merenda"]);
advanceSecondCityGrowth(noLunchWorld, () => {});
assert.equal(noLunchWorld.secondCity!.population, 10, "merenda sem escolinha: não nasce nesse dia");
// Festa: evento no dia 15, silêncio no dia 14 e no dia 16.
const partyWorld = growthWorld(15, ["festa"]);
const partyLog: string[] = [];
advanceSecondCityGrowth(partyWorld, (message) => partyLog.push(message));
assert.ok(partyLog.some((message) => message.includes("Festa do povoado em Porto das Gaivotas")),
  "dia 15: evento da festa na linha do tempo");
const beforeWorld = growthWorld(14, ["festa"]);
const beforeLog: string[] = [];
advanceSecondCityGrowth(beforeWorld, (message) => beforeLog.push(message));
assert.ok(!beforeLog.some((message) => message.includes("Festa do povoado")),
  "dia 14: nenhum evento de festa");
const afterWorld = growthWorld(16, ["festa"]);
const afterLog: string[] = [];
advanceSecondCityGrowth(afterWorld, (message) => afterLog.push(message));
assert.ok(!afterLog.some((message) => message.includes("Festa do povoado")),
  "dia 16: a festa encerra sem novo evento");
const noPartyWorld = growthWorld(15, []);
const noPartyLog: string[] = [];
advanceSecondCityGrowth(noPartyWorld, (message) => noPartyLog.push(message));
assert.ok(!noPartyLog.some((message) => message.includes("Festa do povoado")),
  "dia 15 sem o serviço: nenhuma festa");

console.log(JSON.stringify({
  schoolQuality: settlementSchoolQualityFor(["merenda"], 500),
  multiplierWithLunch: settlementBirthMultiplierFor(["festa", "saude", "merenda"], 500),
  lunchBirthDay,
  festivalDay: SETTLEMENT_FESTIVAL_DAY_OF_MONTH,
}));
console.log("settlement festival test passed");
