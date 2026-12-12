import assert from "node:assert/strict";
import type { WorldState } from "../../../shared/types";
import { itemNames } from "../../../shared/types";
import { createWorld, tickWorld, advanceSecondCityServices } from "./world";
import { tickResidents } from "../agents/residents";
import { balanceSummaryFor, balanceViolationsFor } from "../../../shared/balance";
import {
  BASE_PRICES, CARRY_SPEED_FACTOR, economySummaryFor, HAUL_LOAD, priceForItem,
  totalCityMoney,
} from "../../../shared/economy";
import { EXTERNAL_DEMAND } from "../economy/market";
import { TRADE_RESERVE_UNITS } from "../../../shared/trade";
import { SHIFT_WINDOWS } from "../../../shared/life";
import { WALK_SPEED_PER_TICK } from "../agents/residents";

// Testes de aceitação da Fase C (PLANO-FINAL.md §6, v1.1.0): materiais com
// origem e transporte a pé, preço por oferta/demanda com teto de ±30%,
// escassez com causa e recuperação, contas por família/empresa e dinheiro
// que nunca nasce do nada. O teste longo (30 dias por ticks) roda a
// simulação real e cobra conservação do dinheiro e nenhuma família negativa.

const noop = () => {};

/** Avança ticks até algum trabalhador da fábrica estar trabalhando (no turno),
 *  para o status da fábrica refletir a produção — fora do turno o status é
 *  "sem empregados no turno" e não diz nada sobre insumo. */
function waitForWorker(world: WorldState, factoryId: string, maxTicks = 5760) {
  for (let index = 0; index < maxTicks; index += 1) {
    if (world.residents.some((resident) => resident.alive
      && resident.jobFactoryId === factoryId && resident.state === "working")) return true;
    tickWorld(world);
  }
  return world.residents.some((resident) => resident.alive
    && resident.jobFactoryId === factoryId && resident.state === "working");
}

// Preço por oferta/demanda (puro): dentro de ±30% em qualquer estoque/venda.
{
  for (const item of ["pao", "comida", "madeira", "pedra", "energy"] as const) {
    const base = BASE_PRICES[item];
    for (let stock = 0; stock <= 30; stock += 1) {
      for (const sold of [0, 5, 10, 20]) {
        const price = priceForItem(item, stock, sold);
        assert.ok(price >= Math.round(base * 0.7) && price <= Math.round(base * 1.3),
          `preço de ${item} (estoque ${stock}, vendas ${sold}) dentro de ±30%: R$ ${price}`);
      }
    }
  }
  assert.equal(priceForItem("pao", 0), 12, "pão sem estoque: base R$ 9 + 30% = R$ 12");
  assert.equal(priceForItem("pao", 0, 20), 12, "pão sem estoque não fica mais barato por ter vendido muito — a falta domina");
  assert.equal(priceForItem("pao", 10), 9, "pão com estoque normal: preço-base R$ 9");
  assert.equal(priceForItem("pao", 25, 12), 7, "pão com estoque alto e vendendo muito: R$ 7 (−22%)");
  assert.equal(priceForItem("madeira", 0), 10, "madeira sem estoque: base R$ 8 + 30% = R$ 10");
  assert.equal(priceForItem("comida", 1), 7, "comida com 1 no estoque: base R$ 6 + 20% = R$ 7");
}

// Calibragem reserva × keep (limitação da Fase A): o keep da venda externa
// fica acima da reserva de comércio do barco nos itens exportáveis —
// senão o mercado vende o excedente e o barco nunca parte.
{
  for (const demand of EXTERNAL_DEMAND) {
    if (demand.item === "energy" || demand.item === "gadgets") {
      assert.ok(demand.keep > TRADE_RESERVE_UNITS,
        `${demand.factoryId} vende ${demand.item} com keep ${demand.keep} > reserva ${TRADE_RESERVE_UNITS}`);
    }
  }
}

