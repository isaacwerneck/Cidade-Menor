import {
  cityLayout, collegeDoor, collegeYardSlot, factoryDoor, homeDoor, houseLotById, machineSlot, schoolDoor, schoolYardSlot,
} from "../../../shared/layout";
import {
  canWork, educationLevelFor, HIGHER_ED_END_HOUR, HIGHER_ED_MAX_AGE, HIGHER_TRACK_LABELS,
  hoursIntoShift, initialHealthForAge, isHigherEdCompleted, isHigherEdTime, isSchoolTime, isShiftWorkTime,
  lifespanForId, meetsProfessionRequirement, outfitForId,
  presumedHigherEd, presumedPerformanceForId, professionFor, PROFESSION_LABELS, SCHOOL_END_HOUR, shiftForId,
  wageAfterProfessionChange, wageMultiplierForProfession,
} from "../../../shared/life";
import { findPath } from "../../../shared/navigation";
import { BUILDER_WORK_END_HOUR, isBuilderWorkTime, isHouseUnderRenovation } from "../../../shared/housing";
import { walkingMinutesBetween } from "../../../shared/terrain";
import type {
  DestinationKind, Personality, Position, Resident, WorldState,
} from "../../../shared/types";

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const hourOf = (world: WorldState) => world.minuteOfDay / 60;

const people: { name: string; color: number; personality: Personality }[] = [
  { name: "Luna", color: 0xff8fab, personality: { diligence: .92, laziness: .12, sociability: .65, ambition: .82, sleepHour: 22, wakeHour: 6.5 } },
  { name: "Theo", color: 0x64b5f6, personality: { diligence: .78, laziness: .28, sociability: .45, ambition: .7, sleepHour: 23, wakeHour: 7 } },
  { name: "Maya", color: 0xffb74d, personality: { diligence: .86, laziness: .2, sociability: .8, ambition: .62, sleepHour: 22.5, wakeHour: 6.8 } },
  { name: "Rafa", color: 0x81c784, personality: { diligence: .48, laziness: .72, sociability: .88, ambition: .35, sleepHour: 0.5, wakeHour: 8.5 } },
  { name: "Iris", color: 0xba68c8, personality: { diligence: .95, laziness: .08, sociability: .35, ambition: .94, sleepHour: 21.5, wakeHour: 6 } },
  { name: "Noah", color: 0x4db6ac, personality: { diligence: .66, laziness: .42, sociability: .58, ambition: .55, sleepHour: 23.5, wakeHour: 7.5 } },
  { name: "Bia", color: 0xf06292, personality: { diligence: .82, laziness: .24, sociability: .92, ambition: .68, sleepHour: 22.2, wakeHour: 6.7 } },
  { name: "Caio", color: 0xffd54f, personality: { diligence: .36, laziness: .86, sociability: .74, ambition: .28, sleepHour: 1, wakeHour: 9 } },
  { name: "Nina", color: 0x90a4ae, personality: { diligence: .88, laziness: .16, sociability: .52, ambition: .76, sleepHour: 22, wakeHour: 6.4 } },
  { name: "Leo", color: 0xa1887f, personality: { diligence: .58, laziness: .55, sociability: .95, ambition: .44, sleepHour: 0, wakeHour: 8 } },
  { name: "Sofia", color: 0x7986cb, personality: { diligence: .9, laziness: .14, sociability: .7, ambition: .88, sleepHour: 21.8, wakeHour: 6.2 } },
  { name: "Enzo", color: 0xe57373, personality: { diligence: .7, laziness: .36, sociability: .62, ambition: .6, sleepHour: 23.2, wakeHour: 7.2 } },
];

/** Idades iniciais variadas (todos adultos trabalhadores nesta fundação). */
const initialAges = [24, 31, 19, 42, 27, 35, 22, 38, 29, 45, 26, 33];

