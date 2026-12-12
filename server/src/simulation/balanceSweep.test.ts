// Varredura de balanceamento com várias seeds (v0.62.0, Fase 7 / blindagem,
// RNF-05): a mesma simulação longa em várias seeds, cobrando que nenhum
// invariante quebre — dinheiro nunca negativo, saúde/felicidade em 0–100,
// condição da casa em [10, 100], ocupação dentro da capacidade, povoado
// dentro do teto e tesouraria/comércio nunca negativos.
//
// Dois motores:
// - Driver diário (`advanceDay`): roda só a virada de dia, sem os ticks —
//   estressa o motor diário (aluguel, reformas, mercado de trabalho,
//   construção) em 2 anos por seed em ~100 ms. Sem ticks não há salário
//   nem produção: o dinheiro dos moradores zera e o aluguel acumula
//   atraso por desenho — o invariante é não negativar, não é "ninguém
//   deve nada". Segunda cidade e comércio NÃO rodam aqui por padrão
//   (correção pós-revisão da Fase F: `SECOND_CITY_ENABLED = false` no
//   modelo final, PLANO-FINAL §2.2/§13) — só a variante B liga a flag,
//   para exercitar o povoado de propósito.
// - Economia real (`tickWorld`): 30 dias com ticks, onde salário e produção
//   existem de verdade — cobra que a economia gere dinheiro e não atrase.
//
// Achado da varredura (registrado no relatório, sem mudar regra nesta
// fatia): com o mundo padrão a segunda cidade não funda em 2 anos — a
// ocupação (20 moradores em 7 casas × 5 = 35 vagas, ~57%) fica abaixo dos
// 85% que disparam a pressão de fundação, e o nascimento espera vaga. Na
// Fase A a construção é no-op (não há mais fila absorvendo a pressão).
// A fundação só aparece num mundo sem vagas livres. Por isso a variante B
// usa o mesmo fixture da v0.43.0 (3 casas, 18 moradores) para exercitar o
// povoado de ponta a ponta.
import assert from "node:assert/strict";
import type { WorldState } from "../../../shared/types";
import { advanceDay, createWorld, housingNeedsWithoutDemand, tickWorld } from "./world";
import { balanceSummaryFor, balanceViolationsFor, formatBalanceSummary } from "../../../shared/balance";
import { SECOND_CITY_MIN_DAY, setSecondCityEnabled } from "../../../shared/secondCity";

const noop = () => {};

// Resumo puro: mundo recém-criado não viola nada; dinheiro negativo e
// condição fora da faixa são pegos pelo nome.
const freshWorld = createWorld(20261211);
const freshSummary = balanceSummaryFor(freshWorld, 1);
assert.deepEqual(balanceViolationsFor(freshWorld, freshSummary), [], "mundo novo não deveria violar nada");
assert.equal(freshSummary.alive, 20);
assert.equal(freshSummary.housesBuilt, 7);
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
  // Fase D: a cidade cresce por demanda — casas novas surgem do kit (7) até
  // o teto da reserva + quarteirões novos; o que não pode é explodir.
  assert.ok(summary.housesBuilt >= 7 && summary.housesBuilt <= 13, `seed ${seed}: casas fora de 7–13 (veio ${summary.housesBuilt})`);
  assert.equal(summary.secondCityFounded, false, `seed ${seed}: povoado não deveria fundar com vaga sobrando`);
  assert.ok(summary.births >= 1, `seed ${seed}: nenhum nascimento em 2 anos`);
  console.log(`[A] ${formatBalanceSummary(summary)}`);
}

// Variante B: povoado fundado (fixture da v0.43.0 — 3 casas, 20 moradores
// do kit + 6 clones = 26), 2 seeds, 800 dias a partir da fundação.
// (Fase A: o driver diário não roda os ticks de produção, então o estoque
// exportável é semeado no fixture — 600 móveis na oficina, 25 viagens
// semanais. A perna de importação fica vazia no kit: nenhuma fábrica
// consome minério/carvão, então a tesouraria do povoado só recebe o
// imposto e os serviços a drenam antes dos R$ 150 do poço — as obras do
// povoado dependem da receita de comércio da economia da Fase C.)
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
  world.factories.find((factory) => factory.id === "oficina")!.inventory.gadgets = 600;
  return world;
}
for (const seed of [20261211, 42]) {
  const world = foundedFixture(seed);
  // A variante B exercita o povoado de propósito: liga a segunda cidade
  // só aqui (no jogo ela é dormente — `SECOND_CITY_ENABLED = false`).
  setSecondCityEnabled(true);
  try {
    for (let day = SECOND_CITY_MIN_DAY + 1; day <= SECOND_CITY_MIN_DAY + 800; day += 1) {
      world.day = day;
      advanceDay(world, noop);
    }
  } finally {
    setSecondCityEnabled(false);
  }
  const summary = balanceSummaryFor(world, 800);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `seed ${seed} (povoado): invariantes quebrados — ${violations.join("; ")}`);
  assert.equal(summary.secondCityFounded, true, `seed ${seed}: povoado deveria ter fundado no dia 365`);
  assert.ok(summary.tradeShipments >= 1, `seed ${seed}: nenhum barco de comércio partiu em 800 dias`);
  assert.ok(world.secondCity!.taxCollectedTotal > 0, `seed ${seed}: povoado não arrecadou imposto em 800 dias`);
  assert.ok((world.secondCity!.servicesSpentTotal ?? 0) > 0, `seed ${seed}: povoado não contratou nenhum serviço com o imposto`);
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

