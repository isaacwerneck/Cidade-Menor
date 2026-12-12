// Reputação da fábrica (v0.63.0, Fase 4, RF-33): a marca nasce do
// desempenho da equipe — todo dia 1º a reputação (0–100, padrão 50)
// anda com a média de desempenho de quem trabalha na fábrica, e só a
// mudança de faixa (ruim/regular/boa/excelente) entra na linha do tempo.
// A reputação influencia a contratação: fábrica excelente afrouxa a
// prova em 5 pontos, fábrica ruim aperta em 5, e na mudança de carreira
// quem troca de fábrica prefere a de maior reputação no mesmo nível.
import assert from "node:assert/strict";
import { advanceDay, advanceFactoryReputation, advanceJobMarket, createWorld, migrateWorld } from "./world";
import {
  examThresholdWithReputation, normalizeReputation, reputationAfter, reputationDeltaFor, reputationLabelFor,
} from "../../../shared/reputation";
import { applicationDueToday, examScoreFor } from "../../../shared/life";

// Regras puras: faixas, delta mensal, clamp e limiar da prova.
assert.equal(reputationLabelFor(0), "ruim", "0 é ruim");
assert.equal(reputationLabelFor(29), "ruim", "29 ainda é ruim");
assert.equal(reputationLabelFor(30), "regular", "30 vira regular");
assert.equal(reputationLabelFor(49), "regular", "49 ainda é regular");
assert.equal(reputationLabelFor(50), "boa", "50 vira boa");
assert.equal(reputationLabelFor(69), "boa", "69 ainda é boa");
assert.equal(reputationLabelFor(70), "excelente", "70 vira excelente");
assert.equal(reputationLabelFor(100), "excelente", "100 é excelente");
assert.equal(reputationLabelFor(Number.NaN), "regular", "reputação inválida cai em regular");
assert.equal(reputationDeltaFor(null), 0, "sem equipe a reputação não muda");
assert.equal(reputationDeltaFor(90), 3, "equipe 90 sobe 3");
assert.equal(reputationDeltaFor(80), 3, "equipe 80 sobe 3");
assert.equal(reputationDeltaFor(79), 1, "equipe 79 sobe 1");
assert.equal(reputationDeltaFor(70), 1, "equipe 70 sobe 1");
assert.equal(reputationDeltaFor(69), 0, "equipe 69 fica");
assert.equal(reputationDeltaFor(55), 0, "equipe 55 fica");
assert.equal(reputationDeltaFor(54), -1, "equipe 54 cai 1");
assert.equal(reputationDeltaFor(45), -1, "equipe 45 cai 1");
assert.equal(reputationDeltaFor(44), -3, "equipe 44 cai 3");
assert.equal(reputationDeltaFor(0), -3, "equipe 0 cai 3");
assert.equal(reputationAfter(50, 3), 53, "50 + 3 = 53");
assert.equal(reputationAfter(99, 3), 100, "reputação presa a 100");
assert.equal(reputationAfter(1, -3), 0, "reputação presa a 0");
assert.equal(reputationAfter(Number.NaN, 3), 53, "reputação inválida parte do padrão 50");
assert.equal(examThresholdWithReputation(50, 80), 45, "excelente afrouxa 5");
assert.equal(examThresholdWithReputation(50, 70), 45, "70 já é excelente");
assert.equal(examThresholdWithReputation(50, 69), 50, "69 não afrouxa");
assert.equal(examThresholdWithReputation(50, 20), 55, "ruim aperta 5");
assert.equal(examThresholdWithReputation(50, 29), 55, "29 ainda é ruim");
assert.equal(examThresholdWithReputation(50, 30), 50, "30 não aperta");
assert.equal(examThresholdWithReputation(35, 100), 30, "ajudante com excelente: 35 → 30");
assert.equal(examThresholdWithReputation(70, 0), 75, "especialista com ruim: 70 → 75");
assert.equal(normalizeReputation(50), 50, "50 fica 50");
assert.equal(normalizeReputation(150), 100, "150 é preso a 100");
assert.equal(normalizeReputation(-5), 0, "-5 é preso a 0");
assert.equal(normalizeReputation(Number.NaN), 50, "NaN vira o padrão 50");
assert.equal(normalizeReputation("alta"), 50, "texto vira o padrão 50");
assert.equal(normalizeReputation(undefined), 50, "ausente vira o padrão 50");