export function createResidents(): Resident[] {
  return people.map((person, index) => {
    const house = cityLayout.houses[Math.floor(index / 2)];
    const factory = cityLayout.factories[Math.floor(index / 2)];
    const door = homeDoor(house);
    const ageYears = initialAges[index] ?? 25;
    const id = `resident-${index + 1}`;
    // Faculdade/técnico e profissão presumidos pela idade (v0.9.0): adultos da
    // população inicial já vêm com trajetória e profissão coerentes.
    const startEducationLevel = educationLevelFor(ageYears, 4380);
    const presumedHigher = presumedHigherEd(id, ageYears, startEducationLevel);
    const startProfession = professionFor({
      educationLevel: startEducationLevel,
      higherTrack: presumedHigher.track,
      higherDays: presumedHigher.days,
    });
    return {
      id,
      name: person.name,
      color: person.color,
      // População inicial alterna F/M por casa: cada casa começa com um casal.
      sex: index % 2 === 0 ? "F" : "M",
      alive: true,
      partnerId: `resident-${index % 2 === 0 ? index + 2 : index}`,
      // Casais da população inicial já estavam juntos antes do dia 1 (v10).
      relationshipDay: 1,
      parentIds: [],
      homeId: house.id,
      jobFactoryId: factory.id,
      position: { x: door.x + (index % 2 ? .45 : -.45), z: door.z },
      path: [],
      location: "city",
      state: "idle",
      thought: "acordando para o dia",
      needs: {
        energy: 72 + (index % 4) * 6,
        hunger: 68 + (index % 3) * 8,
        fun: 58 + (index % 5) * 7,
        social: 55 + (index % 4) * 9,
      },
      personality: person.personality,
      happiness: 70,
      money: 180 + index * 25,
      wagePerHour: Math.round(
        (11 + Math.round(person.personality.ambition * 5)) * wageMultiplierForProfession(startProfession),
      ),
      actionUntilTick: 0,
      nextDecisionTick: index * 24,
      lastWorkDay: 0,
      skippedWorkDays: 0,
      workedTicksToday: 0,
      // Nascimento recuado para a idade inicial já valer no dia 1 do mundo.
      birthDay: 1 - ageYears * 365 - ((index * 53) % 365),
      ageYears,
      health: initialHealthForAge(ageYears),
      lifespanYears: lifespanForId(id),
      // População inicial é adulta e já concluiu os estudos no passado do mundo.
      educationLevel: startEducationLevel,
      educationDays: 4380,
      lastSchoolDay: 0,
      // População inicial já mora na própria casa (sem pais no mundo): nunca "sai de casa".
      movedOutDay: undefined,
      // Faculdade/técnico presumidos (v8) e profissão derivada da escolaridade.
      higherTrack: presumedHigher.track,
      higherDays: presumedHigher.days,
      lastHigherDay: 0,
      profession: startProfession,
      // Primeiro conjunto da população inicial (v11), pela geração 0.
      outfit: outfitForId(id, 0, { ageYears, hasJob: true }),
      // Desempenho inicial presumido (v13); primeira revisão aos 90 dias.
      performance: presumedPerformanceForId(id, person.personality.diligence, initialHealthForAge(ageYears)),
      lastReviewDay: 1,
      workedDaysSinceReview: 0,
      skippedDaysSinceReview: 0,
      performanceWarnings: 0,
      // Turno da fábrica atual (v14) e ficha de prova limpa: a população
      // inicial já está empregada, sem precisar refazer prova.
      shift: shiftForId(id, factory.id),
      applicationDay: 0,
      examAttempts: 0,
      examCooldownUntilDay: 0,
      lastExamScore: 0,
      lastExamFactoryId: "",
      // Ninguém da população inicial foi pedreiro ainda (v26).
      builderRenovations: 0,
      // Ninguém da população inicial vendeu casa própria ainda (v29).
      housesSold: 0,
      saleTotal: 0,
      lastSaleDay: 0,
      // Ninguém da população inicial recebeu aluguel de segunda moradia (v31).
      rentalIncomeTotal: 0,
    };
  });
}

function updateHappiness(resident: Resident) {
  const { energy, hunger, fun, social } = resident.needs;
  resident.happiness = Math.round(clamp(energy * .3 + hunger * .3 + fun * .2 + social * .2));
}

