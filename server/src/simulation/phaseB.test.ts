import assert from "node:assert/strict";
import type { WorldState } from "../../../shared/types";
import { createWorld, migrateWorld, tickWorld } from "./world";
import { tickResidents } from "../agents/residents";
import {
  cityLayout, doorForLot, factoryDoor, homeDoor, houseLotById, isInsideLotBuilding,
  isOnSidewalk, lotById, queueSlotsFor, schoolDoor,
} from "../../../shared/layout";
import {
  collisionRadiusFor, findPath, isRouteWalkable, isWalkablePoint,
  MIN_PAIR_DISTANCE_M, separateBodies,
} from "../../../shared/navigation";

// Testes de aceitação da Fase B (PLANO-FINAL.md §5, v1.0.0): ruas e
// calçadas como dados (sem atalho por lote), colisão pessoa–pessoa,
// entrar/sair de verdade pela porta, filas de verdade e mapa maior.
// O teste longo (30 dias por ticks) roda a simulação real e audita cada
// tick: zero pares a menos de 0,7 m fora de fila, zero pessoas fora de
// casa dentro de footprint de prédio, e tick sem travar com 20 andando.

// Regras puras: raio de colisão, filas e caminhabilidade.
{
  assert.equal(collisionRadiusFor("resident-1", 8), 0.35, "criança tem raio 0,35 m");
  assert.equal(collisionRadiusFor("resident-1", 15), 0.38, "adolescente tem raio 0,38 m");
  const adultRadius = collisionRadiusFor("resident-1", 30);
  assert.ok(adultRadius >= 0.4 && adultRadius <= 0.45, "adulto tem raio 0,40–0,45 m");
  assert.equal(collisionRadiusFor("resident-1", 30), adultRadius, "raio é determinístico por id");

  // Filas: vagas marcadas no chão da calçada, 0,9 m uma da outra (mais que
  // os 0,7 m mínimos), vaga 0 na frente, junto à porta.
  for (const buildingId of ["mercado", "padaria", "escola"]) {
    const slots = queueSlotsFor(buildingId);
    assert.ok(slots.length >= 3, `fila ${buildingId} tem vagas`);
    for (let index = 1; index < slots.length; index += 1) {
      const gap = Math.hypot(slots[index].x - slots[index - 1].x, slots[index].z - slots[index - 1].z);
      assert.ok(gap >= 0.9 - 0.001, `vagas da fila ${buildingId} a 0,9 m`);
    }
    for (const slot of slots) {
      assert.ok(isOnSidewalk(slot.x, slot.z), `vaga da fila ${buildingId} na calçada`);
      assert.ok(isWalkablePoint(slot.x, slot.z), `vaga da fila ${buildingId} é caminhável`);
    }
  }

  // Caminhabilidade: porta é caminho; miolo de lote e de sítio não é.
  for (const lot of [lotById("casa-1")!, lotById("mercado")!, lotById("escola")!]) {
    assert.ok(isWalkablePoint(doorForLot(lot).x, doorForLot(lot).z), `porta ${lot.id} é caminhável`);
    assert.equal(isWalkablePoint(lot.x, lot.z), false, `miolo do lote ${lot.id} não é caminho`);
  }
  assert.ok(isWalkablePoint(0, 10), "praça é caminhável fora da fonte");
  assert.equal(isWalkablePoint(0, 0), false, "fonte no centro da praça não é caminho");

  // Todo trabalhador vai de casa ao trabalho só por rua/calçada, e a rota
  // termina exatamente na porta da fábrica.
  const kitWorld = createWorld(20261211);
  for (const resident of kitWorld.residents) {
    if (!resident.jobFactoryId) continue;
    const factory = cityLayout.factories.find((item) => item.id === resident.jobFactoryId)!;
    const door = factoryDoor(factory);
    const route = findPath(homeDoor(houseLotById(resident.homeId)!), door);
    assert.ok(route.length > 0, `${resident.name} tem rota casa→trabalho`);
    assert.ok(isRouteWalkable(homeDoor(houseLotById(resident.homeId)!), route),
      `${resident.name} vai de casa ao trabalho só por rua/calçada`);
    assert.deepEqual(route[route.length - 1], door, `${resident.name} chega exatamente na porta`);
  }
}