// Variante D (Fase F): crescimento por demanda no driver diário — 2 anos,
// 5 seeds (correção pós-revisão: era 2 seeds; o §9 pede 5, como a A).
// O driver diário não gera renda por ticks, então o fixture semeia
// poupança nas famílias (R$ 600 por adulto) e material nos sítios (200
// madeira / 150 pedra), como a variante B semeia 600 gadgets na oficina: é
// o capital inicial do cenário, não trapaça — a obra ainda precisa de
// demanda registrada, lote livre, pedreiro e material, e o dinheiro sai da
// família que espera (familyMoneyFor). As 7 casas do kit são preenchidas
// até a capacidade (5) com casais jovens morando com os pais: sem vaga em
// nenhuma casa, a regra de saída (Fase B) vira demanda de moradia.
function growthFixture(seed: number): WorldState {
  const world = createWorld(seed);
  const template = world.residents[0];
  let seq = 0;
  for (const house of world.houses) {
    const household = world.residents.filter((r) => r.alive && r.homeId === house.id);
    const parents = [...household].sort((a, b) => b.ageYears - a.ageYears).slice(0, 2);
    const parentIds = parents.map((r) => r.id);
    const clones: (typeof template)[] = [];
    for (let i = household.length; i < 5; i += 1) {
      seq += 1;
      const ageYears = 22 + (seq % 7);
      clones.push({
        ...structuredClone(template),
        id: `resident-growth-${seq}`,
        name: `Morador Crescimento ${seq}`,
        ageYears,
        birthDay: world.day - ageYears * 365,
        parentIds,
        homeId: house.id,
        jobFactoryId: "",
        alive: true,
        money: 600,
        health: 90,
        lifespanYears: 90,
        movedOutDay: undefined,
      });
    }
    // Casais dentro da casa: o primeiro com o segundo, o terceiro com o
    // quarto; se sobrar um sem par, fica solteiro (sem emprego, não sai).
    for (let i = 0; i + 1 < clones.length; i += 2) {
      clones[i].partnerId = clones[i + 1].id;
      clones[i + 1].partnerId = clones[i].id;
    }
    world.residents.push(...clones);
  }
  // Poupança das famílias do kit: cada adulto com pelo menos R$ 600.
  for (const resident of world.residents) {
    if (resident.alive && resident.ageYears >= 18) resident.money = Math.max(resident.money, 600);
  }
  const mata = world.factories.find((factory) => factory.id === "mata");
  const pedreira = world.factories.find((factory) => factory.id === "pedreira");
  if (mata) mata.inventory.madeira = 200;
  if (pedreira) pedreira.inventory.pedra = 150;
  return world;
}
for (const seed of [20261211, 7, 42, 12345, 999]) {
  const world = growthFixture(seed);
  for (let day = 2; day <= 730; day += 1) {
    world.day = day;
    advanceDay(world, noop);
  }
  const summary = balanceSummaryFor(world, 730);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `seed ${seed} (crescimento): invariantes quebrados — ${violations.join("; ")}`);
  assert.ok(world.houses.length >= 8, `seed ${seed}: nenhuma casa nova em 730 dias (${world.houses.length} casas)`);
  assert.ok(world.growth.demands.length >= 1, `seed ${seed}: nenhuma demanda registrada em 730 dias`);
  assert.ok(world.growth.demands.some((demand) => demand.status === "atendida"),
    `seed ${seed}: nenhuma demanda atendida em 730 dias`);
  assert.ok(world.milestones.some((milestone) => milestone.kind === "primeira-casa"),
    `seed ${seed}: marco da primeira casa não registrado`);
  assert.deepEqual(housingNeedsWithoutDemand(world), [],
    `seed ${seed}: necessidade de moradia sem demanda registrada`);
  console.log(`[D] ${formatBalanceSummary(summary)} — casas: ${world.houses.length}, demandas: ${world.growth.demands.length}, marcos: ${world.milestones.length}`);
}

console.log("balance sweep test passed");
