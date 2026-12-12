// Fase D — crescimento por demanda (PLANO-FINAL §7): demanda que vira
// projeto, obra por etapas com material e pedreiro de verdade, lotes novos
// pela grade, escola que cresce, faculdade blindada por professor por
// matéria, novos serviços e catálogo maior de profissões.
import assert from "node:assert/strict";
import type { Resident, WorldState } from "../../../shared/types";
import {
  advanceConstruction, advanceDay, advanceLife, createWorld, currentHousingNeeds,
  housingNeedsWithoutDemand, migrateWorld, schoolRoomsFor, schoolStudentsFor, schoolTeachersFor,
  tickWorld,
} from "./world";
import {
  assignCollegeSubjects, canTeachCollegeSubject, COLLEGE_SUBJECTS, collegeWaitingLabel,
  FACULDADE_COMPLETION_DAYS, meetsNamedProfessionRequirement, namedProfessionFor,
  openCollegeSubjects, professionFor, schoolCapacityFor, SCHOOL_ROOM_CAPACITY,
} from "../../../shared/life";
import {
  createGrowthState, growthSummaryFor, normalizeGrowthState, pickProjectBuilder,
  projectCostFor, projectDurationFor, projectProgressFor, PROJECT_SPECS, PROJECT_STAGES,
} from "../../../shared/housing";
import { balanceSummaryFor, balanceViolationsFor } from "../../../shared/balance";
import { doorForLot, emptyLots, freeBlockSlots, lotById, openNewBlock } from "../../../shared/layout";
import { isPositionBlocked } from "../../../shared/navigation";

// --- Ajudantes do teste ---

/** Estoque cheio nos sítios (a obra não pode parar por falta de material
 *  quando o teste é sobre outro bloqueio). */
function stockUp(world: WorldState): void {
  const mata = world.factories.find((factory) => factory.id === "mata");
  const pedreira = world.factories.find((factory) => factory.id === "pedreira");
  if (mata) mata.inventory.madeira = 100;
  if (pedreira) pedreira.inventory.pedra = 100;
}

/** Avança N dias pelo motor diário (sem ticks). */
function advanceDays(world: WorldState, days: number, log: (message: string) => void = () => {}): void {
  for (let index = 0; index < days; index += 1) {
    world.day += 1;
    advanceDay(world, log);
  }
}

/** Enche todas as casas do kit (5 moradores cada), como world.test.ts. */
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

/** Casal jovem (25/26 anos, fora da janela da faculdade) morando com os
 *  pais da noiva, sem vaga em nenhuma outra casa. Devolve o casal. A casa
 *  dos pais não é preenchida — só o casal precisa de casa nova. */