// Separação pura: coincidência exata, âncora de fila e empurrão bloqueado.
{
  const bodies = [
    { x: 0, z: -21, radius: 0.4, anchored: false },
    { x: 0, z: -21, radius: 0.4, anchored: false },
  ];
  assert.equal(separateBodies(bodies, isWalkablePoint), 0, "coincidência exata se resolve");
  assert.ok(Math.hypot(bodies[0].x - bodies[1].x, bodies[0].z - bodies[1].z) >= MIN_PAIR_DISTANCE_M,
    "par separado fica a 0,7 m ou mais");
  assert.ok(bodies.every((body) => isWalkablePoint(body.x, body.z)), "separação não joga ninguém fora do caminho");

  // Âncora (fila) não se move; o outro lado assume o empurrão todo.
  const queued = [
    { x: 48, z: 25.5, radius: 0.4, anchored: true },
    { x: 48.4, z: 25.5, radius: 0.4, anchored: false },
  ];
  assert.equal(separateBodies(queued, isWalkablePoint), 0, "fila com intruso se resolve");
  assert.deepEqual([queued[0].x, queued[0].z], [48, 25.5], "âncora da fila não se move");
  assert.ok(Math.hypot(queued[0].x - queued[1].x, queued[0].z - queued[1].z) >= MIN_PAIR_DISTANCE_M,
    "intruso é empurrado para longe da fila");
}

