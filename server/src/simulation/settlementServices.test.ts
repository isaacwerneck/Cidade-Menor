// Serviços do povoado (v0.57.0, Fase 7, RF-27): assinatura mensal paga
// pela tesouraria no dia 1º, na ordem de prioridade do catálogo — saúde,
// festa, merenda, estrada e iluminação. Os serviços têm efeito de verdade:
// festa dobra os nascimentos e atrai migrantes, saúde aumenta os
// nascimentos em 50%, merenda atrai migrantes (exige a escolinha),
// estrada tira o atraso de chuva do barco e iluminação acende os
// lampiões do povoado à noite no cliente.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import {
  advanceSecondCity, advanceSecondCityGrowth, advanceSecondCityServices, advanceTrade,
  createWorld, migrateWorld,
} from "./world";
import {
  hasSettlementService, migrationInBoostDueToday, migrationInDueToday,
  monthlyServicesCostFor, secondCityBirthDueToday,
  SECOND_CITY_BIRTH_ROLL_DAYS, SECOND_CITY_FOUNDERS_MAX, SECOND_CITY_FOUNDERS_MIN,
  SECOND_CITY_MIN_DAY, SECOND_CITY_MIN_POPULATION, SECOND_CITY_PRESSURE_DAYS,
  SETTLEMENT_HOUSE_SPOTS, SETTLEMENT_LAMP_SPOTS, SETTLEMENT_MARKET_SPOT,
  SETTLEMENT_PRODUCTION_SPOT, SETTLEMENT_SCHOOL_SPOT, SETTLEMENT_SERVICES,
  SETTLEMENT_TOWNHALL_SPOT, SETTLEMENT_WORK_SPOTS,
  settlementArrivalBoostFor, settlementBirthMultiplierFor,
  settlementServiceFor, settlementServiceLabelFor, settlementServiceMonthlyCostFor,
  settlementServicesSummaryFor,
} from "../../../shared/secondCity";
import { tradeDepartureDueToday, tripDaysFor } from "../../../shared/trade";
import { weatherForDay } from "../../../shared/weather";

// Catálogo: 5 serviços, ordem de prioridade e custos base.
assert.equal(SETTLEMENT_SERVICES.length, 5, "catálogo com 5 serviços");
assert.deepEqual(SETTLEMENT_SERVICES.map((service) => service.id),
  ["saude", "festa", "merenda", "estrada", "iluminacao"], "saúde primeiro, iluminação por último");