// Migração v42 (Fase A): save antigo não migra — migrateWorld retorna null.
// (A normalização de reputação não existe mais: o migrateWorld v1 só espalha
// o save e corrige campos de topo.)
const legacyV42 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV42.version = 42;
assert.equal(migrateWorld(legacyV42), null, "save v42 não migra");
// Reputação inicial do kit: toda fábrica nasce em 50.
assert.ok(createWorld().factories.every((factory) => factory.reputation === 50),
  "kit nasce com reputação 50 em todas as fábricas");

// Reputação mensal: equipe nota 90 sobe 3 no dia 1º, não muda fora do
// dia 1º, fábrica sem equipe não muda e só a mudança de faixa gera evento.
const reputationWorld = createWorld();
reputationWorld.day = 1;
const usina = reputationWorld.factories.find((factory) => factory.id === "usina")!;
for (const resident of reputationWorld.residents) {
  if (resident.jobFactoryId === "usina") resident.performance = 90;
  else resident.performance = 60;
}
advanceFactoryReputation(reputationWorld, () => {});
assert.equal(usina.reputation, 53, "equipe 90 sobe 3 no dia 1º");
reputationWorld.day = 2;
advanceFactoryReputation(reputationWorld, () => {});
assert.equal(usina.reputation, 53, "fora do dia 1º a reputação não muda");
reputationWorld.day = 32;
for (const resident of reputationWorld.residents) {
  if (resident.jobFactoryId === "usina") resident.jobFactoryId = "";
}
advanceFactoryReputation(reputationWorld, () => {});
assert.equal(usina.reputation, 53, "fábrica sem equipe não muda");
const bandWorld = createWorld();
bandWorld.day = 1;
const oficina = bandWorld.factories.find((factory) => factory.id === "oficina")!;
oficina.reputation = 69;
for (const resident of bandWorld.residents) {
  resident.performance = resident.jobFactoryId === "oficina" ? 90 : 60;
}
const bandLogs: string[] = [];
advanceFactoryReputation(bandWorld, (message) => bandLogs.push(message));
assert.equal(oficina.reputation, 72, "69 + 3 cruza para excelente");
assert.equal(bandLogs.length, 1, "mudança de faixa gera 1 evento");
assert.ok(bandLogs[0].includes("excelente"), "evento cita a faixa nova");