// Entrar e sair de verdade: escola, trabalho e casa.
{
  const log = (_message: string) => {};
  // Escola: o aluno espera na fila, entra NA porta e sai para a calçada.
  const schoolWorld = createWorld(20261211);
  schoolWorld.minuteOfDay = 8 * 60;
  const students = schoolWorld.residents.filter((r) => r.ageYears >= 6 && r.ageYears < 18);
  assert.equal(students.length, 2, "kit tem 2 escolares");
  for (const student of students) {
    student.state = "idle";
    student.location = "city";
    student.position = { ...homeDoor(houseLotById(student.homeId)!) };
    student.nextDecisionTick = 0;
  }
  let schoolGuard = 0;
  while (!students.every((s) => s.state === "studying") && schoolGuard < 3000) {
    tickResidents(schoolWorld, log);
    schoolGuard += 1;
  }
  assert.ok(students.every((s) => s.state === "studying"), "alunos entram na escola em horário de aula");
  for (const student of students) {
    assert.equal(student.location, "school", "dentro da escola, location é school");
    assert.equal(student.insideId, "escola", "dentro da escola, insideId é a escola");
    assert.ok(isInsideLotBuilding(student.position.x, student.position.z),
      "aluno estudando está dentro da pegada da escola");
  }
  schoolWorld.minuteOfDay = 12.5 * 60;
  let exitGuard = 0;
  while (!students.every((s) => s.location === "city") && exitGuard < 3000) {
    tickResidents(schoolWorld, log);
    exitGuard += 1;
  }
  assert.ok(students.every((s) => s.location === "city"), "alunos saem da escola ao fim da aula");
  for (const student of students) {
    const door = schoolDoor();
    assert.ok(Math.hypot(student.position.x - door.x, student.position.z - door.z) < 25,
      "aluno sai para a calçada em frente à escola");
    assert.equal(student.insideId, undefined, "fora da escola, sem insideId");
  }

  // Trabalho: entra pela porta do local e sai pela mesma porta.
  const workWorld = createWorld(20261211);
  workWorld.minuteOfDay = 9 * 60;
  const worker = workWorld.residents.find((r) => r.jobFactoryId === "usina")!;
  worker.shift = "manha";
  worker.state = "idle";
  worker.location = "city";
  worker.position = { ...homeDoor(houseLotById(worker.homeId)!) };
  worker.nextDecisionTick = 0;
  worker.needs.energy = 90;
  worker.needs.hunger = 90;
  let workGuard = 0;
  while ((worker.state as string) !== "working" && workGuard < 5000) {
    // O tick precisa andar (Fase F — teste instável pré-existente): o
    // `tickResidents` direto não avança `world.tick`, então quem escolhia
    // lazer na primeira decisão ficava na praça para sempre
    // (`actionUntilTick` nunca chegava) e o teste dependia de a primeira
    // decisão ser "trabalhar" — trabalho e lazer empatam em ~60 pontos
    // para este operador, era cara ou coroa. Com o tick andando, ele
    // sai do lazer, redecide e o trabalho vence (lazer/social caem
    // quando diversão e social enchem).
    workWorld.tick += 1;
    tickResidents(workWorld, log);
    workGuard += 1;
  }
  assert.equal(worker.state, "working", "operador entra na usina em horário de turno");
  assert.equal(worker.location, "factory", "trabalhando, location é factory");
  assert.equal(worker.insideId, "usina", "trabalhando, insideId é a usina");
  assert.ok(isInsideLotBuilding(worker.position.x, worker.position.z),
    "operador trabalhando está dentro da pegada da usina");
  worker.needs.energy = 10;
  let leaveGuard = 0;
  let sawExitAtDoor = false;
  while (leaveGuard < 5000 && !sawExitAtDoor) {
    tickResidents(workWorld, log);
    leaveGuard += 1;
    if (worker.location === "city" && worker.insideId === undefined) {
      const door = factoryDoor(cityLayout.factories.find((f) => f.id === "usina")!);
      if (Math.hypot(worker.position.x - door.x, worker.position.z - door.z) < 1.5) sawExitAtDoor = true;
    }
  }
  assert.ok(sawExitAtDoor, "operador sai da usina pela porta, para a calçada");

  // Casa: dormir é dentro de casa, no seu canto — não na porta.
  const sleepWorld = createWorld(20261211);
  const sleeper = sleepWorld.residents.find((r) => r.ageYears >= 18)!;
  sleeper.state = "idle";
  sleeper.location = "city";
  sleeper.position = { ...homeDoor(houseLotById(sleeper.homeId)!) };
  sleeper.nextDecisionTick = 0;
  sleeper.needs.energy = 5;
  sleeper.needs.hunger = 90;
  sleeper.needs.fun = 80;
  sleeper.needs.social = 80;
  let sleepGuard = 0;
  while ((sleeper.state as string) !== "sleeping" && sleepGuard < 1000) {
    tickResidents(sleepWorld, log);
    sleepGuard += 1;
  }
  assert.equal(sleeper.state, "sleeping", "cansado dorme em casa");
  assert.equal(sleeper.location, "home", "dormindo, location é home");
  assert.equal(sleeper.insideId, sleeper.homeId, "dormindo, insideId é a casa");
  assert.ok(isInsideLotBuilding(sleeper.position.x, sleeper.position.z),
    "dormindo está dentro da pegada da casa");
}

// Save v1 da Fase A (sem os campos da Fase B) carrega com padrões coerentes.
{
  const legacy = createWorld(20261211);
  const raw = JSON.parse(JSON.stringify(legacy)) as Record<string, unknown>;
  for (const resident of raw.residents as Array<Record<string, unknown>>) {
    delete resident.collisionRadius;
    delete resident.insideId;
    delete resident.queueBuildingId;
    delete resident.queueSlot;
  }
  const migrated = migrateWorld(raw);
  assert.ok(migrated, "save v1 da Fase A carrega na Fase B");
  assert.ok(migrated!.residents.every((r) => r.collisionRadius >= 0.35 && r.collisionRadius <= 0.45),
    "raio de colisão preenchido na migração");
  assert.ok(migrated!.residents.every((r) =>
    (r.location === "city" || r.location === "plaza") ? r.insideId === undefined : r.insideId !== undefined),
    "insideId coerente com a location na migração");
}

