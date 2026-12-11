// Obras do povoado (v0.53.0, Fase 7, RF-27): catálogo em ordem fixa, com
// custo, duração e requisito de tamanho; a tesouraria paga na largada e a
// obra entrega no dia startedDay + duração. Sem caixa, o povoado espera
// sem evento e sem dívida.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCity, advanceSecondCityWorks, createWorld, migrateWorld } from "./world";
import {
  canAffordSettlementWork, nextSettlementWorkFor,
  SECOND_CITY_FOUNDERS_MAX, SECOND_CITY_FOUNDERS_MIN, SECOND_CITY_MIN_DAY, SECOND_CITY_MIN_POPULATION,
  SECOND_CITY_PRESSURE_DAYS,
  SETTLEMENT_HOUSE_SPOTS, SETTLEMENT_MARKET_SPOT, SETTLEMENT_PRODUCTION_SPOT, SETTLEMENT_SCHOOL_SPOT,
  SETTLEMENT_TOWNHALL_SPOT, SETTLEMENT_WORKS, SETTLEMENT_WORK_SPOTS,
  settlementWorkCompleteToday, settlementWorkFor, settlementWorkLabelFor,
  settlementWorkProgressFor, settlementWorksSummaryFor,
} from "../../../shared/secondCity";

assert.equal(SETTLEMENT_WORKS.length, 6, "catálogo com 6 obras");
assert.deepEqual(SETTLEMENT_WORKS.map((work) => work.id),
  ["poco", "praca", "ponte", "mercado-coberto", "farol", "estrada"], "ordem fixa do catálogo");
assert.equal(settlementWorkFor("poco")?.cost, 150, "poço custa R$ 150");
assert.equal(settlementWorkFor("poco")?.durationDays, 5, "poço leva 5 dias");
assert.equal(settlementWorkFor("farol")?.cost, 800, "farol custa R$ 800");
assert.equal(settlementWorkFor("farol")?.durationDays, 14, "farol leva 14 dias");
assert.equal(settlementWorkFor("espacial"), undefined, "id fora do catálogo não existe");
assert.equal(settlementWorkFor("praca")?.article, "a", "a praça leva artigo feminino nas mensagens");
assert.equal(settlementWorkLabelFor("praca"), "praça");
assert.equal(settlementWorkLabelFor("espacial"), "obra");
// Posições das obras dentro da ilha e fora das casinhas, da escolinha, da
// prefeitura e do prédio de produção (o mercado coberto fica sobre o
// mercado e a estrada passa na frente dele, por desenho).
for (const work of SETTLEMENT_WORKS) {
  const [dx, dz] = SETTLEMENT_WORK_SPOTS[work.id];
  assert.ok(Math.abs(dx) <= 40 && Math.abs(dz) <= 30, `${work.id} dentro da ilha`);
}
for (const workId of ["poco", "praca", "ponte", "farol"] as const) {
  const [dx, dz] = SETTLEMENT_WORK_SPOTS[workId];
  assert.ok(!SETTLEMENT_HOUSE_SPOTS.some(([hx, hz]) => Math.hypot(hx - dx, hz - dz) < 2),
    `${workId} fora das casinhas do povoado`);
  assert.ok(Math.hypot(SETTLEMENT_SCHOOL_SPOT[0] - dx, SETTLEMENT_SCHOOL_SPOT[1] - dz) >= 4,
    `${workId} fora da escolinha`);
  assert.ok(Math.hypot(SETTLEMENT_TOWNHALL_SPOT[0] - dx, SETTLEMENT_TOWNHALL_SPOT[1] - dz) >= 4,
    `${workId} fora da prefeitura`);
  assert.ok(Math.hypot(SETTLEMENT_PRODUCTION_SPOT[0] - dx, SETTLEMENT_PRODUCTION_SPOT[1] - dz) >= 4,
    `${workId} fora do prédio de produção`);
}
assert.ok(Math.hypot(SETTLEMENT_MARKET_SPOT[0] - SETTLEMENT_WORK_SPOTS["mercado-coberto"][0],
  SETTLEMENT_MARKET_SPOT[1] - SETTLEMENT_WORK_SPOTS["mercado-coberto"][1]) === 0,
  "mercado coberto fica sobre o mercado");
// Próxima obra: ordem do catálogo, requisito de casas e de mercado.
assert.equal(nextSettlementWorkFor({ houses: 1 })?.id, "poco", "povoado novo começa pelo poço");
assert.equal(nextSettlementWorkFor({ houses: 1, worksBuilt: ["poco"] }), undefined,
  "com 1 casa não há próxima obra depois do poço");
assert.equal(nextSettlementWorkFor({ houses: 3, worksBuilt: ["poco"] })?.id, "praca");
assert.equal(nextSettlementWorkFor({ houses: 3, worksBuilt: ["poco", "praca"] }), undefined,
  "sem mercado e com 3 casas, ponte (4) e estrada (5) ainda não cabem");
assert.equal(nextSettlementWorkFor({ houses: 4, worksBuilt: ["poco", "praca"] })?.id, "ponte");
assert.equal(nextSettlementWorkFor({ houses: 4, worksBuilt: ["poco", "praca", "ponte"] }), undefined,
  "mercado coberto exige o mercado aberto");