assert.equal(settlementServiceFor("saude")?.monthlyCost, 200, "posto de saúde custa R$ 200/mês");
assert.equal(settlementServiceFor("festa")?.monthlyCost, 120, "festa custa R$ 120/mês");
assert.equal(settlementServiceFor("merenda")?.monthlyCost, 100, "merenda custa R$ 100/mês");
assert.equal(settlementServiceFor("estrada")?.monthlyCost, 80, "estrada custa R$ 80/mês");
assert.equal(settlementServiceFor("iluminacao")?.monthlyCost, 60, "iluminação custa R$ 60/mês");
assert.equal(settlementServiceFor("saude")?.perResident, 10, "saúde cobra R$ 10 por morador");
assert.equal(settlementServiceFor("festa")?.perResident, 5, "festa cobra R$ 5 por morador");
assert.equal(settlementServiceFor("merenda")?.perResident, 5, "merenda cobra R$ 5 por morador");
assert.equal(settlementServiceFor("estrada")?.perHouse, 10, "estrada cobra R$ 10 por casa");
assert.equal(settlementServiceFor("iluminacao")?.perHouse, 5, "iluminação cobra R$ 5 por casa");
// Custo escalonado (v0.58.0): base + por morador/casa, no tamanho do fixture.
assert.equal(settlementServiceMonthlyCostFor("saude", 10, 3), 300, "saúde: 200 + 10×10 moradores");
assert.equal(settlementServiceMonthlyCostFor("festa", 10, 3), 170, "festa: 120 + 5×10 moradores");
assert.equal(settlementServiceMonthlyCostFor("merenda", 10, 3), 150, "merenda: 100 + 5×10 moradores");
assert.equal(settlementServiceMonthlyCostFor("estrada", 10, 3), 110, "estrada: 80 + 10×3 casas");
assert.equal(settlementServiceMonthlyCostFor("iluminacao", 10, 3), 75, "iluminação: 60 + 5×3 casas");
assert.equal(settlementServiceMonthlyCostFor("saude", 3, 1), 230, "recém-fundado: saúde 200 + 30");
assert.equal(settlementServiceMonthlyCostFor("saude", 48, 12), 680, "povoado no teto: saúde 200 + 480");
assert.equal(settlementServiceMonthlyCostFor("saude"), 200, "sem tamanho, vale a base");
assert.equal(settlementServiceMonthlyCostFor("espacial", 10, 3), 0, "id inválido custa 0");
assert.equal(settlementServiceMonthlyCostFor("saude", -5, -2), 200, "população/casas negativas contam como 0");
assert.equal(settlementServiceMonthlyCostFor("estrada", 10, 3.9), 110, "casas fracionadas arredondam para baixo");
assert.equal(settlementServiceMonthlyCostFor("saude", Number.NaN, Number.NaN), 200, "NaN conta como 0");
assert.equal(settlementServiceFor("espacial"), undefined, "id fora do catálogo não existe");
assert.equal(settlementServiceFor("merenda")?.requiresSchool, true, "merenda exige a escolinha");
assert.equal(settlementServiceFor("festa")?.requiresSchool, undefined, "festa não exige escolinha");
assert.equal(settlementServiceLabelFor("saude"), "posto de saúde");
assert.equal(settlementServiceLabelFor("espacial"), "serviço");
assert.equal(settlementServiceFor("saude")?.article, "o", "o posto de saúde leva artigo masculino");
assert.equal(settlementServiceFor("festa")?.article, "a", "a festa leva artigo feminino");
// Regras puras: multiplicador de nascimentos, reforço de chegada, custo e resumo.
assert.equal(settlementBirthMultiplierFor(undefined), 1, "sem serviços, nascimentos normais");
assert.equal(settlementBirthMultiplierFor([]), 1);
assert.equal(settlementBirthMultiplierFor(["festa"]), 2, "festa dobra os nascimentos");
assert.equal(settlementBirthMultiplierFor(["saude"]), 1.5, "saúde dá +50% nos nascimentos");
assert.equal(settlementBirthMultiplierFor(["festa", "saude"]), 3, "festa + saúde dão ×3");
assert.equal(settlementBirthMultiplierFor(["estrada"]), 1, "estrada não mexe nos nascimentos");
assert.equal(settlementBirthMultiplierFor(["espacial", "festa"]), 2, "id inválido não conta");
assert.equal(hasSettlementService(["festa"], "festa"), true);
assert.equal(hasSettlementService(["festa"], "saude"), false);
assert.equal(hasSettlementService(undefined, "festa"), false);
assert.equal(settlementArrivalBoostFor(["festa"]), true, "festa atrai migrantes");
assert.equal(settlementArrivalBoostFor(["merenda"]), true, "merenda atrai migrantes");
assert.equal(settlementArrivalBoostFor(["saude"]), false, "saúde não atrai migrantes");
assert.equal(monthlyServicesCostFor(["saude", "festa", "iluminacao"]), 380);
assert.equal(monthlyServicesCostFor(["saude", "festa", "iluminacao"], 10, 3), 545,
  "escalonado: saúde 300 + festa 170 + iluminação 75");
assert.equal(monthlyServicesCostFor(["saude", "festa", "merenda", "estrada", "iluminacao"], 10, 3), 805,
  "os 5 serviços com 10 moradores e 3 casas custam R$ 805/mês");
assert.equal(monthlyServicesCostFor(["saude", "festa", "merenda", "estrada", "iluminacao"], 48, 12), 1700,
  "os 5 serviços no teto (48 moradores, 12 casas) custam R$ 1700/mês");