// Simulação de 30 dias (critério de "pronto" do plano §5): zero pares a
// menos de 0,7 m fora de fila; zero pessoas fora de casa dentro de
// footprint de prédio; entrar na escola é na porta; 20 andando ao mesmo
// tempo não travam o tick.
{
  const world: WorldState = createWorld(20261211);
  let minPair = Infinity;
  let minPairDetail = "";
  let insideFootprint = 0;
  let insideFootprintDetail = "";
  let outsideNotWalkable = 0;
  let outsideNotWalkableDetail = "";
  let maxTickMs = 0;
  let queueTicks = 0;
  let shopTicks = 0;
  let schoolTicks = 0;
  let maxSchoolWait = 0;
  let maxShopWait = 0;
  const waitStart = new Map<string, { tick: number; building: string }>();
  const lotByIdLocal = (id: string) => lotById(id)!;

  for (let tick = 0; tick < 5760 * 30; tick += 1) {
    const started = Date.now();
    tickWorld(world);
    const tickMs = Date.now() - started;
    if (tickMs > maxTickMs) maxTickMs = tickMs;

    const outdoor = world.residents.filter((r) => r.alive && (r.location === "city" || r.location === "plaza"));
    const waiting = world.residents.filter((r) => r.alive && r.state === "waiting");
    if (waiting.length > 0) queueTicks += 1;
    if (world.residents.some((r) => r.state === "shopping")) shopTicks += 1;
    if (world.residents.some((r) => r.state === "studying" && r.location === "school")) schoolTicks += 1;

    // Espera na fila: ninguém espera mais que 10 h simuladas na escola
    // (600 ticks) nem mais que a paciência da loja (240 ticks).
    for (const resident of world.residents) {
      if (resident.state === "waiting" && resident.queueBuildingId) {
        if (!waitStart.has(resident.id)) {
          waitStart.set(resident.id, { tick: world.tick, building: resident.queueBuildingId });
        }
      } else if (waitStart.has(resident.id)) {
        const startedWait = waitStart.get(resident.id)!;
        const duration = world.tick - startedWait.tick;
        if (startedWait.building === "escola" && duration > maxSchoolWait) maxSchoolWait = duration;
        if (startedWait.building !== "escola" && duration > maxShopWait) maxShopWait = duration;
        waitStart.delete(resident.id);
      }
    }

    for (const resident of outdoor) {
      if (isInsideLotBuilding(resident.position.x, resident.position.z)) {
        insideFootprint += 1;
        if (!insideFootprintDetail) {
          insideFootprintDetail = `${resident.name} (${resident.state}) em (${resident.position.x.toFixed(1)},${resident.position.z.toFixed(1)}) no tick ${world.tick}`;
        }
      }
      // Amostragem de caminhabilidade: 1 em cada 100 ticks, ninguém fora
      // de casa está fora da rua/calçada/praça/porta.
      if (tick % 100 === 0 && !isWalkablePoint(resident.position.x, resident.position.z)) {
        outsideNotWalkable += 1;
        if (!outsideNotWalkableDetail) {
          outsideNotWalkableDetail = `${resident.name} (${resident.state}/${resident.destination ?? "-"}, "${resident.thought}") em (${resident.position.x.toFixed(3)},${resident.position.z.toFixed(3)}) no tick ${world.tick} (dia ${world.day}), fila=${resident.queueBuildingId ?? "-"}:${resident.queueSlot ?? "-"}, path=${JSON.stringify(resident.path.slice(0, 3).map((point) => [Number(point.x.toFixed(2)), Number(point.z.toFixed(2))]))}`;
        }
      }
    }
    for (let i = 0; i < outdoor.length; i += 1) {
      for (let j = i + 1; j < outdoor.length; j += 1) {
        const distance = Math.hypot(
          outdoor[i].position.x - outdoor[j].position.x,
          outdoor[i].position.z - outdoor[j].position.z,
        );
        if (distance < minPair) {
          minPair = distance;
          minPairDetail = `${outdoor[i].name} (${outdoor[i].state}) x ${outdoor[j].name} (${outdoor[j].state}) no tick ${world.tick}`;
        }
      }
    }
    // Quem está dentro tem insideId e está dentro da pegada do próprio prédio.
    for (const resident of world.residents) {
      if (!resident.alive) continue;
      if (resident.location === "home") {
        const lot = lotByIdLocal(resident.homeId);
        assert.ok(resident.insideId === resident.homeId, "dentro de casa, insideId é a casa");
        assert.ok(Math.abs(resident.position.x - lot.x) <= lot.w / 2
          && Math.abs(resident.position.z - lot.z) <= lot.d / 2, "dentro de casa, na pegada da casa");
      }
      if (resident.location === "school") {
        assert.equal(resident.insideId, "escola", "na escola, insideId é a escola");
        assert.ok(isInsideLotBuilding(resident.position.x, resident.position.z), "na escola, dentro da pegada");
      }
      if (resident.location === "factory") {
        assert.ok(resident.insideId, "na fábrica/loja, insideId existe");
      }
    }
    // Fila de verdade: quem espera está a 0,7 m ou mais um do outro.
    for (let i = 0; i < waiting.length; i += 1) {
      for (let j = i + 1; j < waiting.length; j += 1) {
        const distance = Math.hypot(
          waiting[i].position.x - waiting[j].position.x,
          waiting[i].position.z - waiting[j].position.z,
        );
        assert.ok(distance >= MIN_PAIR_DISTANCE_M, `fila com par a ${distance.toFixed(2)} m`);
      }
    }
  }

  assert.ok(minPair >= MIN_PAIR_DISTANCE_M,
    `30 dias: menor distância entre pessoas fora de fila foi ${minPair.toFixed(3)} m (${minPairDetail})`);
  assert.equal(insideFootprint, 0, `30 dias: ${insideFootprint} amostras fora de casa dentro de prédio (${insideFootprintDetail})`);
  assert.equal(outsideNotWalkable, 0, `30 dias: ${outsideNotWalkable} amostras fora de casa fora da rua/calçada/praça/porta (amostragem 1/100; primeira: ${outsideNotWalkableDetail})`);
  assert.ok(maxSchoolWait <= 600, `30 dias: espera máxima na fila da escola foi ${maxSchoolWait} ticks`);
  assert.ok(maxShopWait <= 240, `30 dias: espera máxima na fila da loja foi ${maxShopWait} ticks`);
  assert.ok(queueTicks > 0, "30 dias: ninguém esperou em fila (a fila nunca foi usada)");
  assert.ok(shopTicks > 0, "30 dias: ninguém comprou na padaria/mercado");
  assert.ok(schoolTicks > 0, "30 dias: ninguém estudou dentro da escola");
  assert.ok(maxTickMs < 500, `30 dias: tick mais lento foi ${maxTickMs} ms com 20 andando`);
  assert.equal(world.day, 31, "30 dias simulados");
  assert.ok(world.residents.filter((r) => r.alive).length >= 19, "população viva ao fim dos 30 dias");
  console.log(JSON.stringify({
    phaseB30d: {
      minPairMeters: Math.round(minPair * 1000) / 1000,
      insideFootprintSamples: insideFootprint,
      outsideNotWalkableSamples: outsideNotWalkable,
      maxTickMs,
      queueTicks,
      shopTicks,
      schoolTicks,
      maxSchoolWaitTicks: maxSchoolWait,
      maxShopWaitTicks: maxShopWait,
      alive: world.residents.filter((r) => r.alive).length,
    },
  }));
}

console.log("phase B test passed");
