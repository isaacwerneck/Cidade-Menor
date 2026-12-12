// Fase F — modelo final (PLANO-FINAL.md §9): invariantes novos, calibragem
// de gadgets, financiamento público, loop de sono/vigília, crescimento por
// ticks, história da cidade, camadas de mapa e estresse de performance.
// O teste longo (30 dias por ticks) roda duas vezes — economia e
// crescimento — e o estresse monta 500 bonecos: o arquivo inteiro leva
// ~1 minuto, como o balanceSweep.
import assert from "node:assert/strict";
import { createWorker } from "../../../client/src/workers/createWorker";
import { frameBudgetCheck } from "../../../client/src/workers/parts";
import { balanceSummaryFor, balanceViolationsFor, formatBalanceSummary, positionSummaryFor } from "../../../shared/balance";
import { economySummaryFor } from "../../../shared/economy";
import { milestoneKey, normalizeMilestones, populationMilestonesCrossed, recordMilestone, type CityMilestone } from "../../../shared/history";
import { growthSummaryFor } from "../../../shared/housing";
import { homeInteriorSlot, houseLotById, openNewBlock } from "../../../shared/layout";
import { appearanceForId } from "../../../shared/life";
import { housingDemandMarkersFor, shortageMarkersFor } from "../../../shared/mapLayers";
import { isWalkablePoint } from "../../../shared/navigation";
import type { Resident, WorldState } from "../../../shared/types";
import { tickEconomy, tickMarket } from "../economy/market";
import { advanceDay, createWorld, tickWorld } from "./world";

const noop = () => {};

// --- Ajudantes (mesmo padrão da Fase D) ---

/** Estoque cheio nos sítios (a obra não pode parar por falta de material
 *  quando o teste é sobre outro bloqueio). */
function stockUp(world: WorldState): void {
  const mata = world.factories.find((factory) => factory.id === "mata");
  const pedreira = world.factories.find((factory) => factory.id === "pedreira");
  if (mata) mata.inventory.madeira = 100;
  if (pedreira) pedreira.inventory.pedra = 100;
}

/** Enche todas as casas do kit (5 moradores cada), como world.test.ts.
 *  Clone profundo: spread raso compartilhava `position`/`path` entre os
 *  clones (cinco pessoas, um corpo só) e o invariante de distância
 *  media o fixture, não o modelo — achado da Fase L (v2.0.0). */
function fillHouses(world: WorldState, prefix: string, exceptHomeId?: string): void {
  const template = world.residents[0];
  let seq = 0;
  for (const house of world.houses) {
    if (house.id === exceptHomeId) continue;
    const current = world.residents.filter((r) => r.alive && r.homeId === house.id).length;
    for (let i = current; i < 5; i += 1) {
      seq += 1;
      world.residents.push({ ...structuredClone(template), id: `${prefix}-${house.id}-${seq}`, alive: true, homeId: house.id });
    }
  }
}

/** Casal jovem (25/26 anos) morando com os pais da noiva, sem vaga em
 *  nenhuma outra casa. Devolve o casal. */
function setupHomelessCouple(world: WorldState): { daughter: Resident; sonInLaw: Resident } {
  const mother = world.residents[0];
  const father = world.residents[1];
  fillHouses(world, "filler-f", mother.homeId);
  const daughter: Resident = {
    ...structuredClone(mother),
    id: "resident-couple-daughter-f",
    name: "Filha Casal F",
    sex: "F",
    ageYears: 25,
    birthDay: world.day - 25 * 365,
    parentIds: [mother.id, father.id],
    partnerId: "resident-couple-son-in-law-f",
    homeId: mother.homeId,
    jobFactoryId: "",
    alive: true,
    health: 90,
    lifespanYears: 90,
    movedOutDay: undefined,
  };
  const sonInLaw: Resident = {
    ...structuredClone(father),
    id: "resident-couple-son-in-law-f",
    name: "Genro Casal F",
    sex: "M",
    ageYears: 26,
    birthDay: world.day - 26 * 365,
    parentIds: [],
    partnerId: "resident-couple-daughter-f",
    homeId: mother.homeId,
    jobFactoryId: "",
    alive: true,
    health: 90,
    lifespanYears: 90,
    movedOutDay: undefined,
  };
  world.residents.push(daughter, sonInLaw);
  return { daughter, sonInLaw };
}