// Transporte a pé (dirigido): a lenhadora pega 5 madeira na mata, sai pela
// porta devagar ("voltando com 5 madeira") e entrega na oficina.
{
  const world = createWorld(20261211);
  const lumberjack = world.residents.find((resident) => resident.jobFactoryId === "mata")!;
  const mata = world.factories.find((factory) => factory.id === "mata")!;
  const workshop = world.factories.find((factory) => factory.id === "oficina")!;
  mata.inventory.madeira = 10;
  workshop.inventory.madeira = 0;
  // Coloca a lenhadora trabalhando dentro da mata em horário de turno.
  lumberjack.state = "working";
  lumberjack.location = "factory";
  lumberjack.insideId = "mata";
  lumberjack.position = { x: -140, z: -139 };
  lumberjack.needs.energy = 90;
  lumberjack.needs.hunger = 90;
  // Horário dentro do turno dela (manhã 8h–17h, tarde 11h–19h, noite 19h–3h).
  world.minuteOfDay = (SHIFT_WINDOWS[lumberjack.shift].start + 1) * 60;
  const workshopBefore = workshop.inventory.madeira;
  tickResidents(world, noop);
  assert.ok(lumberjack.carrying !== undefined, "lenhadora pegou a carga");
  assert.equal(lumberjack.carrying!.amount, HAUL_LOAD, "carga de 5 madeira");
  assert.equal(lumberjack.carrying!.item, "madeira");
  assert.equal(lumberjack.haulTargetId, "oficina");
  assert.equal(mata.inventory.madeira, 5, "a carga saiu do estoque da mata");
  assert.equal(lumberjack.state, "walking", "lenhadora saiu a pé");
  // Andando carregada: mais devagar que a pé livre, e com o pensamento certo.
  let carriedTicks = 0;
  let carriedDistance = 0;
  let thoughtSeen = "";
  for (let index = 0; index < 400 && lumberjack.carrying; index += 1) {
    const before = { ...lumberjack.position };
    tickWorld(world);
    if (!lumberjack.carrying) break;
    carriedTicks += 1;
    carriedDistance += Math.hypot(lumberjack.position.x - before.x, lumberjack.position.z - before.z);
    thoughtSeen = lumberjack.thought;
  }
  assert.ok(carriedTicks > 5, `carga durou ${carriedTicks} ticks a pé (não teleporte)`);
  const loadedSpeed = carriedDistance / Math.max(1, carriedTicks);
  assert.ok(loadedSpeed <= WALK_SPEED_PER_TICK * CARRY_SPEED_FACTOR + 1,
    `carregada anda a ${loadedSpeed.toFixed(1)} m/tick (teto ${WALK_SPEED_PER_TICK * CARRY_SPEED_FACTOR} + folga)`);
  assert.ok(thoughtSeen.includes("voltando com 5 madeira"),
    `HUD mostra a carga: "${thoughtSeen}"`);
  assert.equal(lumberjack.carrying, undefined, "carga entregue");
  assert.equal(workshop.inventory.madeira, workshopBefore + HAUL_LOAD,
    "oficina recebeu as 5 madeira");
  assert.ok(world.events.some((event) => event.message.includes("entregou 5 madeira")),
    "entrega registrada na linha do tempo");
}

