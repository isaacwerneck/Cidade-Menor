// Estrada do povoado com efeito visual (v0.60.0, Fase 7, RF-27): o serviço
// de manutenção da estrada deixa de ser só um efeito no barco — com a obra
// pronta E o serviço ativo, a estrada fica compactada (o cliente mostra a
// faixa clara com trilhos de roda e pedras de borda); sem o serviço, volta
// a ser terra batida; sem a obra, não há estrada nenhuma.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) com ~5400 linhas — este bloco
// vive aqui para o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCityServices, createWorld } from "./world";
import {
  settlementRoadLabelFor,
  settlementRoadStateFor,
} from "../../../shared/secondCity";

// Regras puras: o estado depende da obra pronta E do serviço ativo.
assert.equal(settlementRoadStateFor({ worksBuilt: [], services: [] }), "sem-estrada",
  "sem obra, não há estrada");
assert.equal(settlementRoadStateFor({ worksBuilt: ["poco", "praca"], services: ["estrada"] }), "sem-estrada",
  "serviço ativo sem a obra não cria estrada");
assert.equal(settlementRoadStateFor({ worksBuilt: ["estrada"], services: [] }), "terra",
  "obra pronta sem serviço: terra batida");
assert.equal(settlementRoadStateFor({ worksBuilt: ["estrada"], services: ["saude", "festa"] }), "terra",
  "outros serviços não mantêm a estrada");
assert.equal(settlementRoadStateFor({ worksBuilt: ["estrada"], services: ["estrada"] }), "mantida",
  "obra + manutenção ativa: estrada compactada");
assert.equal(settlementRoadStateFor({
  worksBuilt: ["poco", "praca", "ponte", "mercado-coberto", "farol", "estrada"],
  services: ["saude", "festa", "merenda", "estrada", "iluminacao"],
}), "mantida", "catálogo completo com o serviço: mantida");
assert.equal(settlementRoadStateFor({}), "sem-estrada", "sem argumentos, sem estrada");
assert.equal(settlementRoadStateFor({ worksBuilt: undefined, services: undefined }), "sem-estrada");
assert.equal(settlementRoadStateFor({ worksBuilt: ["espacial"] as never, services: ["estrada"] }), "sem-estrada",
  "id de obra inválido não conta");
assert.equal(settlementRoadStateFor({ worksBuilt: ["estrada"], services: ["espacial"] as never }), "terra",
  "id de serviço inválido não mantém a estrada");
// Rótulos legíveis para o HUD.
assert.equal(settlementRoadLabelFor("sem-estrada"), "ainda não construída");
assert.equal(settlementRoadLabelFor("terra"), "de terra (sem manutenção)");
assert.equal(settlementRoadLabelFor("mantida"), "mantida (manutenção ativa)");
assert.equal(settlementRoadLabelFor(undefined), "ainda não construída");
assert.equal(settlementRoadLabelFor("espacial"), "ainda não construída");

// Integração: contratar o serviço no dia 1º mantém a estrada; cancelar por
// falta de caixa devolve a estrada à terra batida — sem tocar no save.
function roadWorld(treasury: number, day: number, services: string[] = []) {
  const world = createWorld();
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 10, founders: ["Alice", "Bob"], houses: 3,
    migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
    tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0,
    specializationTransitionCostTotal: 0, services: services as never, servicesSpentTotal: 0,
    worksBuilt: ["poco", "praca", "ponte", "mercado-coberto", "farol", "estrada"],
    worksSpentTotal: 2500, worksBuiltTotal: 6, schoolDay: 500,
  };
  world.day = day;
  return world;
}
const builtWorld = roadWorld(1000, 32);
assert.equal(
  settlementRoadStateFor({ worksBuilt: builtWorld.secondCity!.worksBuilt, services: builtWorld.secondCity!.services }),
  "terra", "obra pronta, serviço ainda não contratado: terra");
advanceSecondCityServices(builtWorld, () => {});
assert.ok(builtWorld.secondCity!.services!.includes("estrada" as never),
  "com caixa, a manutenção da estrada é contratada no dia 1º");
assert.equal(
  settlementRoadStateFor({ worksBuilt: builtWorld.secondCity!.worksBuilt, services: builtWorld.secondCity!.services }),
  "mantida", "serviço contratado: estrada compactada");
const brokeWorld = roadWorld(50, 32, ["saude", "festa", "estrada"]);
advanceSecondCityServices(brokeWorld, () => {});
assert.deepEqual(brokeWorld.secondCity!.services, [],
  "sem caixa, todos os serviços são cancelados no dia 1º");
assert.equal(
  settlementRoadStateFor({ worksBuilt: brokeWorld.secondCity!.worksBuilt, services: brokeWorld.secondCity!.services }),
  "terra", "serviço cancelado: a estrada volta a ser de terra");

console.log(JSON.stringify({
  roadBuiltNoService: settlementRoadStateFor({ worksBuilt: ["estrada"], services: [] }),
  roadBuiltWithService: settlementRoadStateFor({ worksBuilt: ["estrada"], services: ["estrada"] }),
  roadLabel: settlementRoadLabelFor("mantida"),
}));
console.log("settlement road test passed");