assert.equal(monthlyServicesCostFor([]), 0);
assert.equal(monthlyServicesCostFor(undefined), 0);
assert.equal(settlementServicesSummaryFor([]), "nenhum serviço");
assert.equal(settlementServicesSummaryFor(["saude", "festa"]), "posto de saúde, festa do povoado");
assert.equal(settlementServicesSummaryFor(["espacial"]), "nenhum serviço", "id inválido não vira rótulo");
// Rolagem de reforço de chegada: determinística, 1 acerto por ciclo de 1825 dias.
let boostHits = 0;
let boostDay = -1;
for (let day = 1; day <= 1825; day += 1) {
  if (migrationInBoostDueToday(20261211, day)) {
    boostHits += 1;
    boostDay = day;
  }
}
assert.equal(boostHits, 1, "reforço de chegada: exatamente 1 acerto por ciclo");
assert.ok(boostDay >= 1, "há um dia de reforço no ciclo");
let normalHits = 0;
let normalDay = -1;
for (let day = 1; day <= 1825; day += 1) {
  if (migrationInDueToday(20261211, day)) {
    normalHits += 1;
    normalDay = day;
  }
}
assert.equal(normalHits, 1, "rolagem normal: exatamente 1 acerto por ciclo");
assert.notEqual(boostDay, normalDay, "reforço cai em dia diferente da rolagem normal (seed padrão)");
assert.equal(migrationInBoostDueToday(20261211, boostDay), true, "rolagem de reforço é determinística");
// Nascimentos com multiplicador: contagem exata de acertos por ciclo.
function countBirthHits(population: number, multiplier: number): number {
  let hits = 0;
  for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
    if (secondCityBirthDueToday(20261211, day, population, multiplier)) hits += 1;
  }
  return hits;
}
assert.equal(countBirthHits(10, 1), 10, "sem serviço: 10 acertos por ciclo para população 10");
assert.equal(countBirthHits(10, 2), 20, "festa: o dobro de acertos por ciclo");
assert.equal(countBirthHits(10, 1.5), 15, "saúde: 1,5× de acertos por ciclo");
assert.equal(countBirthHits(10, 3), 30, "festa + saúde: o triplo de acertos por ciclo");
// Prazo do barco com estrada mantida: chuva não atrasa mais.
assert.equal(tripDaysFor({ kind: "rain", intensity: 0.5, label: "chuva" }, false), 2, "chuva atrasa 1 dia sem estrada");
assert.equal(tripDaysFor({ kind: "rain", intensity: 0.5, label: "chuva" }, true), 1, "com estrada, chuva não atrasa");
assert.equal(tripDaysFor({ kind: "clear", intensity: 0, label: "limpo" }, false), 1, "tempo limpo: 1 dia");
assert.equal(tripDaysFor({ kind: "clear", intensity: 0, label: "limpo" }, true), 1, "estrada não muda o tempo limpo");
// Lampiões do povoado: 4 postes na faixa entre as fileiras de casinhas,
// fora das casinhas, do mercado, da escolinha, da prefeitura, do prédio de
// produção e das obras (a estrada passa em (0, 15.5), longe dos lampiões).
assert.equal(SETTLEMENT_LAMP_SPOTS.length, 4, "4 lampiões no povoado");
for (const [lx, lz] of SETTLEMENT_LAMP_SPOTS) {
  assert.ok(!SETTLEMENT_HOUSE_SPOTS.some(([hx, hz]) => Math.hypot(hx - lx, hz - lz) < 2),
    `lampião (${lx}, ${lz}) fora das casinhas`);
  assert.ok(Math.hypot(SETTLEMENT_MARKET_SPOT[0] - lx, SETTLEMENT_MARKET_SPOT[1] - lz) >= 2,
    "lampião fora do mercado");
  assert.ok(Math.hypot(SETTLEMENT_SCHOOL_SPOT[0] - lx, SETTLEMENT_SCHOOL_SPOT[1] - lz) >= 4,
    "lampião fora da escolinha");
  assert.ok(Math.hypot(SETTLEMENT_TOWNHALL_SPOT[0] - lx, SETTLEMENT_TOWNHALL_SPOT[1] - lz) >= 4,
    "lampião fora da prefeitura");
  assert.ok(Math.hypot(SETTLEMENT_PRODUCTION_SPOT[0] - lx, SETTLEMENT_PRODUCTION_SPOT[1] - lz) >= 4,
    "lampião fora do prédio de produção");
  for (const work of Object.values(SETTLEMENT_WORK_SPOTS)) {
    assert.ok(Math.hypot(work[0] - lx, work[1] - lz) >= 2, "lampião fora das obras");
  }
}
// Migração v41→v42: a segunda cidade ganha os serviços com padrão (sem
// serviço ativo, nenhum gasto); serviços guardados são preservados e
// registro inválido é descartado sem rejeitar a cidade.
const legacyV41 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV41.version = 41;
legacyV41.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const migratedV42 = migrateWorld(legacyV41);
assert.ok(migratedV42, "save v41 migra para v42");
assert.equal(migratedV42.version, 44);
assert.deepEqual(migratedV42.secondCity?.services, [], "save antigo começa sem serviços");
assert.equal(migratedV42.secondCity?.servicesSpentTotal, 0, "save antigo começa sem gasto em serviços");
const withServices = JSON.parse(JSON.stringify(migratedV42)) as Record<string, unknown>;
(withServices.secondCity as Record<string, unknown>).services = ["festa", "iluminacao"];
(withServices.secondCity as Record<string, unknown>).servicesSpentTotal = 180;
const migratedWithServices = migrateWorld(withServices);
assert.deepEqual(migratedWithServices?.secondCity?.services, ["festa", "iluminacao"],
  "serviços guardados são preservados");