// Corte de madeira por 10 dias (cenário de aceitação do §6): a oficina
// para, o evento com causa é registrado, o HUD mostra a falta — e a cidade
// se recupera quando o fornecimento volta (a lenhadora busca de novo).
{
  const world = createWorld(20261211);
  const workshop = world.factories.find((factory) => factory.id === "oficina")!;
  const mata = world.factories.find((factory) => factory.id === "mata")!;
  const bakery = world.factories.find((factory) => factory.id === "padaria")!;
  // Baseline: 3 dias rodando — a oficina produz gadgets com madeira.
  const runDays = (days: number) => {
    const target = world.day + days;
    while (world.day < target) tickWorld(world);
  };
  runDays(3);
  const producedBefore = workshop.producedTotal;
  assert.ok(producedBefore > 0, `oficina produziu ${producedBefore} antes do corte`);
  assert.equal(bakery.status.startsWith("parada"), false, "padaria produzindo no baseline");

  // Dia do corte: mata e oficina sem madeira, fornecimento cortado 10 dias.
  // As máquinas começam paradas (sem ciclo em andamento) — nada é produzido.
  const cutDay = world.day;
  world.economy.supplyCut = { item: "madeira", untilDay: cutDay + 10 };
  mata.inventory.madeira = 0;
  workshop.inventory.madeira = 0;
  workshop.machines.forEach((machine) => { machine.progress = 0; });
  runDays(10);
  assert.equal(workshop.producedTotal, producedBefore, "oficina não produziu nada durante o corte");
  assert.ok(waitForWorker(world, "oficina"), "algum trabalhador da oficina entrou no turno durante o corte");
  assert.ok(workshop.status.includes("parada"), `oficina parada no corte: "${workshop.status}"`);
  assert.ok(workshop.status.includes("madeira"), "o status diz o que falta");
  const shortage = world.economy.shortages.find((entry) => entry.factoryId === "oficina" && entry.item === "madeira");
  assert.ok(shortage, "escassez da oficina registrada");
  assert.ok(shortage!.cause.length > 5, `escassez com causa: "${shortage!.cause}"`);
  assert.ok(shortage!.cause.includes("Mata"), "a causa aponta a origem (mata)");
  assert.ok(world.economy.economyEvents.some((event) => event.kind === "shortage" && event.item === "madeira"),
    "evento de escassez registrado");
  const summaryDuringCut = economySummaryFor(world);
  assert.ok(summaryDuringCut.shortages.some((entry) => entry.item === "madeira"),
    "o HUD (resumo) mostra a falta de madeira");

  // Recuperação: o corte expira, a mata volta a produzir e a lenhadora
  // busca — a oficina recomeça e a escassez fecha com evento.
  const producedAtCutEnd = workshop.producedTotal;
  runDays(12);
  assert.ok(workshop.producedTotal > producedAtCutEnd,
    `oficina voltou a produzir depois do corte (${producedAtCutEnd} → ${workshop.producedTotal})`);
  assert.ok(!world.economy.shortages.some((entry) => entry.factoryId === "oficina" && entry.item === "madeira"),
    "escassez da oficina fechada após a recuperação");
  assert.ok(world.economy.economyEvents.some((event) => event.kind === "recovered" && event.item === "madeira"),
    "evento de recuperação registrado");
}

// Preço do pão com farinha em falta (simulação): sem comida, a padaria não
// assa, o preço do pão sobe ao teto (+30%) e volta quando o estoque normaliza.
{
  const world = createWorld(20261211);
  const bakery = world.factories.find((factory) => factory.id === "padaria")!;
  const market = world.factories.find((factory) => factory.id === "mercado")!;
  const farm = world.factories.find((factory) => factory.id === "fazenda")!;
  const runDays = (days: number) => {
    const target = world.day + days;
    while (world.day < target) tickWorld(world);
  };
  runDays(1);
  // Baseline com estoque: preço do pão perto da base.
  bakery.inventory.pao = 10;
  market.inventory.pao = 10;
  runDays(1);
  const basePrice = world.economy.prices.pao!;
  assert.ok(basePrice >= 7 && basePrice <= 10, `preço do pão com estoque: R$ ${basePrice}`);
  // Falta de farinha: zera a comida em toda a cadeia e corta a fazenda.
  // O forno começa parado (sem fornada em andamento) — nada é assado.
  const cutDay = world.day;
  world.economy.supplyCut = { item: "comida", untilDay: cutDay + 3 };
  bakery.inventory.comida = 0;
  bakery.inventory.pao = 0;
  bakery.machines.forEach((machine) => { machine.progress = 0; });
  market.inventory.comida = 0;
  market.inventory.pao = 0;
  farm.inventory.comida = 0;
  runDays(1);
  const spikePrice = world.economy.prices.pao!;
  assert.equal(spikePrice, 12, `preço do pão sem farinha no teto: R$ ${spikePrice}`);
  assert.ok(waitForWorker(world, "padaria"), "algum trabalhador da padaria entrou no turno durante a falta");
  assert.ok(bakery.status.includes("parada"), `padaria parada sem farinha: "${bakery.status}"`);
  assert.ok(world.economy.shortages.some((entry) => entry.factoryId === "padaria" && entry.item === "comida"),
    "escassez da padaria registrada");
  // O mercado importa (caro e lento) e a prateleira volta — o preço cai.
  assert.ok(world.economy.externalOut > 0, "o mercado importou pão/comida de fora");
  runDays(1);
  const recoveredPrice = world.economy.prices.pao!;
  assert.ok(recoveredPrice < spikePrice, `preço do pão voltou: R$ ${spikePrice} → R$ ${recoveredPrice}`);
  assert.ok(recoveredPrice >= 6 && recoveredPrice <= 12, "preço de volta dentro do teto de ±30%");
  assert.ok(world.economy.priceHistory.length >= 2, "histórico de preço registrado para o gráfico");
}