// Limiar da prova com reputação: procura um (morador, dia) com nota
// entre 55 e 59 na Escola (limiar base 60) e candidatura nesse dia —
// a faixa 55–59 discrimina o ajuste de −5 da reputação 90. (A enfermeira
// do posto é o caso da seed padrão: dia 7, nota 57 na Escola e 48 no
// Posto, então com reputação 50 ela não passa em nenhum dos dois.)
const probeWorld = createWorld();
let hireCase: { residentId: string; day: number; score: number } | null = null;
for (let day = 1; day <= 90 && !hireCase; day++) {
  for (const resident of probeWorld.residents) {
    if (resident.profession !== "tecnico" && resident.profession !== "especialista") continue;
    if (!applicationDueToday(resident.id, day)) continue;
    const score = examScoreFor({
      id: resident.id, factoryId: "escola", day,
      diligence: resident.personality.diligence,
      profession: resident.profession, requiredProfession: "tecnico",
    });
    if (score >= 55 && score < 60) {
      hireCase = { residentId: resident.id, day, score };
      break;
    }
  }
}
assert.ok(hireCase, "existe candidato na faixa 55–59 em 90 dias");
const { residentId: hireId, day: hireDay, score: hireScore } = hireCase;
const setupHireWorld = (reputation: number) => {
  const world = createWorld();
  world.day = hireDay;
  world.factories.find((factory) => factory.id === "escola")!.reputation = reputation;
  for (const resident of world.residents) {
    resident.examCooldownUntilDay = resident.id === hireId ? 0 : hireDay + 30;
  }
  const displaced = world.residents.find(
    (resident) => resident.jobFactoryId === "escola" && resident.id !== hireId,
  );
  if (displaced) displaced.jobFactoryId = "";
  const target = world.residents.find((resident) => resident.id === hireId)!;
  target.jobFactoryId = "";
  target.wagePerHour = 0;
  // Escola (Fase D, §3.1): o posto exige a habilidade de ensino — sem ela,
  // a vaga nem entra no sorteio e o teste mediria o filtro, não a reputação.
  if (!target.skills.includes("ensino")) target.skills = [...target.skills, "ensino"];
  return { world, target };
};
const { world: goodRepWorld, target: goodRepTarget } = setupHireWorld(90);
advanceJobMarket(goodRepWorld, () => {});
assert.equal(goodRepTarget.jobFactoryId, "escola",
  `com reputação 90 o limiar cai para 55 e a nota ${hireScore} passa`);
const { world: plainRepWorld, target: plainRepTarget } = setupHireWorld(50);
const failLogs: string[] = [];
advanceJobMarket(plainRepWorld, (message) => failLogs.push(message));
assert.equal(plainRepTarget.jobFactoryId, "", "com reputação 50 o limiar 60 reprova a mesma nota");
assert.equal(plainRepTarget.examCooldownUntilDay, hireDay + 30, "reprovação entra em cooldown de 30 dias");
assert.ok(failLogs.some((message) => message.includes("precisava de 60")),
  "a reprovação cita o limiar base 60");

// Mobilidade por reputação: no mesmo nível técnico, a escola
// (reputação 90) escolhe antes do posto (50); o técnico da Usina
// troca para a escola, não para o posto.
const moveWorld = createWorld();
const mover = moveWorld.residents.find((resident) => resident.jobFactoryId === "usina")!;
mover.profession = "tecnico";
mover.personality.diligence = 0.9;
// A escola exige ensino (Fase D, §3.1); o posto exige saúde — o teste é
// sobre a reputação escolher primeiro, então o candidato precisa das duas.
mover.skills = ["ensino", "saude"];
let moveDay = 1;
while (!applicationDueToday(mover.id, moveDay)) moveDay++;
moveWorld.day = moveDay;
moveWorld.factories.find((factory) => factory.id === "escola")!.reputation = 90;
moveWorld.factories.find((factory) => factory.id === "posto")!.reputation = 50;
for (const factoryId of ["escola", "posto"]) {
  const worker = moveWorld.residents.find((resident) => resident.jobFactoryId === factoryId)!;
  worker.jobFactoryId = "";
  worker.examCooldownUntilDay = moveDay + 30;
}
for (const resident of moveWorld.residents) {
  resident.examCooldownUntilDay = resident.id === mover.id ? 0 : moveDay + 30;
}
advanceJobMarket(moveWorld, () => {});
assert.equal(mover.jobFactoryId, "escola",
  "no mesmo nível, a maior reputação escolhe primeiro");

// Fumaça: 5 dias de simulação mantêm a versão e a reputação em [0, 100].
const simWorld = createWorld(777);
for (let day = 0; day < 5; day++) advanceDay(simWorld, () => {});
assert.equal(simWorld.version, 1);
for (const factory of simWorld.factories) {
  assert.ok(factory.reputation >= 0 && factory.reputation <= 100,
    `reputação da ${factory.name} sempre em [0, 100]`);
}

console.log(JSON.stringify({
  hireScore, hireDay, moveDay,
  usinaReputation: usina.reputation, oficinaReputation: oficina.reputation,
}));
console.log("factory reputation test passed");