function setupHomelessCouple(world: WorldState): { daughter: Resident; sonInLaw: Resident } {
  const mother = world.residents[0];
  const father = world.residents[1];
  fillHouses(world, "filler-d", mother.homeId);
  const daughter: Resident = {
    ...structuredClone(mother),
    id: "resident-couple-daughter",
    name: "Filha Casal D",
    sex: "F",
    ageYears: 25,
    birthDay: world.day - 25 * 365,
    parentIds: [mother.id, father.id],
    partnerId: "resident-couple-son-in-law",
    homeId: mother.homeId,
    jobFactoryId: "",
    alive: true,
    health: 90,
    lifespanYears: 90,
    movedOutDay: undefined,
  };
  const sonInLaw: Resident = {
    ...structuredClone(father),
    id: "resident-couple-son-in-law",
    name: "Genro Casal D",
    sex: "M",
    ageYears: 26,
    birthDay: world.day - 26 * 365,
    parentIds: [],
    partnerId: "resident-couple-daughter",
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

/** Casa construída menos ocupada (para colocar sintéticos sem lotar ninguém). */
function leastOccupiedHouseId(world: WorldState, exclude: string[] = []): string {
  const occupancy = (id: string) => world.residents.filter((r) => r.alive && r.homeId === id).length;
  const houses = world.houses.filter((house) => !exclude.includes(house.id));
  return houses.sort((a, b) => occupancy(a.id) - occupancy(b.id) || a.id.localeCompare(b.id))[0].id;
}

// --- 1. Catálogo maior de profissões (regras puras) ---

{
  const base = { educationLevel: "medio" as const, higherTrack: "nenhum" as const, higherDays: 0 };
  const graduated = { educationLevel: "concluido" as const, higherTrack: "faculdade" as const, higherDays: FACULDADE_COMPLETION_DAYS };
  const technician = { educationLevel: "concluido" as const, higherTrack: "tecnico" as const, higherDays: 730 };
  assert.equal(namedProfessionFor({ ...base, skills: ["ensino"] }), null, "professor exige médio concluído");
  assert.equal(namedProfessionFor({ ...graduated, skills: ["ensino", "atendimento"] }), "professor");
  assert.equal(namedProfessionFor({ ...graduated, skills: ["saude", "ensino"] }), "medico");
  assert.equal(namedProfessionFor({ ...technician, skills: ["saude", "atendimento"] }), "enfermeiro");
  assert.equal(namedProfessionFor({ ...base, skills: ["panificacao", "culinaria"] }), "padeiro");
  assert.equal(namedProfessionFor({ ...base, skills: ["agricultura", "carregar"] }), "fazendeiro");
  assert.equal(namedProfessionFor({ ...base, skills: ["extracao", "carregar"] }), "lenhador");
  assert.equal(namedProfessionFor({ ...base, skills: ["vendas", "atendimento"] }), "vendedor");
  assert.equal(namedProfessionFor({ ...base, skills: ["culinaria", "panificacao"] }), "cozinheiro");
  assert.equal(namedProfessionFor({ ...base, skills: ["marcenaria", "carpintaria"] }), "artesao");
  assert.equal(namedProfessionFor({ ...graduated, skills: ["operar-usina", "carregar"] }), "engenheiro");
  assert.equal(namedProfessionFor({ ...technician, skills: ["estoque", "vendas"] }), "contador");
  assert.equal(namedProfessionFor({ ...base, skills: ["carregar"] }), null, "sem ofício correspondente");
  assert.equal(namedProfessionFor({ ...base, skills: ["saude"] }), null, "saúde sem escolaridade não vira médico");
  assert.equal(namedProfessionFor({ ...base, skills: [] }), null, "sem habilidade não há ofício");
  assert.equal(meetsNamedProfessionRequirement("professor", { skills: ["ensino"], educationLevel: "concluido", higherTrack: "faculdade", higherDays: FACULDADE_COMPLETION_DAYS }), true);
  assert.equal(meetsNamedProfessionRequirement("medico", { skills: ["saude"], educationLevel: "concluido", higherTrack: "tecnico", higherDays: 730 }), false, "médico exige faculdade, não técnico");
  // O professionFor de níveis não foi reescrito: o ofício é camada aditiva.
  assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "faculdade", higherDays: FACULDADE_COMPLETION_DAYS }), "especialista");
  assert.equal(professionFor({ educationLevel: "medio", higherTrack: "nenhum", higherDays: 0 }), "ajudante");
}

// --- 2. Faculdade blindada: 4 de 5 professores (regras puras) ---

{
  const teacher = (id: string, higherTrack: "faculdade" | "tecnico" | "nenhum" = "faculdade") => ({
    id, alive: true, ageYears: 35, skills: ["ensino"],
    higherTrack, higherDays: higherTrack === "faculdade" ? FACULDADE_COMPLETION_DAYS : higherTrack === "tecnico" ? 730 : 0,
  });
  assert.equal(canTeachCollegeSubject(teacher("t0", "tecnico")), false, "técnico não dá aula de faculdade");
  assert.equal(canTeachCollegeSubject({ ...teacher("t0"), ageYears: 70 }), false, "aposentado não dá aula");
  const assigned = assignCollegeSubjects([teacher("t1"), teacher("t2"), teacher("t3"), teacher("t4")]);
  assert.deepEqual(Object.keys(assigned), ["matematica", "lingua", "ciencias", "historia"], "4 professores abrem 4 matérias, na ordem do catálogo");
  assert.equal(assigned.matematica, "t1");
  assert.deepEqual(openCollegeSubjects(assigned), ["matematica", "lingua", "ciencias", "historia"]);
  assert.equal(collegeWaitingLabel("tecnica"), "aguardando professor de técnica/ofício");
  assert.ok(!openCollegeSubjects(assigned).includes("tecnica"), "sem professor de técnica, a matéria não abre");
  const five = assignCollegeSubjects([teacher("t1"), teacher("t2"), teacher("t3"), teacher("t4"), teacher("t5")]);
  assert.equal(Object.keys(five).length, 5, "5 professores abrem as 5 matérias");
  const two = assignCollegeSubjects([teacher("t9"), teacher("t8")]);
  assert.deepEqual(Object.keys(two), ["matematica", "lingua"], "um professor por matéria, sem repetir");
}