// --- 1. História da cidade: marcos puros (dedup, ordem, normalização) ---

{
  const milestones: CityMilestone[] = [];
  assert.equal(recordMilestone(milestones, 10, "primeira-casa", "Casa 8 entregue"), true, "primeiro registro entra");
  assert.equal(recordMilestone(milestones, 12, "primeira-casa", "Casa 8 entregue"), false, "mesmo marco não duplica");
  assert.equal(recordMilestone(milestones, 5, "primeira-turma", "Primeira turma formada"), true, "marco diferente entra e ordena");
  assert.deepEqual(milestones.map((item) => item.day), [5, 10], "marcos ordenados por dia");
  assert.equal(milestoneKey({ kind: "primeiro-professor", detail: "matematica" }),
    "primeiro-professor:matematica", "chave inclui o detalhe (uma por matéria)");
  const dirty = normalizeMilestones([
    { day: 3, kind: "populacao", label: "25 pessoas", detail: "25" },
    { day: 3, kind: "populacao", label: "25 pessoas", detail: "25" },
    { day: 0, kind: "fundacao", label: "x" },
    { day: 9, kind: "primeira-escassez", label: "y" },
  ]);
  assert.deepEqual(dirty.map((item) => item.day), [3, 9], "normaliza: dedup, descarta dia inválido, ordena");
  assert.deepEqual(populationMilestonesCrossed(24), [], "24 pessoas: nenhum marco");
  assert.deepEqual(populationMilestonesCrossed(25), [25], "25 pessoas: marco dos 25");
  assert.deepEqual(populationMilestonesCrossed(500), [25, 50, 100, 200, 500], "500 pessoas: todos os marcos");
}

// --- 2. Invariantes novos: adulteração pura aponta cada um ---

{
  // Mundo limpo: nenhum invariante novo dispara.
  const clean = createWorld(20261211);
  assert.deepEqual(balanceViolationsFor(clean, balanceSummaryFor(clean, clean.day)), [],
    "kit limpo não viola os invariantes novos");
  // Morador em casa em obra (não construída).
  const unbuilt = createWorld(20261211);
  unbuilt.houses.push({ ...unbuilt.houses[0], id: "casa-99", constructionProgress: 50, builtDay: 0 });
  unbuilt.residents[0].homeId = "casa-99";
  assert.ok(balanceViolationsFor(unbuilt, balanceSummaryFor(unbuilt, unbuilt.day))
    .some((item) => item.includes("não construída")), "morador em casa em obra viola");
  // Necessidade de moradia há +90 dias sem demanda registrada.
  const stale = createWorld(20261211);
  stale.day = 200;
  stale.growth.housingNeedSince = { "moradia:casa-1": 1 };
  assert.ok(balanceViolationsFor(stale, balanceSummaryFor(stale, stale.day))
    .some((item) => item.includes("sem demanda registrada")), "necessidade velha sem demanda viola");
  stale.growth.demands.push({
    id: "demanda-1", kind: "moradia", key: "moradia:casa-1", label: "Casa nova",
    detail: "aguardando", sinceDay: 1, status: "aguardando", familyHomeId: "casa-1",
  });
  assert.ok(!balanceViolationsFor(stale, balanceSummaryFor(stale, stale.day))
    .some((item) => item.includes("sem demanda registrada")), "demanda registrada limpa a necessidade");
  // Sobreposição: dois moradores no mesmo ponto, fora de casa, com ticks.
  const overlap = createWorld(20261211);
  overlap.tick = 100;
  for (const resident of overlap.residents.slice(0, 2)) {
    resident.location = "city";
    resident.state = "idle";
    resident.position = { x: 0, z: 0 };
  }
  const overlapSummary = balanceSummaryFor(overlap, overlap.day);
  assert.equal(positionSummaryFor(overlap).minPairDistanceM, 0, "par no mesmo ponto: distância 0");
  assert.ok(balanceViolationsFor(overlap, overlapSummary).some((item) => item.includes("uma da outra")),
    "sobreposição viola");
  // Dentro de footprint de prédio: morador fora de casa no centro do lote.
  const inside = createWorld(20261211);
  inside.tick = 100;
  const lot = houseLotById("casa-1")!;
  inside.residents[0].location = "city";
  inside.residents[0].state = "idle";
  inside.residents[0].position = { x: lot.x, z: lot.z };
  assert.ok(balanceViolationsFor(inside, balanceSummaryFor(inside, inside.day))
    .some((item) => item.includes("dentro de footprint")), "morador dentro do prédio viola");
  // Fundo municipal negativo.
  const fund = createWorld(20261211);
  fund.economy.municipalFund = -5;
  assert.ok(balanceViolationsFor(fund, balanceSummaryFor(fund, fund.day))
    .some((item) => item.includes("fundo municipal negativo")), "fundo negativo viola");
  fund.economy.municipalFund = 0;
  fund.economy.publicSubsidyTotal = -1;
  assert.ok(balanceViolationsFor(fund, balanceSummaryFor(fund, fund.day))
    .some((item) => item.includes("subsídio público negativo")), "subsídio negativo viola");
}

