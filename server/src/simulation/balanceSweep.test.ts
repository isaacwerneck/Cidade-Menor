// Varredura de balanceamento com várias seeds (v0.62.0, Fase 7 / blindagem,
// RNF-05): a mesma simulação longa em várias seeds, cobrando que nenhum
// invariante quebre — dinheiro nunca negativo, saúde/felicidade em 0–100,
// condição da casa em [10, 100], ocupação dentro da capacidade, povoado
// dentro do teto e tesouraria/comércio nunca negativos.
//
// Dois motores:
// - Driver diário (`advanceDay`): roda só a virada de dia, sem os ticks —
//   estressa o motor diário (aluguel, reformas, mercado de trabalho,
//   construção, segunda cidade, comércio) em 2 anos por seed em ~100 ms.
//   Sem ticks não há salário nem produção: o dinheiro dos moradores zera
//   e o aluguel acumula atraso por desenho — o invariante é não negativar,
//   não é "ninguém deve nada".
// - Economia real (`tickWorld`): 30 dias com ticks, onde salário e produção
//   existem de verdade — cobra que a economia gere dinheiro e não atrase.
//
// Achado da varredura (registrado no relatório, sem mudar regra nesta
// fatia): com o mundo padrão a segunda cidade não funda em 2 anos — a
// construção absorve a pressão populacional antes (abre lote no mesmo dia
// em que as casas enchem, antes da fundação) e o nascimento espera vaga.
// A fundação só aparece quando a fila de construção esgota ou num mundo
// sem lotes livres. Por isso a variante B usa o mesmo fixture da v0.43.0
// (3 casas, 18 moradores) para exercitar o povoado de ponta a ponta.
import assert from "node:assert/strict";
import { advanceDay, createWorld, tickWorld } from "./world";
import { balanceSummaryFor, balanceViolationsFor, formatBalanceSummary } from "../../../shared/balance";
import { SECOND_CITY_MIN_DAY } from "../../../shared/secondCity";

const noop = () => {};

// Resumo puro: mundo recém-criado não viola nada; dinheiro negativo e
// condição fora da faixa são pegos pelo nome.
const freshWorld = createWorld(20261211);
const freshSummary = balanceSummaryFor(freshWorld, 1);
assert.deepEqual(balanceViolationsFor(freshWorld, freshSummary), [], "mundo novo não deveria violar nada");
assert.equal(freshSummary.alive, 12);
assert.equal(freshSummary.housesBuilt, 6);
assert.equal(freshSummary.secondCityFounded, false);
const tamperedWorld = createWorld(20261211);
tamperedWorld.residents[0].money = -1;
tamperedWorld.houses[0].condition = 101;
const tamperedViolations = balanceViolationsFor(tamperedWorld, balanceSummaryFor(tamperedWorld, 1));
assert.ok(tamperedViolations.some((violation) => violation.includes("dinheiro -1")), "dinheiro negativo deveria ser violação");
assert.ok(tamperedViolations.some((violation) => violation.includes("condição 101")), "condição 101 deveria ser violação");

// Variante A: mundo padrão, 5 seeds, 2 anos simulados no driver diário.
const seedsA = [20261211, 7, 42, 12345, 999];
for (const seed of seedsA) {
  const world = createWorld(seed);
  for (let day = 2; day <= 731; day += 1) {
    world.day = day;
    advanceDay(world, noop);
  }
  const summary = balanceSummaryFor(world, 730);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `seed ${seed}: invariantes quebrados — ${violations.join("; ")}`);
  assert.ok(summary.alive >= 12, `seed ${seed}: população colapsou para ${summary.alive}`);
  assert.equal(summary.housesBuilt, 6, `seed ${seed}: nenhuma casa nova deveria surgir com vaga sobrando`);
  assert.equal(summary.secondCityFounded, false, `seed ${seed}: povoado não deveria fundar com vaga sobrando`);
  assert.ok(summary.births >= 1, `seed ${seed}: nenhum nascimento em 2 anos`);
  console.log(`[A] ${formatBalanceSummary(summary)}`);
}

// Variante B: povoado fundado (fixture da v0.43.0 — 3 casas, 18 moradores),
// 2 seeds, 800 dias a partir da fundação.
function foundedFixture(seed: number) {
  const world = createWorld(seed);
  world.day = SECOND_CITY_MIN_DAY;
  world.houses = world.houses.slice(0, 3);
  const houseIds = world.houses.map((house) => house.id);
  for (const resident of world.residents) {
    resident.ageYears = 25;
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
  }
  for (let i = 0; i < 6; i += 1) {
    const clone = JSON.parse(JSON.stringify(world.residents[i])) as typeof world.residents[number];
    clone.id = `resident-${100 + i}`;
    clone.name = `Clone${i}`;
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
for (const seed of [20261211, 42]) {
  const world = foundedFixture(seed);
  for (let day = SECOND_CITY_MIN_DAY + 1; day <= SECOND_CITY_MIN_DAY + 800; day += 1) {
    world.day = day;
    advanceDay(world, noop);
  }
  const summary = balanceSummaryFor(world, 800);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `seed ${seed} (povoado): invariantes quebrados — ${violations.join("; ")}`);
  assert.equal(summary.secondCityFounded, true, `seed ${seed}: povoado deveria ter fundado no dia 365`);
  assert.ok(summary.tradeShipments >= 1, `seed ${seed}: nenhum barco de comércio partiu em 800 dias`);
  assert.ok(summary.secondCityWorksBuilt >= 1, `seed ${seed}: nenhuma obra do povoado concluída em 800 dias`);
  assert.ok(summary.secondCityPopulation >= 1 && summary.secondCityPopulation <= 48,
    `seed ${seed}: população do povoado fora do teto: ${summary.secondCityPopulation}`);
  console.log(`[B] ${formatBalanceSummary(summary)}`);
}

// Variante C: economia real por ticks — 30 dias, 1 seed.
const tickWorldState = createWorld(20261211);
const moneyBefore = tickWorldState.residents.reduce((sum, resident) => sum + resident.money, 0);
for (let index = 0; index < 30 * 5760; index += 1) tickWorld(tickWorldState);
const tickSummary = balanceSummaryFor(tickWorldState, 30);
const tickViolations = balanceViolationsFor(tickWorldState, tickSummary);
assert.deepEqual(tickViolations, [], `economia por ticks: invariantes quebrados — ${tickViolations.join("; ")}`);
assert.ok(tickWorldState.factories.some((factory) => factory.producedTotal > 0), "nenhuma fábrica produziu em 30 dias");
assert.ok(tickWorldState.factories.some((factory) => factory.revenueTotal > 0), "nenhuma venda aconteceu em 30 dias");
assert.ok(tickSummary.totalResidentMoney > moneyBefore,
  `moradores não ganharam dinheiro em 30 dias: R$ ${Math.round(moneyBefore)} -> R$ ${Math.round(tickSummary.totalResidentMoney)}`);
assert.equal(tickSummary.totalRentArrears, 0, "aluguel não deveria atrasar com salário em dia");
console.log(`[C] ${formatBalanceSummary(tickSummary)}`);

console.log("balance sweep test passed");
