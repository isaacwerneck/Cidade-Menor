import {
  cityLayout, factoryDoor, homeDoor, homeInteriorSlot, houseLotById, lotById, machineSlot, queueSlotsFor, schoolDoor, streets,
} from "../../../shared/layout";
import {
  appearanceForId, canWork, educationLevelFor, FACULDADE_COMPLETION_DAYS, haircutForId, hoursIntoShift, initialHealthForAge,
  isSchoolTime, isShiftWorkTime, lifespanForId, meetsProfessionRequirement, outfitForId,
  presumedPerformanceForId, professionFor, SCHOOL_END_HOUR, SCHOOL_ROOM_CAPACITY, shiftForId, TECNICO_COMPLETION_DAYS,
  wageMultiplierForProfession,
} from "../../../shared/life";
import { findPath, isWalkablePoint, MIN_SEPARATION_M, separateBodies, collisionRadiusFor } from "../../../shared/navigation";
import { BUILDER_WORK_END_HOUR, isBuilderWorkTime, isHouseUnderRenovation, PROJECT_STAGES } from "../../../shared/housing";
import { walkingMinutesBetween } from "../../../shared/terrain";
import {
  CARRY_SPEED_FACTOR, carryingThought, HAUL_DEST_MAX, HAUL_LOAD, haulRouteFor, isPublicServiceFactory, priceForItem,
} from "../../../shared/economy";
import type {
  DestinationKind, EducationLevel, Factory, HigherTrack, Personality, Position, Resident, SkillId, WorldState,
} from "../../../shared/types";
import { itemNames } from "../../../shared/types";

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const hourOf = (world: WorldState) => world.minuteOfDay / 60;

/** Velocidade a pé: 5 km/h em ticks de 15 s — ~20,8 m por tick. Com a
 *  grade de 1 m, um tick atravessa vários pontos do caminho (moveResident
 *  consome vários waypoints por tick); a velocidade antiga de 0,2 u/tick
 *  era 20 m/tick na escala antiga de 100 m/u e viraria 0,2 m/tick aqui. */
export const WALK_SPEED_PER_TICK = (5000 / 60) * 0.25;

/** RNG com seed (mulberry32) para o kit inicial: mesma seed, mesmo kit. */
function makeKitRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Um morador do kit inicial (PLANO-FINAL §3.1): papel, sexo, idade,
 *  escolaridade e habilidades (no máximo 3 por pessoa). */
interface KitPersonSpec {
  role: string;
  jobFactoryId: string;
  sex: "F" | "M";
  ageYears: number;
  educationLevel: EducationLevel;
  higherTrack: HigherTrack;
  skills: SkillId[];
}

/** Habilidades por papel (2–3 por pessoa; crianças: no máximo 1). */
const SKILLS_BY_ROLE: Record<string, SkillId[]> = {
  "pedreiro": ["alvenaria", "carregar", "carpintaria"],
  "padeira": ["panificacao", "culinaria"],
  "atendente": ["atendimento", "carregar"],
  "cozinheira": ["culinaria", "panificacao"],
  "usina": ["operar-usina", "carregar"],
  "professor": ["ensino", "atendimento"],
  "enfermeira": ["saude", "atendimento"],
  "medico": ["saude", "ensino"],
  "vendedor": ["vendas", "atendimento"],
  "estoquista": ["estoque", "carregar"],
  "lenhador": ["extracao", "carregar"],
  "fazendeiro": ["agricultura", "carregar"],
  "artesao": ["marcenaria", "carpintaria"],
  "escolar": ["carregar"],
  "pequena": [],
};

/** As 7 famílias do kit inicial — 17 adultos trabalhadores + 3 crianças.
 *  Composição definida na Fase A (ponto em aberto do §11.2 do plano,
 *  pendente de confirmação do Isaac): todos os casais têm filhos em casa
 *  (F3/F4/F5 com filhos adultos) e F7 é um casal sem filhos. */
const KIT_FAMILIES: KitPersonSpec[][] = [
  [
    { role: "pedreiro", jobFactoryId: "oficina", sex: "M", ageYears: 34, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.pedreiro },
    { role: "padeira", jobFactoryId: "padaria", sex: "F", ageYears: 32, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.padeira },
    { role: "escolar", jobFactoryId: "", sex: "F", ageYears: 9, educationLevel: "fundamental", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.escolar },
    { role: "escolar", jobFactoryId: "", sex: "M", ageYears: 7, educationLevel: "fundamental", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.escolar },
  ],
  [
    { role: "usina", jobFactoryId: "usina", sex: "M", ageYears: 29, educationLevel: "concluido", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.usina },
    { role: "atendente", jobFactoryId: "padaria", sex: "F", ageYears: 27, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.atendente },
    { role: "pequena", jobFactoryId: "", sex: "F", ageYears: 4, educationLevel: "nenhum", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.pequena },
  ],
  [
    { role: "professor", jobFactoryId: "escola", sex: "M", ageYears: 41, educationLevel: "concluido", higherTrack: "faculdade", skills: SKILLS_BY_ROLE.professor },
    { role: "enfermeira", jobFactoryId: "posto", sex: "F", ageYears: 38, educationLevel: "concluido", higherTrack: "tecnico", skills: SKILLS_BY_ROLE.enfermeira },
    { role: "vendedor", jobFactoryId: "mercado", sex: "M", ageYears: 19, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.vendedor },
  ],
  [
    { role: "medico", jobFactoryId: "posto", sex: "M", ageYears: 45, educationLevel: "concluido", higherTrack: "faculdade", skills: SKILLS_BY_ROLE.medico },
    { role: "cozinheira", jobFactoryId: "padaria", sex: "F", ageYears: 43, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.cozinheira },
    { role: "estoquista", jobFactoryId: "mercado", sex: "M", ageYears: 21, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.estoquista },
  ],
  [
    { role: "usina", jobFactoryId: "usina", sex: "M", ageYears: 36, educationLevel: "concluido", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.usina },
    { role: "lenhador", jobFactoryId: "mata", sex: "F", ageYears: 33, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.lenhador },
    { role: "lenhador", jobFactoryId: "pedreira", sex: "M", ageYears: 18, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.lenhador },
  ],
  [
    { role: "fazendeiro", jobFactoryId: "fazenda", sex: "M", ageYears: 52, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.fazendeiro },
    { role: "artesao", jobFactoryId: "oficina", sex: "F", ageYears: 49, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.artesao },
  ],
  [
    { role: "pedreiro", jobFactoryId: "oficina", sex: "M", ageYears: 38, educationLevel: "medio", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.pedreiro },
    { role: "usina", jobFactoryId: "usina", sex: "F", ageYears: 35, educationLevel: "concluido", higherTrack: "nenhum", skills: SKILLS_BY_ROLE.usina },
  ],
];