// --- 3. Loop de sono/vigília (Fase B): energia cheia não acorda de noite ---

{
  // Morador de turno diurno dormindo às 2h com energia 99: fica dormindo
  // em casa, no mesmo ponto, por 600 ticks (2h → 4h30). Antes da Fase F,
  // o `energy >= 98` o acordava e ele oscilava na porta a noite inteira.
  const night = createWorld(20261211);
  const sleeper = night.residents.find((r) => r.alive && r.shift !== "noite" && r.ageYears >= 18)!;
  const lot = houseLotById(sleeper.homeId)!;
  const householdIndex = night.residents
    .filter((r) => r.alive && r.homeId === sleeper.homeId)
    .findIndex((r) => r.id === sleeper.id);
  const slot = homeInteriorSlot(lot, householdIndex);
  sleeper.state = "sleeping";
  sleeper.location = "home";
  sleeper.insideId = sleeper.homeId;
  sleeper.position = { ...slot };
  sleeper.needs.energy = 99;
  sleeper.needs.hunger = 80;
  night.minuteOfDay = 120; // 2h
  for (let i = 0; i < 600; i += 1) tickWorld(night);
  assert.equal(sleeper.state, "sleeping", "de noite, com energia cheia, continua dormindo");
  assert.equal(sleeper.location, "home", "não saiu pela porta de noite");
  assert.deepEqual(sleeper.position, slot, "não oscilou na porta");
  // Controle: o mesmo morador dormindo às 15h com energia 99 acorda —
  // soneca da tarde, fora do horário de sono, ainda acorda.
  const day = createWorld(20261211);
  const napper = day.residents.find((r) => r.alive && r.shift !== "noite" && r.ageYears >= 18)!;
  const napLot = houseLotById(napper.homeId)!;
  const napIndex = day.residents
    .filter((r) => r.alive && r.homeId === napper.homeId)
    .findIndex((r) => r.id === napper.id);
  napper.state = "sleeping";
  napper.location = "home";
  napper.insideId = napper.homeId;
  napper.position = homeInteriorSlot(napLot, napIndex);
  napper.needs.energy = 99;
  napper.needs.hunger = 80;
  day.minuteOfDay = 900; // 15h
  // Acorda no primeiro tick (energia cheia fora do horário de sono) — no
  // tick seguinte ele já redecide e pode ir trabalhar, então o controle é
  // o primeiro tick: saiu de casa e está ocioso na rua.
  tickWorld(day);
  assert.equal(napper.location, "city", "de dia, com energia cheia, acorda e sai de casa");
  assert.equal(napper.state, "idle", "acordou ocioso, antes de redecidir");
}

// --- 4. Calibragem de gadgets (Fase C): teto semanal de 12 ---

{
  // Direto: 100 gadgets em estoque, 40 ciclos de mercado num dia — o
  // comprador externo leva 12 e para (3 ciclos × 4), não os 100.
  const world = createWorld(20261211);
  const oficina = world.factories.find((factory) => factory.id === "oficina")!;
  oficina.inventory.gadgets = 100;
  world.tick = 144;
  for (let i = 0; i < 40; i += 1) tickMarket(world, noop);
  assert.equal(100 - oficina.inventory.gadgets, 12, "teto semanal: 12 gadgets vendidos em 40 ciclos");
  assert.ok((world.economy.externalSoldWeek.gadgets ?? 0) <= 12, "contador semanal respeita o teto");
}