// --- 3. Especificações de obra e pedreiro (regras puras) ---

{
  for (const kind of Object.keys(PROJECT_SPECS) as Array<keyof typeof PROJECT_SPECS>) {
    const spec = PROJECT_SPECS[kind];
    assert.equal(
      spec.stageMaterials.reduce((sum, m) => sum + m.madeira, 0), spec.material.madeira,
      `${kind}: madeira das etapas soma o total`,
    );
    assert.equal(
      spec.stageMaterials.reduce((sum, m) => sum + m.pedra, 0), spec.material.pedra,
      `${kind}: pedra das etapas soma o total`,
    );
    assert.equal(spec.stageDays.reduce((sum, days) => sum + days, 0), projectDurationFor(kind));
    assert.equal(spec.stageDays.length, PROJECT_STAGES.length, `${kind}: uma duração por etapa`);
  }
  assert.equal(projectCostFor("casa"), 12 * 8 + 8 * 10 + 9 * 25, "casa custa material + 9 diárias (R$ 401)");
  assert.equal(projectCostFor("faculdade"), 20 * 8 + 20 * 10 + 15 * 25, "faculdade custa R$ 735");
  const project = {
    id: "obra-teste", kind: "casa" as const, lotId: "casa-8", houseId: "casa-8",
    stageIndex: 0, daysWorkedThisStage: 0, materialPaid: { madeira: 0, pedra: 0 },
    sponsorHomeId: "casa-1", startedDay: 1,
  };
  assert.equal(projectProgressFor(project), 0, "dia da encomenda: 0%");
  assert.equal(projectProgressFor({ ...project, stageIndex: 1, daysWorkedThisStage: 1 }), 33, "fundação + 1 dia de paredes: 3/9");
  assert.equal(projectProgressFor({ ...project, stageIndex: 4, daysWorkedThisStage: 0 }), 100, "pronta: 100%");
  assert.equal(schoolCapacityFor(1), SCHOOL_ROOM_CAPACITY, "1 sala cabe 12 alunos");
  assert.equal(schoolCapacityFor(2), 24, "2 salas cabem 24 alunos");
  const builder = (id: string, overrides: Partial<{ alive: boolean; ageYears: number; jobFactoryId: string; wagePerHour: number; profession: string; skills: string[] }> = {}) => ({
    id, alive: true, ageYears: 30, jobFactoryId: "", wagePerHour: 20, profession: "operador", skills: ["alvenaria"], ...overrides,
  });
  assert.equal(pickProjectBuilder([builder("b1"), builder("b2", { profession: "pedreiro" })]), "b2", "pedreiro formal primeiro");
  assert.equal(pickProjectBuilder([builder("b1", { jobFactoryId: "oficina" }), builder("b2")]), "b2", "desempregado antes de tirar alguém da fábrica");
  assert.equal(pickProjectBuilder([builder("b1", { wagePerHour: 30 }), builder("b2", { wagePerHour: 15 })]), "b2", "menor salário desempata");
  assert.equal(pickProjectBuilder([builder("b1", { skills: ["carpintaria"] })]), null, "sem alvenaria não há pedreiro");
  assert.equal(pickProjectBuilder([builder("b1", { alive: false })]), null, "morto não constrói");
}

// --- 4. Resumo do crescimento para o HUD (regras puras) ---