/** Casa em reforma da qual este morador é o pedreiro (v0.35.0), se houver. */
function builderHouseFor(world: WorldState, resident: Resident) {
  return world.houses.find(
    (house) => isHouseUnderRenovation(house) && house.renovationBuilderId === resident.id,
  );
}

/** Vaga do pedreiro no canteiro: ao lado da porta da casa em reforma, na rua. */
function builderSlot(houseId: string): Position {
  const lot = houseLotById(houseId);
  if (!lot) return { x: 0, z: -2 };
  const door = homeDoor(lot);
  return { x: door.x + 0.5, z: door.z - 0.5 };
}

function decayNeeds(world: WorldState, resident: Resident) {
  const needs = resident.needs;
  if (resident.state === "sleeping") needs.energy += .05625;
  else needs.energy -= resident.state === "working" || resident.state === "building" ? .009375 : .0065;
  needs.hunger -= resident.state === "eating" ? -.125 : .0075;
  needs.fun -= resident.state === "leisure" || resident.state === "socializing" ? -.0875 : resident.state === "studying" ? -.02 : .005;
  needs.social -= resident.state === "socializing" ? -.1 : .00425;
  if (resident.state === "working") {
    needs.fun -= .00175;
    resident.workedTicksToday += 1;
    resident.lastWorkDay = world.day;
    if (world.tick % 240 === 0) {
      const factory = world.factories.find((item) => item.id === resident.jobFactoryId);
      if (factory) {
        const wage = Math.min(factory.money, resident.wagePerHour);
        factory.money -= wage;
        factory.expensesTotal += wage;
        resident.money += wage;
      }
    }
  }
  // Pedreiro no canteiro (v0.35.0): cansa como o trabalho, mas sem salário
  // de fábrica nem contagem de presença — a diária vem da reforma, no
  // advanceHousing, e não conta como falta.
  if (resident.state === "building") needs.fun -= .00175;
  needs.energy = clamp(needs.energy);
  needs.hunger = clamp(needs.hunger);
  needs.fun = clamp(needs.fun);
  needs.social = clamp(needs.social);
  // Saúde segue as necessidades (máx. ~±10/dia) e declina devagar após os 60.
  const averageNeed = (needs.energy + needs.hunger + needs.fun + needs.social) / 4;
  let healthDelta = Math.max(-0.002, Math.min(0.002, (averageNeed - 65) * 0.00005));
  if (resident.ageYears >= 60) healthDelta -= (resident.ageYears - 59) * 0.000002;
  resident.health = clamp(resident.health + healthDelta);
  updateHappiness(resident);
}

// Rota pela grade (v0.13.0): A* contornando os prédios e preferindo as ruas,
// substituindo o caminho em L (z=0) que cortava lotes e quinas de prédio.
function navigationPath(from: Position, to: Position): Position[] {
  return findPath(from, to);
}

function startWalking(resident: Resident, destination: DestinationKind, target: Position, thought: string) {
  resident.destination = destination;
  resident.state = "walking";
  resident.location = destination === "leisure" || destination === "social" ? "city" : resident.location === "factory" ? "factory" : "city";
  resident.path = resident.location === "factory"
    ? [{ x: 0, z: 4.7 }]
    : navigationPath(resident.position, target);
  resident.thought = thought;
  // Guarda o destino externo para continuar depois de atravessar a porta.
  resident.actionUntilTick = 0;
  (resident as Resident & { pendingTarget?: Position }).pendingTarget = target;
}