// --- 4b. Calibragem de energia (correção pós-revisão): teto semanal de 100 ---

{
  // Direto: 500 energia em estoque, 40 ciclos de mercado num dia — o
  // comprador externo leva 100 e para (17 ciclos × 6), não os 500. As
  // fábricas que consomem energia já estão abastecidas, para a compra
  // interna não roubar estoque da usina durante o teste.
  const world = createWorld(20261211);
  const usina = world.factories.find((factory) => factory.id === "usina")!;
  usina.inventory.energy = 500;
  for (const factory of world.factories) {
    if (factory.id !== "usina") factory.inventory.energy = 50;
  }
  world.tick = 144;
  for (let i = 0; i < 40; i += 1) tickMarket(world, noop);
  assert.equal(world.economy.externalSoldWeek.energy, 100, "teto semanal: 100 energia vendidas em 40 ciclos");
  assert.equal(500 - usina.inventory.energy, 100, "só a venda externa tirou energia da usina");
}

// --- 5. Economia por ticks, 30 dias: gadgets calibrados, fundo cobre o mês ---

{
  const world = createWorld(20261211);
  const publicStaff = world.residents.filter((r) => ["escola", "posto"].includes(r.jobFactoryId));
  const moneyBefore = new Map(publicStaff.map((r) => [r.id, r.money]));
  const residentsBefore = world.residents.reduce((sum, r) => sum + r.money, 0);
  for (let i = 0; i < 30 * 5760; i += 1) tickWorld(world);
  const summary = balanceSummaryFor(world, 30);
  const violations = balanceViolationsFor(world, summary);
  assert.deepEqual(violations, [], `30 dias por ticks: invariantes quebrados — ${violations.join("; ")}`);
  const oficina = world.factories.find((factory) => factory.id === "oficina")!;
  assert.ok(oficina.money < 20000,
    `oficina calibrada: R$ ${Math.round(oficina.money)} em 30 dias (Fase C: R$ 109.620)`);
  assert.ok((world.economy.externalSoldWeek.gadgets ?? 0) <= 12, "vendas de gadgets da semana dentro do teto");
  assert.ok(world.economy.publicSubsidyTotal > 0, "subsídio público pagou salários (escola/posto sem receita)");
  assert.ok(world.economy.municipalFund >= 0, "fundo nunca negativo");
  for (const staff of publicStaff) {
    assert.ok(staff.money - (moneyBefore.get(staff.id) ?? 0) >= 1000,
      `${staff.name} (${staff.jobFactoryId}) ganhou menos de R$ 1.000 em 30 dias: R$ ${Math.round(staff.money - (moneyBefore.get(staff.id) ?? 0))}`);
  }
  assert.ok(summary.totalResidentMoney > residentsBefore, "moradores ganharam dinheiro em 30 dias");
  assert.ok(world.milestones.some((m) => m.kind === "primeira-escassez"), "primeira escassez registrada na história");
  assert.ok(world.milestones.some((m) => m.kind === "fundacao"), "fundação registrada na história");
  console.log(`[F-30d] ${formatBalanceSummary(summary)} — oficina R$ ${Math.round(oficina.money)}, repasse R$ ${Math.round(world.economy.lastRepasseAmount ?? 0)}, fundo R$ ${Math.round(world.economy.municipalFund)}, subsídios R$ ${Math.round(world.economy.publicSubsidyTotal)}`);
}

// --- 6. Financiamento público: repasse mensal, sem pagar duas vezes ---