assert.equal(nextSettlementWorkFor({ houses: 4, worksBuilt: ["poco", "praca", "ponte"], marketDay: 500 })?.id,
  "mercado-coberto", "com mercado aberto, o mercado coberto é a próxima");
assert.equal(nextSettlementWorkFor({ houses: 3, currentWorkId: "poco" })?.id, "praca",
  "obra em andamento não é escolhida de novo");
assert.equal(nextSettlementWorkFor({ houses: 6, worksBuilt: ["poco", "praca", "ponte", "mercado-coberto"] })?.id,
  "farol", "farol exige 6 casas");
assert.equal(nextSettlementWorkFor({
  houses: 6, worksBuilt: ["poco", "praca", "ponte", "mercado-coberto", "farol", "estrada"], marketDay: 500,
}), undefined, "catálogo esgotado não tem próxima obra");
assert.equal(canAffordSettlementWork(149, settlementWorkFor("poco")!), false);
assert.equal(canAffordSettlementWork(150, settlementWorkFor("poco")!), true);
assert.equal(canAffordSettlementWork(800, settlementWorkFor("farol")!), true);
// Progresso e entrega da obra.
assert.equal(settlementWorkProgressFor(100, 100, 5), 0, "no dia da largada, 0%");
assert.equal(settlementWorkProgressFor(100, 102, 5), 40, "2 de 5 dias = 40%");
assert.equal(settlementWorkProgressFor(100, 105, 5), 100, "no dia da entrega, 100%");
assert.equal(settlementWorkProgressFor(100, 110, 5), 100, "depois da entrega, teto de 100%");
assert.equal(settlementWorkProgressFor(100, 102, 0), 100, "duração zero entrega na hora");
assert.equal(settlementWorkCompleteToday(100, 104, 5), false);
assert.equal(settlementWorkCompleteToday(100, 105, 5), true, "entrega no dia startedDay + duração");
assert.equal(settlementWorksSummaryFor([]), "nenhuma obra");
assert.equal(settlementWorksSummaryFor(["poco", "praca"]), "poço, praça");
assert.equal(settlementWorksSummaryFor(["espacial"]), "nenhuma obra", "id inválido não vira rótulo");
// Migração v39→v40: a segunda cidade ganha as obras com padrão (sem obra
// em andamento, nenhuma pronta, nenhum gasto); obra guardada é preservada
// e registro inválido é descartado sem rejeitar a cidade.
const legacyV39 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV39.version = 39;
legacyV39.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const migratedV40 = migrateWorld(legacyV39);
assert.ok(migratedV40, "save v39 migra para v40");
assert.equal(migratedV40.version, 44);
assert.equal(migratedV40.secondCity?.currentWork, undefined, "save antigo começa sem obra em andamento");
assert.deepEqual(migratedV40.secondCity?.worksBuilt, [], "save antigo começa sem obras prontas");
assert.equal(migratedV40.secondCity?.worksSpentTotal, 0, "save antigo começa sem gasto em obras");
assert.equal(migratedV40.secondCity?.worksBuiltTotal, 0, "save antigo começa sem obra concluída");
const withWorks = JSON.parse(JSON.stringify(migratedV40)) as Record<string, unknown>;
(withWorks.secondCity as Record<string, unknown>).currentWork = { id: "ponte", startedDay: 700 };
(withWorks.secondCity as Record<string, unknown>).worksBuilt = ["poco", "praca"];
(withWorks.secondCity as Record<string, unknown>).worksSpentTotal = 400;
(withWorks.secondCity as Record<string, unknown>).worksBuiltTotal = 2;
const migratedWithWorks = migrateWorld(withWorks);
assert.deepEqual(migratedWithWorks?.secondCity?.currentWork, { id: "ponte", startedDay: 700 },
  "obra em andamento guardada é preservada");
assert.deepEqual(migratedWithWorks?.secondCity?.worksBuilt, ["poco", "praca"], "obras prontas guardadas são preservadas");
assert.equal(migratedWithWorks?.secondCity?.worksSpentTotal, 400);
assert.equal(migratedWithWorks?.secondCity?.worksBuiltTotal, 2);
const withBadWorks = JSON.parse(JSON.stringify(migratedV40)) as Record<string, unknown>;
(withBadWorks.secondCity as Record<string, unknown>).currentWork = { id: "espacial", startedDay: 0 };
(withBadWorks.secondCity as Record<string, unknown>).worksBuilt = ["poco", "poco", "espacial", 3];
(withBadWorks.secondCity as Record<string, unknown>).worksSpentTotal = -5;
(withBadWorks.secondCity as Record<string, unknown>).worksBuiltTotal = -1;
const migratedWithBadWorks = migrateWorld(withBadWorks);
assert.equal(migratedWithBadWorks?.secondCity?.currentWork, undefined, "obra inválida é descartada");
assert.deepEqual(migratedWithBadWorks?.secondCity?.worksBuilt, ["poco"],
  "obras prontas inválidas e repetidas são descartadas");
