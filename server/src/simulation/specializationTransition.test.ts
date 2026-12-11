// Transição de vocação (v0.54.0, Fase 7, RF-27): a mudança aprovada pelo
// conselho vira obra cuja duração escala com o tamanho do povoado
// (v0.56.0: base 24 dias + 1 dia/5 moradores + 1 dia/casa, teto 60) —
// durante a obra a vocação antiga continua valendo e a nova só passa a
// valer no dia da entrega, sem revisão nova enquanto houver transição em
// andamento.
//
// Arquivo separado de world.test.ts: o arquivo principal passou do limite
// de análise de fluxo do TypeScript (TS2563) — este bloco vive aqui para
// o `npm run typecheck` continuar passando.

import assert from "node:assert/strict";
import { advanceSecondCitySpecialization, advanceTrade, createWorld, migrateWorld } from "./world";
import {
  SPECIALIZATION_TRANSITION_BASE_COST, SPECIALIZATION_TRANSITION_BASE_DURATION_DAYS,
  SPECIALIZATION_TRANSITION_MAX_DURATION_DAYS,
  specializationTransitionCompleteToday, specializationTransitionCostFor, specializationTransitionDurationFor, specializationTransitionProgressFor,
  totalTradeDemandFor, weeklyProductionFor,
} from "../../../shared/secondCity";

// Integração: um ano de comércio só de metal vira a vocação industrial
// para agrícola — a agrícola paga mais pelo metal (1,15×) e, com a margem
// de 10%, lidera o ciclo; sem a revisão anual, nada muda antes do dia 765.
const dynamicWorld = createWorld();
dynamicWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
const dynamicFundicao = dynamicWorld.factories.find((factory) => factory.id === "fundicao")!;
dynamicFundicao.inventory.components = 0;
// A tesouraria começa com R$ 500 para cobrir o custo de transição de
// R$ 250 do povoado (3 moradores e 1 casa, v0.55.0) — o comércio do ano
// também engorda a tesouraria com as vendas do povoado.
dynamicWorld.secondCity!.treasury = 500;
for (let day = 407; day <= 765; day += 1) {
  dynamicWorld.day = day;
  dynamicFundicao.inventory.metal = 30;
  dynamicFundicao.inventory.ore = 0;
  dynamicFundicao.inventory.coal = 0;
  advanceTrade(dynamicWorld, () => {});
}
assert.equal(dynamicWorld.secondCity!.specialization, "industrial", "sem revisão anual, a vocação não muda sozinha");
assert.ok(totalTradeDemandFor(dynamicWorld.secondCity!.tradeDemand) > 24, "um ano de metal acumula demanda");
assert.ok((dynamicWorld.secondCity!.tradeDemand.agricola ?? 0) > (dynamicWorld.secondCity!.tradeDemand.industrial ?? 0),
  "metal puxa mais a agrícola que a industrial");
const dynamicTreasuryBefore = dynamicWorld.secondCity!.treasury;
const dynamicLog: string[] = [];
advanceSecondCitySpecialization(dynamicWorld, (message) => dynamicLog.push(message));
// Obra de transição (v0.54.0, duração escalando com o povoado na v0.56.0):
// a aprovação no dia 765 abre a obra de 25 dias do povoado pequeno
// (3 moradores e 1 casa: 24 + 0 + 1) — a vocação antiga continua valendo
// durante a reforma (produção, prédio e migrante seguem a industrial) e
// a nova só vale na entrega.
assert.equal(dynamicWorld.secondCity!.specialization, "industrial", "durante a obra a vocação antiga continua valendo");
assert.deepEqual(dynamicWorld.secondCity!.specializationTransition,
  { from: "industrial", to: "agricola", startedDay: 765, durationDays: specializationTransitionDurationFor(3, 1) },
  "a aprovação abre a transição de 25 dias do povoado pequeno");
assert.equal(dynamicWorld.secondCity!.specializationChanges, 0, "a mudança só conta na entrega");
assert.equal(dynamicWorld.secondCity!.treasury, dynamicTreasuryBefore - specializationTransitionCostFor(3, 1),
  "a transição de vocação sai da tesouraria do povoado");