{
  const world = createWorld(20261211);
  tickEconomy(world, noop);
  const firstRepasse = world.economy.lastRepasseAmount ?? 0;
  assert.ok(firstRepasse > 0, "repasse do dia 1 existe");
  assert.equal(world.economy.municipalFund, firstRepasse, "fundo recebe o repasse do dia 1");
  assert.ok(world.economy.externalIn >= firstRepasse, "repasse conta como dinheiro de fora");
  // Segunda chamada no mesmo mês: sem repasse novo.
  world.economy.lastPriceDay = world.day - 1;
  tickEconomy(world, noop);
  assert.equal(world.economy.municipalFund, firstRepasse, "sem repasse duplo no mesmo mês");
  assert.equal(world.economy.lastRepasseAmount, firstRepasse, "valor do repasse não muda no mês");
  // Virada de mês: segundo repasse.
  world.day = 32;
  world.month = 2;
  world.economy.lastPriceDay = 31;
  tickEconomy(world, noop);
  assert.ok(world.economy.municipalFund > firstRepasse, "repasse novo na virada do mês");
  assert.equal(world.economy.lastSubsidyMonthKey, world.year * 12 + world.month, "mês do repasse registrado");
  // Subsídio direto: escola sem caixa + fundo com dinheiro → professor pago.
  const world2 = createWorld(20261211);
  tickEconomy(world2, noop); // repasse do dia 1
  const escola = world2.factories.find((factory) => factory.id === "escola")!;
  escola.money = 0;
  const professor = world2.residents.find((r) => r.jobFactoryId === "escola")!;
  const fundBefore = world2.economy.municipalFund;
  const moneyBefore = professor.money;
  // Professor trabalhando às 9h: 240 ticks = 1 h simulada de salário.
  professor.state = "working";
  professor.location = "factory";
  professor.insideId = "escola";
  professor.needs.energy = 80;
  professor.needs.hunger = 80;
  world2.minuteOfDay = 540; // 9h
  world2.tick = 239; // próximo tick é múltiplo de 240 (hora do salário)
  tickWorld(world2);
  assert.ok(professor.money > moneyBefore, "professor recebeu mesmo com a escola zerada");
  assert.ok(world2.economy.municipalFund < fundBefore, "fundo cobriu a diferença");
  assert.ok(world2.economy.publicSubsidyTotal > 0, "subsídio contabilizado");
}

// --- 7. Crescimento por ticks: demanda → obra → entrega → mudança ---

{
  const world = createWorld(777);
  stockUp(world);
  const { daughter, sonInLaw } = setupHomelessCouple(world);
  for (let i = 0; i < 30 * 5760; i += 1) tickWorld(world);
  const demand = world.growth.demands.find((item) => item.kind === "moradia");
  assert.ok(demand, "demanda de moradia registrada por ticks");
  assert.equal(demand.status, "atendida", "demanda atendida em 30 dias por ticks");
  const project = world.growth.projects.find((item) => item.kind === "casa");
  assert.ok(project, "obra de casa encomendada por ticks");
  const house = world.houses.find((item) => item.id === project.houseId);
  assert.ok(house && house.constructionProgress === 100 && house.builtDay > 0, "casa entregue por ticks");
  assert.equal(daughter.homeId, project.houseId, "a noiva se mudou para a casa nova");
  assert.equal(sonInLaw.homeId, project.houseId, "o noivo se mudou junto");
  assert.ok(world.milestones.some((m) => m.kind === "primeira-casa"), "primeira casa registrada na história");
  assert.deepEqual(balanceViolationsFor(world, balanceSummaryFor(world, world.day)), [],
    "nenhum invariante quebrado pela obra por ticks");
}

// --- 8. Camadas de mapa (Fase F): escassez e demanda de moradia ---

{
  const markers = shortageMarkersFor([
    { item: "madeira", factoryId: "mata", factoryName: "Mata", sinceDay: 12, cause: "estoque zerado" },
  ]);
  assert.equal(markers.length, 1, "uma escassez, um marcador");
  assert.equal(markers[0].factoryId, "mata", "marcador na fábrica parada");
  assert.equal(markers[0].sinceDay, 12, "marcador diz desde quando");
  assert.equal(markers[0].cause, "estoque zerado", "marcador diz a causa");
  assert.equal(shortageMarkersFor([
    { item: "x", factoryId: "inexistente", factoryName: "?", sinceDay: 1, cause: "?" },
  ]).length, 0, "fábrica sem lote no layout não ganha marcador");
  const demands = housingDemandMarkersFor([
    { kind: "moradia", key: "k1", label: "Casa nova", detail: "d", sinceDay: 5, status: "aguardando", familyHomeId: "casa-1" },
  ]);
  assert.equal(demands.length, 1, "uma demanda, um marcador");
  assert.equal(demands[0].x, houseLotById("casa-1")!.x, "marcador na casa da família que espera");
  assert.equal(demands[0].sinceDay, 5, "marcador diz desde quando");
  assert.equal(housingDemandMarkersFor([
    { kind: "moradia", key: "k2", label: "x", detail: "d", sinceDay: 1, status: "atendida", familyHomeId: "casa-1" },
  ]).length, 0, "demanda atendida some do mapa");
  assert.equal(housingDemandMarkersFor([
    { kind: "moradia", key: "k3", label: "x", detail: "d", sinceDay: 1, status: "aguardando" },
  ]).length, 0, "demanda sem casa não ganha marcador");
}