assert.equal(migratedWithServices?.secondCity?.servicesSpentTotal, 180);
const withBadServices = JSON.parse(JSON.stringify(migratedV42)) as Record<string, unknown>;
(withBadServices.secondCity as Record<string, unknown>).services = ["espacial", 3, "festa", "festa"];
(withBadServices.secondCity as Record<string, unknown>).servicesSpentTotal = -5;
const migratedWithBadServices = migrateWorld(withBadServices);
assert.deepEqual(migratedWithBadServices?.secondCity?.services, ["festa"],
  "serviços inválidos e repetidos são descartados");
assert.equal(migratedWithBadServices?.secondCity?.servicesSpentTotal, 0, "gasto inválido volta a 0");
// Fundação já nasce com os campos de serviços zerados (mesma receita do
// teste de fundação de world.test.ts: 18 vivos, dia 365, 3 casas lotadas).
const foundingWorld = createWorld();
foundingWorld.day = SECOND_CITY_MIN_DAY;
foundingWorld.houses = foundingWorld.houses.slice(0, 3);
const foundingHouseIds = foundingWorld.houses.map((house) => house.id);
for (const resident of foundingWorld.residents) {
  resident.ageYears = 25;
  resident.partnerId = undefined;
  resident.relationshipDay = undefined;
}
for (let i = 0; i < 6; i += 1) {
  const clone = JSON.parse(JSON.stringify(foundingWorld.residents[i])) as typeof foundingWorld.residents[number];
  clone.id = `resident-${100 + i}`;
  clone.name = `Clone${i}`;
  clone.ageYears = 25;
  clone.partnerId = undefined;
  clone.relationshipDay = undefined;
  foundingWorld.residents.push(clone);
}
assert.equal(foundingWorld.residents.filter((resident) => resident.alive).length, SECOND_CITY_MIN_POPULATION);
foundingWorld.residents.forEach((resident, index) => {
  resident.homeId = foundingHouseIds[index % foundingHouseIds.length];
});
foundingWorld.secondCityPressureDays = SECOND_CITY_PRESSURE_DAYS - 1;
const foundingLog: string[] = [];
advanceSecondCity(foundingWorld, (message) => foundingLog.push(message));
assert.ok(foundingWorld.secondCity, "segunda cidade fundada com demanda");
assert.deepEqual(foundingWorld.secondCity?.services, [], "fundação nasce sem serviços");
assert.equal(foundingWorld.secondCity?.servicesSpentTotal, 0, "fundação nasce sem gasto em serviços");
// Integração: pagamento mensal no dia 1º, na ordem de prioridade.
function servicesWorld(
  treasury: number,
  day: number,
  services: string[] = [],
  schoolDay?: number,
) {
  const world = createWorld();
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 10, founders: ["Alice", "Bob"], houses: 3,
    migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
    tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
    specializationTransitionCostTotal: 0, services: services as never, servicesSpentTotal: 0,
    ...(schoolDay !== undefined ? { schoolDay } : {}),
  };
  world.day = day;
  return world;
}
const offDayWorld = servicesWorld(1000, 33);
const offDayLog: string[] = [];
advanceSecondCityServices(offDayWorld, (message) => offDayLog.push(message));
assert.deepEqual(offDayWorld.secondCity!.services, [], "fora do dia 1º, nenhum serviço é contratado");
assert.equal(offDayWorld.secondCity!.treasury, 1000, "fora do dia 1º, a tesouraria não é tocada");
assert.equal(offDayLog.length, 0, "fora do dia 1º, nenhum evento");
const richWorld = servicesWorld(1000, 32, [], 500);
const richLog: string[] = [];
advanceSecondCityServices(richWorld, (message) => richLog.push(message));
assert.deepEqual(richWorld.secondCity!.services,
  ["saude", "festa", "merenda", "estrada", "iluminacao"], "com caixa, os 5 serviços são contratados");