assert.equal(dynamicWorld.secondCity!.specializationTransitionCostTotal, specializationTransitionCostFor(3, 1));
assert.equal(dynamicWorld.secondCity!.lastSpecializationVote?.day, 765);
assert.equal(dynamicWorld.secondCity!.lastSpecializationVote?.winner, "agricola", "o conselho votou na agrícola");
assert.equal(dynamicWorld.secondCity!.lastSpecializationVote?.costPaid, specializationTransitionCostFor(3, 1));
assert.deepEqual(dynamicWorld.secondCity!.tradeDemand, {}, "ciclo de demanda zera na revisão");
assert.ok(dynamicLog.some((message) => message.includes("começou a transição de vocação")));
assert.ok(dynamicLog.some((message) => message.includes("conselho")), "a mudança passa pelo conselho");
assert.ok(dynamicLog.some((message) => message.includes("R$ 250")), "o evento registra o custo da transição");
assert.deepEqual(weeklyProductionFor(dynamicWorld.secondCity!.specialization, 3), { ore: 14, coal: 12, metal: 8 },
  "durante a obra a produção segue a vocação antiga");
// A obra não entrega antes do dia 790 e não há revisão nova durante ela.
for (let day = 766; day <= 789; day += 1) {
  dynamicWorld.day = day;
  advanceSecondCitySpecialization(dynamicWorld, (message) => dynamicLog.push(message));
}
assert.equal(dynamicWorld.secondCity!.specialization, "industrial", "um dia antes da entrega a vocação ainda é a antiga");
assert.equal(dynamicWorld.secondCity!.specializationTransition?.to, "agricola");
assert.equal(specializationTransitionProgressFor(765, 789, specializationTransitionDurationFor(3, 1)), 96,
  "24 de 25 dias de obra: 96%");
dynamicWorld.day = 790;
advanceSecondCitySpecialization(dynamicWorld, (message) => dynamicLog.push(message));
assert.equal(dynamicWorld.secondCity!.specialization, "agricola", "ano de metal vira a vocação para agrícola");
assert.equal(dynamicWorld.secondCity!.specializationSinceDay, 790, "a vocação nova vale desde o dia da entrega");
assert.equal(dynamicWorld.secondCity!.specializationChanges, 1);
assert.equal(dynamicWorld.secondCity!.specializationTransition, undefined, "a transição some na entrega");
assert.ok(dynamicLog.some((message) => message.includes("concluiu a transição de vocação")));
assert.deepEqual(weeklyProductionFor(dynamicWorld.secondCity!.specialization, 3), { ore: 10, coal: 8 },
  "produção semanal passa a seguir a vocação nova");
// Duração da obra de transição (v0.56.0): base 24 dias + 1 dia a cada 5
// moradores + 1 dia por casa, com teto de 60 dias — o povoado pequeno
// leva 25 dias e o povoado no teto leva 45.
assert.equal(SPECIALIZATION_TRANSITION_BASE_DURATION_DAYS, 24, "base da duração da transição");
assert.equal(SPECIALIZATION_TRANSITION_MAX_DURATION_DAYS, 60, "teto da duração da transição");
assert.equal(specializationTransitionDurationFor(3, 1), 25, "povoado recém-fundado: 24 + 0 + 1");
assert.equal(specializationTransitionDurationFor(48, 12), 45, "povoado no teto: 24 + 9 + 12");
assert.equal(specializationTransitionDurationFor(18, 5), 32, "povoado médio: 24 + 3 + 5");
assert.equal(specializationTransitionDurationFor(0, 0), 24, "sem moradores nem casas, a base vale");
assert.equal(specializationTransitionDurationFor(NaN, NaN), 24, "entradas inválidas caem na base");
assert.equal(specializationTransitionDurationFor(-5, -2), 24, "entradas negativas caem na base");
assert.equal(specializationTransitionDurationFor(500, 100), 60, "povoado gigante trava no teto de 60 dias");
assert.ok(specializationTransitionDurationFor(10, 3) < specializationTransitionDurationFor(20, 6),
  "a duração cresce com o tamanho do povoado");
assert.ok(specializationTransitionDurationFor(20, 6) < specializationTransitionDurationFor(48, 12),
  "a duração cresce até o povoado no teto");