// --- 9. HUD final: os resumos expõem tudo que o painel mostra ---

{
  const world = createWorld(20261211);
  advanceDay(world, noop);
  // Preços só existem depois do primeiro dia de economia (tickEconomy) —
  // o resumo é lido depois de um dia simulado, como no HUD.
  tickEconomy(world, noop);
  const eco = economySummaryFor(world);
  assert.ok(Number.isFinite(eco.municipalFund), "resumo da economia expõe o fundo municipal");
  assert.ok("lastRepasseAmount" in eco, "resumo da economia expõe o último repasse");
  assert.ok(Number.isFinite(eco.publicSubsidyTotal), "resumo da economia expõe os subsídios pagos");
  assert.ok(Array.isArray(eco.shortages) && Array.isArray(eco.carriers), "resumo da economia expõe escassez e carregadores");
  assert.ok(Object.keys(eco.prices).length > 0, "resumo da economia expõe preços");
  const growth = growthSummaryFor({
    demands: world.growth.demands, projects: world.growth.projects,
    schoolRooms: world.factories.find((f) => f.id === "escola")?.machines.length ?? 0,
    schoolStudents: world.residents.filter((r) => r.alive && r.ageYears >= 6 && r.ageYears < 18).length,
    schoolTeachers: world.residents.filter((r) => r.alive && r.jobFactoryId === "escola").length,
    college: world.growth.college,
    collegeStudents: world.residents.filter((r) => r.alive && r.higherTrack === "faculdade").length,
    openSubjects: [],
  });
  assert.ok(Array.isArray(growth.demandsWaiting), "resumo de crescimento expõe as demandas");
  assert.ok(Array.isArray(growth.projects), "resumo de crescimento expõe as obras");
  const bal = balanceSummaryFor(world, world.day);
  for (const field of ["familiesWithoutHouse", "staleHousingNeeds", "minPairDistanceM", "municipalFund", "publicSubsidyTotal"] as const) {
    assert.ok(field in bal, `resumo de balanceamento expõe ${field}`);
  }
  assert.equal(world.milestones[0].kind, "fundacao", "primeiro marco é a fundação");
  // Correção pós-revisão (§9.4): a matéria só abre com prédio da
  // faculdade E professor — o kit tem professor, mas sem prédio nenhum
  // marco de primeiro professor existe no dia 1.
  assert.ok(!world.milestones.some((m) => m.kind === "primeiro-professor"),
    "sem faculdade, nenhum marco de primeiro professor no dia 1");
  // Com o prédio entregue, a matéria abre e o marco registra no dia.
  world.growth.college.buildingDeliveredDay = world.day;
  advanceDay(world, noop);
  assert.ok(world.milestones.some((m) => m.kind === "primeiro-professor"),
    "com a faculdade entregue, o primeiro professor registra o marco");
}

// --- 10. Estresse: 500 pessoas, 3 quarteirões (PLANO-FINAL §8.4) ---

function buildStressWorld(seed: number, extra: number): WorldState {
  const world = createWorld(seed);
  // 3 quarteirões novos abertos (a cidade cresce para receber 500 pessoas).
  for (let i = 0; i < 3; i += 1) openNewBlock();
  const template = world.residents[0];
  let placed = 0;
  let col = 0;
  let row = 0;
  // Grade fina (5×8 m) só em pontos caminháveis: ninguém nasce dentro de
  // lote nem de prédio — o invariante de posição mede o modelo, não o
  // fixture (colocar gente no quintal e medir "dentro do prédio" seria
  // trapaça ao contrário: o morador andaria em linha reta por cima da casa).
  while (placed < extra) {
    const x = -190 + col * 5;
    const z = -140 + row * 8;
    col += 1;
    if (col >= 77) { col = 0; row += 1; }
    if (row >= 36) break;
    if (!isWalkablePoint(x, z)) continue;
    world.residents.push({
      ...structuredClone(template),
      id: `resident-stress-${placed}`,
      name: `Estresse ${placed}`,
      ageYears: 25,
      birthDay: world.day - 25 * 365,
      parentIds: [],
      partnerId: undefined,
      homeId: world.houses[placed % world.houses.length].id,
      jobFactoryId: "",
      alive: true,
      money: 100,
      state: "idle",
      location: "city",
      insideId: undefined,
      position: { x, z },
      destination: undefined,
      thought: "Teste de estresse",
      nextDecisionTick: world.tick + (placed % 120),
    });
    placed += 1;
  }
  return world;
}