{
  const growth = createGrowthState();
  growth.demands.push({
    id: "demanda-1-5", kind: "moradia", key: "moradia-casa-1",
    label: "família aguardando moradia", detail: "sem casa com vaga", sinceDay: 5, status: "aguardando",
  });
  growth.projects.push({
    id: "obra-1", kind: "casa", lotId: "casa-8", houseId: "casa-8",
    stageIndex: 1, daysWorkedThisStage: 1, materialPaid: { madeira: 0, pedra: 4 },
    sponsorHomeId: "casa-1", startedDay: 5,
  });
  const summary = growthSummaryFor({
    demands: growth.demands, projects: growth.projects,
    schoolRooms: 1, schoolStudents: 15, schoolTeachers: 1,
    college: growth.college, collegeStudents: 0, openSubjects: ["matematica", "lingua"],
  });
  assert.equal(summary.waitingFamilies, 1, "1 família aguardando moradia no HUD");
  assert.equal(summary.projects[0].stage, "paredes");
  assert.equal(summary.projects[0].progress, 33);
  assert.equal(summary.schoolWaitingStudents, 3, "15 alunos para 12 vagas: 3 esperando");
  assert.deepEqual(summary.collegeOpen, ["matematica", "lingua"]);
  assert.deepEqual(summary.collegeWaiting, ["ciencias", "historia", "tecnica"]);
  assert.equal(summary.collegeBuilding, false, "sem prédio da faculdade ainda");
}

// --- 5. Migração: save v1 sem growth ganha o estado inicial ---

{
  const legacy = createWorld(4242);
  (legacy as unknown as Record<string, unknown>).growth = undefined;
  const migrated = migrateWorld(JSON.parse(JSON.stringify(legacy)));
  assert.ok(migrated?.growth, "save sem growth migra com o estado inicial");
  assert.equal(migrated!.growth.demands.length, 0);
  assert.equal(migrated!.growth.projects.length, 0);
  const broken = createWorld(4242);
  (broken as unknown as Record<string, unknown>).growth = { demands: "lixo", projects: null, college: "nada" };
  const migratedBroken = migrateWorld(JSON.parse(JSON.stringify(broken)));
  assert.ok(migratedBroken?.growth, "growth inválido não rejeita o save");
  assert.equal(migratedBroken!.growth.demands.length, 0);
  assert.deepEqual(normalizeGrowthState(null), createGrowthState(), "nulo vira estado inicial");
}

// --- 6. Casal novo sem casa: demanda → obra → entrega → mudança ---

{
  const world = createWorld(777);
  stockUp(world);
  const { daughter, sonInLaw } = setupHomelessCouple(world);
  const log: string[] = [];
  assert.equal(advanceConstruction(world, (m) => log.push(m)), null, "nada entregue no dia da encomenda");
  const demand = world.growth.demands.find((item) => item.kind === "moradia");
  assert.ok(demand, "demanda de moradia registrada");
  assert.equal(demand.status, "em-obra", "demanda virou obra no mesmo dia");
  assert.deepEqual(demand.moverIds, [daughter.id, sonInLaw.id], "o casal é quem vai morar na casa");
  const project = world.growth.projects.find((item) => item.kind === "casa");
  assert.ok(project, "obra de casa encomendada");
  assert.equal(project.stageIndex, 0, "começa na fundação");
  assert.ok(world.houses.some((house) => house.id === project.houseId && house.constructionProgress < 100), "canteiro criado, ainda sem entrega");
  assert.ok(log.some((m) => m.includes("Obra encomendada")), "encomenda registrada");
  advanceDays(world, 30, (m) => log.push(m));
  const house = world.houses.find((item) => item.id === project.houseId);
  assert.ok(house && house.constructionProgress === 100 && house.builtDay > 0, "casa entregue com material e pedreiro");
  assert.equal(demand.status, "atendida", "demanda atendida na entrega");
  assert.equal(daughter.homeId, project.houseId, "a noiva se mudou para a casa nova");
  assert.equal(sonInLaw.homeId, project.houseId, "o noivo se mudou junto");
  assert.equal(daughter.movedOutDay, house.builtDay, "mudança no dia da entrega");
  assert.deepEqual(balanceViolationsFor(world, balanceSummaryFor(world, world.day)), [], "nenhum invariante quebrado pela obra");
  assert.ok(log.some((m) => m.includes("se mudaram para a casa")), "mudança registrada");
}

// --- 7. Obra parada sem material e retomada ---