assert.equal(richWorld.secondCity!.treasury, 195, "R$ 1000 − R$ 805 de serviços (10 moradores, 3 casas) = R$ 195");
assert.equal(richWorld.secondCity!.servicesSpentTotal, 805, "gasto do mês registrado");
assert.ok(richLog.some((message) => message.includes("contratou o posto de saúde")));
assert.ok(richLog.some((message) => message.includes("pagou R$ 805 em serviços")));
const noSchoolWorld = servicesWorld(1000, 32);
advanceSecondCityServices(noSchoolWorld, () => {});
assert.deepEqual(noSchoolWorld.secondCity!.services,
  ["saude", "festa", "estrada", "iluminacao"], "sem escolinha, a merenda não é contratada");
assert.equal(noSchoolWorld.secondCity!.treasury, 345, "R$ 1000 − R$ 655 = R$ 345");
const tightWorld = servicesWorld(180, 32);
const tightLog: string[] = [];
advanceSecondCityServices(tightWorld, (message) => tightLog.push(message));
assert.deepEqual(tightWorld.secondCity!.services, ["festa"],
  "com R$ 180, a saúde (R$ 300) não cabe e a festa (R$ 170) é contratada");
assert.equal(tightWorld.secondCity!.treasury, 10, "R$ 180 − R$ 170 = R$ 10");
assert.equal(tightWorld.secondCity!.servicesSpentTotal, 170);
assert.ok(tightLog.some((message) => message.includes("contratou a festa")));
const cancelWorld = servicesWorld(50, 32, ["saude", "festa"]);
const cancelLog: string[] = [];
advanceSecondCityServices(cancelWorld, (message) => cancelLog.push(message));
assert.deepEqual(cancelWorld.secondCity!.services, [], "sem caixa, os serviços ativos são cancelados");
assert.equal(cancelWorld.secondCity!.treasury, 50, "cancelamento não cobra nada");
assert.equal(cancelWorld.secondCity!.servicesSpentTotal, 0);
assert.ok(cancelLog.some((message) => message.includes("cancelou o posto de saúde")));
assert.ok(cancelLog.some((message) => message.includes("cancelou a festa")));
const suspendWorld = servicesWorld(1000, 32, ["merenda"]);
const suspendLog: string[] = [];
advanceSecondCityServices(suspendWorld, (message) => suspendLog.push(message));
assert.ok(!suspendWorld.secondCity!.services!.includes("merenda" as never),
  "sem escolinha, a merenda guardada é suspensa");