// Contas por família e por empresa (5 dias): folha paga com receita,
// nenhuma família negativa e o resumo da economia responde às 5 perguntas.
{
  const world = createWorld(20261211);
  const target = world.day + 5;
  while (world.day < target) tickWorld(world);
  for (const factory of world.factories) {
    assert.ok(factory.payrollTotal >= 0, `${factory.name} com folha >= 0`);
  }
  const paidPayroll = world.factories.reduce((sum, factory) => sum + factory.payrollTotal, 0);
  assert.ok(paidPayroll > 0, `salários pagos em 5 dias: R$ ${paidPayroll}`);
  for (const homeId of [...new Set(world.residents.map((resident) => resident.homeId))]) {
    const money = world.residents
      .filter((resident) => resident.alive && resident.homeId === homeId)
      .reduce((sum, resident) => sum + resident.money, 0);
    assert.ok(money >= 0, `família ${homeId} sem dinheiro negativo (R$ ${money})`);
  }
  const summary = economySummaryFor(world);
  assert.ok(summary.totalMoney > 0, "dinheiro total da cidade positivo");
  assert.ok(summary.prices.pao !== undefined, "preço do pão no resumo");
  assert.ok(Array.isArray(summary.carriers), "transportadores no resumo");
  assert.ok(summary.externalIn >= 0 && summary.externalOut >= 0, "livro-caixa externo no resumo");
}

// Tesouraria do povoado (calibragem da Fase A): com R$ 200 e a próxima obra
// (poço, R$ 150) por fazer, os serviços do mês não drenam a reserva da obra.
{
  const world = createWorld(20261211);
  world.secondCity = {
    id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
    foundedDay: 400, population: 16, founders: ["Alice", "Bob"], houses: 12,
    migrantsIn: 0, migrantsOut: 0, births: 0, mayorName: "Alice", mayorSinceDay: 400,
    treasury: 200, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {},
    salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400,
    specializationChanges: 0, specializationTransitionCostTotal: 0,
  };
  // Dia 1º do mês: imposto (+R$ 240) e serviços rodam antes das obras.
  world.day = 425;
  const log: string[] = [];
  advanceSecondCityServices(world, (message) => log.push(message));
  assert.ok(world.secondCity.treasury >= 150,
    `serviços não drenaram a reserva do poço: tesouraria R$ ${world.secondCity.treasury}`);
}

// 30 dias por ticks (aceitação do §6): dinheiro total não cresce sem
// produção e nenhuma família fica com dinheiro negativo.
{
  const world: WorldState = createWorld(20261211);
  const totalStart = totalCityMoney(world);
  const target = world.day + 30;
  while (world.day < target) tickWorld(world);
  const summary = balanceSummaryFor(world, 30);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `30 dias sem violar invariante: ${violations.join("; ")}`);
  const totalEnd = totalCityMoney(world);
  assert.ok(totalEnd <= totalStart + world.economy.externalIn + 0.01,
    `dinheiro total R$ ${Math.round(totalEnd)} <= início R$ ${Math.round(totalStart)} + entradas R$ ${Math.round(world.economy.externalIn)}`);
  for (const homeId of [...new Set(world.residents.map((resident) => resident.homeId))]) {
    const money = world.residents
      .filter((resident) => resident.alive && resident.homeId === homeId)
      .reduce((sum, resident) => sum + resident.money, 0);
    assert.ok(money >= 0, `família ${homeId} sem dinheiro negativo após 30 dias (R$ ${money})`);
  }
  assert.ok(summary.shortagesActive >= 0, "resumo de 30 dias com escassez contada");
  console.log(`[phaseC] 30 dias: dinheiro R$ ${Math.round(totalStart)} → R$ ${Math.round(totalEnd)} `
    + `(entrou R$ ${Math.round(world.economy.externalIn)} / saiu R$ ${Math.round(world.economy.externalOut)}) · `
    + `vivos ${summary.alive} · mais vendido: ${summary.topSellerWeek} · escassez ativa: ${summary.shortagesActive}`);
}

console.log("[phaseC] aceitação da Fase C: OK");