{
  const world = createWorld(888);
  const { daughter, sonInLaw } = setupHomelessCouple(world);
  const mata = world.factories.find((factory) => factory.id === "mata")!;
  const pedreira = world.factories.find((factory) => factory.id === "pedreira")!;
  mata.inventory.madeira = 0;
  pedreira.inventory.pedra = 0;
  const log: string[] = [];
  advanceConstruction(world, (m) => log.push(m));
  const project = world.growth.projects.find((item) => item.kind === "casa");
  assert.ok(project, "obra encomendada mesmo sem material em estoque");
  assert.equal(project.stalledReason, "falta pedra", "obra para na fundação sem pedra");
  assert.equal(project.stageIndex, 0, "não avançou sem material");
  assert.equal(project.daysWorkedThisStage, 0, "nenhum dia trabalhado sem material");
  assert.ok(log.some((m) => m.includes("Obra parada")), "parada registrada no log");
  const stalledLogs = log.filter((m) => m.includes("Obra parada")).length;
  advanceConstruction(world, () => {});
  assert.equal(log.filter((m) => m.includes("Obra parada")).length, stalledLogs, "motivo igual não repete o log");
  stockUp(world);
  advanceDays(world, 30, (m) => log.push(m));
  const house = world.houses.find((item) => item.id === project.houseId);
  assert.ok(house && house.constructionProgress === 100, "obra retomada e entregue após o reabastecimento");
  assert.equal(daughter.homeId, project.houseId, "o casal se mudou após a retomada");
  assert.equal(sonInLaw.homeId, project.houseId);
  assert.ok(log.some((m) => m.includes("Obra retomada")), "retomada registrada");
}

// --- 8. Faculdade com 4 de 5 professores: 4 matérias abrem, 1 espera ---

{
  const world = createWorld(999);
  stockUp(world);
  // 2 professores extras (o kit já tem professor e médico com ensino +
  // faculdade) — 4 no total; ninguém para técnica. Nas casas menos ocupadas.
  const professorTemplate = world.residents.find((r) => r.jobFactoryId === "escola")!;
  const teacherHome1 = leastOccupiedHouseId(world);
  const teacherHome2 = leastOccupiedHouseId(world, [teacherHome1]);
  for (const [index, homeId] of ([teacherHome1, teacherHome2] as const).entries()) {
    world.residents.push({
      ...professorTemplate,
      id: `resident-teacher-extra-${index + 1}`,
      name: `Professor Extra ${index + 1}`,
      ageYears: 32 + index,
      birthDay: world.day - (32 + index) * 365,
      homeId,
      jobFactoryId: "",
      alive: true,
      money: 5000,
    });
  }
  // 1 aluno elegível e desempregado (20 anos, médio concluído). O kit não
  // tem desempregado — o modelo é o professor, com a trilha zerada.
  const studentTemplate = world.residents.find((r) => r.jobFactoryId === "escola")!;
  const student: Resident = {
    ...studentTemplate,
    id: "resident-student-1",
    name: "Aluna Faculdade",
    sex: "F",
    ageYears: 20,
    birthDay: world.day - 20 * 365,
    educationLevel: "concluido",
    educationDays: 4380,
    higherTrack: "nenhum",
    higherDays: 0,
    parentIds: [],
    partnerId: undefined,
    homeId: leastOccupiedHouseId(world),
    jobFactoryId: "",
    alive: true,
    money: 100,
  };
  world.residents.push(student);
  // 1 aluno que já concluiu os dias de técnica — matéria sem professor:
  // ele espera e nunca se forma nela. Sem habilidade de ensino: ele é
  // aluno, não professor (senão ele mesmo abriria a matéria).
  const waitingStudent: Resident = {
    ...student,
    id: "resident-student-waiting",
    name: "Aluno Técnica",
    sex: "M",
    ageYears: 22,
    birthDay: world.day - 22 * 365,
    skills: ["carregar"],
    higherTrack: "faculdade",
    higherSubject: "tecnica",
    higherDays: FACULDADE_COMPLETION_DAYS,
    lastHigherDay: world.day,
    homeId: leastOccupiedHouseId(world),
  };
  world.residents.push(waitingStudent);
  const log: string[] = [];
  advanceDays(world, 40, (m) => log.push(m));
  const teachers = world.growth.college.teachers;
  assert.equal(Object.keys(teachers).length, 4, "4 professores, 4 matérias");
  assert.deepEqual(openCollegeSubjects(teachers), ["matematica", "lingua", "ciencias", "historia"]);
  assert.ok(!openCollegeSubjects(teachers).includes("tecnica"), "técnica fechada sem professor");
  assert.ok(world.growth.college.buildingDeliveredDay !== undefined, "prédio da faculdade entregue");
  assert.equal(student.higherTrack, "faculdade", "aluna matriculada após a entrega do prédio");
  assert.ok(student.higherSubject !== undefined && student.higherSubject !== "tecnica", "aluna numa matéria aberta");
  assert.equal(world.growth.college.graduates[waitingStudent.id], undefined, "ninguém se forma em técnica sem professor");
  assert.equal(world.growth.college.graduationWaits[waitingStudent.id]?.subject, "tecnica", "aluno de técnica fica esperando");
  assert.ok(log.some((m) => m.includes("aguardando professor de técnica/ofício")), "HUD/log diz que falta professor de técnica");
  // Formatura na matéria aberta: aluno com os dias completos se forma.
  // Sem habilidade de ensino, como o colega de técnica.
  const graduate: Resident = {
    ...student,
    id: "resident-student-graduate",
    name: "Formando Teste",
    sex: "M",
    ageYears: 23,
    birthDay: world.day - 23 * 365,
    skills: ["carregar"],
    higherTrack: "faculdade",
    higherSubject: student.higherSubject,
    higherDays: FACULDADE_COMPLETION_DAYS,
    lastHigherDay: world.day,
    homeId: leastOccupiedHouseId(world),
  };
  world.residents.push(graduate);
  advanceDays(world, 2, (m) => log.push(m));
  assert.equal(world.growth.college.graduates[graduate.id], student.higherSubject, "formando da matéria aberta se forma");
  assert.ok(log.some((m) => m.includes("se formou na faculdade")), "formatura registrada");
  assert.deepEqual(balanceViolationsFor(world, balanceSummaryFor(world, world.day)), [], "nenhum invariante quebrado pela faculdade");
}