assert.ok(suspendLog.some((message) => message.includes("suspendeu a merenda")));
// Integração: nascimento com festa ativa — dia em que a rolagem só acerta
// com o multiplicador ×2 (não com ×1) vira nascimento no povoado.
let boostedBirthDay = -1;
for (let day = 401; day <= 401 + SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
  if (!secondCityBirthDueToday(20261211, day, 10, 1)
    && secondCityBirthDueToday(20261211, day, 10, 2)) {
    boostedBirthDay = day;
    break;
  }
}
assert.ok(boostedBirthDay > 0, "há dia em que só a festa faz nascer");
const birthWorld = servicesWorld(0, boostedBirthDay, ["festa"]);
birthWorld.secondCity!.population = 10;
const birthLog: string[] = [];
advanceSecondCityGrowth(birthWorld, (message) => birthLog.push(message));
assert.equal(birthWorld.secondCity!.population, 11, "com festa, o nascimento acontece no dia da rolagem");
assert.equal(birthWorld.secondCity!.births, 1);
const noBirthWorld = servicesWorld(0, boostedBirthDay, []);
noBirthWorld.secondCity!.population = 10;
advanceSecondCityGrowth(noBirthWorld, () => {});
assert.equal(noBirthWorld.secondCity!.population, 10, "sem festa, o mesmo dia não tem nascimento");
// Integração: chegada de migrante no dia do reforço — com festa ativa, o
// barco traz migrante também fora do dia da rolagem normal.
let boostArrivalDay = -1;
for (let day = 401; day <= 401 + 1825; day += 1) {
  if (!migrationInDueToday(20261211, day) && migrationInBoostDueToday(20261211, day)) {
    boostArrivalDay = day;
    break;
  }
}
assert.ok(boostArrivalDay > 0, "há dia de reforço de chegada no ciclo");
const arrivalWorld = createWorld();
arrivalWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
  tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
  specializationTransitionCostTotal: 0, services: ["festa"], servicesSpentTotal: 0,
};
arrivalWorld.day = boostArrivalDay;
const arrivalLog: string[] = [];
advanceSecondCity(arrivalWorld, (message) => arrivalLog.push(message));
assert.equal(arrivalWorld.secondCity!.migrantsIn, 1, "com festa, o migrante chega no dia do reforço");
assert.ok(arrivalLog.some((message) => message.includes("Chegou de barco")));
const noBoostWorld = createWorld();
noBoostWorld.secondCity = JSON.parse(JSON.stringify(arrivalWorld.secondCity)) as typeof arrivalWorld.secondCity;
noBoostWorld.secondCity!.services = [];
noBoostWorld.secondCity!.migrantsIn = 0;
noBoostWorld.day = boostArrivalDay;
advanceSecondCity(noBoostWorld, () => {});
assert.equal(noBoostWorld.secondCity!.migrantsIn, 0, "sem festa, o mesmo dia não traz migrante");
// Integração: barco com chuva na partida — sem estrada atrasa 1 dia, com
// estrada chega no dia seguinte. Acha um dia de partida com chuva na seed.
let rainyDepartureDay = -1;
for (let day = 407; day <= 407 + 700; day += 7) {
  if (weatherForDay(day, 20261211).kind === "rain") {
    rainyDepartureDay = day;
    break;
  }
}
assert.ok(rainyDepartureDay > 0, "há dia de partida com chuva na seed padrão");
function rainyTradeWorld(withRoad: boolean) {
  const world = createWorld();
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
    migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
    tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
    specializationTransitionCostTotal: 0,
    services: withRoad ? ["estrada"] : [], servicesSpentTotal: 0,
  };
  world.day = rainyDepartureDay;
  const fundicao = world.factories.find((factory) => factory.id === "fundicao")!;
  const componentes = world.factories.find((factory) => factory.id === "componentes")!;
  const energia = world.factories.find((factory) => factory.id === "energia")!;
  fundicao.inventory.metal = 20;
  fundicao.inventory.ore = 0;
  componentes.inventory.components = 20;
  componentes.inventory.metal = 0;
  energia.inventory.energy = 20;
  energia.inventory.coal = 0;
  return world;
}
assert.ok(tradeDepartureDueToday(rainyDepartureDay, 400), "dia de partida semanal");
const slowWorld = rainyTradeWorld(false);
advanceTrade(slowWorld, () => {});
assert.ok(slowWorld.trade?.inTransit, "barco partiu no dia de chuva");
assert.equal(slowWorld.trade!.inTransit!.delayed, true, "sem estrada, a chuva atrasa");
assert.equal(slowWorld.trade!.inTransit!.arrivalDay, rainyDepartureDay + 2,
  "sem estrada, chegada 2 dias depois");
const fastWorld = rainyTradeWorld(true);
advanceTrade(fastWorld, () => {});
assert.ok(fastWorld.trade?.inTransit, "barco partiu no dia de chuva com estrada");
assert.equal(fastWorld.trade!.inTransit!.delayed, false, "com estrada, sem atraso");
assert.equal(fastWorld.trade!.inTransit!.arrivalDay, rainyDepartureDay + 1,
  "com estrada, chegada no dia seguinte");

console.log(JSON.stringify({
  services: SETTLEMENT_SERVICES.map((service) => service.id),
  monthlyTotal: monthlyServicesCostFor(["saude", "festa", "merenda", "estrada", "iluminacao"]),
  boostArrivalDay,
  rainyDepartureDay,
}));
console.log("settlement services test passed");