function chooseAction(world: WorldState, resident: Resident, log: (message: string) => void) {
  const hour = hourOf(world);
  const p = resident.personality;
  const needs = resident.needs;
  const factoryLayout = cityLayout.factories.find((factory) => factory.id === resident.jobFactoryId);
  const jobFactory = world.factories.find((factory) => factory.id === resident.jobFactoryId);
  const qualifiedForJob = jobFactory
    ? meetsProfessionRequirement(resident.profession, jobFactory.requiredProfession)
    : false;
  const house = houseLotById(resident.homeId)!;
  // Pedreiro da reforma (v0.35.0): em horário de obra, o canteiro é o
  // trabalho do dia — acima da fábrica, abaixo da aula (a guarda de
  // escola/faculdade zera os demais scores em horário de aula).
  const builderHouse = builderHouseFor(world, resident);
  // Distância casa→trabalho entra na decisão (RF-24, v0.15.0): deslocamento a
  // pé longo torna o turno menos atraente — morar longe custa tempo de vida.
  // É penalidade de score, não proibição: quem precisa trabalhar continua indo.
  const commutePenalty = factoryLayout
    ? Math.min(25, walkingMinutesBetween(homeDoor(house), factoryDoor(factoryLayout)) * 0.6)
    : 0;
  // Turno da noite (v14) inverte o relógio do sono: quem trabalha 19h–3h
  // dorme de dia. Para os demais turnos, o horário de dormir é o da personalidade.
  const sleepClockHour = resident.shift === "noite" ? (hour + 12) % 24 : hour;
  const isSleepTime = p.sleepHour < 12
    ? sleepClockHour < p.wakeHour || sleepClockHour >= p.sleepHour + 12
    : sleepClockHour >= p.sleepHour || sleepClockHour < p.wakeHour;
  const isWorkTime = isShiftWorkTime(resident.shift, hour) && canWork(resident.ageYears);
  const isBaby = resident.ageYears < 3;
  const isMinor = resident.ageYears < 16;
  const isSchoolHour = isSchoolTime(resident.ageYears, hour);
  const isCollegeHour = isHigherEdTime(resident, hour);

  const scores: { action: DestinationKind; score: number }[] = [
    {
      action: "school",
      score: isSchoolHour ? 95 + resident.personality.diligence * 20 - resident.personality.laziness * 15 : -100,
    },
    {
      action: "college",
      score: isCollegeHour ? 95 + resident.personality.diligence * 20 - resident.personality.laziness * 10 : -100,
    },
    {
      action: "building",
      score: builderHouse && isBuilderWorkTime(hour) && needs.energy >= 18 && needs.hunger >= 18 ? 200 : -100,
    },
    {
      action: "work",
      score: isWorkTime && factoryLayout && qualifiedForJob
        ? 38 + p.diligence * 58 + p.ambition * 34 - p.laziness * 62 - (100 - needs.energy) * .48 - (100 - resident.happiness) * .18 + Math.max(0, 520 - resident.money) * .07 - commutePenalty
        : -100,
    },
    { action: "sleep", score: (100 - needs.energy) * .95 + (isSleepTime ? 58 : 0) + p.laziness * 8 + (isBaby ? 45 : 0) },
    { action: "eat", score: (100 - needs.hunger) * 1.05 + (hour > 11.5 && hour < 13.5 ? 24 : 0) + (isBaby ? 30 : 0) },
    { action: "leisure", score: (100 - needs.fun) * .72 + p.laziness * 28 + (isWorkTime ? p.laziness * 34 : 12) + (isMinor && !isBaby ? 22 : 0) },
    { action: "social", score: (100 - needs.social) * .68 + p.sociability * 34 + (isMinor && !isBaby ? 18 : 0) },
    { action: "wander", score: 18 + p.sociability * 8 },
  ];

  // Bebês ficam em casa (dormir/comer); crianças e adolescentes não trabalham.
  if (isBaby) {
    for (const action of ["leisure", "social", "wander"] as DestinationKind[]) {
      scores.find((item) => item.action === action)!.score = -100;
    }
  }
  // Horário escolar (8h–12h, 6–17 anos): vai para a escola, salvo necessidade crítica.
  if (isSchoolHour && needs.energy >= 18 && needs.hunger >= 18) {
    for (const item of scores) if (item.action !== "school") item.score = -100;
  }
  // Horário de faculdade/técnico (13h–17h, 18–24 anos): vai para a aula, salvo necessidade crítica.
  if (isCollegeHour && needs.energy >= 18 && needs.hunger >= 18) {
    for (const item of scores) if (item.action !== "college") item.score = -100;
  }
  if (needs.energy < 18) scores.find((item) => item.action === "sleep")!.score += 90;
  if (needs.hunger < 18) scores.find((item) => item.action === "eat")!.score += 90;
  scores.sort((a, b) => b.score - a.score);
  // Pequena aleatoriedade entre as duas melhores opções evita robôs idênticos.
  const chosen = scores[Math.random() < .18 && scores[1].score > scores[0].score - 12 ? 1 : 0].action;

  if (isWorkTime && !isCollegeHour && hoursIntoShift(resident.shift, hour) >= 2 && chosen !== "work" && chosen !== "building" && resident.lastWorkDay !== world.day && resident.workedTicksToday === 0) {
    resident.skippedWorkDays += 1;
    resident.skippedDaysSinceReview += 1;
    resident.lastWorkDay = world.day;
    log(`${resident.name} matou o trabalho hoje (${resident.thought || "personalidade"}).`);
  }

  switch (chosen) {
    case "school":
      startWalking(resident, "school", schoolDoor(), "indo para a escola");
      break;
    case "college":
      startWalking(
        resident,
        "college",
        collegeDoor(),
        resident.higherTrack === "tecnico" ? "indo para o curso técnico" : "indo para a faculdade",
      );
      break;
    case "building": {
      const house = builderHouseFor(world, resident);
      if (house) {
        startWalking(resident, "building", builderSlot(house.id), "indo reformar a casa");
      } else {
        startWalking(resident, "sleep", homeDoor(houseLotById(resident.homeId)!), "preciso descansar em casa");
      }
      break;
    }
    case "work":
      if (factoryLayout) {
        startWalking(resident, "work", factoryDoor(factoryLayout), `indo trabalhar na ${factoryLayout.name}`);
      } else {
        startWalking(resident, "sleep", homeDoor(house), "preciso descansar em casa");
      }
      break;
    case "sleep":
      startWalking(resident, "sleep", homeDoor(house), "preciso dormir");
      break;
    case "eat":
      startWalking(resident, "eat", homeDoor(house), "vou comer em casa");
      break;
    case "leisure":
      startWalking(resident, "leisure", { x: cityLayout.plaza.x + (Math.random() * 3 - 1.5), z: cityLayout.plaza.z + (Math.random() * 1.6 - .8) }, "quero um tempo na praça");
      break;
    case "social":
      startWalking(resident, "social", { x: cityLayout.plaza.x + (Math.random() * 2.4 - 1.2), z: cityLayout.plaza.z }, "quero conversar com alguém");
      break;
    default:
      startWalking(resident, "wander", { x: Math.random() * 42 - 21, z: Math.random() < .5 ? -1.4 : 1.4 }, "dando uma volta");
  }
  resident.nextDecisionTick = world.tick + 360 + Math.floor(Math.random() * 280);
}