function measureTicks(world: WorldState, ticks: number): { mean: number; p95: number; max: number } {
  const times: number[] = [];
  for (let i = 0; i < ticks; i += 1) {
    const start = performance.now();
    tickWorld(world);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    mean: times.reduce((sum, t) => sum + t, 0) / times.length,
    p95: times[Math.floor(times.length * 0.95)],
    max: times[times.length - 1],
  };
}

{
  // Orçamento de triângulos (§8.4): 200 pessoas em alta e 500 em baixa.
  assert.equal(frameBudgetCheck(200, "alto").withinBudget, true, "200 pessoas em alta dentro do orçamento");
  assert.equal(frameBudgetCheck(500, "baixo").withinBudget, true, "500 pessoas em baixa dentro do orçamento");
  assert.equal(frameBudgetCheck(500, "baixo").triangles, 487400, "500 em baixa: 487.400 triângulos");
  // Montagem da cena: 500 bonecos de uma vez.
  const mountWorld = buildStressWorld(20261211, 480);
  assert.equal(mountWorld.residents.filter((r) => r.alive).length, 500, "mundo de estresse tem 500 vivos");
  const mountStart = performance.now();
  for (const resident of mountWorld.residents.filter((r) => r.alive)) {
    createWorker(0xffcc80, "", resident.appearance ?? appearanceForId(resident.id), resident.outfit,
      { ageYears: resident.ageYears, profession: resident.profession });
  }
  const mountMs = performance.now() - mountStart;
  assert.ok(mountMs < 1000, `montar 500 bonecos levou ${Math.round(mountMs)} ms (teto 1.000 ms)`);
  // Tick do servidor: 200 e 500 pessoas, todo mundo decidindo e andando.
  // Orçamento do servidor: 250 ms/tick em 1×. Em 6× o orçamento por tick
  // é ~41,7 ms — com 500 pessoas a média passa disso (ver relatório), e
  // o teste cobra só o 1× aqui; o 6× com 500 fica registrado como limite.
  for (const target of [200, 500] as const) {
    const world = target === 500 ? mountWorld : buildStressWorld(20261211, target - 20);
    const stats = measureTicks(world, 120);
    const pos = positionSummaryFor(world);
    assert.ok(stats.max < 250, `${target} pessoas: tick mais lento ${stats.max.toFixed(1)} ms passa do orçamento de 1× (250 ms)`);
    assert.ok(stats.mean < 100, `${target} pessoas: tick médio ${stats.mean.toFixed(1)} ms acima de 100 ms`);
    assert.ok(pos.minPairDistanceM >= 0.7, `${target} pessoas: menor distância ${pos.minPairDistanceM.toFixed(2)} m abaixo de 0,7 m`);
    assert.equal(pos.residentsInsideBuildings, 0, `${target} pessoas: ${pos.residentsInsideBuildings} dentro de prédio`);
    console.log(`[F-estresse] ${target} pessoas: tick médio ${stats.mean.toFixed(1)} ms · p95 ${stats.p95.toFixed(1)} ms · máx ${stats.max.toFixed(1)} ms · menor distância ${pos.minPairDistanceM.toFixed(2)} m · dentro de prédio ${pos.residentsInsideBuildings}`);
  }
  console.log(`[F-estresse] montar 500 bonecos: ${Math.round(mountMs)} ms`);
  // O fixture de estresse viola a capacidade das casas por desenho (500
  // pessoas em 7 casas do kit) — o invariante de ocupação não é cobrado
  // aqui; o que vale é posição e tick. Sem essa nota, o número pareceria
  // um invariante quebrado escondido.
}

console.log("phase F test passed");