// --- 9. Escola que cresce: segunda sala quando a turma lota ---

{
  const world = createWorld(4242);
  stockUp(world);
  // 11 crianças em idade escolar além das 2 do kit (13 > 12 da sala única),
  // só em casas com vaga (sem lotar ninguém à força).
  const childTemplate = world.residents.find((r) => r.ageYears >= 6 && r.ageYears <= 17)!;
  let added = 0;
  for (const house of world.houses) {
    while (added < 11 && world.residents.filter((r) => r.alive && r.homeId === house.id).length < 5) {
      added += 1;
      world.residents.push({
        ...childTemplate,
        id: `resident-pupil-${added}`,
        name: `Aluno Extra ${added}`,
        ageYears: 8 + (added % 8),
        birthDay: world.day - (8 + (added % 8)) * 365,
        parentIds: [],
        partnerId: undefined,
        homeId: house.id,
        jobFactoryId: "",
        alive: true,
        money: 25,
      });
    }
  }
  assert.equal(added, 11, "11 alunos extras cabem nas vagas do kit");
  assert.equal(schoolStudentsFor(world), 13, "13 alunos para 1 sala de 12");
  assert.equal(schoolRoomsFor(world), 1, "kit tem 1 sala");
  const log: string[] = [];
  advanceDays(world, 20, (m) => log.push(m));
  assert.equal(schoolRoomsFor(world), 2, "segunda sala entregue");
  assert.equal(schoolCapacityFor(schoolRoomsFor(world)), 24, "2 salas cabem 24 alunos");
  const roomDemand = world.growth.demands.find((item) => item.kind === "sala-escola");
  assert.ok(roomDemand && roomDemand.status === "atendida", "demanda de sala atendida na entrega");
  const teacherDemand = world.growth.demands.find((item) => item.kind === "professor");
  assert.ok(teacherDemand, "falta professor para a segunda turma — demanda registrada");
  assert.equal(teacherDemand.status, "aguardando", "sem professor, a turma espera");
  assert.equal(schoolTeachersFor(world), 1, "só 1 professor com ensino no kit");
  const summary = growthSummaryFor({
    demands: world.growth.demands, projects: world.growth.projects,
    schoolRooms: schoolRoomsFor(world), schoolStudents: schoolStudentsFor(world),
    schoolTeachers: schoolTeachersFor(world), college: world.growth.college,
    collegeStudents: world.residents.filter((r) => r.alive && r.higherTrack === "faculdade").length,
    openSubjects: openCollegeSubjects(world.growth.college.teachers),
  });
  assert.equal(summary.schoolWaitingStudents, 1, "13 alunos para 1 professor: 1 esperando");
}