// Obra de transição de vocação (v0.54.0): progresso por dia e entrega no
// dia startedDay + duração — no dia anterior ainda está em obra (aqui com
// a duração literal de 30 dias, para testar as funções puras).
assert.equal(specializationTransitionCostFor(3, 1), 250, "povoado da integração paga R$ 250");
assert.equal(specializationTransitionProgressFor(765, 765, 30), 0, "no dia da aprovação a obra está em 0%");
assert.equal(specializationTransitionProgressFor(765, 780, 30), 50, "15 de 30 dias: metade da obra");
assert.equal(specializationTransitionProgressFor(765, 794, 30), 97, "29 de 30 dias: 97%");
assert.equal(specializationTransitionProgressFor(765, 795, 30), 100, "no dia da entrega a obra está em 100%");
assert.equal(specializationTransitionProgressFor(765, 900, 30), 100, "depois da entrega o progresso trava em 100%");
assert.equal(specializationTransitionProgressFor(765, 700, 30), 0, "antes do início não há progresso");
assert.equal(specializationTransitionProgressFor(765, 780, 0), 0, "duração inválida não progride");
assert.equal(specializationTransitionCompleteToday(765, 794, 30), false, "um dia antes da entrega ainda é obra");
assert.equal(specializationTransitionCompleteToday(765, 795, 30), true, "entrega no dia startedDay + 30");
assert.equal(specializationTransitionCompleteToday(765, 800, 30), true, "depois do prazo também conta como pronta");
assert.equal(specializationTransitionCompleteToday(765, 795, 0), false, "duração inválida nunca entrega");
// Migração v40→v41: a segunda cidade ganha a transição de vocação em
// andamento (ausente no save antigo); transição guardada é preservada e
// registro inválido é descartado sem rejeitar a cidade.
const baseV40 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
baseV40.version = 40;
baseV40.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const legacyV40 = baseV40;
const migratedV41 = migrateWorld(legacyV40);
assert.ok(migratedV41, "save v40 migra para v41");
assert.equal(migratedV41.version, 44);
assert.equal(migratedV41.secondCity?.specializationTransition, undefined, "save antigo começa sem transição em andamento");
const withTransition = JSON.parse(JSON.stringify(migratedV41)) as Record<string, unknown>;
(withTransition.secondCity as Record<string, unknown>).specializationTransition = {
  from: "industrial", to: "agricola", startedDay: 765, durationDays: 30,
};
const migratedWithTransition = migrateWorld(withTransition);
assert.deepEqual(migratedWithTransition?.secondCity?.specializationTransition,
  { from: "industrial", to: "agricola", startedDay: 765, durationDays: 30 },
  "transição de vocação guardada é preservada");
const withBadTransition = JSON.parse(JSON.stringify(migratedV41)) as Record<string, unknown>;
(withBadTransition.secondCity as Record<string, unknown>).specializationTransition = {
  from: "industrial", to: "industrial", startedDay: 0, durationDays: 0,
};
const migratedWithBadTransition = migrateWorld(withBadTransition);
assert.equal(migratedWithBadTransition?.secondCity?.specializationTransition, undefined,
  "transição inválida (mesma vocação, dia e duração zerados) é descartada sem rejeitar a cidade");
// Integração: durante a transição não há revisão nova — mesmo com demanda
// alta no ciclo, o conselho não vota de novo até a entrega. A transição
// guardada tem duração de 30 dias (aprovada antes da v0.56.0) e entrega
// no dia 795 mesmo que a fórmula nova dê 25 dias para o povoado pequeno:
// a duração aprovada é guardada e respeitada.
const transitionWorld = createWorld();
transitionWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 500, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0,
  tradeDemand: { turistica: 100, industrial: 10 }, specializationSinceDay: 400, specializationChanges: 0,
  specializationTransitionCostTotal: 0,
  specializationTransition: { from: "industrial", to: "agricola", startedDay: 765, durationDays: 30 },
};
transitionWorld.day = 780;
const transitionLog: string[] = [];
advanceSecondCitySpecialization(transitionWorld, (message) => transitionLog.push(message));
assert.equal(transitionWorld.secondCity!.specialization, "industrial", "em obra a vocação não muda");
assert.equal(transitionWorld.secondCity!.specializationTransition?.to, "agricola", "a transição segue em andamento");
assert.equal(transitionLog.length, 0, "durante a transição não há revisão nem evento");
transitionWorld.day = 795;
advanceSecondCitySpecialization(transitionWorld, (message) => transitionLog.push(message));
assert.equal(transitionWorld.secondCity!.specialization, "agricola", "na entrega a vocação nova passa a valer");
assert.equal(transitionWorld.secondCity!.specializationSinceDay, 795);
assert.equal(transitionWorld.secondCity!.specializationChanges, 1);
assert.equal(transitionWorld.secondCity!.specializationTransition, undefined);
assert.ok(transitionLog.some((message) => message.includes("concluiu a transição de vocação")));

console.log("specialization transition test passed");