const KIT_NAMES_F = [
  "Alice", "Beatriz", "Clara", "Dora", "Elisa", "Flora", "Gaia", "Helena", "Iris", "Julia",
  "Luna", "Maya", "Nina", "Sofia", "Bia", "Lara", "Rita", "Teresa", "Vera", "Lia",
];
const KIT_NAMES_M = [
  "Arthur", "Bernardo", "Caetano", "Davi", "Elias", "Felipe", "Gabriel", "Heitor", "Igor", "Jonas",
  "Theo", "Rafa", "Noah", "Caio", "Leo", "Enzo", "Otavio", "Miguel", "Pedro", "Andre",
];
const KIT_COLORS = [
  0xff8fab, 0x64b5f6, 0xffb74d, 0x81c784, 0xba68c8, 0x4db6ac, 0xf06292, 0xffd54f, 0x90a4ae, 0xa1887f,
  0x7986cb, 0xe57373, 0xfff176, 0x9575cd, 0x4fc3f7, 0xaed581, 0xffb300, 0x8d6e63, 0x80cbc4, 0xef9a9a,
];

/** Kit inicial (PLANO-FINAL §3): 20 pessoas em 7 famílias, uma casa por
 *  família. Família↔casa, nomes, personalidades e dinheiro variam com a
 *  seed (shuffle com RNG com seed); adultos primeiro, depois as crianças. */