// --- 10. Varredura: 2 anos × 5 seeds (motor diário) ---

{
  const sweep: Array<{ seed: number; alive: number; houses: number; demands: number; projects: number; violations: string[]; homelessTooLong: string[] }> = [];
  for (const seed of [20261211, 7, 42, 12345, 999]) {
    const world = createWorld(seed);
    advanceDays(world, 730);
    const violations = balanceViolationsFor(world, balanceSummaryFor(world, world.day));
    const homelessTooLong = housingNeedsWithoutDemand(world);
    sweep.push({
      seed,
      alive: world.residents.filter((r) => r.alive).length,
      houses: world.houses.filter((h) => h.constructionProgress >= 100).length,
      demands: world.growth.demands.filter((d) => d.status !== "atendida").length,
      projects: world.growth.projects.filter((p) => p.stageIndex < PROJECT_STAGES.length).length,
      violations,
      homelessTooLong,
    });
    assert.ok(world.residents.filter((r) => r.alive).length >= 15, `seed ${seed}: população não pode desabar`);
    assert.ok(world.residents.filter((r) => r.alive).length <= 60, `seed ${seed}: população explodiu`);
    assert.ok(world.houses.length <= 30, `seed ${seed}: casas explodiram (${world.houses.length})`);
    assert.deepEqual(homelessTooLong, [], `seed ${seed}: família sem casa há +90 dias sem demanda`);
    assert.deepEqual(violations, [], `seed ${seed}: invariantes quebrados: ${violations.join("; ")}`);
  }
  console.log(JSON.stringify({ phaseD_sweep_730d_5seeds: sweep }));
}

// --- 11. Simulação por ticks: 10 dias sem quebrar invariantes ---

{
  const world = createWorld(20261211);
  for (let index = 0; index < 10 * 5760; index += 1) tickWorld(world);
  assert.ok(world.day >= 10, `10 dias por ticks deveriam passar (dia ${world.day})`);
  assert.deepEqual(balanceViolationsFor(world, balanceSummaryFor(world, world.day)), [], "invariantes intactos após 10 dias por ticks");
  assert.deepEqual(housingNeedsWithoutDemand(world), [], "nenhuma necessidade de moradia sem demanda após 10 dias");
  assert.ok(world.residents.every((r) => r.health >= 0 && r.health <= 100), "saúde em [0, 100] após ticks");
}

// --- 12. Expansão da grade: quarteirão novo dentro do núcleo ---
// (Por último: abre lotes no estado global de módulo.)

{
  const before = freeBlockSlots();
  const totalBefore = before.reduce((sum, band) => sum + band.count, 0);
  assert.ok(totalBefore > 0, "há vagas para quarteirão novo no núcleo");
  const emptyBefore = emptyLots().length;
  const opened = openNewBlock();
  assert.ok(opened.length > 0 && opened.length <= 6, "abre até 6 lotes por quarteirão");
  assert.equal(emptyLots().length, emptyBefore + opened.length, "lotes novos entram como vazios");
  for (const lot of opened) {
    assert.equal(lot.use, "vazio");
    assert.equal(lot.w, 14, "lote novo tem 14 m de frente");
    assert.equal(lot.d, 20, "lote novo tem 20 m de fundo");
    assert.ok(lotById(lot.id)?.id === lot.id, "lote novo resolve por id");
    const door = doorForLot(lot);
    assert.ok(!isPositionBlocked(door.x, door.z), `porta do lote novo ${lot.id} é alcançável`);
  }
  const ids = new Set(opened.map((lot) => lot.id));
  assert.equal(ids.size, opened.length, "lotes novos com ids únicos");
  const second = openNewBlock();
  assert.ok(second.length >= 0, "segundo quarteirão abre (ou a cidade enche)");
  assert.ok(second.every((lot) => !ids.has(lot.id)), "segundo quarteirão não repete ids");
  // Necessidades de moradia atuais (o mundo cheio do teste 6 já não existe
  // aqui — o helper é puro sobre o mundo passado).
  const fresh = createWorld(31337);
  assert.deepEqual(currentHousingNeeds(fresh), [], "kit inicial não tem necessidade de moradia");
}

console.log("phase D test passed");