assert.equal(migratedWithBadWorks?.secondCity?.worksSpentTotal, 0, "gasto inválido volta a 0");
assert.equal(migratedWithBadWorks?.secondCity?.worksBuiltTotal, 0, "contador inválido volta a 0");
// Fundação já nasce com os campos de obras zerados (mesma receita do teste
// de fundação de world.test.ts: 18 vivos, dia 365, 3 casas lotadas).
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
assert.ok(foundingWorld.secondCity!.population >= SECOND_CITY_FOUNDERS_MIN
  && foundingWorld.secondCity!.population <= SECOND_CITY_FOUNDERS_MAX);
assert.deepEqual(foundingWorld.secondCity?.worksBuilt, [], "fundação nasce sem obras prontas");
assert.equal(foundingWorld.secondCity?.worksSpentTotal, 0, "fundação nasce sem gasto em obras");
assert.equal(foundingWorld.secondCity?.worksBuiltTotal, 0, "fundação nasce sem obra concluída");
// Integração: sem caixa, o povoado espera sem evento e sem obra.
function worksWorld(treasury: number, day: number, houses = 1, marketDay?: number) {
  const world = createWorld();
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses,
    migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
    tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
    specializationTransitionCostTotal: 0,
    ...(marketDay !== undefined ? { marketDay } : {}),
  };
  world.day = day;
  return world;
}
const poorWorksWorld = worksWorld(100, 500);
const poorWorksLog: string[] = [];
advanceSecondCityWorks(poorWorksWorld, (message) => poorWorksLog.push(message));
assert.equal(poorWorksWorld.secondCity!.currentWork, undefined, "R$ 100 não pagam o poço de R$ 150");
assert.equal(poorWorksWorld.secondCity!.treasury, 100, "sem obra, a tesouraria não é tocada");
assert.equal(poorWorksLog.length, 0, "sem caixa, nenhuma mensagem na linha do tempo");
// Integração: com caixa, o poço começa no dia 500 (R$ 150 pagos na
// largada), avança sem concluir até o dia 504 e entrega no dia 505.
const startWorksWorld = worksWorld(150, 500);
const startWorksLog: string[] = [];
advanceSecondCityWorks(startWorksWorld, (message) => startWorksLog.push(message));
assert.deepEqual(startWorksWorld.secondCity!.currentWork, { id: "poco", startedDay: 500 });
assert.equal(startWorksWorld.secondCity!.treasury, 0, "o custo sai da tesouraria na largada");
assert.equal(startWorksWorld.secondCity!.worksSpentTotal, 150);
assert.ok(startWorksLog.some((message) => message.includes("começou a construir o poço")));
for (const day of [501, 502, 503, 504]) {
  startWorksWorld.day = day;
  const dayLog: string[] = [];
  advanceSecondCityWorks(startWorksWorld, (message) => dayLog.push(message));
  assert.deepEqual(startWorksWorld.secondCity!.currentWork, { id: "poco", startedDay: 500 },
    `poço ainda em obra no dia ${day}`);
  assert.equal(dayLog.length, 0, `sem evento durante a obra (dia ${day})`);
}
startWorksWorld.day = 505;
const doneWorksLog: string[] = [];
advanceSecondCityWorks(startWorksWorld, (message) => doneWorksLog.push(message));
assert.deepEqual(startWorksWorld.secondCity!.worksBuilt, ["poco"], "poço entregue no dia 505");
assert.equal(startWorksWorld.secondCity!.worksBuiltTotal, 1);
assert.equal(startWorksWorld.secondCity!.currentWork, undefined);
assert.ok(doneWorksLog.some((message) => message.includes("concluiu o poço")));
// Integração: cadeia de obras com 6 casas, mercado aberto e R$ 1000 —
// poço (150/5d), praça (250/7d) e ponte (400/10d) entregam; o mercado
// coberto (600) não começa porque só restam R$ 200.
const chainWorld = worksWorld(1000, 600, 6, 500);
const chainLog: string[] = [];
for (let day = 600; day <= 640; day += 1) {
  chainWorld.day = day;
  advanceSecondCityWorks(chainWorld, (message) => chainLog.push(message));
}
assert.deepEqual(chainWorld.secondCity!.worksBuilt, ["poco", "praca", "ponte"],
  "3 obras entregues em 40 dias com R$ 1000");
assert.equal(chainWorld.secondCity!.worksBuiltTotal, 3);
assert.equal(chainWorld.secondCity!.worksSpentTotal, 800);
assert.equal(chainWorld.secondCity!.treasury, 200, "restam R$ 200 — sem caixa para o mercado coberto");
assert.equal(chainWorld.secondCity!.currentWork, undefined, "sem caixa, nenhuma obra em andamento");
assert.ok(chainLog.some((message) => message.includes("concluiu o poço")));
assert.ok(chainLog.some((message) => message.includes("concluiu a praça")));
assert.ok(chainLog.some((message) => message.includes("concluiu a ponte")));
assert.ok(!chainLog.some((message) => message.includes("mercado coberto")),
  "mercado coberto não começou sem caixa");

console.log("settlement works test passed");