export function createResidents(seed = 1): Resident[] {
  const rng = makeKitRng(seed);
  // Embaralha família↔casa e nomes (sem repetir nome por sexo).
  const familyOrder = KIT_FAMILIES.map((_, index) => index);
  for (let i = familyOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [familyOrder[i], familyOrder[j]] = [familyOrder[j], familyOrder[i]];
  }
  const namesF = [...KIT_NAMES_F];
  const namesM = [...KIT_NAMES_M];
  for (let i = namesF.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [namesF[i], namesF[j]] = [namesF[j], namesF[i]];
  }
  for (let i = namesM.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [namesM[i], namesM[j]] = [namesM[j], namesM[i]];
  }
  let nextF = 0;
  let nextM = 0;
  const adults: Resident[] = [];
  const children: Resident[] = [];
  familyOrder.forEach((familyIndex, houseIndex) => {
    const members = KIT_FAMILIES[familyIndex];
    const house = cityLayout.houses[houseIndex];
    // Dinheiro da família: R$ 300–600 (seed) dividido entre os adultos;
    // crianças começam com R$ 25 cada.
    const familyMoney = 300 + Math.floor(rng() * 301);
    const adultCount = members.filter((member) => member.ageYears >= 18).length;
    const adultShare = Math.floor(familyMoney / Math.max(1, adultCount));
    const memberIds: string[] = [];
    members.forEach((spec) => {
      const isAdult = spec.ageYears >= 18;
      const id = `resident-${adults.length + children.length + 1}`;
      memberIds.push(id);
      const name = spec.sex === "F" ? namesF[nextF++] : namesM[nextM++];
      const color = KIT_COLORS[(adults.length + children.length) % KIT_COLORS.length];
      const personality: Personality = {
        diligence: 0.35 + rng() * 0.6,
        laziness: 0.08 + rng() * 0.78,
        sociability: 0.35 + rng() * 0.6,
        ambition: 0.28 + rng() * 0.66,
        sleepHour: 21.5 + rng() * 3,
        wakeHour: 6 + rng() * 3,
      };
      const higherDays = spec.higherTrack === "faculdade"
        ? FACULDADE_COMPLETION_DAYS
        : spec.higherTrack === "tecnico" ? TECNICO_COMPLETION_DAYS : 0;
      const profession = professionFor({
        educationLevel: spec.educationLevel, higherTrack: spec.higherTrack, higherDays,
      });
      const educationDays = spec.educationLevel === "concluido" ? 4380
        : spec.educationLevel === "medio" ? 2200
        : spec.educationLevel === "fundamental" ? Math.max(0, (spec.ageYears - 6) * 180) : 0;
      const hasJob = spec.jobFactoryId !== "";
      const resident: Resident = {
        id,
        name,
        color,
        sex: spec.sex,
        alive: true,
        partnerId: undefined,
        relationshipDay: 1,
        parentIds: [],
        // Fase E: aparência persistente por pessoa (corte pela idade).
        appearance: { ...appearanceForId(id), haircut: haircutForId(id, spec.ageYears) },
        homeId: house.id,
        jobFactoryId: spec.jobFactoryId,
        position: { x: homeDoor(house).x + (memberIds.length % 2 ? .45 : -.45), z: homeDoor(house).z },
        path: [],
        location: "city",
        insideId: undefined,
        collisionRadius: collisionRadiusFor(id, spec.ageYears),
        queueBuildingId: undefined,
        queueSlot: undefined,
        state: "idle",
        thought: "acordando para o dia",
        needs: {
          energy: 72 + (memberIds.length % 4) * 6,
          hunger: 68 + (memberIds.length % 3) * 8,
          fun: 58 + (memberIds.length % 5) * 7,
          social: 55 + (memberIds.length % 4) * 9,
        },
        personality,
        happiness: 70,
        money: isAdult ? adultShare : 25,
        wagePerHour: Math.round(
          (11 + Math.round(personality.ambition * 5)) * wageMultiplierForProfession(profession),
        ),
        actionUntilTick: 0,
        nextDecisionTick: memberIds.length * 24,
        lastWorkDay: 0,
        skippedWorkDays: 0,
        workedTicksToday: 0,
        birthDay: 1 - spec.ageYears * 365 - ((memberIds.length * 53) % 365),
        ageYears: spec.ageYears,
        health: initialHealthForAge(spec.ageYears),
        lifespanYears: lifespanForId(id),
        educationLevel: spec.educationLevel,
        educationDays,
        lastSchoolDay: 0,
        movedOutDay: undefined,
        higherTrack: spec.higherTrack,
        higherDays,
        lastHigherDay: 0,
        profession,
        skills: [...spec.skills],
        outfit: outfitForId(id, 0, { ageYears: spec.ageYears, hasJob }),
        performance: presumedPerformanceForId(id, personality.diligence, initialHealthForAge(spec.ageYears)),
        lastReviewDay: 1,
        workedDaysSinceReview: 0,
        skippedDaysSinceReview: 0,
        performanceWarnings: 0,
        shift: shiftForId(id, spec.jobFactoryId || "manha"),
        applicationDay: 0,
        examAttempts: 0,
        examCooldownUntilDay: 0,
        lastExamScore: 0,
        lastExamFactoryId: "",
        builderRenovations: 0,
        housesSold: 0,
        saleTotal: 0,
        lastSaleDay: 0,
        rentalIncomeTotal: 0,
      };
      (isAdult ? adults : children).push(resident);
    });
    // Casais: os dois primeiros adultos da família são parceiros; os filhos
    // (membros menores de 18) têm os pais como parentIds.
    const familyAdults = members
      .map((spec, index) => ({ spec, id: memberIds[index] }))
      .filter((item) => item.spec.ageYears >= 18);
    if (familyAdults.length >= 2) {
      const [first, second] = familyAdults;
      const a = [...adults, ...children].find((item) => item.id === first.id)!;
      const b = [...adults, ...children].find((item) => item.id === second.id)!;
      a.partnerId = second.id;
      b.partnerId = first.id;
    }
    members.forEach((spec, index) => {
      if (spec.ageYears < 18 && familyAdults.length >= 2) {
        const child = [...adults, ...children].find((item) => item.id === memberIds[index])!;
        child.parentIds = [familyAdults[0].id, familyAdults[1].id];
      }
    });
  });
  return [...adults, ...children];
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

/** Lote da faculdade (Fase D): o prédio entregue pela obra; undefined sem prédio. */
function collegeLotFor(world: WorldState) {
  const building = world.growth?.buildings.find((item) => item.kind === "faculdade");
  if (building) return lotById(building.lotId);
  return lotById("faculdade");
}

/** Capacidade de frequência da escola (Fase D, §7.4): salas × 12 alunos,
 *  limitada pelos professores (12 por professor) — sem professor, a turma
 *  espera fora, e o HUD diz. */
function schoolAttendanceCapacity(world: WorldState): number {
  const school = world.factories.find((factory) => factory.id === "escola");
  const rooms = school ? school.machines.length : 0;
  const teachers = world.residents.filter(
    (resident) => resident.alive && resident.jobFactoryId === "escola" && resident.skills.includes("ensino"),
  ).length;
  return Math.min(rooms, teachers) * SCHOOL_ROOM_CAPACITY;
}

function schoolStudentsInside(world: WorldState): number {
  return world.residents.filter((resident) => resident.alive && resident.insideId === "escola").length;
}

/**
 * Obra em que este morador é o pedreiro (Fase D, §7.2): reforma da casa
 * (v0.35.0) ou projeto por demanda — o canteiro é o mesmo (calçada ao lado
 * da porta do lote) e a rotina é a mesma; só muda o que está sendo erguido.
 */
function constructionSiteFor(world: WorldState, resident: Resident): { lotId: string; label: string; isRenovation: boolean } | undefined {
  const house = builderHouseFor(world, resident);
  if (house) return { lotId: house.id, label: "reformar a casa", isRenovation: true };
  const project = world.growth?.projects.find(
    (item) => item.builderId === resident.id && item.stageIndex < PROJECT_STAGES.length,
  );
  if (project) return { lotId: project.lotId, label: "trabalhar na obra", isRenovation: false };
  return undefined;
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
        // Salário (Fase C): sai do caixa da empresa — sem caixa, atrasa
        // (wage 0) em vez de nascer do nada. Financiamento público
        // (Fase F): serviço público sem caixa cobre a diferença com o
        // fundo municipal (repasse mensal) — o professor e o médico não
        // ficam meses sem receber porque a escola não vende nada. Sem
        // fundo, o atraso continua como antes (visível no HUD).
        const due = resident.wagePerHour;
        const fromFactory = Math.min(factory.money, due);
        let fromFund = 0;
        if (isPublicServiceFactory(factory.id) && fromFactory < due && world.economy) {
          fromFund = Math.min(world.economy.municipalFund, due - fromFactory);
          world.economy.municipalFund -= fromFund;
          world.economy.publicSubsidyTotal += fromFund;
        }
        const wage = fromFactory + fromFund;
        factory.money -= fromFactory;
        factory.expensesTotal += wage;
        // Folha (Fase C): ...o salário atrasa (wage 0) em vez de nascer do nada — e entra no
        // livro da semana da família (renda) para o inspetor de contas.
        factory.payrollTotal = (factory.payrollTotal ?? 0) + wage;
        resident.money += wage;
        if (world.economy && wage > 0) {
          const book = world.economy.weeklyFamily[resident.homeId] ?? { income: 0, expenses: 0 };
          book.income += wage;
          world.economy.weeklyFamily[resident.homeId] = book;
        }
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
  // Andando, a pessoa está fora, na rua/calçada — nunca "na fábrica"
  // estando no meio da rua (Fase B). A porta de saída, quando há uma, é
  // perna própria (ver tickResidents), não rota: o caminho aqui é só rua.
  resident.location = "city";
  resident.insideId = undefined;
  resident.path = navigationPath(resident.position, target);
  resident.thought = thought;
  resident.actionUntilTick = 0;
}

/** Índice do morador entre os moradores vivos da mesma casa (para o
 *  posto dele dentro de casa: cada um tem seu canto, sem dividir ponto). */
function householdIndex(world: WorldState, resident: Resident): number {
  const household = world.residents.filter((item) => item.alive && item.homeId === resident.homeId);
  return Math.max(0, household.findIndex((item) => item.id === resident.id));
}

/** Alguém fora, a menos de 1,2 m da porta deste edifício? A porta só admite
 *  uma pessoa por vez — quem chega depois espera na fila. */
function doorIsFree(world: WorldState, door: Position, exceptId?: string): boolean {
  return !world.residents.some((item) => item.alive && item.id !== exceptId
    && (item.location === "city" || item.location === "plaza")
    && Math.hypot(item.position.x - door.x, item.position.z - door.z) < 1.2);
}

/** Primeira vaga livre da fila de um edifício (0 = frente, junto à porta). */
function freeQueueSlot(world: WorldState, buildingId: string): number | undefined {
  const slots = queueSlotsFor(buildingId);
  for (let index = 0; index < slots.length; index += 1) {
    const taken = world.residents.some((item) => item.alive
      && item.queueBuildingId === buildingId && item.queueSlot === index);
    if (!taken) return index;
  }
  return undefined;
}

/** Põe o morador na fila de um edifício e o manda andar até a vaga. */
function joinQueue(world: WorldState, resident: Resident, destination: DestinationKind, buildingId: string, thought: string): boolean {
  const slot = freeQueueSlot(world, buildingId);
  if (slot === undefined) return false;
  resident.queueBuildingId = buildingId;
  resident.queueSlot = slot;
  startWalking(resident, destination, queueSlotsFor(buildingId)[slot], thought);
  return true;
}

/** Preço do pão hoje (Fase C): o preço diário da economia, com teto de
 *  ±30% — o mesmo que o HUD mostra e o gráfico registra. Sem preço diário
 *  ainda (primeiro dia), calcula ao vivo pelo estoque da padaria. */
function shopBreadPrice(world: WorldState, shopId: string): number {
  const stored = world.economy?.prices.pao;
  if (stored) return stored;
  const seller = world.factories.find((factory) => factory.id === shopId);
  return priceForItem("pao", seller?.inventory.pao ?? 0, world.economy?.weeklySales.pao ?? 0);
}

/** Prateleira vazia (Fase C): registra o evento uma vez por loja por dia —
 *  sem ele, a falta some no meio dos eventos da cidade. */
function recordEmptyShelf(world: WorldState, buildingId: string, log: (message: string) => void) {
  const economy = world.economy;
  if (!economy) return;
  if (economy.economyEvents.some((event) => event.kind === "empty-shelf"
    && event.factoryId === buildingId && event.day === world.day)) return;
  const name = buildingId === "padaria" ? "Padaria" : "Mercado";
  economy.economyEvents.unshift({
    tick: world.tick, day: world.day, kind: "empty-shelf", item: "pao", factoryId: buildingId,
    cause: `${name} sem pão no estoque — a padaria não repôs`,
    message: `Prateleira vazia: ${name} sem pão para vender.`,
  });
  economy.economyEvents = economy.economyEvents.slice(0, 40);
  log(`Prateleira vazia: ${name} sem pão para vender.`);
}

/**
 * Avanço das filas (Fase B): quem está na frente (slot 0, esperando) entra
 * quando a porta está livre; os demais andam uma vaga para a frente quando
 * a vaga da frente esvazia. Quem está na fila é âncora na separação — não
 * se move para dar passagem, e os outros desviam. Loja sem dinheiro: quem
 * chega na frente sem o preço do pão desiste da fila sem comprar; loja sem
 * pão: a prateleira está vazia e quem chega na frente desiste também.
 */
function advanceQueues(world: WorldState, log: (message: string) => void) {
  for (const buildingId of ["escola", "padaria", "mercado"]) {
    const queued = world.residents
      .filter((item) => item.alive && item.queueBuildingId === buildingId && item.queueSlot !== undefined)
      .sort((a, b) => (a.queueSlot ?? 0) - (b.queueSlot ?? 0));
    if (queued.length === 0) continue;
    // Mapa por vaga (não por índice no array): uma pessoa sozinha na vaga 1
    // também precisa avançar para a vaga 0 quando ela esvazia.
    const bySlot = new Map<number, (typeof queued)[number]>();
    for (const person of queued) bySlot.set(person.queueSlot ?? 0, person);
    const door = buildingId === "escola"
      ? schoolDoor()
      : factoryDoor(cityLayout.factories.find((factory) => factory.id === buildingId)!);
    const front = bySlot.get(0);
    // Frente da fila entra quando a porta está livre (e, na loja, com dinheiro e com pão na prateleira).
    // Escola lotada (Fase D, §7.4): a frente espera na fila — a turma só
    // entra quando há vaga (sala ou professor novo), sem furar a capacidade.
    if (front && front.destination === "school" && front.state === "waiting"
      && schoolStudentsInside(world) >= schoolAttendanceCapacity(world)) {
      front.thought = "turma lotada — esperando vaga";
    } else if (front && front.state === "waiting" && doorIsFree(world, door, front.id)) {
      const seller = front.destination === "shop"
        ? world.factories.find((factory) => factory.id === buildingId)
        : undefined;
      const shelfEmpty = seller !== undefined && seller.inventory.pao <= 0;
      if (front.destination === "shop" && front.money < shopBreadPrice(world, buildingId)) {
        front.queueBuildingId = undefined;
        front.queueSlot = undefined;
        front.state = "idle";
        front.thought = "sem dinheiro para o pão";
        front.nextDecisionTick = world.tick;
        log(`${front.name} desistiu da fila sem dinheiro para o pão.`);
      } else if (front.destination === "shop" && shelfEmpty) {
        front.queueBuildingId = undefined;
        front.queueSlot = undefined;
        front.state = "idle";
        front.thought = "prateleira vazia";
        front.nextDecisionTick = world.tick;
        recordEmptyShelf(world, buildingId, log);
        log(`${front.name} desistiu da fila — prateleira vazia.`);
      } else {
        front.state = "walking";
        front.path = [door];
        front.thought = front.destination === "school" ? "entrando na escola" : "entrando para comprar";
      }
      // Quem está saindo da vaga 0 libera a vaga já neste tick.
      bySlot.delete(0);
    }
    // Os demais avançam uma vaga quando a da frente esvazia — na ordem da
    // fila, para ninguém avançar para cima de quem acabou de avançar.
    for (const person of queued) {
      if (person.state !== "waiting") continue;
      const slot = person.queueSlot ?? 0;
      if (slot === 0) continue;
      if (bySlot.has(slot - 1)) continue;
      bySlot.delete(slot);
      person.queueSlot = slot - 1;
      bySlot.set(slot - 1, person);
      person.state = "walking";
      person.path = navigationPath(person.position, queueSlotsFor(buildingId)[slot - 1]);
      person.thought = "avançando na fila";
    }
  }
}

/**
 * Separação pessoa–pessoa (Fase B, plano §5.2): depois que todo mundo
 * andou no tick, os corpos fora de casa se afastam até 0,8 m um do outro
 * (0,7 m exigidos + margem). Quem está na fila é âncora e não se move.
 * O empurrão nunca joga ninguém para dentro de lote ou prédio.
 * Exportada para os testes de aceitação da Fase B. */
export function applySeparation(world: WorldState) {
  const outdoor = world.residents.filter((item) => item.alive
    && (item.location === "city" || item.location === "plaza")
    && ["walking", "idle", "waiting", "leisure", "socializing", "building"].includes(item.state));
  if (outdoor.length < 2) return;
  const bodies = outdoor.map((resident) => ({
    resident,
    x: resident.position.x,
    z: resident.position.z,
    radius: resident.collisionRadius,
    anchored: resident.state === "waiting",
  }));
  separateBodies(bodies, isWalkablePoint, MIN_SEPARATION_M);
  for (const body of bodies) {
    body.resident.position.x = body.x;
    body.resident.position.z = body.z;
  }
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
  // Pedreiro da obra (v0.35.0, generalizado na Fase D): reforma ou projeto
  // por demanda — em horário de obra, o canteiro é o trabalho do dia,
  // acima da fábrica, abaixo da aula (a guarda de escola zera os demais
  // scores em horário de aula).
  const constructionSite = constructionSiteFor(world, resident);
  // Faculdade (Fase D, §7.5): aula 13h–17h — aluno matriculado (não formado)
  // ou professor da matéria. O professor da escola dá aula de manhã na
  // escola e à tarde na faculdade, sem conflito de horário.
  const collegeLot = collegeLotFor(world);
  const isCollegeStudent = resident.higherTrack === "faculdade" && resident.higherSubject !== undefined
    && collegeLot !== undefined && world.growth?.college.graduates[resident.id] === undefined;
  const isCollegeTeacher = collegeLot !== undefined
    && Object.values(world.growth?.college.teachers ?? {}).includes(resident.id);
  const isCollegeHour = hour >= 13 && hour < 17;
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

  const scores: { action: DestinationKind; score: number }[] = [
    {
      action: "school",
      score: isSchoolHour ? 95 + resident.personality.diligence * 20 - resident.personality.laziness * 15 : -100,
    },
    {
      action: "building",
      score: constructionSite && isBuilderWorkTime(hour) && needs.energy >= 18 && needs.hunger >= 18 ? 200 : -100,
    },
    {
      action: "college",
      score: (isCollegeStudent || isCollegeTeacher) && isCollegeHour && needs.energy >= 18 && needs.hunger >= 18 ? 205 : -100,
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
  if (needs.energy < 18) scores.find((item) => item.action === "sleep")!.score += 90;
  if (needs.hunger < 18) scores.find((item) => item.action === "eat")!.score += 90;
  scores.sort((a, b) => b.score - a.score);
  // Pequena aleatoriedade entre as duas melhores opções evita robôs idênticos.
  const chosen = scores[Math.random() < .18 && scores[1].score > scores[0].score - 12 ? 1 : 0].action;

  if (isWorkTime && hoursIntoShift(resident.shift, hour) >= 2 && chosen !== "work" && chosen !== "building" && chosen !== "college" && resident.lastWorkDay !== world.day && resident.workedTicksToday === 0) {
    resident.skippedWorkDays += 1;
    resident.skippedDaysSinceReview += 1;
    resident.lastWorkDay = world.day;
    log(`${resident.name} matou o trabalho hoje (${resident.thought || "personalidade"}).`);
  }

  switch (chosen) {
    case "school":
      // Fila da escola (Fase B): o aluno espera na vaga do pátio e só
      // atravessa a porta quando ela está livre — nunca entra "por cima"
      // de quem está entrando. Sem vaga, vai direto à porta (fila cheia
      // não existe no kit: são 2 alunos para 4 vagas).
      if (!joinQueue(world, resident, "school", "escola", "indo para a escola")) {
        startWalking(resident, "school", schoolDoor(), "indo para a escola");
      }
      break;
    case "college": {
      const lot = collegeLotFor(world);
      if (lot) {
        startWalking(resident, "college", homeDoor(lot), isCollegeTeacher ? "indo dar aula na faculdade" : "indo para a faculdade");
      } else {
        startWalking(resident, "sleep", homeDoor(house), "preciso descansar em casa");
      }
      break;
    }
    case "building": {
      const site = constructionSiteFor(world, resident);
      if (site) {
        startWalking(resident, "building", builderSlot(site.lotId), site.isRenovation ? "indo reformar a casa" : "indo para a obra");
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
    case "eat": {
      // Almoço (11h30–13h30): o adulto às vezes vai comprar pão — fila da
      // padaria ou do mercado, entra, compra e volta. Fora do almoço (ou
      // sem sorte no sorteio do dia), come em casa como antes.
      const lunchHour = hour > 11.5 && hour < 13.5;
      const shopId = (resident.id.charCodeAt(resident.id.length - 1) % 2 === 0) ? "padaria" : "mercado";
      if (lunchHour && resident.ageYears >= 18 && Math.random() < 0.4
        && joinQueue(world, resident, "shop", shopId, `indo comprar pão ${shopId === "padaria" ? "na padaria" : "no mercado"}`)) {
        break;
      }
      startWalking(resident, "eat", homeDoor(house), "vou comer em casa");
      break;
    }
    case "leisure":
      // Ponto aleatório dentro da praça (40×30 m); a fonte no centro é
      // obstáculo e o caminho desvia para a borda dela.
      startWalking(resident, "leisure", { x: cityLayout.plaza.x + (Math.random() * 36 - 18), z: cityLayout.plaza.z + (Math.random() * 26 - 13) }, "quero um tempo na praça");
      break;
    case "social":
      startWalking(resident, "social", { x: cityLayout.plaza.x + (Math.random() * 36 - 18), z: cityLayout.plaza.z + (Math.random() * 26 - 13) }, "quero conversar com alguém");
      break;
    default: {
      // Volta a pé por uma rua qualquer da grade (não mais no trecho fixo).
      const street = streets[Math.floor(Math.random() * streets.length)];
      const along = street.from + Math.random() * (street.to - street.from);
      const target = street.axis === "x" ? { x: along, z: street.at } : { x: street.at, z: along };
      startWalking(resident, "wander", target, "dando uma volta");
    }
  }
  resident.nextDecisionTick = world.tick + 360 + Math.floor(Math.random() * 280);
}

function arrive(world: WorldState, resident: Resident, log: (message: string) => void) {
  const destination = resident.destination;
  resident.path = [];
  // Chegada à fila (escola ou loja): ainda está fora — espera na vaga.
  // Chegada à porta (a menos de 0,6 m dela, vindo da frente da fila): entra.
  if ((destination === "school" || destination === "shop") && resident.queueBuildingId !== undefined) {
    const buildingId = resident.queueBuildingId;
    const door = buildingId === "escola"
      ? schoolDoor()
      : factoryDoor(cityLayout.factories.find((factory) => factory.id === buildingId)!);
    const atDoor = Math.hypot(resident.position.x - door.x, resident.position.z - door.z) <= 0.6;
    if (!atDoor) {
      resident.state = "waiting";
      resident.thought = destination === "school" ? "esperando para entrar na escola" : "esperando na fila";
      // Paciência na fila da loja: 60 min simulados; na escola, espera.
      resident.actionUntilTick = destination === "shop" ? world.tick + 240 : 0;
      return;
    }
    // Na porta: atravessa e muda `location` para dentro — aqui, não no meio do caminho.
    resident.queueBuildingId = undefined;
    resident.queueSlot = undefined;
    if (destination === "school") {
      // Escola lotada (Fase D, §7.4): não entra — espera na frente da fila
      // até abrir vaga (sala ou professor novo).
      if (schoolStudentsInside(world) >= schoolAttendanceCapacity(world)) {
        resident.queueBuildingId = buildingId;
        resident.queueSlot = 0;
        resident.state = "waiting";
        resident.thought = "turma lotada — esperando vaga";
        return;
      }
      const students = world.residents.filter((item) => item.alive && isSchoolTime(item.ageYears, hourOf(world)));
      const slot = Math.max(0, students.findIndex((item) => item.id === resident.id));
      resident.location = "school";
      resident.insideId = "escola";
      resident.position = machineSlot(cityLayout.school, slot);
      resident.state = "studying";
      resident.thought = "estudando na escola";
      const hoursLeft = Math.max(0.5, SCHOOL_END_HOUR - hourOf(world));
      resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
      // Presença: conta no máximo um dia letivo por dia (na entrada na escola).
      if (resident.lastSchoolDay !== world.day) {
        resident.lastSchoolDay = world.day;
        resident.educationDays += 1;
        resident.educationLevel = educationLevelFor(resident.ageYears, resident.educationDays);
      }
      return;
    }
    // Loja: paga o preço de hoje pelo pão (Fase C: preço por oferta/demanda,
    // teto de ±30%) e leva o pão do estoque da loja — prateleira vazia não
    // vende. O dinheiro vai para o caixa da loja e entra no livro da semana.
    const seller = world.factories.find((factory) => factory.id === buildingId);
    const price = shopBreadPrice(world, buildingId);
    if (!seller || seller.inventory.pao <= 0 || resident.money < price) {
      if (seller && seller.inventory.pao <= 0) recordEmptyShelf(world, buildingId, log);
      resident.state = "idle";
      resident.thought = seller && seller.inventory.pao <= 0 ? "prateleira vazia" : "sem dinheiro para o pão";
      resident.nextDecisionTick = world.tick;
      return;
    }
    resident.money -= price;
    seller.money += price;
    seller.revenueTotal += price;
    seller.inventory.pao -= 1;
    if (world.economy) {
      world.economy.weeklySales.pao = (world.economy.weeklySales.pao ?? 0) + 1;
      const book = world.economy.weeklyFamily[resident.homeId] ?? { income: 0, expenses: 0 };
      book.expenses += price;
      world.economy.weeklyFamily[resident.homeId] = book;
    }
    resident.location = "factory";
    resident.insideId = buildingId;
    const shoppers = world.residents.filter((item) => item.alive && item.insideId === buildingId);
    const slot = Math.max(0, shoppers.findIndex((item) => item.id === resident.id));
    const shopLayout = cityLayout.factories.find((factory) => factory.id === buildingId)!;
    resident.position = machineSlot(shopLayout, slot);
    resident.state = "shopping";
    resident.thought = "comprando pão";
    resident.actionUntilTick = world.tick + 60;
    return;
  }
  // Transporte a pé (Fase C): chegou ao destino carregando — descarrega no
  // estoque de quem consome e volta a pé para o sítio retomar o trabalho.
  if (destination === "haul") {
    const target = world.factories.find((factory) => factory.id === resident.haulTargetId);
    if (resident.carrying && target) {
      target.inventory[resident.carrying.item] += resident.carrying.amount;
      log(`${resident.name} entregou ${resident.carrying.amount} ${itemNames[resident.carrying.item]} na ${target.name}.`);
    }
    resident.carrying = undefined;
    resident.haulTargetId = undefined;
    const siteLayout = cityLayout.factories.find((factory) => factory.id === resident.jobFactoryId);
    if (siteLayout) {
      startWalking(resident, "work", factoryDoor(siteLayout), `voltando para ${siteLayout.name}`);
    } else {
      resident.state = "idle";
      resident.thought = "entrega feita";
      resident.nextDecisionTick = world.tick;
    }
    return;
  }
  if (destination === "work") {
    const coworkers = world.residents.filter((item) => item.alive && item.jobFactoryId === resident.jobFactoryId);
    const slot = Math.max(0, coworkers.findIndex((item) => item.id === resident.id));
    const factoryLayout = cityLayout.factories.find((factory) => factory.id === resident.jobFactoryId);
    resident.location = "factory";
    resident.insideId = resident.jobFactoryId;
    resident.position = factoryLayout ? machineSlot(factoryLayout, slot) : resident.position;
    resident.state = "working";
    resident.thought = "trabalhando";
    return;
  }
  if (destination === "school") {
    // Escola lotada (Fase D, §7.4): sem vaga na fila nem dentro — espera
    // uma hora e tenta de novo (a vaga abre com sala ou professor novo).
    if (schoolStudentsInside(world) >= schoolAttendanceCapacity(world)) {
      resident.state = "idle";
      resident.thought = "turma lotada — esperando vaga";
      resident.nextDecisionTick = world.tick + 240;
      return;
    }
    const students = world.residents.filter((item) => item.alive && isSchoolTime(item.ageYears, hourOf(world)));
    const slot = Math.max(0, students.findIndex((item) => item.id === resident.id));
    resident.location = "school";
    resident.insideId = "escola";
    resident.position = machineSlot(cityLayout.school, slot);
    resident.state = "studying";
    resident.thought = "estudando na escola";
    const hoursLeft = Math.max(0.5, SCHOOL_END_HOUR - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    // Presença: conta no máximo um dia letivo por dia (na entrada na escola).
    if (resident.lastSchoolDay !== world.day) {
      resident.lastSchoolDay = world.day;
      resident.educationDays += 1;
      resident.educationLevel = educationLevelFor(resident.ageYears, resident.educationDays);
    }
    return;
  }
  if (destination === "college") {
    const lot = collegeLotFor(world);
    const isTeacher = Object.values(world.growth?.college.teachers ?? {}).includes(resident.id);
    const classmates = world.residents.filter((item) => item.alive && item.insideId === "faculdade");
    const slot = Math.max(0, classmates.findIndex((item) => item.id === resident.id));
    resident.location = "school";
    resident.insideId = "faculdade";
    resident.position = lot ? machineSlot(lot, slot) : resident.position;
    resident.state = "studying";
    resident.thought = isTeacher ? "dando aula na faculdade" : "estudando na faculdade";
    const hoursLeft = Math.max(0.5, 17 - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    return;
  }
  if (destination === "building") {
    const site = constructionSiteFor(world, resident);
    const slot = site ? builderSlot(site.lotId) : { x: resident.position.x, z: resident.position.z };
    // O canteiro fica na calçada, fora de casa: quem constrói está fora,
    // trabalhando na rua — location "city", não "home".
    resident.location = "city";
    resident.insideId = undefined;
    resident.position = slot;
    resident.state = "building";
    resident.thought = site?.isRenovation ? "reformando a casa" : "trabalhando na obra";
    const hoursLeft = Math.max(0.5, BUILDER_WORK_END_HOUR - hourOf(world));
    resident.actionUntilTick = world.tick + Math.round(hoursLeft * 240);
    return;
  }
  if (destination === "sleep" || destination === "eat") {
    // Dentro de casa, no seu canto — não na porta e não no meio da rua.
    const lot = houseLotById(resident.homeId)!;
    resident.location = "home";
    resident.insideId = resident.homeId;
    resident.position = homeInteriorSlot(lot, householdIndex(world, resident));
    resident.state = destination === "sleep" ? "sleeping" : "eating";
    resident.thought = destination === "sleep" ? "dormindo" : "comendo";
    resident.actionUntilTick = world.tick + (destination === "sleep" ? 1200 : 336);
    return;
  }
  resident.location = destination === "leisure" || destination === "social" ? "plaza" : "city";
  resident.insideId = undefined;
  resident.state = destination === "social" ? "socializing" : "leisure";
  resident.thought = destination === "social" ? "conversando na praça" : "relaxando";
  resident.actionUntilTick = world.tick + 440 + Math.floor(Math.random() * 360);
}

function leaveCurrentPlace(world: WorldState, resident: Resident, log: (message: string) => void) {
  // Sair é o inverso de entrar: atravessa a porta e volta para a calçada,
  // com `location` fora de novo — a posição nunca fica dentro do prédio
  // com location "city".
  if (resident.location === "factory") {
    const insideId = resident.insideId ?? resident.jobFactoryId;
    const factoryLayout = cityLayout.factories.find((factory) => factory.id === insideId);
    resident.location = "city";
    resident.insideId = undefined;
    resident.position = factoryLayout ? factoryDoor(factoryLayout) : resident.position;
    resident.state = "idle";
    resident.destination = undefined;
    resident.nextDecisionTick = world.tick;
    return;
  }
  if (resident.location === "school") {
    // Faculdade (Fase D): quem estava na faculdade sai pela porta dela,
    // não pela porta da escola.
    const collegeLot = resident.insideId === "faculdade" ? collegeLotFor(world) : undefined;
    resident.location = "city";
    resident.insideId = undefined;
    resident.position = collegeLot ? homeDoor(collegeLot) : schoolDoor();
    resident.state = "idle";
    resident.destination = undefined;
    resident.nextDecisionTick = world.tick;
    return;
  }
  if (resident.location === "home") {
    const house = houseLotById(resident.homeId)!;
    resident.location = "city";
    resident.insideId = undefined;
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
  if (resident.path.length === 0) {
    arrive(world, resident, log);
    return;
  }
  // A 5 km/h (~20,8 m/tick) e com a grade de 1 m, um tick atravessa vários
  // pontos do caminho: consome o orçamento de distância ao longo dele.
  // Carregando (Fase C), anda a 60% — a carga pesa e o HUD mostra.
  let remaining = WALK_SPEED_PER_TICK * (resident.carrying ? CARRY_SPEED_FACTOR : 1);
  while (resident.path.length > 0 && remaining > 0) {
    const target = resident.path[0];
    const dx = target.x - resident.position.x;
    const dz = target.z - resident.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-9) {
      resident.path.shift();
      continue;
    }
    if (distance <= remaining) {
      resident.position = { ...target };
      resident.path.shift();
      remaining -= distance;
      continue;
    }
    resident.position.x += (dx / distance) * remaining;
    resident.position.z += (dz / distance) * remaining;
    remaining = 0;
  }
  if (resident.path.length === 0) {
    // Sair carregando (Fase C): atravessa a porta do sítio e segue pela rua
    // até o destino — não volta para a decisão normal, que perderia a carga.
    if (resident.location === "factory" && resident.destination === "haul") {
      const site = cityLayout.factories.find((factory) => factory.id === resident.insideId);
      const door = site ? factoryDoor(site) : resident.position;
      resident.location = "city";
      resident.insideId = undefined;
      resident.position = door;
      const target = cityLayout.factories.find((factory) => factory.id === resident.haulTargetId);
      resident.path = target ? navigationPath(door, factoryDoor(target)) : [];
      resident.thought = resident.carrying
        ? carryingThought(resident.carrying.item, resident.carrying.amount)
        : resident.thought;
      return;
    }
    if (resident.location === "factory") {
      leaveCurrentPlace(world, resident, log);
      chooseAction(world, resident, log);
    } else {
      arrive(world, resident, log);
    }
  }
}

/**
 * Transporte a pé (Fase C, plano §6.1): o extrator que está trabalhando no
 * sítio, com estoque acumulado e destino precisando, pega uma carga (5 un)
 * e sai a pé para entregar — devagar, com a carga visível no HUD. Só um
 * transportador por rota por vez; sem estoque ou sem demanda, ninguém sai.
 */
function tryStartHaul(world: WorldState, resident: Resident, jobFactory: Factory | undefined, hour: number): boolean {
  if (!jobFactory) return false;
  const route = haulRouteFor(jobFactory.id);
  if (!route) return false;
  if (!isShiftWorkTime(resident.shift, hour)) return false;
  if (resident.needs.energy < 18 || resident.needs.hunger < 16) return false;
  if (jobFactory.inventory[route.item] < HAUL_LOAD) return false;
  const dest = world.factories.find((factory) => factory.id === route.toFactoryId);
  if (!dest || dest.inventory[route.item] >= HAUL_DEST_MAX) return false;
  const busy = world.residents.some((item) => item.alive && item.id !== resident.id
    && item.carrying?.item === route.item && item.haulTargetId === route.toFactoryId);
  if (busy) return false;
  const factoryLayout = cityLayout.factories.find((factory) => factory.id === jobFactory.id);
  if (!factoryLayout) return false;
  jobFactory.inventory[route.item] -= HAUL_LOAD;
  resident.carrying = { item: route.item, amount: HAUL_LOAD };
  resident.haulTargetId = route.toFactoryId;
  resident.destination = "haul";
  resident.state = "walking";
  resident.path = [factoryDoor(factoryLayout)];
  resident.thought = `levando ${HAUL_LOAD} ${itemNames[route.item]} para ${route.toName}`;
  return true;
}

export function tickResidents(world: WorldState, log: (message: string) => void) {
  const hour = hourOf(world);
  // Filas primeiro: quem está na frente entra pela porta livre e os demais
  // avançam uma vaga — antes de qualquer um andar neste tick.
  advanceQueues(world, log);
  for (const resident of world.residents) {
    if (!resident.alive) continue;
    decayNeeds(world, resident);

    if (resident.state === "walking") {
      moveResident(world, resident, log);
      continue;
    }

    if (resident.state === "working") {
      const jobFactory = world.factories.find((factory) => factory.id === resident.jobFactoryId);
      const qualifiedForJob = jobFactory
        ? meetsProfessionRequirement(resident.profession, jobFactory.requiredProfession)
        : false;
      const inShift = isShiftWorkTime(resident.shift, hour);
      // Pedreiro (v0.35.0, generalizado na Fase D): em horário de obra, sai
      // da fábrica para o canteiro — reforma ou projeto por demanda; a saída
      // pela porta redecide a ação e o score da obra vence.
      const constructionSite = constructionSiteFor(world, resident);
      // Sair da fábrica é atravessar a porta real do local; ao chegar lá,
      // moveResident redecide a ação.
      const factoryLayout = jobFactory
        ? cityLayout.factories.find((factory) => factory.id === jobFactory.id)
        : undefined;
      const exitDoor = factoryLayout ? factoryDoor(factoryLayout) : { x: 0, z: 4.7 };
      // Transporte a pé (Fase C): antes de pensar em sair do turno, o
      // extrator pode pegar uma carga no sítio e levar ao consumidor.
      if (tryStartHaul(world, resident, jobFactory, hour)) continue;
      if (constructionSite && isBuilderWorkTime(hour) && resident.needs.energy >= 18 && resident.needs.hunger >= 18) {
        resident.state = "walking";
        resident.destination = "building";
        resident.path = [exitDoor];
        resident.thought = constructionSite.isRenovation ? "hora da obra — vou reformar a casa" : "hora da obra — vou para o canteiro";
        continue;
      }
      if (!qualifiedForJob || !canWork(resident.ageYears) || !inShift || resident.needs.energy < 14 || resident.needs.hunger < 16 || (hour >= 12 && hour < 13 && resident.needs.hunger < 52)) {
        resident.state = "walking";
        resident.destination = resident.needs.energy < 20 ? "sleep" : "leisure";
        resident.path = [exitDoor];
        resident.thought = !qualifiedForJob ? "sem qualificação para este posto"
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
      // Loop de sono/vigília (Fase F — bug pré-existente da Fase B): o
      // `energy >= 98` acordava o morador no meio da noite — ele saía
      // pela porta, decidia dormir de novo (ainda era horário de sono),
      // voltava, dormia, batia 98 de novo e oscilava na porta a noite
      // inteira. Agora a energia cheia só acorda fora do horário de sono
      // (soneca da tarde, cansaço recuperado de dia): de noite, quem está
      // com energia cheia dorme até a janela de acordar — a energia só
      // cresce dormindo, então a janela da manhã sempre o acorda.
      const sleepClockHour = resident.shift === "noite" ? (hour + 12) % 24 : hour;
      const p = resident.personality;
      const isSleepTime = p.sleepHour < 12
        ? sleepClockHour < p.wakeHour || sleepClockHour >= p.sleepHour + 12
        : sleepClockHour >= p.sleepHour || sleepClockHour < p.wakeHour;
      if (wake || (resident.needs.energy >= 98 && !isSleepTime)) leaveCurrentPlace(world, resident, log);
      continue;
    }

    if (resident.state === "studying") {
      // Escola acaba às 12h; faculdade (Fase D) acaba às 17h. Ninguém estuda
      // no superior até a Fase D construir o prédio e abrir as matérias.
      const isCollege = resident.insideId === "faculdade";
      const classOver = isCollege
        ? hour >= 17 || resident.needs.energy < 14 || resident.needs.hunger < 16
        : hour >= SCHOOL_END_HOUR || !isSchoolTime(resident.ageYears, hour)
          || resident.needs.energy < 14 || resident.needs.hunger < 16;
      if (classOver || world.tick >= resident.actionUntilTick) {
        // Sair da escola é pela porta: leaveCurrentPlace devolve para a calçada.
        leaveCurrentPlace(world, resident, log);
      }
      continue;
    }

    if (resident.state === "waiting") {
      // Na fila, espera a vez (advanceQueues chama para a porta). Só a
      // fila da loja tem paciência: sem entrar em 60 min simulados, desiste
      // e vai embora — na escola, espera até entrar.
      if (resident.destination === "shop" && resident.actionUntilTick > 0
        && world.tick >= resident.actionUntilTick) {
        resident.queueBuildingId = undefined;
        resident.queueSlot = undefined;
        resident.state = "idle";
        resident.thought = "a fila não andou";
        resident.nextDecisionTick = world.tick;
      }
      continue;
    }

    if (resident.state === "shopping") {
      // Dentro da loja, comprando: quando termina, sai pela porta da loja
      // (não pela porta do trabalho) e volta para a calçada com o pão.
      if (world.tick >= resident.actionUntilTick) {
        resident.needs.hunger = Math.min(100, resident.needs.hunger + 15);
        leaveCurrentPlace(world, resident, log);
        resident.thought = "comprei pão";
      }
      continue;
    }

    if (["eating", "leisure", "socializing"].includes(resident.state)) {
      if (world.tick >= resident.actionUntilTick) leaveCurrentPlace(world, resident, log);
      continue;
    }

    if (world.tick >= resident.nextDecisionTick) chooseAction(world, resident, log);
  }
  // Separação pessoa–pessoa no fim do tick: depois que todo mundo andou,
  // ninguém fica a menos de 0,7 m de ninguém fora de fila.
  applySeparation(world);
}