function arrive(world: WorldState, resident: Resident, log: (message: string) => void) {
  const destination = resident.destination;
  resident.path = [];
  if (destination === "work") {
    const coworkers = world.residents.filter((item) => item.alive && item.jobFactoryId === resident.jobFactoryId);
    const slot = Math.max(0, coworkers.findIndex((item) => item.id === resident.id));
    resident.location = "factory";
    resident.position = machineSlot(slot);
    resident.state = "working";
    resident.thought = "trabalhando";
    return;
  }
  if (destination === "school") {
    const students = world.residents.filter((item) => item.alive && isSchoolTime(item.ageYears, hourOf(world)));
    const slot = Math.max(0, students.findIndex((item) => item.id === resident.id));
    resident.location = "school";
    resident.position = schoolYardSlot(slot);
    resident.state = "studying";
    resident.thought = "estudando na escola";
    const hoursLeft = Math.max(0.5, SCHOOL_END_HOUR - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    // Presença: conta no máximo um dia letivo por dia (na chegada à escola).
    if (resident.lastSchoolDay !== world.day) {
      resident.lastSchoolDay = world.day;
      resident.educationDays += 1;
      resident.educationLevel = educationLevelFor(resident.ageYears, resident.educationDays);
    }
    return;
  }
  if (destination === "college") {
    const students = world.residents.filter((item) => item.alive && isHigherEdTime(item, hourOf(world)));
    const slot = Math.max(0, students.findIndex((item) => item.id === resident.id));
    resident.location = "college";
    resident.position = collegeYardSlot(slot);
    resident.state = "studying";
    resident.thought = resident.higherTrack === "tecnico"
      ? "estudando no curso técnico"
      : "estudando na faculdade";
    const hoursLeft = Math.max(0.5, HIGHER_ED_END_HOUR - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    // Presença: conta no máximo um dia de aula superior por dia (na chegada).
    if (resident.lastHigherDay !== world.day) {
      resident.lastHigherDay = world.day;
      const wasCompleted = isHigherEdCompleted(resident.higherTrack, resident.higherDays);
      resident.higherDays += 1;
      if (!wasCompleted && isHigherEdCompleted(resident.higherTrack, resident.higherDays)) {
        const nextProfession = professionFor(resident);
        if (nextProfession !== resident.profession) {
          resident.wagePerHour = wageAfterProfessionChange(
            resident.wagePerHour, resident.profession, nextProfession,
          );
          resident.profession = nextProfession;
        }
        log(`${resident.name} concluiu ${HIGHER_TRACK_LABELS[resident.higherTrack]} e virou ${PROFESSION_LABELS[nextProfession]}.`);
      }
    }
    return;
  }
  if (destination === "building") {
    const house = builderHouseFor(world, resident);
    const slot = house ? builderSlot(house.id) : { x: resident.position.x, z: resident.position.z };
    resident.location = "home";
    resident.position = slot;
    resident.state = "building";
    resident.thought = "reformando a casa";
    const hoursLeft = Math.max(0.5, BUILDER_WORK_END_HOUR - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    return;
  }
  if (destination === "sleep" || destination === "eat") {
    resident.location = "home";
    resident.state = destination === "sleep" ? "sleeping" : "eating";
    resident.thought = destination === "sleep" ? "dormindo" : "comendo";
    resident.actionUntilTick = world.tick + (destination === "sleep" ? 1200 : 336);
    return;
  }
  resident.location = destination === "leisure" || destination === "social" ? "plaza" : "city";
  resident.state = destination === "social" ? "socializing" : "leisure";
  resident.thought = destination === "social" ? "conversando na praça" : "relaxando";
  resident.actionUntilTick = world.tick + 440 + Math.floor(Math.random() * 360);
}

function leaveCurrentPlace(world: WorldState, resident: Resident, log: (message: string) => void) {
  if (resident.location === "factory") {
    const factoryLayout = cityLayout.factories.find((factory) => factory.id === resident.jobFactoryId);
    resident.location = "city";
    resident.position = factoryLayout ? factoryDoor(factoryLayout) : resident.position;
    resident.state = "idle";
    resident.destination = undefined;
    resident.nextDecisionTick = world.tick;
    return;
  }
  if (resident.location === "home") {
    const house = houseLotById(resident.homeId)!;
    resident.location = "city";
    resident.position = homeDoor(house);
    resident.state = "idle";
    resident.destination = undefined;
    resident.nextDecisionTick = world.tick;
    return;
  }
  resident.state = "idle";
  resident.destination = undefined;
  chooseAction(world, resident, log);
}

function moveResident(world: WorldState, resident: Resident, log: (message: string) => void) {
  const target = resident.path[0];
  if (!target) {
    arrive(world, resident, log);
    return;
  }
  const dx = target.x - resident.position.x;
  const dz = target.z - resident.position.z;
  const distance = Math.hypot(dx, dz);
  const speed = .2;
  if (distance <= speed) {
    resident.position = { ...target };
    resident.path.shift();
    if (resident.path.length === 0) {
      if (resident.location === "factory") {
        leaveCurrentPlace(world, resident, log);
        chooseAction(world, resident, log);
      } else {
        arrive(world, resident, log);
      }
    }
    return;
  }
  resident.position.x += (dx / distance) * speed;
  resident.position.z += (dz / distance) * speed;
}

export function tickResidents(world: WorldState, log: (message: string) => void) {
  const hour = hourOf(world);
  for (const resident of world.residents) {
    if (!resident.alive) continue;
    decayNeeds(world, resident);

    if (resident.state === "walking") {
      moveResident(world, resident, log);
      continue;
    }

    if (resident.state === "working") {
      const collegeTime = isHigherEdTime(resident, hour);
      const jobFactory = world.factories.find((factory) => factory.id === resident.jobFactoryId);
      const qualifiedForJob = jobFactory
        ? meetsProfessionRequirement(resident.profession, jobFactory.requiredProfession)
        : false;
      const inShift = isShiftWorkTime(resident.shift, hour);
      // Pedreiro (v0.35.0): em horário de obra, sai da fábrica para o
      // canteiro — a saída pela porta redecide a ação e o score da obra vence.
      const builderHouse = builderHouseFor(world, resident);
      if (builderHouse && isBuilderWorkTime(hour) && resident.needs.energy >= 18 && resident.needs.hunger >= 18) {
        resident.state = "walking";
        resident.destination = "building";
        resident.path = [{ x: 0, z: 4.7 }];
        resident.thought = "hora da obra — vou reformar a casa";
        continue;
      }
      if (!qualifiedForJob || !canWork(resident.ageYears) || !inShift || collegeTime || resident.needs.energy < 14 || resident.needs.hunger < 16 || (hour >= 12 && hour < 13 && resident.needs.hunger < 52)) {
        resident.state = "walking";
        resident.destination = resident.needs.energy < 20 ? "sleep" : "leisure";
        resident.path = [{ x: 0, z: 4.7 }];
        resident.thought = collegeTime
          ? (resident.higherTrack === "tecnico" ? "hora do curso técnico" : "hora da faculdade")
          : !qualifiedForJob ? "sem qualificação para este posto"
          : !inShift ? "fim do turno" : "não aguento mais trabalhar agora";
      }
      continue;
    }

    if (resident.state === "building") {
      // A obra acaba às 17h (ou quando o pedreiro não aguenta mais); sair do
      // canteiro volta para casa pela porta, como sair de casa normalmente.
      const over = hour >= BUILDER_WORK_END_HOUR || world.tick >= resident.actionUntilTick
        || resident.needs.energy < 14 || resident.needs.hunger < 16;
      if (over) leaveCurrentPlace(world, resident, log);
      continue;
    }

    if (resident.state === "sleeping") {
      // Turno da noite dorme de dia e acorda à tarde, a tempo do turno das 19h.
      const wake = resident.shift === "noite"
        ? hour >= 12 && hour < 19 && resident.needs.energy > 58
        : hour >= resident.personality.wakeHour && hour < 12 && resident.needs.energy > 58;
      if (wake || resident.needs.energy >= 98) leaveCurrentPlace(world, resident, log);
      continue;
    }

    if (resident.state === "studying") {
      // Escola acaba às 12h; faculdade/técnico, às 17h (inclusive no dia da formatura).
      const classOver = resident.location === "college"
        ? hour >= HIGHER_ED_END_HOUR || resident.ageYears > HIGHER_ED_MAX_AGE
          || resident.needs.energy < 14 || resident.needs.hunger < 16
        : hour >= SCHOOL_END_HOUR || !isSchoolTime(resident.ageYears, hour)
          || resident.needs.energy < 14 || resident.needs.hunger < 16;
      if (classOver || world.tick >= resident.actionUntilTick) {
        resident.location = "city";
        leaveCurrentPlace(world, resident, log);
      }
      continue;
    }

    if (["eating", "leisure", "socializing"].includes(resident.state)) {
      if (world.tick >= resident.actionUntilTick) leaveCurrentPlace(world, resident, log);
      continue;
    }

    if (world.tick >= resident.nextDecisionTick) chooseAction(world, resident, log);
  }
}
