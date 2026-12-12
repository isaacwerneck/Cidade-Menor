import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ItemId, Resident, WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, createServiceFactory, recipes, requiredProfessionFor, requiredSkillFor, tickFactories } from "../factories/factories";
import { recordExternalIn, tickEconomy, tickMarket } from "../economy/market";
import { createEconomyState, normalizeEconomyState } from "../../../shared/economy";
import { normalizeMilestones, populationMilestonesCrossed, recordMilestone } from "../../../shared/history";
import { generateProceduralWorld } from "../../../shared/procedural";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../../shared/calendar";
import {
  ageFromBirthDay, applicationDueToday, appearanceForId, assignCollegeSubjects, birthDueToday, BIRTH_COOLDOWN_DAYS, BIRTH_MAX_AGE, BIRTH_MIN_AGE,
  canEnrollHigherEd, canTeachCollegeSubject, canWork, COLLEGE_SUBJECT_LABELS, collegeWaitingLabel, educationLevelFor, EXAM_COOLDOWN_DAYS, examPassedAt, examScoreFor, examThresholdFor,
  FACULDADE_COMPLETION_DAYS, higherTrackForId, hiringWageFor, inheritedAppearanceForId, initialHealthForAge, isBirthday, isHigherEdCompleted, isShiftId,
  lifespanForId, MAX_CHILDREN_PER_BIRTH_PARENT, MAX_HOUSEHOLD_SIZE, meetsProfessionRequirement, openCollegeSubjects, normalizeOutfit, outfitCost, outfitForId,
  outfitNeedsReplacement, PARTNER_MAX_BIRTH_AGE, PEDREIRO_FORMALIZATION_RENOVATIONS, personalityForId, pickDatingPartner, pickHire, pickMoveOutHouse,
  PERFORMANCE_REVIEW_DAYS, performanceBandFor, performanceReviewFor, performanceScoreFor,
  presumedHigherEd, presumedOutfitWearDays, presumedPerformanceForId, presumedSchoolDays, professionFor, PROFESSION_LABELS,
  professionTier, SCHOOL_ROOM_CAPACITY, separationDueToday, sexForId, SHIFT_LABELS, shiftForId, shouldDieByAge, shouldMoveOut, stageForAge,
  wageAfterProfessionChange, wageForShift,
  type SubjectId,
} from "../../../shared/life";
import { cityLayout, homeDoor, homeInteriorSlot, houseLotById, lotById, lots, lotsAreDirty, nextEmptyLotForProject, renameLotForConstruction, resetLots } from "../../../shared/layout";
import {
  canBuyAfterSale, canBuySecondHome, canBuyThirdHome, canFinanceSecondHome, canFinanceThirdHome, canStartFinancing, clampHouseCondition, CONDO_FEE_PER_MONTH, condoFeeFor, CONSTRUCTION_COOLDOWN_DAYS, constructionCostFor, constructionDurationForFloors,
  constructionProgressFor, countOwnedHouses, createGrowthState, createHouseRecord, createUnderConstructionHouseRecord, FINANCING_MAX_MISSED_INSTALLMENTS, financingTermsFor,
  hasFinancingArrears, houseCapacityFor, houseFloorsFor, houseKindFor, houseValueFor, isHouseBuilt, isHouseFinanced, isHouseUnderRenovation,
  HOUSE_CONDITION_FLOOR, houseDecayPerDayForId,
  initialHouseConditionForId, missedInstallmentsFor, monthlyRentFor, normalizeGrowthState, pickProjectBuilder, pickRenovationBuilder, projectCostFor, projectProgressFor, PROJECT_LABOR_PER_DAY,
  PROJECT_MATERIAL_PRICES, PROJECT_SPECS, PROJECT_STAGE_LABELS, PROJECT_STAGES, RENOVATION_THRESHOLD, rentShareFor, renovationConditionFor,
  renovationDurationFor, RENOVATION_LABOR_PER_DAY, renovationMaterialCostFor, renovationMaterialFor, saleDebtFor, saleDueToday, saleFeeFor,
  saleNetFor, SALE_MIN_OWNERSHIP_DAYS, secondHomePurchaseDueToday, thirdHomePurchaseDueToday,
  type ConstructionProject, type DemandKind, type GrowthState, type HouseRecord, type HousingDemand, type ProjectKind,
} from "../../../shared/housing";
import { generateTerrain, isValidTerrainSummary, terrainAt, terrainSummaryForSeed } from "../../../shared/terrain";
import {
  accumulateTradeDemand, canAffordSettlementWork, canAffordSpecializationTransition,
  electionDueToday,
  hasHousingVacancy, hasSettlementMarket, hasSettlementService, housingOccupancyRatioFor,
  hasSettlementSchool, housesForPopulation, mayorForTerm, monthlyTaxFor,
  monthlyUpkeepFor, migrantAgeFor, migrantMoneyFor, migrantProfessionFor,
  migrationInBoostDueToday, migrationInDueToday, migrationInFestivalBoostDueToday, migrationOutDueToday, nextSettlementWorkFor, pickFounders,
  REGIONAL_PRODUCTION_ITEMS, replenishSettlementStock,
  secondCityBirthDueToday, secondCityDueToday, secondCityNameFor,
  settlementArrivalBoostFor, settlementBirthMultiplierFor, settlementFestivalBirthBonusFor, settlementFestivalDueToday, settlementServiceFor,
  settlementServiceMonthlyCostFor, settlementServicesSummaryFor,
  settlementVotersFor, settlementWorkCompleteToday, settlementWorkFor,
  settlementWorkProgressFor, SETTLEMENT_SERVICES,
  shouldChangeSpecialization, specializationDecisionFor,
  specializationForIsland, specializationReviewDueToday,
  specializationTransitionCompleteToday, specializationTransitionCostFor, specializationTransitionDurationFor, specializationVoteSummaryFor, totalTradeDemandFor,
  SECOND_CITY_ENABLED, SECOND_CITY_FOUNDERS_MIN, SECOND_CITY_OCCUPANCY_THRESHOLD, SECOND_CITY_PRESSURE_DAYS, SPECIALIZATION_MIN_DEMAND,
  SPECIALIZATION_TRANSITION_BASE_COST,
  SECOND_CITY_SPECIALIZATION_LABELS,
  type SettlementServiceId, type SettlementWorkId,
} from "../../../shared/secondCity";
import {
  exportRevenueFor, isStormWeather, lostUnitsForLot,
  pickExportLots, pickImportLots, shipmentLostUnitsFor, shipmentTariffFor,
  tradeDepartureDueToday, tripDaysFor, TRADE_TARIFF_RATE,
  type TradeLot, type TradeShipment, type TradeState,
} from "../../../shared/trade";
import { weatherForDay } from "../../../shared/weather";
import { collisionRadiusFor, rebuildNavigationGrid } from "../../../shared/navigation";
import {
  examThresholdWithReputation, normalizeReputation, reputationAfter, reputationDeltaFor, reputationLabelFor,
} from "../../../shared/reputation";

const currentDir = dirname(fileURLToPath(import.meta.url));
// Fase G (v1.5.0): `CIDADE_SAVE_PATH` permite subir o servidor real para
// medição/teste sem tocar no save do Isaac (data/world.json). Sem a
// variável, o caminho é exatamente o de sempre.
const savePath = process.env.CIDADE_SAVE_PATH
  ? resolve(process.env.CIDADE_SAVE_PATH)
  : resolve(currentDir, "../../../data/world.json");

const clampHealth = (value: unknown, ageYears: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : initialHealthForAge(ageYears);

/** Rótulo curto de moradia para eventos/HUD: no modelo final só há casas
 *  numeradas ("casa-1" → "1"). */
export function houseLabelFor(id: string): string {
  return id.replace("casa-", "");
}

/** Capacidade de moradores da moradia do residente (v0.28.0: prédios têm vários andares). */
function capacityForHome(world: WorldState, homeId: string): number {
  const house = world.houses.find((item) => item.id === homeId);
  return house ? houseCapacityFor(house) : MAX_HOUSEHOLD_SIZE;
}

export function formatTime(minuteOfDay: number) {
  const hour = Math.floor(minuteOfDay / 60) % 24;
  const minute = Math.floor(minuteOfDay % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

const FEMALE_NAMES = ["Alice", "Beatriz", "Clara", "Dora", "Elisa", "Flora", "Gaia", "Helena", "Íris", "Júlia"];
const MALE_NAMES = ["Arthur", "Bernardo", "Caetano", "Davi", "Elias", "Felipe", "Gabriel", "Heitor", "Igor", "Jonas"];
const NEWBORN_COLORS = [0xff8fab, 0x64b5f6, 0xffb74d, 0x81c784, 0xba68c8, 0x4db6ac, 0xf06292, 0xffd54f];

export function createWorld(seed = 20261211): WorldState {
  // Mundo novo nasce com a grade do kit (correção pós-revisão da Fase F):
  // os lotes são estado global de módulo — sem o reset, um segundo mundo
  // no mesmo processo herdava os lotes consumidos do anterior (a varredura
  // de 5 seeds esgotava a grade na 3ª seed; o reset do servidor também).
  // A grade de navegação é reconstruída junto, para o A* ver o mapa novo
  // — só quando a grade está suja (o rebuild custa ~480 mil células).
  if (lotsAreDirty()) {
    resetLots();
    rebuildNavigationGrid();
  }
  const terrain = terrainSummaryForSeed(seed);
  return {
    version: 1,
    mode: "observer",
    seed,
    layoutVersion: 1,
    procedural: generateProceduralWorld(seed),
    terrain,
    tick: 0,
    day: 1,
    year: 1,
    month: 1,
    minuteOfDay: 7 * 60,
    paused: false,
    speed: 1,
    residents: createResidents(seed),
    factories: createFactories(),
    // Conservação das casas — registro por casa do layout (7 casas do kit).
    houses: cityLayout.houses.map((house) => createHouseRecord(house.id, 1)),
    // Segunda cidade ainda não fundada neste mundo novo.
    secondCity: undefined,
    // Pressão de fundação zerada — nenhum dia de aperto ainda.
    secondCityPressureDays: 0,
    // Comércio ainda não começou — adiado para depois da 1.4.0 (§13).
    trade: undefined,
    // Economia visível (Fase C): preços, vendas, escassez e livro-caixa.
    economy: createEconomyState(1),
    // Crescimento por demanda (Fase D): demandas, obras, faculdade e prédios.
    growth: createGrowthState(),
    // História da cidade (Fase F, §9.4): a fundação é o primeiro marco.
    milestones: [{ day: 1, kind: "fundacao", label: "Cidade fundada — 20 pessoas, 7 famílias, 7 casas" }],
    events: [{ tick: 0, day: 1, time: "07:00", message: `Mundo criado com seed ${seed} — kit inicial: 20 pessoas, 7 famílias, 7 casas, 9 locais de trabalho. Ilha de ${terrain.islandWidthKm}×${terrain.islandDepthKm} km. Modo observador.` }],
    startedAt: new Date().toISOString(),
  };
}

/** Validação defensiva do comércio guardado (v33, Fase 7). */
function isValidTradeState(raw: unknown): raw is TradeState {
  if (!raw || typeof raw !== "object") return false;
  const trade = raw as Partial<TradeState>;
  const isValidLot = (lot: unknown): lot is TradeLot => {
    if (!lot || typeof lot !== "object") return false;
    const item = lot as Partial<TradeLot>;
    return typeof item.factoryId === "string" && item.factoryId.length > 0
      && ["ore", "coal", "energy", "metal", "components", "vehicles", "gadgets"].includes(item.item ?? "")
      && typeof item.units === "number" && item.units >= 0
      && typeof item.unitPrice === "number" && item.unitPrice >= 0;
  };
  const isValidShipment = (shipment: unknown): shipment is TradeShipment => {
    if (!shipment || typeof shipment !== "object") return false;
    const item = shipment as Partial<TradeShipment>;
    return typeof item.id === "string" && item.id.length > 0
      && typeof item.departedDay === "number" && item.departedDay >= 1
      && typeof item.arrivalDay === "number" && item.arrivalDay >= item.departedDay
      && typeof item.delayed === "boolean" && typeof item.storm === "boolean"
      && Array.isArray(item.exports) && item.exports.every(isValidLot)
      && Array.isArray(item.imports) && item.imports.every(isValidLot)
      && typeof item.exportRevenue === "number" && item.exportRevenue >= 0
      && typeof item.importCost === "number" && item.importCost >= 0
      && typeof item.tariffTotal === "number" && item.tariffTotal >= 0
      && typeof item.lostUnits === "number" && item.lostUnits >= 0;
  };
  // A última chegada (v37) não entra na validade base: `normalizeTradeState`
  // descarta só o valor inválido, sem rejeitar o comércio todo.
  return typeof trade.lastDepartureDay === "number" && trade.lastDepartureDay >= 0
    && (trade.inTransit === undefined || isValidShipment(trade.inTransit))
    && typeof trade.shipmentsCompleted === "number" && trade.shipmentsCompleted >= 0
    && typeof trade.unitsExported === "number" && trade.unitsExported >= 0
    && typeof trade.unitsImported === "number" && trade.unitsImported >= 0
    && typeof trade.exportRevenueTotal === "number" && trade.exportRevenueTotal >= 0
    && typeof trade.importCostTotal === "number" && trade.importCostTotal >= 0
    && typeof trade.tariffTotal === "number" && trade.tariffTotal >= 0
    && typeof trade.lostUnitsTotal === "number" && trade.lostUnitsTotal >= 0;
}

/** Normalização do comércio guardado (v37): preserva o registro válido e
 *  descarta só a última chegada inválida, sem rejeitar o comércio todo. */
function normalizeTradeState(raw: unknown): TradeState | undefined {
  if (!isValidTradeState(raw)) return undefined;
  const trade = raw as TradeState;
  if (trade.lastArrivalDay !== undefined
    && !(typeof trade.lastArrivalDay === "number"
      && Number.isFinite(trade.lastArrivalDay) && trade.lastArrivalDay >= 0)) {
    const { lastArrivalDay: _dropped, ...rest } = trade;
    return rest as TradeState;
  }
  return trade;
}

/** Validação defensiva da segunda cidade guardada (v32, Fase 7). */
function isValidSecondCity(raw: unknown): raw is WorldState["secondCity"] & object {
  if (!raw || typeof raw !== "object") return false;
  const city = raw as Partial<NonNullable<WorldState["secondCity"]>>;
  return city.id === "segunda-cidade"
    && typeof city.name === "string" && city.name.length > 0
    && ["industrial", "agricola", "turistica", "residencial"].includes(city.specialization ?? "")
    && typeof city.foundedDay === "number" && city.foundedDay >= 1
    && typeof city.population === "number" && city.population >= 0
    && Array.isArray(city.founders) && city.founders.every((name) => typeof name === "string")
    && typeof city.houses === "number" && city.houses >= 1
    && typeof city.migrantsIn === "number" && city.migrantsIn >= 0
    && typeof city.migrantsOut === "number" && city.migrantsOut >= 0;
}

/**
 * Normalização da segunda cidade guardada (v36, Fase 7): campos novos do
 * crescimento do povoado ganham padrão quando o save antigo não os tem
 * (births 0, mercado/escolinha sem dia) e lixo é descartado — sem rejeitar
 * a cidade inteira por causa de um campo novo inválido. Na v0.46.0 o governo
 * local ganha padrão: prefeito é o primeiro fundador desde a fundação,
 * tesouraria zerada e nenhuma eleição realizada. Na v0.47.0 a produção
 * regional ganha padrão: estoque vazio e nenhuma venda registrada; estoque
 * guardado é preservado só nos itens que o povoado produz, com unidades
 * inteiras não negativas. Na v0.52.0 a decisão do conselho ganha padrão:
 * sem voto registrado e nenhum gasto de transição; voto guardado é
 * preservado só com dia, vencedor válido, votos inteiros não negativos e
 * custo não negativo — voto inválido some sem descartar a cidade.
 */
function normalizeSecondCity(raw: unknown): WorldState["secondCity"] {
  if (!isValidSecondCity(raw)) return undefined;
  const city = raw as Partial<NonNullable<WorldState["secondCity"]>>;
  const founders = Array.isArray(city.founders) ? city.founders : [];
  const foundedDay = typeof city.foundedDay === "number" && city.foundedDay >= 1
    ? Math.floor(city.foundedDay) : 1;
  const rawStock = (city.productionStock ?? {}) as Partial<Record<string, unknown>>;
  const productionStock: Partial<Record<ItemId, number>> = {};
  for (const item of REGIONAL_PRODUCTION_ITEMS) {
    const units = rawStock[item];
    if (typeof units === "number" && Number.isFinite(units) && units > 0) {
      productionStock[item] = Math.floor(units);
    }
  }
  return {
    ...(city as NonNullable<WorldState["secondCity"]>),
    births: typeof city.births === "number" && city.births >= 0 ? Math.floor(city.births) : 0,
    marketDay: typeof city.marketDay === "number" && city.marketDay >= 1 ? Math.floor(city.marketDay) : undefined,
    schoolDay: typeof city.schoolDay === "number" && city.schoolDay >= 1 ? Math.floor(city.schoolDay) : undefined,
    mayorName: typeof city.mayorName === "string" && city.mayorName.length > 0
      ? city.mayorName : (founders[0] ?? ""),
    mayorSinceDay: typeof city.mayorSinceDay === "number" && city.mayorSinceDay >= 1
      ? Math.floor(city.mayorSinceDay) : foundedDay,
    treasury: typeof city.treasury === "number" && city.treasury >= 0 ? Math.floor(city.treasury) : 0,
    taxCollectedTotal: typeof city.taxCollectedTotal === "number" && city.taxCollectedTotal >= 0
      ? Math.floor(city.taxCollectedTotal) : 0,
    electionsHeld: typeof city.electionsHeld === "number" && city.electionsHeld >= 0
      ? Math.floor(city.electionsHeld) : 0,
    productionStock,
    salesRevenueTotal: typeof city.salesRevenueTotal === "number" && city.salesRevenueTotal >= 0
      ? Math.floor(city.salesRevenueTotal) : 0,
    // Especialização dinâmica (v0.50.0, Fase 7): a demanda do ciclo ganha
    // padrão vazio (sem procura registrada), a especialização vale desde
    // a fundação e nenhuma mudança foi registrada; demanda guardada é
    // preservada só com pontos finitos não negativos por especialização.
    tradeDemand: (() => {
      const rawDemand = (city.tradeDemand ?? {}) as Partial<Record<string, unknown>>;
      const demand: Partial<Record<"industrial" | "agricola" | "turistica" | "residencial", number>> = {};
      for (const specialization of ["industrial", "agricola", "turistica", "residencial"] as const) {
        const points = rawDemand[specialization];
        if (typeof points === "number" && Number.isFinite(points) && points > 0) {
          demand[specialization] = Math.round(points * 10) / 10;
        }
      }
      return demand;
    })(),
    specializationSinceDay: typeof city.specializationSinceDay === "number"
      && city.specializationSinceDay >= 1
      ? Math.floor(city.specializationSinceDay) : foundedDay,
    specializationChanges: typeof city.specializationChanges === "number" && city.specializationChanges >= 0
      ? Math.floor(city.specializationChanges) : 0,
    // Decisão do conselho (v0.52.0, Fase 7): o último voto do conselho
    // ganha padrão ausente (ainda não houve revisão com demanda) e o
    // gasto de transição começa zerado; voto guardado é preservado só com
    // dia, vencedor válido, votos inteiros não negativos e custo pago não
    // negativo — voto inválido é descartado sem rejeitar a cidade.
    lastSpecializationVote: (() => {
      const rawVote = city.lastSpecializationVote as Partial<{
        day: unknown;
        winner: unknown;
        votes: Partial<Record<string, unknown>>;
        mayorTiebreak: unknown;
        costPaid: unknown;
      }> | undefined;
      if (!rawVote || typeof rawVote !== "object") return undefined;
      const winner = rawVote.winner;
      if (winner !== "industrial" && winner !== "agricola" && winner !== "turistica" && winner !== "residencial") {
        return undefined;
      }
      if (typeof rawVote.day !== "number" || rawVote.day < 1) return undefined;
      const votes: Partial<Record<"industrial" | "agricola" | "turistica" | "residencial", number>> = {};
      for (const specialization of ["industrial", "agricola", "turistica", "residencial"] as const) {
        const count = rawVote.votes?.[specialization];
        if (typeof count === "number" && Number.isFinite(count) && count > 0) {
          votes[specialization] = Math.floor(count);
        }
      }
      return {
        day: Math.floor(rawVote.day),
        winner,
        votes,
        mayorTiebreak: rawVote.mayorTiebreak === true,
        costPaid: typeof rawVote.costPaid === "number" && Number.isFinite(rawVote.costPaid) && rawVote.costPaid >= 0
          ? Math.floor(rawVote.costPaid) : 0,
      };
    })(),
    specializationTransitionCostTotal: typeof city.specializationTransitionCostTotal === "number"
      && city.specializationTransitionCostTotal >= 0
      ? Math.floor(city.specializationTransitionCostTotal) : 0,
    // Transição de vocação em andamento (v0.54.0, Fase 7): a mudança
    // aprovada vira obra cuja duração escala com o povoado (v0.56.0) — a
    // transição guardada é preservada só com vocações válidas e diferentes,
    // dia de início válido e duração de pelo menos 1 dia; registro inválido
    // é descartado sem rejeitar a cidade (a vocação vigente continua
    // valendo).
    specializationTransition: (() => {
      const rawTransition = city.specializationTransition as Partial<{
        from: unknown;
        to: unknown;
        startedDay: unknown;
        durationDays: unknown;
      }> | undefined;
      if (!rawTransition || typeof rawTransition !== "object") return undefined;
      const from = rawTransition.from;
      const to = rawTransition.to;
      const valid = (value: unknown): value is "industrial" | "agricola" | "turistica" | "residencial" =>
        value === "industrial" || value === "agricola" || value === "turistica" || value === "residencial";
      if (!valid(from) || !valid(to) || from === to) return undefined;
      if (typeof rawTransition.startedDay !== "number" || rawTransition.startedDay < 1) return undefined;
      if (typeof rawTransition.durationDays !== "number" || rawTransition.durationDays < 1) return undefined;
      return {
        from,
        to,
        startedDay: Math.floor(rawTransition.startedDay),
        durationDays: Math.floor(rawTransition.durationDays),
      };
    })(),
    // Obras do povoado (v0.53.0, Fase 7): a obra em andamento ganha padrão
    // ausente (o povoado começa sem obra) e as obras prontas/gastos
    // começam zerados; obra guardada é preservada só com id do catálogo e
    // dia de início válido, e a lista de obras prontas só com ids do
    // catálogo, sem repetição — registro inválido é descartado sem
    // rejeitar a cidade.
    currentWork: (() => {
      const rawWork = city.currentWork as Partial<{ id: unknown; startedDay: unknown }> | undefined;
      if (!rawWork || typeof rawWork !== "object") return undefined;
      const definition = settlementWorkFor(typeof rawWork.id === "string" ? rawWork.id : undefined);
      if (!definition) return undefined;
      if (typeof rawWork.startedDay !== "number" || rawWork.startedDay < 1) return undefined;
      return { id: definition.id, startedDay: Math.floor(rawWork.startedDay) };
    })(),
    worksBuilt: (() => {
      const rawBuilt = city.worksBuilt;
      if (!Array.isArray(rawBuilt)) return [];
      const built: SettlementWorkId[] = [];
      for (const id of rawBuilt) {
        const definition = settlementWorkFor(typeof id === "string" ? id : undefined);
        if (definition && !built.includes(definition.id)) built.push(definition.id);
      }
      return built;
    })(),
    worksSpentTotal: typeof city.worksSpentTotal === "number" && city.worksSpentTotal >= 0
      ? Math.floor(city.worksSpentTotal) : 0,
    worksBuiltTotal: typeof city.worksBuiltTotal === "number" && city.worksBuiltTotal >= 0
      ? Math.floor(city.worksBuiltTotal) : 0,
    // Serviços do povoado (v0.57.0, Fase 7): o save antigo começa sem
    // serviço ativo e sem gasto em serviços; serviços guardados são
    // preservados só com ids do catálogo, sem repetição — registro inválido
    // é descartado sem rejeitar a cidade.
    services: (() => {
      const rawServices = city.services;
      if (!Array.isArray(rawServices)) return [];
      const services: SettlementServiceId[] = [];
      for (const id of rawServices) {
        const definition = settlementServiceFor(typeof id === "string" ? id : undefined);
        if (definition && !services.includes(definition.id)) services.push(definition.id);
      }
      return services;
    })(),
    servicesSpentTotal: typeof city.servicesSpentTotal === "number" && city.servicesSpentTotal >= 0
      ? Math.floor(city.servicesSpentTotal) : 0,
  };
}

/**
 * Migração pura de save (v3 → v4 e preenchimento defensivo de campos novos).
 * Nunca apaga a cidade: completa o que falta e preserva seed, pessoas,
 * fábricas, dinheiro e relógio. Retorna null apenas se o formato for inválido.
 */
/** Migração do save v1 (modelo final, Fase A): só aceita saves do modelo
 *  final. Saves antigos (v3–v44) não migram — loadWorld faz backup e cria
 *  um mundo novo. Valida residentes/fábricas e normaliza só o relógio;
 *  o resto do mundo v1 é usado como está. */
export function migrateWorld(raw: unknown): WorldState | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<WorldState>;
  if (parsed.version !== 1) return null;
  if (!Array.isArray(parsed.residents) || !Array.isArray(parsed.factories)) return null;
  if (!parsed.procedural || typeof parsed.seed !== "number") return null;
  if (!parsed.residents.every((resident) => resident
    && typeof resident.id === "string" && typeof resident.name === "string"
    && typeof resident.homeId === "string")) return null;
  if (!parsed.factories.every((factory) => factory
    && typeof factory.id === "string" && typeof factory.name === "string"
    && factory.inventory && typeof factory.inventory === "object")) return null;

  const day = typeof parsed.day === "number" && parsed.day >= 1 ? Math.floor(parsed.day) : 1;
  const date = dateFromAbsoluteDay(day);
  // Fase B: saves v1 da Fase A não têm os campos de circulação — ganham
  // padrão sem rejeitar o save: raio pela idade/id e `insideId` coerente
  // com a location guardada (dentro de casa/trabalho/escola).
  const residents = (parsed.residents as Resident[]).map((resident) => ({
    ...resident,
    // Fase E: saves sem aparência ganham a derivada do id (sem rejeitar o save).
    appearance: resident.appearance ?? appearanceForId(resident.id),
    // Correção pós-revisão (Fase F): saves de antes do kit da Fase E
    // guardam o conjunto sem topKind/bottomKind/shoeKind/coat/hat/pattern
    // — o HUD lia `undefined`. Os campos que faltam são derivados do id +
    // geração; cor, estilo, qualidade e desgaste do save são preservados.
    outfit: normalizeOutfit(resident.outfit, resident.id, {
      ageYears: resident.ageYears,
      hasJob: resident.jobFactoryId !== "",
    }),
    collisionRadius: typeof resident.collisionRadius === "number" && resident.collisionRadius > 0
      ? resident.collisionRadius
      : collisionRadiusFor(resident.id, resident.ageYears),
    insideId: resident.insideId ?? (resident.location === "home"
      ? resident.homeId
      : resident.location === "factory" ? resident.jobFactoryId
      : resident.location === "school" ? "escola" : undefined),
    queueBuildingId: resident.queueBuildingId ?? undefined,
    queueSlot: resident.queueSlot ?? undefined,
    // Fase C: carga em trânsito não sobrevive ao save — quem estava
    // carregando volta de mãos vazias (a carga volta ao estoque do sítio
    // na próxima produção).
    carrying: undefined,
    haulTargetId: undefined,
  }));
  const factories = (parsed.factories as WorldState["factories"]).map((factory) => ({
    ...factory,
    payrollTotal: typeof factory.payrollTotal === "number" && factory.payrollTotal >= 0
      ? factory.payrollTotal : 0,
  }));
  return {
    ...(parsed as WorldState),
    version: 1,
    mode: "observer",
    residents,
    factories,
    // Fase C: saves v1 da Fase A/B não têm `economy` — ganham o estado
    // inicial (preços recalculados na próxima virada de dia).
    economy: normalizeEconomyState(parsed.economy, day),
    // Fase D: saves v1 da Fase A/B/C não têm `growth` — ganham o estado
    // inicial (sem demandas nem obras; a cidade passa a crescer por demanda
    // a partir da migração, sem inventar prédio ou professor).
    growth: normalizeGrowthState(parsed.growth),
    // Fase F: saves v1 sem `milestones` ganham a lista vazia (a fundação
    // já passou — não se inventa história para o mundo antigo).
    milestones: normalizeMilestones(parsed.milestones),
    day,
    year: date.year,
    month: date.month,
    tick: typeof parsed.tick === "number" ? parsed.tick : 0,
    minuteOfDay: typeof parsed.minuteOfDay === "number" ? parsed.minuteOfDay : 7 * 60,
    // Pausado continua pausado após reiniciar o servidor (revisão
    // pós-Fase L): a migração não despausa o mundo do observador.
    paused: parsed.paused === true,
    speed: ([1, 2, 4, 6].includes(parsed.speed ?? 1) ? parsed.speed : 1) as WorldState["speed"],
    events: Array.isArray(parsed.events) ? parsed.events : [],
    startedAt: parsed.startedAt ?? new Date().toISOString(),
  };
}

export function loadWorld(): WorldState {
  if (!existsSync(savePath)) return createWorld();
  try {
    const parsed = JSON.parse(readFileSync(savePath, "utf8")) as unknown;
    const migrated = migrateWorld(parsed);
    if (migrated) return migrated;
    // Save antigo (v3–v44) ou inválido: não migra — preserva cópia e recomeça.
    const version = (parsed as { version?: unknown } | null)?.version;
    const stamp = typeof version === "number" ? `v${version}` : "invalido";
    try {
      copyFileSync(savePath, `${savePath}.${stamp}-backup.json`);
    } catch { /* sem backup não bloqueia a criação */ }
    console.warn(`Save ${stamp} não migra para o modelo final — criando mundo novo (backup em data/world.${stamp}-backup.json).`);
  } catch {
    // Save ilegível: preserva cópia para investigação antes de criar mundo novo.
    try {
      copyFileSync(savePath, `${savePath}.corrupt-${Date.now()}.bak`);
    } catch { /* sem backup não bloqueia a criação */ }
  }
  return createWorld();
}

export function saveWorld(world: WorldState) {
  mkdirSync(dirname(savePath), { recursive: true });
  // Escrita atômica: grava em temporário e renomeia, sem truncar o save bom no meio.
  const tmpPath = `${savePath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(world, null, 2));
  renameSync(tmpPath, savePath);
}

function nextResidentSeq(world: WorldState): number {
  let max = 0;
  for (const resident of world.residents) {
    const match = /(\d+)$/.exec(resident.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function killResident(world: WorldState, resident: Resident, cause: string, log: (message: string) => void) {
  resident.alive = false;
  resident.deathDay = world.day;
  resident.causeOfDeath = cause;
  resident.jobFactoryId = "";
  resident.wagePerHour = 0;
  resident.state = "idle";
  resident.path = [];
  resident.destination = undefined;
  if (resident.partnerId) {
    const partner = world.residents.find((item) => item.id === resident.partnerId);
    if (partner) {
      partner.partnerId = undefined;
      partner.relationshipDay = undefined;
    }
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
  }
  // Ocorrência (Fase D, §7.6): a morte na cidade é o gatilho de demanda
  // por delegacia (1 ocorrência) e bombeiros (2) — o registro fica no
  // estado de crescimento; a obra só sai quando há orçamento (patrocinador).
  if (world.growth) {
    world.growth.occurrences.push({ day: world.day, kind: cause });
    if (world.growth.occurrences.length > 50) {
      world.growth.occurrences = world.growth.occurrences.slice(-50);
    }
  }
  log(`${resident.name} morreu aos ${resident.ageYears} anos (${cause}).`);
}

/**
 * Mercado de trabalho diário (v0.10.0): limpa o posto de quem morreu, se
 * aposentou ou ainda não tem idade de trabalhar; desaloja quem não atende à
 * profissão mínima da fábrica; contrata desempregado qualificado para as
 * vagas (1 posto por máquina); sem desempregado qualificado, quem já
 * trabalha numa fábrica de exigência menor pode subir para a vaga mais
 * exigente (mudança de carreira). Desde a v0.20.0, contratar/mudar exige
 * candidatura espontânea no dia da pessoa + prova aprovada (cooldown de
 * 30 dias após reprovação), e o posto define o turno (manhã/tarde/noite).
 * Determinístico, sem aleatoriedade. Exportado para teste direto.
 */
/**
 * Reputação da fábrica (v0.63.0, Fase 4, RF-33): todo dia 1º a marca anda
 * com o desempenho médio da equipe (a nota da última revisão trimestral
 * de cada empregado; fábrica sem equipe não muda). Só a mudança de faixa
 * (ruim/regular/boa/excelente) entra na linha do tempo.
 */
export function advanceFactoryReputation(world: WorldState, log: (message: string) => void) {
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  for (const factory of world.factories) {
    const staff = world.residents.filter(
      (resident) => resident.alive && resident.jobFactoryId === factory.id && canWork(resident.ageYears),
    );
    if (staff.length === 0) continue;
    const avg = staff.reduce((sum, resident) => sum + resident.performance, 0) / staff.length;
    const next = reputationAfter(factory.reputation, reputationDeltaFor(avg));
    if (next === factory.reputation) continue;
    const oldLabel = reputationLabelFor(factory.reputation);
    factory.reputation = next;
    const label = reputationLabelFor(next);
    if (label !== oldLabel) {
      log(`A reputação da ${factory.name} passou de ${oldLabel} para ${label} (${next}/100).`);
    }
  }
}

export function advanceJobMarket(world: WorldState, log: (message: string) => void) {
  const factoryById = new Map(world.factories.map((factory) => [factory.id, factory]));

  // Posto só existe para quem pode trabalhar e atende à exigência da fábrica.
  for (const resident of world.residents) {
    if (!resident.jobFactoryId) continue;
    const factory = factoryById.get(resident.jobFactoryId);
    if (!resident.alive || !canWork(resident.ageYears) || !factory) {
      resident.jobFactoryId = "";
      resident.wagePerHour = 0;
      continue;
    }
    if (!meetsProfessionRequirement(resident.profession, factory.requiredProfession)) {
      log(`${resident.name} perdeu o posto na ${factory.name}: exige ${PROFESSION_LABELS[factory.requiredProfession]} ou melhor.`);
      resident.jobFactoryId = "";
      resident.wagePerHour = 0;
    }
  }

  const staffOf = (factoryId: string) =>
    world.residents.filter((resident) => resident.alive && resident.jobFactoryId === factoryId).length;

  // Candidatura espontânea + prova (v0.20.0): quem pode se candidatar hoje
  // (dia determinístico da pessoa, fora do cooldown de reprovação) faz a
  // prova para a vaga. Passou: entra com turno atribuído e salário com o
  // prêmio do turno. Reprovou: espera EXAM_COOLDOWN_DAYS dias e a vaga
  // segue para o próximo candidato no mesmo dia.
  const canApplyToday = (resident: Resident) =>
    resident.alive
    && canWork(resident.ageYears)
    && world.day >= resident.examCooldownUntilDay
    && applicationDueToday(resident.id, world.day);

  const applyAndExam = (resident: Resident, factory: (typeof world.factories)[number]): boolean => {
    const score = examScoreFor({
      id: resident.id,
      factoryId: factory.id,
      day: world.day,
      diligence: resident.personality.diligence,
      profession: resident.profession,
      requiredProfession: factory.requiredProfession,
    });
    resident.applicationDay = world.day;
    resident.examAttempts += 1;
    resident.lastExamScore = score;
    resident.lastExamFactoryId = factory.id;
    const threshold = examThresholdWithReputation(examThresholdFor(factory.requiredProfession), factory.reputation);
    if (!examPassedAt(score, threshold)) {
      resident.examCooldownUntilDay = world.day + EXAM_COOLDOWN_DAYS;
      log(`${resident.name} não passou na prova da ${factory.name} (${score}/100, precisava de ${threshold}) — pode se candidatar de novo em ${EXAM_COOLDOWN_DAYS} dias.`);
      return false;
    }
    const previousFactory = resident.jobFactoryId ? factoryById.get(resident.jobFactoryId) : undefined;
    resident.jobFactoryId = factory.id;
    resident.shift = shiftForId(resident.id, factory.id);
    resident.wagePerHour = wageForShift(
      hiringWageFor(resident.personality.ambition, resident.profession),
      resident.shift,
    );
    resident.examCooldownUntilDay = 0;
    resident.performance = presumedPerformanceForId(resident.id, resident.personality.diligence, resident.health);
    resident.lastReviewDay = world.day;
    resident.workedDaysSinceReview = 0;
    resident.skippedDaysSinceReview = 0;
    resident.performanceWarnings = 0;
    if (previousFactory) {
      log(`${resident.name} passou na prova e trocou a ${previousFactory.name} pela ${factory.name} como ${PROFESSION_LABELS[resident.profession]} (turno ${SHIFT_LABELS[resident.shift]}).`);
    } else {
      log(`${resident.name} passou na prova e foi contratado(a) pela ${factory.name} como ${PROFESSION_LABELS[resident.profession]} (turno ${SHIFT_LABELS[resident.shift]}).`);
    }
    return true;
  };

  // Contratações e mobilidade, da exigência mais alta para a mais baixa;
  // no mesmo nível de exigência, a fábrica de maior reputação escolhe
  // primeiro (v0.63.0, RF-33: a marca atrai quem troca de emprego).
  const factoriesByRequirement = [...world.factories]
    .sort((a, b) => professionTier(b.requiredProfession) - professionTier(a.requiredProfession)
      || b.reputation - a.reputation);
  for (const factory of factoriesByRequirement) {
    // Habilidade exigida (Fase D, §3.1): escola só contrata quem sabe
    // ensinar, posto/hospital só quem sabe cuidar de saúde. Sem a
    // habilidade, a vaga fica aberta e o HUD mostra o motivo — ninguém
    // ocupa o posto sem saber fazer o trabalho. Só na contratação: quem
    // já trabalha não é demitido pela regra nova.
    const requiredSkill = requiredSkillFor(factory.id);
    const hasRequiredSkill = (resident: Resident) =>
      !requiredSkill || resident.skills.includes(requiredSkill as Resident["skills"][number]);
    while (staffOf(factory.id) < factory.machines.length) {
      const unemployed = world.residents.filter(
        (resident) => resident.jobFactoryId === "" && canApplyToday(resident) && hasRequiredSkill(resident),
      );
      const hire = pickHire(
        unemployed.map((resident) => ({ id: resident.id, profession: resident.profession, ambition: resident.personality.ambition })),
        factory.requiredProfession,
      );
      if (hire) {
        const resident = world.residents.find((item) => item.id === hire.id)!;
        if (applyAndExam(resident, factory)) continue;
        // Reprovou: cooldown aplicado; tenta o próximo candidato hoje.
        if (staffOf(factory.id) >= factory.machines.length) break;
        continue;
      }
      // Sem desempregado qualificado candidatando hoje: sobe quem trabalha
      // em exigência menor (também com candidatura + prova + habilidade).
      const movers = world.residents.filter((resident) => {
        if (!canApplyToday(resident) || !resident.jobFactoryId) return false;
        if (!hasRequiredSkill(resident)) return false;
        const current = factoryById.get(resident.jobFactoryId);
        return current !== undefined
          && professionTier(current.requiredProfession) < professionTier(factory.requiredProfession);
      });
      const mover = pickHire(
        movers.map((resident) => ({ id: resident.id, profession: resident.profession, ambition: resident.personality.ambition })),
        factory.requiredProfession,
      );
      if (!mover) break;
      const resident = world.residents.find((item) => item.id === mover.id)!;
      if (!applyAndExam(resident, factory)) continue;
    }
  }
}

/**
 * Revisões de desempenho (v0.19.0): a cada PERFORMANCE_REVIEW_DAYS dias, quem
 * está empregado ganha uma nota (diligência + saúde + presença no período) e
 * um desfecho puro: promoção e aumento negociado sobem o salário, nota baixa
 * acumula advertência (2ª rebaixa o salário, 3ª seguida demite — o posto volta
 * ao mercado diário). Contadores do período são zerados a cada revisão.
 * Exportado para teste direto.
 */
export function advancePerformanceReviews(world: WorldState, log: (message: string) => void) {
  const factoryById = new Map(world.factories.map((factory) => [factory.id, factory]));
  for (const resident of world.residents) {
    if (!resident.alive || !resident.jobFactoryId || !canWork(resident.ageYears)) continue;
    if (world.day - resident.lastReviewDay < PERFORMANCE_REVIEW_DAYS) continue;
    const factory = factoryById.get(resident.jobFactoryId);
    const score = performanceScoreFor({
      diligence: resident.personality.diligence,
      health: resident.health,
      workedDays: resident.workedDaysSinceReview,
      skippedDays: resident.skippedDaysSinceReview,
    });
    resident.performance = score;
    const outcome = performanceReviewFor(score, resident.personality.ambition, resident.performanceWarnings);
    resident.performanceWarnings = outcome.nextWarnings;
    resident.lastReviewDay = world.day;
    resident.workedDaysSinceReview = 0;
    resident.skippedDaysSinceReview = 0;
    const band = performanceBandFor(score);
    if (outcome.fired) {
      resident.jobFactoryId = "";
      resident.wagePerHour = 0;
      log(`${resident.name} foi demitido(a) da ${factory?.name ?? "fábrica"} por desempenho (${score}/100, ${band}) após ${outcome.nextWarnings} advertências seguidas.`);
      continue;
    }
    if (outcome.wageFactor !== 1 && resident.wagePerHour > 0) {
      resident.wagePerHour = Math.max(1, Math.round(resident.wagePerHour * outcome.wageFactor));
    }
    if (outcome.kind === "promocao") {
      log(`${resident.name} recebeu promoção na ${factory?.name ?? "fábrica"} (desempenho ${score}/100, ${band}) — salário agora R$ ${resident.wagePerHour}/h.`);
    } else if (outcome.kind === "aumento-negociado") {
      log(`${resident.name} negociou aumento na ${factory?.name ?? "fábrica"} (desempenho ${score}/100, ${band}) — salário agora R$ ${resident.wagePerHour}/h.`);
    } else if (outcome.kind === "rebaixamento-salarial") {
      log(`${resident.name} teve o salário rebaixado na ${factory?.name ?? "fábrica"} (desempenho ${score}/100, ${band}) — agora R$ ${resident.wagePerHour}/h.`);
    } else if (outcome.kind === "advertencia") {
      log(`${resident.name} recebeu advertência por desempenho na ${factory?.name ?? "fábrica"} (nota ${score}/100, ${band}).`);
    }
  }
}

/**
 * Conservação das moradias (Fase 3, v0.21.0; reforma com material e mão de
 * obra na v0.34.0; pedreiro na v0.35.0): toda casa decai um pouco na virada
 * do dia. Ao cair ao limiar de reforma, abre-se uma obra por etapas — o
 * material (metal da Fundição, componentes da fábrica de Componentes) é
 * comprado do estoque real das fábricas e pago no início pelo morador adulto
 * mais rico; a mão de obra (R$ 25/dia) é paga dia a dia ao pedreiro da casa
 * (um morador adulto, desempregado primeiro), que trabalha no canteiro das
 * 8h às 17h e ganha experiência a cada reforma concluída. Sem material em
 * estoque ou sem dinheiro, a reforma nem começa; sem saldo no meio da obra,
 * ela pausa (sem decair) até o morador ter dinheiro. Casa em reforma não
 * decai. Exportado para teste direto.
 */
export function advanceHousing(world: WorldState, log: (message: string) => void) {
  for (const house of world.houses) {
    // Obra em andamento (v0.27.0): canteiro não decai nem pede reforma.
    if (!isHouseBuilt(house)) continue;
    const adults = world.residents
      .filter((resident) => resident.alive && resident.homeId === house.id && resident.ageYears >= 18)
      .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
    // Reforma em andamento: um dia de obra (ou pausa, sem decair).
    if (isHouseUnderRenovation(house)) {
      // Pedreiro (v0.35.0): valida o pedreiro guardado — se morreu, mudou de
      // casa ou virou menor (nunca acontece, mas a guarda é barata),
      // reescolhe entre os adultos da casa; sem adulto, a obra segue com
      // mão de obra abstrata (o dinheiro sai da cidade, como na v0.34.0).
      let builder = house.renovationBuilderId
        ? world.residents.find((resident) => resident.id === house.renovationBuilderId)
        : undefined;
      if (builder && !(builder.alive && builder.ageYears >= 18 && builder.homeId === house.id)) builder = undefined;
      if (!builder) {
        const pickedId = pickRenovationBuilder(world.residents, house.id);
        house.renovationBuilderId = pickedId;
        builder = pickedId ? world.residents.find((resident) => resident.id === pickedId) : undefined;
      }
      const payer = adults[0];
      if (!payer || payer.money < RENOVATION_LABOR_PER_DAY) continue;
      payer.money -= RENOVATION_LABOR_PER_DAY;
      // A mão de obra é paga ao pedreiro (dinheiro circula na cidade); se o
      // pedreiro é o próprio pagador, pagar a si mesmo é nulo — não há
      // transferência. Sem pedreiro na casa, o dinheiro sai da cidade.
      if (builder && builder.id !== payer.id) builder.money += RENOVATION_LABOR_PER_DAY;
      house.renovationLaborPaidTotal += RENOVATION_LABOR_PER_DAY;
      const duration = Math.max(1, house.renovationDurationDays);
      // Progresso pelos dias de obra pagos (não pelos dias corridos): dia
      // sem saldo pausa a obra sem avançar o progresso — a obra de N dias
      // termina exatamente após N dias pagos, sem sobrar 98% por piso.
      const workedDays = house.renovationLaborPaidTotal / RENOVATION_LABOR_PER_DAY;
      house.renovationProgress = Math.min(100, Math.floor((workedDays * 100) / duration));
      house.condition = renovationConditionFor(house.renovationStartCondition, house.renovationProgress);
      if (house.renovationProgress >= 100) {
        house.condition = 100;
        house.lastRenovationDay = world.day;
        house.renovations += 1;
        const totalCost = house.renovationMaterialCost + house.renovationLaborPaidTotal;
        // O pedreiro ganha experiência: cada reforma concluída conta na ficha.
        if (builder) builder.builderRenovations += 1;
        // Pedreiro formal (v0.39.0): na 3ª reforma concluída sem diploma de
        // técnico/faculdade, o ofício vira profissão formal na hora — salário
        // ajustado pelo multiplicador do pedreiro (1,2×) e evento na linha do
        // tempo. Técnico/especialista mantêm o diploma e não formalizam.
        if (builder
          && builder.builderRenovations === PEDREIRO_FORMALIZATION_RENOVATIONS
          && (builder.profession === "ajudante" || builder.profession === "operador")) {
          builder.wagePerHour = wageAfterProfessionChange(builder.wagePerHour, builder.profession, "pedreiro");
          builder.profession = "pedreiro";
          log(`${builder.name} virou pedreiro(a) formal — 3 reformas concluídas, ofício reconhecido.`);
        }
        log(`${payer.name} terminou a reforma ${house.floors > 1 ? "do prédio" : "da casa"} ${houseLabelFor(house.id)} — ${house.floors > 1 ? "prédio" : "casa"} como novo${house.floors > 1 ? "" : "a"} (material R$ ${house.renovationMaterialCost} + mão de obra R$ ${house.renovationLaborPaidTotal} = R$ ${totalCost})${builder ? ` — pedreiro: ${builder.name} (${builder.builderRenovations} reforma(s) feita(s)).` : ""}`);
        house.renovationStartedDay = 0;
        house.renovationProgress = 100;
        house.renovationStartCondition = 100;
        house.renovationDurationDays = 0;
        house.renovationMaterialMetal = 0;
        house.renovationMaterialComponents = 0;
        house.renovationLaborPaidTotal = 0;
        house.renovationMaterialCost = 0;
        house.renovationBuilderId = null;
      }
      continue;
    }
    house.condition = Math.max(
      HOUSE_CONDITION_FLOOR,
      house.condition - houseDecayPerDayForId(house.id),
    );
    if (house.condition > RENOVATION_THRESHOLD) continue;
    // Abrir a reforma: material do estoque real das fábricas + dinheiro.
    const missing = 100 - house.condition;
    const material = renovationMaterialFor(missing);
    const durationDays = renovationDurationFor(missing);
    const materialCost = renovationMaterialCostFor(material);
    const foundry = world.factories.find((factory) => factory.id === "fundicao");
    const componentsFactory = world.factories.find((factory) => factory.id === "componentes");
    if (!foundry || !componentsFactory) continue;
    if (foundry.inventory.metal < material.metal || componentsFactory.inventory.components < material.components) continue;
    const payer = adults[0];
    if (!payer || payer.money < materialCost + RENOVATION_LABOR_PER_DAY) continue;
    payer.money -= materialCost;
    foundry.inventory.metal -= material.metal;
    componentsFactory.inventory.components -= material.components;
    house.renovationStartedDay = world.day;
    house.renovationProgress = 0;
    house.renovationStartCondition = house.condition;
    house.renovationDurationDays = durationDays;
    house.renovationMaterialMetal = material.metal;
    house.renovationMaterialComponents = material.components;
    house.renovationLaborPaidTotal = 0;
    house.renovationMaterialCost = materialCost;
    // Pedreiro (v0.35.0): escolhido entre os adultos da casa no início da
    // obra (desempregado primeiro, senão o de menor salário); sem adulto na
    // casa, a obra segue com mão de obra abstrata (builderId null).
    house.renovationBuilderId = pickRenovationBuilder(world.residents, house.id);
    const builderName = house.renovationBuilderId
      ? world.residents.find((resident) => resident.id === house.renovationBuilderId)?.name
      : undefined;
    log(`${payer.name} começou a reforma ${house.floors > 1 ? "do prédio" : "da casa"} ${houseLabelFor(house.id)} — material R$ ${materialCost} (${material.metal} metal + ${material.components} componentes) e mão de obra R$ ${RENOVATION_LABOR_PER_DAY}/dia por ${durationDays} dia(s)${builderName ? ` — pedreiro: ${builderName}.` : ""}`);
  }
}

/**
 * Aluguel mensal das moradias (Fase 3, v0.22.0): no dia 1º de cada mês, cada
 * casa ocupada é cobrada pelo aluguel da sua condição; os adultos moradores
 * dividem a conta e pagam do próprio dinheiro (nunca abaixo de zero). O que
 * faltar fica em atraso na casa e é quitado nas cobranças seguintes, quando
 * houver saldo. Casa vazia não é cobrada (não gera dívida fantasma).
 * Exportado para teste direto.
 */
export function advanceRent(world: WorldState, log: (message: string) => void) {
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  for (const house of world.houses) {
    // Obra em andamento (v0.27.0): ninguém mora lá, nada a cobrar.
    if (!isHouseBuilt(house)) continue;
    if (house.lastRentDay >= world.day) continue;
    const residents = world.residents.filter(
      (resident) => resident.alive && resident.homeId === house.id,
    );
    // Casa própria (v0.23.0): sem aluguel — só avança a cobrança para não
    // acumular meses quando a casa voltar a ser alugada um dia.
    // Segunda moradia (v0.40.0): o dono NÃO mora nela — o aluguel dos
    // moradores é renda dele, não some: o que for pago cai na conta do
    // dono (rentalIncomeTotal) e o atraso continua sendo da casa.
    const owner = house.ownerId ? byId.get(house.ownerId) : undefined;
    if (house.ownerId && owner?.alive && owner.homeId === house.id) {
      house.lastRentDay = world.day;
      continue;
    }
    if (residents.length === 0) {
      house.lastRentDay = world.day;
      continue;
    }
    const rent = monthlyRentFor(house.condition, house.floors);
    house.rentArrears += rent;
    house.lastRentDay = world.day;
    const adults = residents
      .filter((resident) => resident.ageYears >= 18)
      .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
    const share = rentShareFor(house.rentArrears, adults.length);
    let paidThisCharge = 0;
    for (const adult of adults) {
      if (house.rentArrears <= 0) break;
      const payment = Math.min(share, house.rentArrears, Math.max(0, Math.floor(adult.money)));
      if (payment <= 0) continue;
      adult.money -= payment;
      house.rentArrears -= payment;
      house.rentPaidTotal += payment;
      paidThisCharge += payment;
    }
    const houseLabel = houseLabelFor(house.id);
    // Segunda moradia (v0.40.0): o aluguel pago vai para o dono investidor.
    const investor = house.ownerId && owner?.alive && owner.homeId !== house.id ? owner : undefined;
    if (investor && paidThisCharge > 0) {
      investor.money += paidThisCharge;
      investor.rentalIncomeTotal = (investor.rentalIncomeTotal ?? 0) + paidThisCharge;
    }
    if (house.rentArrears <= 0) {
      log(`${house.floors > 1 ? "O prédio" : "A casa"} ${houseLabel} pagou R$ ${rent} de aluguel (${adults.length} morador(es) dividiram)${investor ? ` — R$ ${paidThisCharge} de renda para ${investor.name} (segunda moradia)` : ""}.`);
    } else if (paidThisCharge > 0) {
      log(`${house.floors > 1 ? "O prédio" : "A casa"} ${houseLabel} pagou R$ ${paidThisCharge} de aluguel e ainda deve R$ ${house.rentArrears}${investor ? ` — R$ ${paidThisCharge} de renda para ${investor.name} (segunda moradia)` : ""}.`);
    } else {
      log(`${house.floors > 1 ? "O prédio" : "A casa"} ${houseLabel} não pagou o aluguel de R$ ${rent} — atraso de R$ ${house.rentArrears}.`);
    }
  }
}

/**
 * Taxa mensal de condomínio (Fase 3, v0.30.0): no dia 1º de cada mês, cada
 * unidade de condomínio ocupada é cobrada pela taxa do conjunto (R$ 80);
 * os adultos moradores dividem a conta e pagam do próprio dinheiro (nunca
 * abaixo de zero). Dono também paga — a taxa não é aluguel, é o custo da
 * portaria e das áreas comuns. O que faltar fica em atraso próprio da
 * unidade (`condoArrears`, separado do atraso de aluguel) e é quitado nas
 * cobranças seguintes, quando houver saldo. Unidade vazia não é cobrada.
 * Casa, prédio e vila não pagam taxa (condoFeeFor = 0).
 * Exportado para teste direto.
 */
export function advanceCondoFees(world: WorldState, log: (message: string) => void) {
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  for (const house of world.houses) {
    const fee = condoFeeFor(house.kind);
    if (fee <= 0) continue;
    // Obra em andamento (v0.27.0): ninguém mora lá, nada a cobrar.
    if (!isHouseBuilt(house)) continue;
    if (house.lastCondoFeeDay >= world.day) continue;
    const residents = world.residents.filter(
      (resident) => resident.alive && resident.homeId === house.id,
    );
    if (residents.length === 0) {
      house.lastCondoFeeDay = world.day;
      continue;
    }
    house.condoArrears += fee;
    house.lastCondoFeeDay = world.day;
    const adults = residents
      .filter((resident) => resident.ageYears >= 18)
      .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
    const share = rentShareFor(house.condoArrears, adults.length);
    let paidThisCharge = 0;
    for (const adult of adults) {
      if (house.condoArrears <= 0) break;
      const payment = Math.min(share, house.condoArrears, Math.max(0, Math.floor(adult.money)));
      if (payment <= 0) continue;
      adult.money -= payment;
      house.condoArrears -= payment;
      house.condoFeePaidTotal += payment;
      paidThisCharge += payment;
    }
    const houseLabel = houseLabelFor(house.id);
    if (house.condoArrears <= 0) {
      log(`A unidade ${houseLabel} pagou R$ ${fee} de taxa de condomínio (${adults.length} morador(es) dividiram).`);
    } else if (paidThisCharge > 0) {
      log(`A unidade ${houseLabel} pagou R$ ${paidThisCharge} de taxa de condomínio e ainda deve R$ ${house.condoArrears}.`);
    } else {
      log(`A unidade ${houseLabel} não pagou a taxa de condomínio de R$ ${fee} — atraso de R$ ${house.condoArrears}.`);
    }
  }
}

/**
 * Compra de moradia (Fase 3, v0.23.0; financiamento e valorização v0.37.0):
 * todo dia, o adulto morador mais rico (desempate pelo id) compra a casa em
 * que mora se tiver saldo para o valor de mercado — preço de tabela pela
 * condição e pelos andares, ajustado pela localização do lote
 * (`houseValueFor` em shared/housing.ts) — e a casa estiver sem atraso de
 * aluguel. Sem o valor à vista mas com a entrada (20%), ele financia: paga
 * a entrada, vira dono na hora e paga 24 parcelas mensais com 10% de juros
 * sobre o financiado (`advanceFinancing` cobra no dia 1º). Herdeiro assume
 * o financiamento do dono anterior; sem adulto morador, a casa volta a ser
 * alugada e o financiamento é zerado. Segunda moradia (v0.40.0): dono de 1
 * casa pode comprar outra como investimento (à vista ou financiada, máx. 2
 * casas por morador) e receber o aluguel dos moradores dela; a posse de
 * investimento não transfere quando o dono muda de casa — só com a morte.
 * Exportado para teste direto.
 */
export function advancePurchases(world: WorldState, log: (message: string) => void) {
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  const terrain = generateTerrain(world.seed);
  for (const house of world.houses) {
    // Obra em andamento (v0.27.0): canteiro não se compra nem se herda.
    if (!isHouseBuilt(house)) continue;
    const houseLabel = houseLabelFor(house.id);
    const adults = world.residents
      .filter((resident) => resident.alive && resident.homeId === house.id && resident.ageYears >= 18)
      .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
    if (house.ownerId) {
      const owner = byId.get(house.ownerId);
      // Segunda moradia (v0.40.0): dono vivo que não mora na casa é
      // investidor — a posse fica com ele, sem herança nem devolução. Só
      // com a morte do dono a casa passa ao morador adulto mais rico (que
      // assume o financiamento, se houver) ou volta a ser alugada.
      if (owner?.alive) continue;
      const heir = adults[0];
      if (heir) {
        house.ownerId = heir.id;
        log(`Com a morte do dono anterior, ${heir.name} herdou a casa ${houseLabel} — agora é casa própria${isHouseFinanced(house) ? ` (assumiu o financiamento: faltam ${house.installmentsLeft} parcelas de R$ ${house.monthlyInstallment})` : ""}.`);
      } else {
        house.ownerId = null;
        house.boughtDay = 0;
        house.purchaseTotal = 0;
        house.financedTotal = 0;
        house.installmentsLeft = 0;
        house.monthlyInstallment = 0;
        house.financedDay = 0;
        house.financingArrears = 0;
        log(`A casa ${houseLabel} voltou a ser alugada (sem dono morando nela).`);
      }
      continue;
    }
    if (house.rentArrears > 0) continue;
    // Venda de casa própria (v0.38.0): quem vendeu há menos de 1 ano fica
    // de fora da compra — sem a carência, o ex-dono recompraria a mesma
    // casa no dia seguinte com o dinheiro da venda no bolso. A herança
    // acima não passa por aqui: herdar não é comprar.
    const buyer = adults.find((resident) => canBuyAfterSale(resident.lastSaleDay ?? 0, world.day));
    if (!buyer) continue;
    const lot = houseLotById(house.id);
    const lotTerrain = lot ? terrainAt(terrain, lot.x, lot.z) : undefined;
    const price = houseValueFor(house.condition, house.floors, lotTerrain?.buildCostMultiplier ?? 1);
    if (buyer.money >= price) {
      buyer.money -= price;
      house.ownerId = buyer.id;
      house.boughtDay = world.day;
      house.purchaseTotal = price;
      log(`${buyer.name} comprou ${house.floors > 1 ? "o prédio" : "a casa"} ${houseLabel} por R$ ${price} — ${house.floors > 1 ? "prédio próprio" : "casa própria"}, sem aluguel.`);
      continue;
    }
    if (!canStartFinancing(buyer.money, price)) continue;
    const terms = financingTermsFor(price);
    buyer.money -= terms.downPayment;
    house.ownerId = buyer.id;
    house.boughtDay = world.day;
    house.purchaseTotal = price;
    house.financedTotal = terms.financedTotal;
    house.installmentsLeft = terms.installments;
    house.monthlyInstallment = terms.monthlyInstallment;
    house.financedDay = world.day;
    house.financingArrears = 0;
    log(`${buyer.name} comprou ${house.floors > 1 ? "o prédio" : "a casa"} ${houseLabel} financiada por R$ ${price} — entrada de R$ ${terms.downPayment} e ${terms.installments} parcelas de R$ ${terms.monthlyInstallment}/mês (total financiado R$ ${terms.financedTotal}).`);
  }

  // Segunda e terceira moradia (Fase 3, v0.40.0 e v0.64.0): dono de 1 casa
  // pode comprar outra como investimento, e dono de 2 pode comprar a
  // terceira — financiada ou à vista — e receber o aluguel dos moradores
  // dela. A casa alvo é uma casa construída sem dono e sem atraso de
  // aluguel, diferente da casa onde ele mora (a própria casa já foi
  // tratada no passo acima); casa em reforma não vira investimento. A
  // rolagem abre a janela 1 dia a cada ~2 anos por par dono-casa, então a
  // compra é rara e observável, não um giro diário. No máximo 3 casas por
  // morador e sem atraso de financiamento para financiar outra.
  const investors = world.residents
    .filter((resident) => resident.alive && resident.ageYears >= 18)
    .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
  for (const investor of investors) {
    const ownedBefore = countOwnedHouses(investor.id, world.houses);
    const homeOrdinal = ownedBefore === 1 ? "segunda moradia" : "terceira moradia";
    if (ownedBefore !== 1 && ownedBefore !== 2) continue;
    if (ownedBefore === 1 ? !canBuySecondHome(investor, world.houses, world.day) : !canBuyThirdHome(investor, world.houses, world.day)) continue;
    for (const house of world.houses) {
      if (!isHouseBuilt(house)) continue;
      if (house.ownerId) continue;
      if (house.id === investor.homeId) continue;
      if (house.rentArrears > 0) continue;
      if (isHouseUnderRenovation(house)) continue;
      if (ownedBefore === 1
        ? !secondHomePurchaseDueToday(investor.id, house.id, world.day)
        : !thirdHomePurchaseDueToday(investor.id, house.id, world.day)) continue;
      const houseLabel = houseLabelFor(house.id);
      const lot = houseLotById(house.id);
      const lotTerrain = lot ? terrainAt(terrain, lot.x, lot.z) : undefined;
      const price = houseValueFor(house.condition, house.floors, lotTerrain?.buildCostMultiplier ?? 1);
      if (investor.money >= price) {
        investor.money -= price;
        house.ownerId = investor.id;
        house.boughtDay = world.day;
        house.purchaseTotal = price;
        log(`${investor.name} comprou ${house.floors > 1 ? "o prédio" : "a casa"} ${houseLabel} por R$ ${price} como ${homeOrdinal} — investimento: o aluguel dos moradores agora é renda dele.`);
        break;
      }
      if (!canStartFinancing(investor.money, price)) continue;
      if (ownedBefore === 1
        ? !canFinanceSecondHome(investor.id, world.houses)
        : !canFinanceThirdHome(investor.id, world.houses)) continue;
      const terms = financingTermsFor(price);
      investor.money -= terms.downPayment;
      house.ownerId = investor.id;
      house.boughtDay = world.day;
      house.purchaseTotal = price;
      house.financedTotal = terms.financedTotal;
      house.installmentsLeft = terms.installments;
      house.monthlyInstallment = terms.monthlyInstallment;
      house.financedDay = world.day;
      house.financingArrears = 0;
      log(`${investor.name} comprou ${house.floors > 1 ? "o prédio" : "a casa"} ${houseLabel} financiada por R$ ${price} como ${homeOrdinal} — entrada de R$ ${terms.downPayment} e ${terms.installments} parcelas de R$ ${terms.monthlyInstallment}/mês; o aluguel dos moradores agora é renda dele.`);
      break;
    }
  }
}

/**
 * Venda de casa própria (Fase 3, v0.38.0): todo dia, cada casa própria pode
 * ser vendida pelo dono — valor de mercado menos 5% de taxa menos a dívida
 * que ainda falta do financiamento, quitada na venda. A rolagem
 * determinística abre a janela 1 dia a cada ~3 anos por par dono-casa e a
 * posse mínima é de 1 ano; casa em reforma não se vende, e sem líquido
 * positivo não há venda. O dono recebe o líquido, a casa volta a ser
 * alugada (financiamento zerado) e ele segue morando nela de aluguel —
 * o aluguel volta a ser cobrado no próximo dia 1º. O ex-dono fica 1 ano
 * sem poder comprar outra casa (`advancePurchases` respeita a carência).
 * Exportado para teste direto.
 */
export function advanceSales(world: WorldState, log: (message: string) => void) {
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  const terrain = generateTerrain(world.seed);
  for (const house of world.houses) {
    if (!isHouseBuilt(house)) continue;
    if (!house.ownerId) continue;
    if (isHouseUnderRenovation(house)) continue;
    const owner = byId.get(house.ownerId);
    // Segunda moradia (v0.40.0): o dono pode vender a casa de investimento
    // mesmo sem morar nela — o líquido é dele do mesmo jeito; quem mora na
    // casa segue nela, agora de aluguel (a casa volta a ser alugada).
    if (!owner || !owner.alive || owner.ageYears < 18) continue;
    if (house.boughtDay > 0 && world.day - house.boughtDay < SALE_MIN_OWNERSHIP_DAYS) continue;
    if (!saleDueToday(owner.id, house.id, world.day)) continue;
    const houseLabel = houseLabelFor(house.id);
    const lot = houseLotById(house.id);
    const lotTerrain = lot ? terrainAt(terrain, lot.x, lot.z) : undefined;
    const price = houseValueFor(house.condition, house.floors, lotTerrain?.buildCostMultiplier ?? 1);
    const fee = saleFeeFor(price);
    const debt = saleDebtFor(house.financedTotal, house.financingArrears);
    const net = saleNetFor(price, house.financedTotal, house.financingArrears);
    if (net <= 0) continue;
    owner.money += net;
    owner.housesSold = (owner.housesSold ?? 0) + 1;
    owner.saleTotal = (owner.saleTotal ?? 0) + net;
    owner.lastSaleDay = world.day;
    const wasFinanced = isHouseFinanced(house);
    house.ownerId = null;
    house.boughtDay = 0;
    house.purchaseTotal = 0;
    house.financedTotal = 0;
    house.installmentsLeft = 0;
    house.monthlyInstallment = 0;
    house.financedDay = 0;
    house.financingArrears = 0;
    log(`${owner.name} vendeu ${house.floors > 1 ? "o prédio" : "a casa"} ${houseLabel} por R$ ${price} (taxa R$ ${fee}${wasFinanced ? `, quitou R$ ${debt} do financiamento` : ""}) e recebeu R$ ${net}${owner.homeId === house.id ? " — segue morando de aluguel" : " — era segunda moradia (investimento)"}${owner.housesSold > 1 ? ` (${owner.housesSold}ª venda)` : ""}.`);
  }
}

/**
 * Parcelas do financiamento (Fase 3, v0.37.0): no dia 1º de cada mês, cada
 * casa financiada cobra a parcela do dono — do próprio dinheiro, nunca
 * abaixo de zero. O pagamento cobre a parcela do mês e o atraso acumulado;
 * o que faltar vira atraso da casa. Com 3 parcelas inteiras em atraso o
 * financiamento é cancelado e a casa volta a ser alugada (o dono perde a
 * casa e o que já pagou). Na última parcela (e com o atraso zerado) o
 * financiamento é quitado e a casa vira própria sem parcelas. Dono morto ou
 * menor não é cobrado aqui — `advancePurchases` já transferiu a posse ou
 * devolveu a casa antes; dono de segunda moradia (v0.40.0) paga a parcela
 * onde morar, sem precisar morar na casa financiada. Exportado para teste direto.
 */
export function advanceFinancing(world: WorldState, log: (message: string) => void) {
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  for (const house of world.houses) {
    if (!isHouseBuilt(house)) continue;
    if (!house.ownerId) continue;
    if (house.installmentsLeft <= 0 && house.financingArrears <= 0) continue;
    const owner = byId.get(house.ownerId);
    // Segunda moradia (v0.40.0): o dono paga a parcela onde morar — o
    // financiamento é dele, não da casa onde ele dorme. Dono morto ou menor
    // não é cobrado aqui — `advancePurchases` já transferiu a posse ou
    // devolveu a casa antes.
    if (!owner || !owner.alive || owner.ageYears < 18) continue;
    const houseLabel = houseLabelFor(house.id);
    const installmentDue = house.installmentsLeft > 0 ? house.monthlyInstallment : 0;
    const due = installmentDue + house.financingArrears;
    const paid = Math.min(due, Math.max(0, Math.floor(owner.money)));
    if (paid > 0) owner.money -= paid;
    house.financingArrears = due - paid;
    if (paid >= installmentDue && house.installmentsLeft > 0) {
      house.installmentsLeft -= 1;
      house.financedTotal = Math.max(0, house.financedTotal - house.monthlyInstallment);
    }
    if (missedInstallmentsFor(house.financingArrears, house.monthlyInstallment) >= FINANCING_MAX_MISSED_INSTALLMENTS) {
      const arrears = house.financingArrears;
      house.ownerId = null;
      house.boughtDay = 0;
      house.purchaseTotal = 0;
      house.financedTotal = 0;
      house.installmentsLeft = 0;
      house.monthlyInstallment = 0;
      house.financedDay = 0;
      house.financingArrears = 0;
      log(`${owner.name} perdeu a casa ${houseLabel} — financiamento cancelado após 3 parcelas em atraso (R$ ${arrears}). A casa voltou a ser alugada.`);
      continue;
    }
    if (house.installmentsLeft <= 0 && house.financingArrears <= 0) {
      house.financedTotal = 0;
      house.monthlyInstallment = 0;
      log(`${owner.name} quitou o financiamento da casa ${houseLabel} — casa própria, sem parcelas.`);
    } else if (house.financingArrears > 0) {
      log(`${owner.name} pagou R$ ${paid} da parcela da casa ${houseLabel} e ainda deve R$ ${house.financingArrears} do financiamento${house.installmentsLeft > 0 ? ` (faltam ${house.installmentsLeft} parcelas)` : ""}.`);
    } else {
      log(`${owner.name} pagou a parcela de R$ ${house.monthlyInstallment} da casa ${houseLabel} (faltam ${house.installmentsLeft} parcelas, R$ ${house.financedTotal} a pagar).`);
    }
  }
}

/**
 * Eventos de vida na virada do dia: morte (expectativa de vida ou saúde 0),
 * formação de casal na mesma casa e nascimento com limites de moradia,
 * idade, cooldown e filhos. Exportado para teste direto.
 */
/**
 * Casas novas por construção (Fase 3, v0.24.0; obra por etapas v0.27.0):
 * quando todas as casas prontas estão cheias (MAX_HOUSEHOLD_SIZE moradores
 * vivos) e ainda há lote futuro livre, a cidade abre a obra do próximo lote
 * — respeitando o intervalo mínimo entre obras. A obra leva
 * CONSTRUCTION_DURATION_DAYS dias (progresso derivado dos dias, casa não
 * morável/cobrável enquanto em andamento) e só então vira casa pronta.
 * O custo sai do multiplicador de obra do terreno do lote (Fase 0.5) e fica
 * registrado na casa; ninguém paga do bolso nesta fase (obra da cidade,
 * modo observador). Retorna a casa que começou ou terminou hoje, ou null.
 * Exportado para teste direto.
 */
// --- Crescimento por demanda (Fase D, PLANO-FINAL §7) ---

/** Salas da escola = máquinas da fábrica "escola" (1 no kit; +1 por sala entregue). */
export function schoolRoomsFor(world: WorldState): number {
  const school = world.factories.find((factory) => factory.id === "escola");
  return school ? school.machines.length : 0;
}

/** Alunos em idade escolar (6–17 anos, vivos). */
export function schoolStudentsFor(world: WorldState): number {
  return world.residents.filter((resident) => resident.alive && resident.ageYears >= 6 && resident.ageYears <= 17).length;
}

/** Professores da escola: trabalhadores da fábrica com habilidade de ensino. */
export function schoolTeachersFor(world: WorldState): number {
  return world.residents.filter(
    (resident) => resident.alive && resident.jobFactoryId === "escola" && resident.skills.includes("ensino"),
  ).length;
}

/** Leitos do posto de saúde + hospital (quando houver). */
function clinicBedsFor(world: WorldState): number {
  let beds = 0;
  for (const factory of world.factories) {
    if (factory.id === "posto" || factory.id === "hospital") beds += factory.machines.length;
  }
  return beds;
}

/** Doentes na cidade (saúde < 45) — o sinal de que o posto lotou. */
function sickCountFor(world: WorldState): number {
  return world.residents.filter((resident) => resident.alive && resident.health < 45).length;
}

/** Jovens que podem entrar na faculdade e estão sem emprego (Fase D, §7.5):
 *  18–24 anos, médio concluído, sem trilha superior — quem já trabalha não
 *  está buscando faculdade agora, então não dispara a demanda sozinho. */
function collegeApplicantsFor(world: WorldState): Resident[] {
  return world.residents.filter(
    (resident) => resident.alive && resident.jobFactoryId === "" && resident.higherTrack === "nenhum"
      && canEnrollHigherEd(resident),
  );
}

/** Professores da faculdade hoje (um por matéria, sem repetir professor). */
function refreshCollegeTeachers(world: WorldState): void {
  const growth = world.growth;
  if (!growth) return;
  growth.college.teachers = assignCollegeSubjects(
    world.residents.map((resident) => ({
      id: resident.id,
      alive: resident.alive,
      ageYears: resident.ageYears,
      skills: resident.skills,
      higherTrack: resident.higherTrack,
      higherDays: resident.higherDays,
    })),
  );
  // História da cidade (Fase F, §9.4): primeiro professor de cada matéria
  // — um marco por matéria, com o nome de quem abriu a turma.
  // A matéria só abre quando há prédio da faculdade E professor (a
  // matrícula exige os dois, §7.5): antes da correção, o marco era
  // gravado na atribuição do professor do kit, no dia 1, sem faculdade
  // nenhuma. `recordMilestone` desduplica por matéria, então basta
  // registrar toda vez que a matéria está aberta — o primeiro dia aberto
  // é o dia do marco.
  if (growth.college.buildingDeliveredDay === undefined) return;
  for (const subject of openCollegeSubjects(growth.college.teachers)) {
    const teacherId = growth.college.teachers[subject];
    const teacher = world.residents.find((resident) => resident.id === teacherId);
    recordMilestone(world.milestones, world.day, "primeiro-professor",
      `Primeiro professor de ${COLLEGE_SUBJECT_LABELS[subject]} — ${teacher?.name ?? "?"}`,
      subject);
  }
}

export interface HousingNeed {
  key: string;
  familyHomeId: string;
  moverIds: string[];
  label: string;
  detail: string;
}

/**
 * Necessidades atuais de moradia (Fase D, §7.1): (a) adulto que cumpre a
 * regra de sair da casa dos pais sem casa com vaga; (b) casal com a casa
 * cheia e o nascimento bloqueado (a casa cheia impede o bebê, mesmo fora
 * do dia da rolagem — a necessidade é real antes do dia do nascimento).
 * Uma necessidade por domicílio (chave `moradia-<homeId>`). Exportado para
 * o teste do invariante dos 90 dias.
 */
export function currentHousingNeeds(world: WorldState): HousingNeed[] {
  const needs = new Map<string, HousingNeed>();
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  const occupancy = new Map<string, number>();
  for (const resident of world.residents) {
    if (resident.alive) occupancy.set(resident.homeId, (occupancy.get(resident.homeId) ?? 0) + 1);
  }
  const builtHouses = world.houses.filter((house) => isHouseBuilt(house));
  const capacities = new Map(world.houses.map((house) => [house.id, houseCapacityFor(house)]));

  for (const resident of world.residents) {
    if (!resident.alive || resident.movedOutDay !== undefined || resident.parentIds.length === 0) continue;
    const livesWithParent = resident.parentIds.some((parentId) => {
      const parent = byId.get(parentId);
      return parent?.alive && parent.homeId === resident.homeId;
    });
    if (!livesWithParent) continue;
    const partner = resident.partnerId ? byId.get(resident.partnerId) : undefined;
    const hasPartnerHere = Boolean(partner?.alive && partner.homeId === resident.homeId);
    if (!shouldMoveOut({
      ageYears: resident.ageYears,
      livesWithParent,
      hasPartnerHere,
      hasJob: resident.jobFactoryId !== "",
    })) continue;
    const movers = hasPartnerHere && partner ? [resident, partner] : [resident];
    const key = `moradia-${resident.homeId}`;
    if (needs.has(key)) continue;
    const target = pickMoveOutHouse(builtHouses, occupancy, resident.homeId, movers.length, capacities);
    if (target) continue;
    needs.set(key, {
      key,
      familyHomeId: resident.homeId,
      moverIds: movers.map((mover) => mover.id),
      label: movers.length > 1
        ? `${movers[0].name} e ${movers[1].name} aguardando moradia`
        : `${resident.name} aguardando moradia`,
      detail: "sem casa com vaga para sair da casa dos pais",
    });
  }

  for (const mother of world.residents) {
    if (!mother.alive || mother.sex !== "F" || !mother.partnerId) continue;
    const partner = byId.get(mother.partnerId);
    if (!partner?.alive || partner.sex !== "M" || partner.homeId !== mother.homeId) continue;
    if (mother.ageYears < BIRTH_MIN_AGE || mother.ageYears > BIRTH_MAX_AGE) continue;
    if (partner.ageYears > PARTNER_MAX_BIRTH_AGE) continue;
    if (mother.lastBirthDay !== undefined && world.day - mother.lastBirthDay < BIRTH_COOLDOWN_DAYS) continue;
    if ((occupancy.get(mother.homeId) ?? 0) < capacityForHome(world, mother.homeId)) continue;
    const children = world.residents.filter((item) => item.parentIds.includes(mother.id));
    if (children.length >= MAX_CHILDREN_PER_BIRTH_PARENT) continue;
    const key = `moradia-${mother.homeId}`;
    if (needs.has(key)) continue;
    needs.set(key, {
      key,
      familyHomeId: mother.homeId,
      moverIds: [],
      label: `família da casa ${houseLabelFor(mother.homeId)} aguardando moradia`,
      detail: "casa cheia — nascimento esperando vaga",
    });
  }
  return [...needs.values()];
}

/**
 * Chaves de moradia sem casa há mais de 90 dias sem demanda registrada
 * (Fase D, §7 — critério de pronto): a rede de segurança do invariante.
 * Como `advanceConstruction` registra demanda para toda necessidade atual
 * todo dia, a lista deve ficar vazia; se aparecer, é bug de registro.
 */
export function housingNeedsWithoutDemand(world: WorldState): string[] {
  const growth = world.growth;
  if (!growth) return [];
  return Object.entries(growth.housingNeedSince)
    .filter(([key, sinceDay]) => world.day - sinceDay > 90
      && !growth.demands.some((demand) => demand.key === key && demand.status !== "atendida"))
    .map(([key]) => key);
}

/** Registra a demanda (ou devolve a existente, sem duplicar por chave). */
function registerGrowthDemand(
  growth: GrowthState,
  kind: DemandKind,
  key: string,
  label: string,
  detail: string,
  day: number,
  extra?: { moverIds?: string[]; familyHomeId?: string },
): HousingDemand {
  const existing = growth.demands.find((demand) => demand.key === key && demand.status !== "atendida");
  if (existing) {
    if (extra?.moverIds?.length && !existing.moverIds?.length) existing.moverIds = extra.moverIds;
    if (extra?.familyHomeId && !existing.familyHomeId) existing.familyHomeId = extra.familyHomeId;
    return existing;
  }
  const demand: HousingDemand = {
    id: `demanda-${growth.demands.length + 1}-${day}`,
    kind,
    key,
    label,
    detail,
    sinceDay: day,
    status: "aguardando",
    moverIds: extra?.moverIds,
    familyHomeId: extra?.familyHomeId,
  };
  growth.demands.push(demand);
  return demand;
}

/** Dinheiro total dos adultos de um domicílio. */
function familyMoneyFor(world: WorldState, homeId: string): number {
  return world.residents
    .filter((resident) => resident.alive && resident.homeId === homeId && resident.ageYears >= 18)
    .reduce((sum, resident) => sum + resident.money, 0);
}

/** Domicílio mais rico (soma dos adultos); undefined se ninguém tem dinheiro. */
function richestFamilyHomeId(world: WorldState): string | undefined {
  const totals = new Map<string, number>();
  for (const resident of world.residents) {
    if (!resident.alive || resident.ageYears < 18) continue;
    totals.set(resident.homeId, (totals.get(resident.homeId) ?? 0) + resident.money);
  }
  let best: string | undefined;
  let bestTotal = 0;
  for (const [homeId, total] of [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (total > bestTotal) { bestTotal = total; best = homeId; }
  }
  return best;
}

/**
 * Cobra `amount` dos adultos de um domicílio (mais rico primeiro); false
 * se o domicílio não cobre — sem débito parcial, sem dinheiro inventado.
 */
function chargeFamily(world: WorldState, homeId: string, amount: number, excludeId?: string): boolean {
  const adults = world.residents
    .filter((resident) => resident.alive && resident.homeId === homeId && resident.ageYears >= 18 && resident.id !== excludeId)
    .sort((a, b) => b.money - a.money || a.id.localeCompare(b.id));
  if (adults.reduce((sum, resident) => sum + resident.money, 0) < amount) return false;
  let remaining = amount;
  for (const adult of adults) {
    if (remaining <= 0) break;
    const take = Math.min(adult.money, remaining);
    adult.money -= take;
    remaining -= take;
  }
  return true;
}

/**
 * Diária do pedreiro (R$ 25), paga pelo patrocinador. Pedreiro da própria
 * família patrocinadora trabalha de graça quando a família não cobre a
 * diária com os outros adultos (construir a própria casa não gera dívida);
 * pedreiro de fora sem dinheiro do patrocinador para a obra.
 */
function payProjectBuilder(world: WorldState, sponsorHomeId: string, builderId: string, amount: number): boolean {
  const builder = world.residents.find((resident) => resident.id === builderId);
  if (!builder?.alive) return false;
  if (chargeFamily(world, sponsorHomeId, amount, builderId)) {
    builder.money += amount;
    return true;
  }
  if (builder.homeId === sponsorHomeId) return true;
  return false;
}

/** Próximo id de casa (`casa-8`, `casa-9`, …): o maior número livre entre
 *  as casas do mundo e os lotes globais — sem colidir quando dois mundos
 *  constroem no mesmo processo (testes). */
function nextHouseIdFor(world: WorldState): string {
  let max = 0;
  const scan = (id: string) => {
    const match = /^casa-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  };
  for (const house of world.houses) scan(house.id);
  for (const lot of lots) scan(lot.id);
  return `casa-${max + 1}`;
}

/** Id do lote de um prédio de serviço (o tipo; com o seed se outro mundo
 *  no mesmo processo já usou o id — em produção, um mundo só, é só o tipo). */
function uniqueServiceLotId(world: WorldState, kind: ProjectKind): string {
  if (!lotById(kind)) return kind;
  return `${kind}-${world.seed}`;
}

/** Obra da demanda (professor não tem obra — é contratação, não construção). */
const DEMAND_PROJECT_KIND: Record<DemandKind, ProjectKind | undefined> = {
  moradia: "casa",
  "sala-escola": "sala-escola",
  faculdade: "faculdade",
  hospital: "hospital",
  prefeitura: "prefeitura",
  templo: "templo",
  delegacia: "delegacia",
  bombeiros: "bombeiros",
  professor: undefined,
};

/** Máquinas dos prédios de serviço da Fase D (postos do mercado de trabalho). */
const SERVICE_MACHINES: Record<"hospital" | "prefeitura" | "templo" | "delegacia" | "bombeiros", string[]> = {
  hospital: ["Leito 1", "Leito 2", "Leito 3", "Leito 4"],
  prefeitura: ["Atendimento 1", "Atendimento 2"],
  templo: ["Salão"],
  delegacia: ["Plantão 1", "Plantão 2"],
  bombeiros: ["Viatura 1", "Viatura 2"],
};

function projectLabelFor(project: ConstructionProject): string {
  if (project.kind === "casa" && project.houseId) return `casa ${houseLabelFor(project.houseId)}`;
  return PROJECT_SPECS[project.kind].label;
}

/** Marca a obra como parada (só registra no log quando o motivo muda). */
function setProjectStalled(project: ConstructionProject, reason: string, log: (message: string) => void): void {
  if (project.stalledReason === reason) return;
  project.stalledReason = reason;
  log(`Obra parada: ${projectLabelFor(project)} — ${reason}.`);
}

/**
 * Encomenda a obra da demanda (Fase D, §7.1–7.2): patrocinador com o custo
 * total, lote livre (ou quarteirão novo) e canteiro criado. Sem dinheiro,
 * a demanda espera "aguardando financiamento"; sem lote, "sem lote —
 * cidade cheia". O lote vazio vira residencial/serviço na encomenda (o
 * canteiro já ocupa o lote) e a grade de navegação é reconstruída.
 */
function commissionProject(world: WorldState, growth: GrowthState, demand: HousingDemand, log: (message: string) => void): ConstructionProject | undefined {
  const kind = DEMAND_PROJECT_KIND[demand.kind];
  if (!kind) return undefined;
  const spec = PROJECT_SPECS[kind];
  const cost = projectCostFor(kind);
  const sponsorHomeId = kind === "casa"
    ? demand.familyHomeId
    : richestFamilyHomeId(world);
  if (!sponsorHomeId || familyMoneyFor(world, sponsorHomeId) < cost) {
    if (demand.detail !== "aguardando financiamento") demand.detail = "aguardando financiamento";
    return undefined;
  }
  let lotId: string;
  if (kind === "sala-escola") {
    lotId = "escola";
  } else {
    const lot = nextEmptyLotForProject(new Set());
    if (!lot) {
      if (demand.detail !== "sem lote — cidade cheia") demand.detail = "sem lote — cidade cheia";
      return undefined;
    }
    const newLotId = kind === "casa" ? nextHouseIdFor(world) : uniqueServiceLotId(world, kind);
    const renamed = renameLotForConstruction(lot.id, newLotId, spec.buildingName);
    if (!renamed) return undefined;
    renamed.use = kind === "casa" ? "residencial" : "serviço";
    lotId = newLotId;
    rebuildNavigationGrid();
  }
  if (kind === "casa") {
    world.houses.push(createUnderConstructionHouseRecord(lotId, world.day, cost));
  }
  const project: ConstructionProject = {
    id: `obra-${growth.projects.length + 1}`,
    kind,
    lotId,
    houseId: kind === "casa" ? lotId : undefined,
    stageIndex: 0,
    daysWorkedThisStage: 0,
    materialPaid: { madeira: 0, pedra: 0 },
    sponsorHomeId,
    startedDay: world.day,
    demandId: demand.id,
    moverIds: demand.moverIds?.length ? [...demand.moverIds] : undefined,
  };
  growth.projects.push(project);
  demand.status = "em-obra";
  demand.projectId = project.id;
  log(`Obra encomendada: ${projectLabelFor(project)} (R$ ${cost}, patrocínio da casa ${houseLabelFor(sponsorHomeId)}) — fundação começa hoje.`);
  return project;
}

/**
 * Entrega da obra (Fase D, §7.2–7.6): a casa vira pronta (progresso 100) e
 * o casal que esperava se muda no mesmo dia; a sala vira máquina nova na
 * escola; a faculdade ganha o prédio (as matérias abrem na matrícula do
 * dia seguinte); hospital/prefeitura/templo/delegacia/bombeiros viram
 * fábrica de serviço com postos. Devolve a casa entregue, ou null.
 */
function deliverProject(world: WorldState, growth: GrowthState, project: ConstructionProject, log: (message: string) => void): HouseRecord | null {
  const spec = PROJECT_SPECS[project.kind];
  const demand = growth.demands.find((item) => item.id === project.demandId);
  if (demand) demand.status = "atendida";
  if (project.kind === "casa" && project.houseId) {
    const house = world.houses.find((item) => item.id === project.houseId);
    if (house) {
      house.constructionProgress = 100;
      house.builtDay = world.day;
      // História da cidade (Fase F, §9.4): a primeira casa entregue por
      // demanda é um marco — as seguintes não duplicam (dedup por tipo).
      if (recordMilestone(world.milestones, world.day, "primeira-casa",
        `Primeira casa entregue — ${projectLabelFor(project)}`)) {
        log(`Marco da cidade: a primeira casa construída por demanda ficou pronta (${projectLabelFor(project)}).`);
      }
    }
    if (project.moverIds?.length) {
      const lot = houseLotById(project.houseId) ?? cityLayout.houses[0];
      const door = homeDoor(lot);
      const movers = project.moverIds
        .map((id) => world.residents.find((resident) => resident.id === id))
        .filter((resident): resident is Resident => resident !== undefined && resident.alive);
      for (const mover of movers) {
        mover.homeId = project.houseId;
        mover.movedOutDay = world.day;
        mover.position = { x: door.x, z: door.z };
        mover.path = [];
        mover.destination = undefined;
        if (mover.location === "home") {
          mover.location = "city";
          mover.state = "idle";
        }
      }
      if (movers.length > 0) {
        log(movers.length > 1
          ? `${movers[0].name} e ${movers[1].name} se mudaram para a ${projectLabelFor(project)} — obra entregue.`
          : `${movers[0].name} se mudou para a ${projectLabelFor(project)} — obra entregue.`);
      }
    } else {
      log(`${projectLabelFor(project)} entregue — pronta para morar.`);
    }
    return house ?? null;
  }
  if (project.kind === "sala-escola") {
    const school = world.factories.find((factory) => factory.id === "escola");
    if (school) {
      const roomNumber = school.machines.length + 1;
      school.machines.push({
        id: `escola-machine-${roomNumber}`,
        name: `Sala ${roomNumber}`,
        level: 1,
        progress: 0,
        status: "idle",
      });
    }
    log(`Sala nova da escola pronta — a turma tem mais uma sala (agora ${schoolRoomsFor(world)}).`);
    return null;
  }
  if (project.kind === "faculdade") {
    growth.college.buildingDeliveredDay = world.day;
    growth.buildings.push({ id: project.lotId, kind: "faculdade", lotId: project.lotId, name: "Faculdade", deliveredDay: world.day });
    log("Faculdade entregue — as aulas começam quando houver professor por matéria.");
    return null;
  }
  const factory = createServiceFactory(project.lotId, spec.buildingName ?? spec.label, SERVICE_MACHINES[project.kind as keyof typeof SERVICE_MACHINES]);
  world.factories.push(factory);
  growth.buildings.push({ id: project.lotId, kind: project.kind, lotId: project.lotId, name: spec.buildingName ?? spec.label, deliveredDay: world.day });
  log(`${spec.buildingName ?? spec.label} entregue — o serviço começa quando houver quem trabalhe nele.`);
  return null;
}

export function advanceConstruction(world: WorldState, log: (message: string) => void): HouseRecord | null {
  const growth = world.growth ?? (world.growth = createGrowthState());
  const alive = world.residents.filter((resident) => resident.alive);
  const rooms = schoolRoomsFor(world);
  const students = schoolStudentsFor(world);
  const teachers = schoolTeachersFor(world);
  const beds = clinicBedsFor(world);
  const sick = sickCountFor(world);
  const hasService = (kind: ProjectKind) =>
    growth.buildings.some((building) => building.kind === kind)
    || growth.projects.some((project) => project.kind === kind && project.stageIndex < PROJECT_STAGES.length);

  // Necessidades de moradia: primeiro dia de cada uma (invariante dos 90 dias).
  const needs = currentHousingNeeds(world);
  const needKeys = new Set(needs.map((need) => need.key));
  for (const need of needs) {
    if (growth.housingNeedSince[need.key] === undefined) growth.housingNeedSince[need.key] = world.day;
  }
  for (const key of Object.keys(growth.housingNeedSince)) {
    if (!needKeys.has(key)) delete growth.housingNeedSince[key];
  }

  // Demandas (Fase D, §7.1): a necessidade vira registro no HUD — sem
  // demanda, ninguém sabe que falta casa, sala, leito ou professor.
  for (const need of needs) {
    registerGrowthDemand(growth, "moradia", need.key, need.label, need.detail, world.day,
      { moverIds: need.moverIds, familyHomeId: need.familyHomeId });
  }
  if (students > rooms * SCHOOL_ROOM_CAPACITY) {
    registerGrowthDemand(growth, "sala-escola", "sala-escola",
      "turma lotada — falta sala", `${students} alunos para ${rooms} sala(s)`, world.day);
  }
  if (students > teachers * SCHOOL_ROOM_CAPACITY) {
    registerGrowthDemand(growth, "professor", "professor",
      "turma esperando professor", `${students} alunos para ${teachers} professor(es)`, world.day);
  }
  if (!hasService("hospital") && (sick > beds || alive.length >= 40)) {
    registerGrowthDemand(growth, "hospital", "hospital",
      "posto lotado — falta hospital",
      sick > beds ? `${sick} doentes para ${beds} leito(s)` : `${alive.length} moradores e só ${beds} leito(s) no posto`,
      world.day);
  }
  if (!hasService("prefeitura") && alive.length >= 50) {
    registerGrowthDemand(growth, "prefeitura", "prefeitura",
      "cidade grande — falta prefeitura", `${alive.length} moradores`, world.day);
  }
  if (growth.college.buildingDeliveredDay === undefined && !hasService("faculdade")) {
    const teachersAvailable = world.residents.some((resident) => canTeachCollegeSubject({
      id: resident.id, alive: resident.alive, ageYears: resident.ageYears, skills: resident.skills,
      higherTrack: resident.higherTrack, higherDays: resident.higherDays,
    }));
    if (teachersAvailable && collegeApplicantsFor(world).length > 0) {
      registerGrowthDemand(growth, "faculdade", "faculdade",
        "jovens querendo faculdade", "há professor e aluno — falta o prédio", world.day);
    }
  }
  if (!hasService("templo") && alive.length >= 25) {
    const funders = alive.filter((resident) => resident.ageYears >= 18 && resident.money >= 100).length;
    if (funders >= 8) {
      registerGrowthDemand(growth, "templo", "templo",
        "comunidade pedindo templo", `${funders} adultos podem financiar`, world.day);
    }
  }
  if (!hasService("delegacia") && growth.occurrences.length >= 1) {
    registerGrowthDemand(growth, "delegacia", "delegacia",
      "ocorrência na cidade — falta delegacia", `${growth.occurrences.length} ocorrência(s) registrada(s)`, world.day);
  }
  if (!hasService("bombeiros") && growth.occurrences.length >= 2) {
    registerGrowthDemand(growth, "bombeiros", "bombeiros",
      "ocorrências na cidade — faltam bombeiros", `${growth.occurrences.length} ocorrências registradas`, world.day);
  }

  // Encomendas: demanda aguardando vira obra quando há patrocinador e lote
  // (moradia primeiro, depois os serviços — a ordem é a de registro).
  for (const demand of growth.demands.filter((item) => item.status === "aguardando")) {
    commissionProject(world, growth, demand, log);
  }

  // Obras por etapas (Fase D, §7.2): fundação → paredes → telhado →
  // acabamento. O material da etapa é comprado do estoque real no início
  // dela (mata/pedreira, preço-base, pago ao produtor); a diária do
  // pedreiro é paga todo dia. Sem material, pedreiro ou dinheiro, a obra
  // para no estágio — com andaime visível e o motivo no HUD.
  let deliveredHouse: HouseRecord | null = null;
  const busyBuilders = new Set<string>();
  for (const project of growth.projects) {
    if (project.stageIndex >= PROJECT_STAGES.length) continue;
    const spec = PROJECT_SPECS[project.kind];
    let builder = project.builderId
      ? world.residents.find((resident) => resident.id === project.builderId)
      : undefined;
    if (!builder?.alive || builder.ageYears < 18 || !builder.skills.includes("alvenaria") || busyBuilders.has(builder.id)) {
      const picked = pickProjectBuilder(
        world.residents
          .filter((resident) => !busyBuilders.has(resident.id))
          .map((resident) => ({
            id: resident.id, alive: resident.alive, ageYears: resident.ageYears,
            jobFactoryId: resident.jobFactoryId, wagePerHour: resident.wagePerHour,
            profession: resident.profession, skills: resident.skills,
          })),
      );
      if (!picked) { setProjectStalled(project, "falta pedreiro", log); continue; }
      project.builderId = picked;
      builder = world.residents.find((resident) => resident.id === picked)!;
    }
    busyBuilders.add(builder.id);

    const stageMaterial = spec.stageMaterials[project.stageIndex];
    const paidBeforeStage = spec.stageMaterials.slice(0, project.stageIndex)
      .reduce((sum, material) => ({ madeira: sum.madeira + material.madeira, pedra: sum.pedra + material.pedra }), { madeira: 0, pedra: 0 });
    const needMadeira = stageMaterial.madeira - (project.materialPaid.madeira - paidBeforeStage.madeira);
    const needPedra = stageMaterial.pedra - (project.materialPaid.pedra - paidBeforeStage.pedra);
    if (needMadeira > 0 || needPedra > 0) {
      const mata = world.factories.find((factory) => factory.id === "mata");
      const pedreira = world.factories.find((factory) => factory.id === "pedreira");
      if ((mata?.inventory.madeira ?? 0) < needMadeira) { setProjectStalled(project, "falta madeira", log); continue; }
      if ((pedreira?.inventory.pedra ?? 0) < needPedra) { setProjectStalled(project, "falta pedra", log); continue; }
      const materialCost = needMadeira * PROJECT_MATERIAL_PRICES.madeira + needPedra * PROJECT_MATERIAL_PRICES.pedra;
      if (!project.sponsorHomeId || !chargeFamily(world, project.sponsorHomeId, materialCost)) {
        setProjectStalled(project, "sem dinheiro do patrocinador", log);
        continue;
      }
      if (mata && needMadeira > 0) {
        mata.inventory.madeira -= needMadeira;
        mata.money += needMadeira * PROJECT_MATERIAL_PRICES.madeira;
      }
      if (pedreira && needPedra > 0) {
        pedreira.inventory.pedra -= needPedra;
        pedreira.money += needPedra * PROJECT_MATERIAL_PRICES.pedra;
      }
      project.materialPaid.madeira += needMadeira;
      project.materialPaid.pedra += needPedra;
    }
    if (!project.sponsorHomeId || !payProjectBuilder(world, project.sponsorHomeId, builder.id, PROJECT_LABOR_PER_DAY)) {
      setProjectStalled(project, "sem dinheiro do patrocinador", log);
      continue;
    }
    if (project.stalledReason !== undefined) {
      project.stalledReason = undefined;
      log(`Obra retomada: ${projectLabelFor(project)} — etapa ${project.stageIndex + 1} de ${PROJECT_STAGES.length}.`);
    }
    project.daysWorkedThisStage += 1;
    // O registro da casa acompanha o progresso da obra (o cliente desenha
    // o andaime por ele); a entrega põe 100 em deliverProject.
    if (project.kind === "casa" && project.houseId) {
      const house = world.houses.find((item) => item.id === project.houseId);
      if (house) house.constructionProgress = projectProgressFor(project);
    }
    if (project.daysWorkedThisStage < spec.stageDays[project.stageIndex]) continue;
    const finishedStage = PROJECT_STAGES[project.stageIndex];
    project.stageIndex += 1;
    project.daysWorkedThisStage = 0;
    if (project.stageIndex >= PROJECT_STAGES.length) {
      const delivered = deliverProject(world, growth, project, log);
      if (delivered && !deliveredHouse) deliveredHouse = delivered;
    } else {
      log(`${projectLabelFor(project)}: etapa ${PROJECT_STAGE_LABELS[finishedStage]} concluída.`);
    }
  }

  // Demandas aguardando cuja necessidade sumiu sozinha (a família se mudou
  // por outro caminho, a turma esvaziou) não ficam penduradas no HUD.
  for (const demand of growth.demands) {
    if (demand.status !== "aguardando") continue;
    if (demand.kind === "moradia" && !needKeys.has(demand.key)) demand.status = "atendida";
    else if (demand.kind === "sala-escola" && students <= rooms * SCHOOL_ROOM_CAPACITY) demand.status = "atendida";
    else if (demand.kind === "professor" && students <= teachers * SCHOOL_ROOM_CAPACITY) demand.status = "atendida";
    else if (demand.kind === "hospital" && sick <= beds && alive.length < 40) demand.status = "atendida";
    else if (demand.kind === "faculdade" && growth.college.buildingDeliveredDay !== undefined) demand.status = "atendida";
  }
  return deliveredHouse;
}

/**
 * Migração de um morador para a segunda cidade (v32, Fase 7): sai da
 * simulação principal como história (vivo no registro, morto para a cidade),
 * deixa o emprego, viúva o parceiro e passa a casa própria a um adulto
 * morador da mesma casa — sem herdeiro, a casa volta a ser alugada (o
 * financiamento, se houver, é encerrado com a saída). Não registra log aqui:
 * quem chama decide a mensagem (fundação, saída ou chegada).
 */
function migrateResidentToSecondCity(world: WorldState, resident: Resident, cityName: string) {
  resident.alive = false;
  resident.deathDay = world.day;
  resident.causeOfDeath = `migrou para ${cityName}`;
  resident.migratedTo = cityName;
  resident.jobFactoryId = "";
  resident.wagePerHour = 0;
  resident.state = "idle";
  resident.path = [];
  resident.destination = undefined;
  if (resident.partnerId) {
    const partner = world.residents.find((item) => item.id === resident.partnerId);
    if (partner) {
      partner.partnerId = undefined;
      partner.relationshipDay = undefined;
    }
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
  }
  for (const house of world.houses) {
    if (house.renovationBuilderId === resident.id) house.renovationBuilderId = null;
    if (house.ownerId !== resident.id) continue;
    const heir = world.residents.find(
      (item) => item.alive && item.id !== resident.id && item.homeId === house.id && item.ageYears >= 18,
    );
    if (heir && resident.homeId === house.id) {
      house.ownerId = heir.id;
    } else {
      house.ownerId = null;
      house.financedTotal = 0;
      house.installmentsLeft = 0;
      house.monthlyInstallment = 0;
      house.financingArrears = 0;
    }
  }
}

/**
 * Segunda cidade (v32, Fase 7, RF-26/RF-27): fundação por demanda na Ilha
 * da Gaivota, migração de saída rara por morador e chegada de barco quando
 * há vaga na cidade principal. A população da segunda cidade é um contador
 * vivo (fundadores + saídas − chegadas); o povoado em si cresce em fatia futura.
 */
export function advanceSecondCity(world: WorldState, log: (message: string) => void) {
  const alive = world.residents.filter((resident) => resident.alive);
  const builtHouses = world.houses.filter((house) => isHouseBuilt(house));
  const capacities = builtHouses.map((house) => ({ id: house.id, capacity: houseCapacityFor(house) }));

  if (!world.secondCity) {
    // Pressão de fundação (v0.65.0, Fase 7): a ocupação das moradias
    // construídas conta os dias de aperto — 1 por dia com ≥85% das vagas
    // ocupadas, zero quando a cidade respira (nova casa pronta, morte ou
    // saída). A fundação só dispara depois de 30 dias seguidos de aperto,
    // então um pico de um dia não funda nada e a construção ainda alivia
    // a pressão antes do gatilho quando consegue acompanhar a demanda.
    const totalCapacity = capacities.reduce((sum, house) => sum + house.capacity, 0);
    const occupancyRatio = housingOccupancyRatioFor(alive.length, totalCapacity);
    const pressureDays = occupancyRatio >= SECOND_CITY_OCCUPANCY_THRESHOLD
      ? (world.secondCityPressureDays ?? 0) + 1
      : 0;
    world.secondCityPressureDays = pressureDays;
    if (!secondCityDueToday({
      day: world.day,
      alivePopulation: alive.length,
      occupancyRatio,
      pressureDays,
      hasSecondCity: false,
    })) return;
    const founderIds = pickFounders(alive);
    if (founderIds.length < SECOND_CITY_FOUNDERS_MIN) return;
    const name = secondCityNameFor(world.seed);
    const specialization = specializationForIsland(world.terrain.secondaryIsland, world.terrain.lakeKm2);
    const founders = founderIds
      .map((id) => world.residents.find((resident) => resident.id === id))
      .filter((resident): resident is Resident => resident !== undefined);
    world.secondCity = {
      id: "segunda-cidade",
      name,
      specialization,
      foundedDay: world.day,
      population: founders.length,
      founders: founders.map((founder) => founder.name),
      houses: 1,
      migrantsIn: 0,
      migrantsOut: founders.length,
      births: 0,
      // Governo local (v0.46.0, Fase 7): o primeiro fundador é o prefeito
      // da fundação; o mandato de 4 anos gira entre os fundadores.
      mayorName: founders[0]?.name ?? "",
      mayorSinceDay: world.day,
      treasury: 0,
      taxCollectedTotal: 0,
      electionsHeld: 0,
      // Produção regional (v0.47.0, Fase 7): o povoado nasce sem estoque —
      // a primeira produção entra na partida do primeiro barco semanal.
      productionStock: {},
      salesRevenueTotal: 0,
      // Especialização dinâmica (v0.50.0, Fase 7): o ciclo de demanda
      // começa zerado e a especialização do terreno vale desde a fundação;
      // a revisão anual pode mudá-la conforme o que o povoado comprar.
      tradeDemand: {},
      specializationSinceDay: world.day,
      specializationChanges: 0,
      // Decisão do conselho (v0.52.0, Fase 7): o povoado nasce sem voto
      // registrado e sem gasto de transição — a primeira revisão anual com
      // demanda mínima é que coloca a vocação em votação.
      specializationTransitionCostTotal: 0,
      // Obras do povoado (v0.53.0, Fase 7): o povoado nasce sem obra em
      // andamento e sem obra pronta — a tesouraria junta o dinheiro do
      // imposto e a primeira obra (o poço) começa quando há caixa.
      worksBuilt: [],
      worksSpentTotal: 0,
      worksBuiltTotal: 0,
      // Serviços do povoado (v0.57.0, Fase 7): o povoado nasce sem serviço
      // — a primeira assinatura (o posto de saúde) começa no próximo dia
      // 1º, quando a tesouraria já tiver imposto arrecadado.
      services: [],
      servicesSpentTotal: 0,
    };
    for (const founder of founders) migrateResidentToSecondCity(world, founder, name);
    log(`Fundada a segunda cidade: ${name} (${SECOND_CITY_SPECIALIZATION_LABELS[specialization]}) na Ilha da Gaivota, com ${founders.map((founder) => founder.name).join(", ")} como fundadores — travessia de barco a ${world.terrain.secondaryIsland.gapKm} km de mar.`);
    return;
  }

  const city = world.secondCity;
  for (const resident of [...alive]) {
    if (!resident.alive || resident.ageYears < 18) continue;
    if (!migrationOutDueToday(resident.id, world.day)) continue;
    migrateResidentToSecondCity(world, resident, city.name);
    city.population += 1;
    city.migrantsOut += 1;
    log(`${resident.name} migrou de barco para ${city.name}.`);
  }

  // Serviços do povoado (v0.57.0, Fase 7): festa ou merenda ativas dão
  // uma segunda chance de migrante chegar — a rolagem de reforço
  // (`migrationInBoostDueToday`) vale no mesmo dia em que há vaga. Nos
  // dias de festa (v0.61.0), a rolagem própria da festa
  // (`migrationInFestivalBoostDueToday`) dá uma terceira chance.
  const arrivalBoost = settlementArrivalBoostFor(city.services);
  if (!migrationInDueToday(world.seed, world.day)
    && !(arrivalBoost && migrationInBoostDueToday(world.seed, world.day))
    && !migrationInFestivalBoostDueToday(world.seed, world.day, city.services)) return;
  const occupancy = new Map<string, number>();
  for (const resident of world.residents) {
    if (resident.alive) occupancy.set(resident.homeId, (occupancy.get(resident.homeId) ?? 0) + 1);
  }
  const target = builtHouses
    .filter((house) => (occupancy.get(house.id) ?? 0) < houseCapacityFor(house))
    .sort((a, b) => ((occupancy.get(a.id) ?? 0) - (occupancy.get(b.id) ?? 0)) || (a.id < b.id ? -1 : 1))[0];
  if (!target) return;
  const seq = nextResidentSeq(world);
  const id = `resident-${seq}`;
  const sex = sexForId(id);
  const namePool = sex === "F" ? FEMALE_NAMES : MALE_NAMES;
  const ageYears = migrantAgeFor(world.seed, world.day);
  const profession = migrantProfessionFor(world.seed, world.day, city.specialization);
  const house = houseLotById(target.id) ?? cityLayout.houses[0];
  const door = homeDoor(house);
  const migrant: Resident = {
    id,
    name: namePool[seq % namePool.length],
    color: NEWBORN_COLORS[seq % NEWBORN_COLORS.length],
    sex,
    alive: true,
    partnerId: undefined,
    relationshipDay: undefined,
    parentIds: [],
    // Fase E: migrante sem pais conhecidos — aparência derivada do id.
    appearance: appearanceForId(id),
    homeId: target.id,
    jobFactoryId: "",
    // Migrante chega dentro de casa (Fase B): posição no seu canto, não na porta.
    position: homeInteriorSlot(houseLotById(target.id)!, world.residents.filter((item) => item.homeId === target.id).length),
    path: [],
    location: "home",
    insideId: target.id,
    collisionRadius: collisionRadiusFor(id, ageYears),
    state: "idle",
    thought: "recém-chegado de barco",
    needs: { energy: 80, hunger: 75, fun: 60, social: 60 },
    personality: personalityForId(id),
    happiness: 75,
    money: migrantMoneyFor(world.seed, world.day),
    wagePerHour: 0,
    actionUntilTick: world.tick + 600,
    nextDecisionTick: world.tick + 600,
    lastWorkDay: 0,
    skippedWorkDays: 0,
    workedTicksToday: 0,
    birthDay: world.day - ageYears * 365 - ((seq * 37) % 365),
    ageYears,
    health: initialHealthForAge(ageYears),
    lifespanYears: lifespanForId(id),
    lastBirthDay: undefined,
    educationLevel: profession === "tecnico" ? "concluido" : profession === "operador" ? "medio" : "fundamental",
    educationDays: profession === "tecnico" ? 4380 : profession === "operador" ? 2920 : 1460,
    lastSchoolDay: 0,
    movedOutDay: world.day,
    higherTrack: profession === "tecnico" ? "tecnico" : "nenhum",
    higherDays: profession === "tecnico" ? 730 : 0,
    lastHigherDay: 0,
    profession,
    outfit: outfitForId(id, 0, { ageYears, hasJob: false }),
    performance: 50,
    lastReviewDay: world.day,
    workedDaysSinceReview: 0,
    skippedDaysSinceReview: 0,
    performanceWarnings: 0,
    shift: "manha",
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
    skills: [],
  };
  world.residents.push(migrant);
  // O migrante traz dinheiro de fora para a cidade (Fase C): entra no
  // livro-caixa externo, para a conservação do dinheiro não contar a
  // chegada dele como "dinheiro do nada".
  recordExternalIn(world, migrant.money);
  city.population = Math.max(0, city.population - 1);
  city.migrantsIn += 1;
  log(`Chegou de barco de ${city.name}: ${migrant.name}, ${ageYears} anos (${PROFESSION_LABELS[profession]}), morando na ${houseLabelFor(target.id)}.`);
}

/**
 * Crescimento do povoado (v0.45.0, Fase 7, RF-27): o povoado cresce sozinho
 * depois de fundado — nasce 1 morador na rolagem (~2% da população por ano;
 * sem moradia livre não nasce), constrói 1 casa por dia até abrigar a
 * população (4 moradores por casa, teto de 12 casas) e ganha mercado com 3
 * casas e escolinha com 6, com evento na linha do tempo. Sem segunda cidade
 * fundada, não faz nada. A população é um contador: os moradores do povoado
 * não são entidades da simulação principal (não envelhecem nem morrem aqui).
 */
export function advanceSecondCityGrowth(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  // Serviços do povoado (v0.57.0, Fase 7; v0.59.0 com a merenda): festa
  // dobra os nascimentos, saúde aumenta em 50% e merenda com escolinha
  // aberta aumenta mais 50% — multiplicativos, então os três juntos dão ×4,5.
  // Nos dias de festa (v0.61.0), o bônus da festa multiplica mais ×1,5
  // (até ×6,75 com os três serviços) — a festa atrai famílias e nascimentos.
  const birthMultiplier = settlementBirthMultiplierFor(city.services, city.schoolDay)
    * settlementFestivalBirthBonusFor(world.day, city.services);
  // Festa do povoado (v0.59.0): todo mês, dias 15–16 — o dia 15 abre a
  // festa com evento na linha do tempo; o dia 16 encerra sem novo evento.
  if (settlementFestivalDueToday(world.day, city.services)) {
    log(`Festa do povoado em ${city.name} — dois dias de festa (15 e 16) na praça do mercado, com a escolinha e o mercado abertos para a comemoração.`);
  }
  if (secondCityBirthDueToday(world.seed, world.day, city.population, birthMultiplier)) {
    city.population += 1;
    city.births += 1;
    log(`Nasceu mais um morador em ${city.name} — o povoado agora tem ${city.population} moradores.`);
  }
  const desired = housesForPopulation(city.population);
  if (city.houses < desired) {
    city.houses += 1;
    log(`O povoado de ${city.name} cresceu: mais uma casa construída (${city.houses} casas para ${city.population} moradores).`);
  }
  if (city.marketDay === undefined && hasSettlementMarket(city.houses)) {
    city.marketDay = world.day;
    log(`O povoado de ${city.name} ganhou um mercado — 3 casas e comércio próprio.`);
  }
  if (city.schoolDay === undefined && hasSettlementSchool(city.houses)) {
    city.schoolDay = world.day;
    log(`O povoado de ${city.name} ganhou uma escolinha — 6 casas e as crianças já têm onde estudar.`);
  }
}

/**
 * Governo local do povoado (v0.46.0, Fase 7, RF-27): no dia 1º de cada mês
 * o povoado cobra R$ 15 por morador de imposto e paga R$ 10 por casa de
 * manutenção — a tesouraria nunca fica negativa. No dia do fim do mandato
 * (4 anos) há eleição: o prefeito passa ao próximo fundador em rodízio,
 * com evento na linha do tempo. Sem segunda cidade fundada, não faz nada.
 */
export function advanceSecondCityGovernment(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  if (electionDueToday(city.foundedDay, city.electionsHeld, world.day)) {
    city.electionsHeld += 1;
    const nextMayor = mayorForTerm(city.founders, city.electionsHeld);
    const previousMayor = city.mayorName;
    city.mayorName = nextMayor;
    city.mayorSinceDay = world.day;
    log(`Eleição em ${city.name}: ${nextMayor || "ninguém"} assume a prefeitura no lugar de ${previousMayor || "ninguém"} — ${city.electionsHeld}ª eleição do povoado.`);
  }
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  const tax = monthlyTaxFor(city.population);
  const upkeep = monthlyUpkeepFor(city.houses);
  city.taxCollectedTotal += tax;
  city.treasury = Math.max(0, city.treasury + tax - upkeep);
  log(`O povoado de ${city.name} arrecadou R$ ${tax} de imposto e pagou R$ ${upkeep} de manutenção — tesouraria com R$ ${city.treasury}.`);
}

/**
 * Especialização por decisão do povoado (v0.52.0, Fase 7, RF-27): uma vez
 * por ano, contado do dia em que a especialização atual passou a valer, o
 * conselho do povoado vota a vocação conforme a demanda acumulada do
 * comércio. Sem demanda mínima no ciclo (um barco cheio), a revisão não
 * muda nada e não gera evento. Com demanda, o prefeito e os vereadores
 * votam e a decisão fica registrada no save (dia, vencedor, apuração, se
 * o prefeito desempatou e quanto custou): se o conselho mantém a vocação
 * atual, fica como está; se prefere outra mas a demanda não supera a atual
 * com folga, a vocação fica; se aprova a mudança mas a tesouraria não cobre
 * o custo de transição do tamanho atual do povoado
 * (`specializationTransitionCostFor`, v0.55.0: base R$ 200 + R$ 10/morador
 * + R$ 20/casa), a vocação fica até o povoado juntar o dinheiro.
 * Aprovada e paga, a mudança vira obra (v0.54.0): a transição começa no
 * dia da aprovação e leva a duração do tamanho atual do povoado
 * (`specializationTransitionDurationFor`, v0.56.0: base 24 dias + 1 dia a
 * cada 5 moradores + 1 dia por casa, teto 60) —
 * durante a obra a vocação antiga continua valendo (produção semanal,
 * prédio de produção e viés de profissão do migrante) e a nova só passa
 * a valer no dia da entrega, com evento e specializationSinceDay no dia
 * da entrega. Sem revisão nova enquanto houver transição em andamento.
 * Sem segunda cidade fundada, não faz nada.
 */
export function advanceSecondCitySpecialization(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  // Transição em andamento (v0.54.0): no dia da entrega a nova vocação
  // passa a valer (evento, dia da entrega e contador); antes disso a
  // revisão anual não acontece — o povoado está em obra.
  const transition = city.specializationTransition;
  if (transition) {
    if (!specializationTransitionCompleteToday(transition.startedDay, world.day, transition.durationDays)) return;
    city.specialization = transition.to;
    city.specializationSinceDay = world.day;
    city.specializationChanges += 1;
    city.specializationTransition = undefined;
    log(`O povoado de ${city.name} concluiu a transição de vocação: de ${SECOND_CITY_SPECIALIZATION_LABELS[transition.from]} para ${SECOND_CITY_SPECIALIZATION_LABELS[transition.to]} — o prédio de produção foi reformado e a nova vocação passa a valer hoje (${city.specializationChanges}ª mudança).`);
    return;
  }
  if (!specializationReviewDueToday(city.specializationSinceDay, world.day)) return;
  if (totalTradeDemandFor(city.tradeDemand ?? {}) < SPECIALIZATION_MIN_DEMAND) {
    city.tradeDemand = {};
    return;
  }
  const voters = settlementVotersFor(city.founders, city.mayorName, city.population);
  const decision = specializationDecisionFor(voters, city.mayorName, world.day, city.tradeDemand ?? {});
  const summary = specializationVoteSummaryFor(decision.votes);
  const previous = city.specialization;
  if (decision.winner === previous) {
    city.lastSpecializationVote = {
      day: world.day, winner: decision.winner, votes: decision.votes,
      mayorTiebreak: decision.mayorTiebreak, costPaid: 0,
    };
    city.tradeDemand = {};
    log(`O conselho de ${city.name} manteve a vocação ${SECOND_CITY_SPECIALIZATION_LABELS[previous]} — ${summary}${decision.mayorTiebreak ? ", com o prefeito desempatando" : ""}.`);
    return;
  }
  if (!shouldChangeSpecialization(city.tradeDemand ?? {}, previous)) {
    city.lastSpecializationVote = {
      day: world.day, winner: decision.winner, votes: decision.votes,
      mayorTiebreak: decision.mayorTiebreak, costPaid: 0,
    };
    city.tradeDemand = {};
    log(`O conselho de ${city.name} preferiu ${SECOND_CITY_SPECIALIZATION_LABELS[decision.winner]} (${summary}), mas a demanda do ano não superou a vocação ${SECOND_CITY_SPECIALIZATION_LABELS[previous]} com folga — a vocação fica.`);
    return;
  }
  const transitionCost = specializationTransitionCostFor(city.population, city.houses);
  if (!canAffordSpecializationTransition(city.treasury, city.population, city.houses)) {
    city.lastSpecializationVote = {
      day: world.day, winner: decision.winner, votes: decision.votes,
      mayorTiebreak: decision.mayorTiebreak, costPaid: 0,
    };
    city.tradeDemand = {};
    log(`O conselho de ${city.name} aprovou ${SECOND_CITY_SPECIALIZATION_LABELS[decision.winner]} (${summary}), mas a tesouraria (R$ ${city.treasury}) não cobre o custo de transição de R$ ${transitionCost} — a vocação fica até o povoado juntar o dinheiro.`);
    return;
  }
  const next = decision.winner;
  const durationDays = specializationTransitionDurationFor(city.population, city.houses);
  city.treasury -= transitionCost;
  city.specializationTransitionCostTotal += transitionCost;
  city.specializationTransition = {
    from: previous,
    to: next,
    startedDay: world.day,
    durationDays,
  };
  city.lastSpecializationVote = {
    day: world.day, winner: decision.winner, votes: decision.votes,
    mayorTiebreak: decision.mayorTiebreak, costPaid: transitionCost,
  };
  city.tradeDemand = {};
  log(`O povoado de ${city.name} começou a transição de vocação: de ${SECOND_CITY_SPECIALIZATION_LABELS[previous]} para ${SECOND_CITY_SPECIALIZATION_LABELS[next]} — o conselho aprovou (${summary}${decision.mayorTiebreak ? ", com o prefeito desempatando" : ""}), a obra custou R$ ${transitionCost} da tesouraria e a nova vocação passa a valer no dia ${world.day + durationDays} (${durationDays} dias de reforma do prédio de produção; a vocação ${SECOND_CITY_SPECIALIZATION_LABELS[previous]} continua valendo até lá).`);
}

/**
 * Obras do povoado (v0.53.0, Fase 7, RF-27): uma obra por vez, paga pela
 * tesouraria na largada, com o catálogo em ordem fixa (poço, praça, ponte,
 * mercado coberto, farol, estrada). Sem obra em andamento, começa a
 * próxima do catálogo quando o povoado cumpre o requisito de tamanho e a
 * tesouraria cobre o custo — sem caixa, espera em silêncio (sem evento e
 * sem dívida, para não poluir a linha do tempo mês a mês). Com obra em
 * andamento, entrega no dia startedDay + duração, com evento, e a obra
 * passa para a lista de prontas (o cliente desenha no pátio do povoado).
 * Sem segunda cidade fundada, não faz nada.
 */
export function advanceSecondCityWorks(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  const current = city.currentWork;
  if (current) {
    const definition = settlementWorkFor(current.id);
    if (!definition) {
      city.currentWork = undefined;
      return;
    }
    if (!settlementWorkCompleteToday(current.startedDay, world.day, definition.durationDays)) return;
    const built = Array.isArray(city.worksBuilt) ? [...city.worksBuilt] : [];
    if (!built.includes(definition.id)) built.push(definition.id);
    city.worksBuilt = built;
    city.worksBuiltTotal = (typeof city.worksBuiltTotal === "number" && city.worksBuiltTotal >= 0
      ? Math.floor(city.worksBuiltTotal) : 0) + 1;
    city.currentWork = undefined;
    log(`O povoado de ${city.name} concluiu ${definition.article} ${definition.label} — obra paga pela tesouraria do povoado (${city.worksBuiltTotal}ª obra pronta).`);
    return;
  }
  const next = nextSettlementWorkFor({
    houses: city.houses,
    marketDay: city.marketDay,
    worksBuilt: city.worksBuilt,
    currentWorkId: undefined,
  });
  if (!next) return;
  if (!canAffordSettlementWork(city.treasury, next)) return;
  city.treasury -= next.cost;
  city.worksSpentTotal = (typeof city.worksSpentTotal === "number" && city.worksSpentTotal >= 0
    ? Math.floor(city.worksSpentTotal) : 0) + next.cost;
  city.currentWork = { id: next.id, startedDay: world.day };
  log(`O povoado de ${city.name} começou a construir ${next.article} ${next.label} — R$ ${next.cost} da tesouraria, pronto em ${next.durationDays} dias.`);
}

/**
 * Serviços do povoado (v0.57.0, Fase 7, RF-27): no dia 1º de cada mês a
 * tesouraria paga os serviços do povoado na ordem de prioridade do
 * catálogo (saúde, festa, merenda, estrada, iluminação). O custo de cada
 * serviço é o do tamanho atual do povoado (v0.58.0): base + R$ por morador
 * ou por casa — o povoado que cresce paga mais pelos mesmos serviços.
 * Serviço ativo que a tesouraria cobre continua; ativo sem caixa é cancelado
 * inativo com caixa é contratado com evento. A merenda exige a escolinha
 * aberta — sem escolinha, não é contratada nem mantida. Sem caixa para um
 * serviço, o povoado só não o tem — sem evento e sem dívida, para não
 * poluir a linha do tempo mês a mês. Os efeitos entram em vigor no mesmo
 * dia: nascimentos (festa/saúde), chegada de migrantes (festa/merenda),
 * atraso do barco (estrada) e lampiões do povoado (iluminação, no cliente).
 * Sem segunda cidade fundada, não faz nada.
 */
export function advanceSecondCityServices(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  if (dateFromAbsoluteDay(world.day).dayOfMonth !== 1) return;
  const wasActive = new Set(Array.isArray(city.services) ? city.services : []);
  const next: SettlementServiceId[] = [];
  let spent = 0;
  // Calibragem da Fase C (limitação da Fase A): os serviços rodam antes
  // das obras no dia 1º e custam mais que o imposto líquido do mês — sem
  // reserva, drenavam a tesouraria antes dos R$ 150 do poço e nenhuma obra
  // começava. A próxima obra do catálogo tem o custo reservado: os serviços
  // só usam o que passa da reserva; com obra em andamento, não há reserva.
  const nextWork = city.currentWork ? undefined : nextSettlementWorkFor({
    houses: city.houses,
    marketDay: city.marketDay,
    worksBuilt: city.worksBuilt,
    currentWorkId: undefined,
  });
  const workReserve = nextWork ? nextWork.cost : 0;
  for (const service of SETTLEMENT_SERVICES) {
    const active = wasActive.has(service.id);
    if (service.requiresSchool && city.schoolDay === undefined) {
      if (active) {
        log(`O povoado de ${city.name} suspendeu ${service.article} ${service.label} — o povoado ainda não tem escolinha.`);
      }
      continue;
    }
    // Custo do tamanho atual do povoado (v0.58.0): base + por morador/casa.
    const cost = settlementServiceMonthlyCostFor(service.id, city.population, city.houses);
    if (city.treasury - workReserve - spent >= cost) {
      next.push(service.id);
      spent += cost;
      if (!active) {
        log(`O povoado de ${city.name} contratou ${service.article} ${service.label} — R$ ${cost}/mês da tesouraria (${service.effect}).`);
      }
    } else if (active) {
      log(`O povoado de ${city.name} cancelou ${service.article} ${service.label} — a tesouraria (R$ ${city.treasury - workReserve - spent}) não cobre os R$ ${cost} do mês.`);
    }
  }
  city.treasury -= spent;
  city.services = next;
  city.servicesSpentTotal = (typeof city.servicesSpentTotal === "number" && city.servicesSpentTotal >= 0
    ? Math.floor(city.servicesSpentTotal) : 0) + spent;
  if (spent > 0) {
    log(`O povoado de ${city.name} pagou R$ ${spent} em serviços do mês — tesouraria com R$ ${city.treasury}.`);
  }
}

export function advanceTrade(world: WorldState, log: (message: string) => void) {
  const city = world.secondCity;
  if (!city) return;
  if (!world.trade) {
    world.trade = {
      lastDepartureDay: 0,
      lastArrivalDay: undefined,
      inTransit: undefined,
      shipmentsCompleted: 0,
      unitsExported: 0,
      unitsImported: 0,
      exportRevenueTotal: 0,
      importCostTotal: 0,
      tariffTotal: 0,
      lostUnitsTotal: 0,
    };
  }
  const trade = world.trade;

  // Chegada: entrega a importação às fábricas compradoras e credita a
  // receita líquida da exportação às fornecedoras (proporcional ao valor
  // entregue, com o resto do arredondamento na primeira fábrica).
  const shipment = trade.inTransit;
  if (shipment && world.day >= shipment.arrivalDay) {
    const deliveredExportValue = new Map<string, number>();
    // Especialização dinâmica (v0.50.0, Fase 7): a demanda do povoado é o
    // que chegou de fato — unidades entregues após a perda da tempestade.
    const deliveredExports: Array<{ item: ItemId; units: number }> = [];
    for (const lot of shipment.exports) {
      const delivered = lot.units - lostUnitsForLot(lot.units, shipment.storm);
      deliveredExportValue.set(lot.factoryId, (deliveredExportValue.get(lot.factoryId) ?? 0) + delivered * lot.unitPrice);
      if (delivered > 0) deliveredExports.push({ item: lot.item, units: delivered });
    }
    city.tradeDemand = accumulateTradeDemand(city.tradeDemand ?? {}, deliveredExports);
    const totalDeliveredValue = [...deliveredExportValue.values()].reduce((sum, value) => sum + value, 0);
    let credited = 0;
    const factoryIds = [...deliveredExportValue.keys()];
    factoryIds.forEach((factoryId, index) => {
      const factory = world.factories.find((item) => item.id === factoryId);
      if (!factory) return;
      const share = totalDeliveredValue > 0
        ? (deliveredExportValue.get(factoryId) ?? 0) / totalDeliveredValue
        : 0;
      const amount = index === factoryIds.length - 1
        ? shipment.exportRevenue - credited
        : Math.round(shipment.exportRevenue * share);
      factory.money += amount;
      factory.revenueTotal += amount;
      // A receita do barco é dinheiro de fora entrando na cidade (Fase C):
      // entra no livro-caixa externo, para a conservação do dinheiro.
      recordExternalIn(world, amount);
      credited += amount;
    });
    let deliveredImportUnitsTotal = 0;
    let deliveredImportValue = 0;
    for (const lot of shipment.imports) {
      const factory = world.factories.find((item) => item.id === lot.factoryId);
      if (!factory) continue;
      const delivered = lot.units - lostUnitsForLot(lot.units, shipment.storm);
      factory.inventory[lot.item] += delivered;
      deliveredImportUnitsTotal += delivered;
      deliveredImportValue += delivered * lot.unitPrice;
    }
    // Produção regional (v0.47.0, Fase 7): o povoado recebe o valor dos
    // insumos que vendeu — sem a tarifa, que fica com a cidade principal —
    // e a tesouraria do povoado cresce com as vendas do comércio.
    if (deliveredImportValue > 0) {
      city.treasury += deliveredImportValue;
      city.salesRevenueTotal += deliveredImportValue;
    }
    trade.inTransit = undefined;
    // v0.49.0: a chegada fica registrada para o barco visual — ele volta
    // vazio ao píer principal no dia seguinte (shared/boat.ts).
    trade.lastArrivalDay = shipment.arrivalDay;
    trade.shipmentsCompleted += 1;
    trade.unitsExported += shipment.exports.reduce((sum, lot) => sum + lot.units, 0);
    trade.unitsImported += deliveredImportUnitsTotal;
    trade.exportRevenueTotal += shipment.exportRevenue;
    trade.importCostTotal += shipment.importCost;
    trade.tariffTotal += shipment.tariffTotal;
    trade.lostUnitsTotal += shipment.lostUnits;
    log(`O barco voltou de ${city.name} com ${deliveredImportUnitsTotal} insumos e R$ ${shipment.exportRevenue} de vendas${deliveredImportValue > 0 ? ` — R$ ${deliveredImportValue} para a tesouraria de ${city.name}` : ""}${shipment.storm ? ` — tempestade no mar, ${shipment.lostUnits} unidades perdidas` : ""}${shipment.delayed ? " (chegou com 1 dia de atraso pela chuva)" : ""}.`);
  }
  if (trade.inTransit) return;

  // Partida semanal: monta a carga com o excedente das fábricas e a
  // importação que elas conseguem pagar; sem carga nos dois sentidos, o
  // barco não parte (não há viagem vazia). A produção regional (v0.47.0)
  // entra no estoque do povoado antes de montar a carga — o barco só
  // importa o que o povoado produziu — e o estoque embarcado sai do
  // povoado na partida (o que se perde na tempestade já saiu do estoque).
  if (!tradeDepartureDueToday(world.day, city.foundedDay)) return;
  const weather = weatherForDay(world.day, world.seed);
  // Serviços do povoado (v0.57.0, Fase 7): com a manutenção da estrada
  // ativa, o barco não atrasa com chuva na partida — chega em 1 dia.
  const roadMaintained = hasSettlementService(city.services, "estrada");
  const delayed = weather.kind === "rain" && !roadMaintained;
  const storm = isStormWeather(weather);
  city.productionStock = replenishSettlementStock(city.productionStock ?? {}, city.specialization, city.population);
  const exportPick = pickExportLots(world.factories, city.specialization);
  const importPick = pickImportLots(
    world.factories.map((factory) => ({
      id: factory.id,
      money: factory.money,
      inventory: factory.inventory,
      recipeInputs: Object.keys(recipes[factory.id]?.inputs ?? {}) as ItemId[],
    })),
    city.specialization,
    city.productionStock,
  );
  if (exportPick.totalUnits === 0 && importPick.totalUnits === 0) return;
  for (const lot of importPick.lots) {
    city.productionStock[lot.item] = Math.max(0, (city.productionStock[lot.item] ?? 0) - lot.units);
  }
  for (const lot of exportPick.lots) {
    const factory = world.factories.find((item) => item.id === lot.factoryId);
    if (!factory) continue;
    factory.inventory[lot.item] -= lot.units;
  }
  for (const lot of importPick.lots) {
    const factory = world.factories.find((item) => item.id === lot.factoryId);
    if (!factory) continue;
    const cost = lot.units * Math.round(lot.unitPrice * (1 + TRADE_TARIFF_RATE));
    factory.money -= cost;
    factory.expensesTotal += cost;
  }
  const arrivalDay = world.day + tripDaysFor(weather, roadMaintained);
  trade.inTransit = {
    id: `viagem-${world.day}`,
    departedDay: world.day,
    arrivalDay,
    delayed,
    storm,
    exports: exportPick.lots,
    imports: importPick.lots,
    exportRevenue: exportRevenueFor(exportPick.lots, storm),
    importCost: importPick.totalCost,
    tariffTotal: shipmentTariffFor(exportPick.lots, importPick.lots, storm),
    lostUnits: shipmentLostUnitsFor(exportPick.lots, importPick.lots, storm),
  };
  trade.lastDepartureDay = world.day;
  const exportLabel = exportPick.lots.map((lot) => `${lot.units} ${lot.item}`).join(", ") || "nada";
  const importLabel = importPick.lots.map((lot) => `${lot.units} ${lot.item}`).join(", ") || "nada";
  log(`O barco partiu para ${city.name} com ${exportLabel} e volta com ${importLabel} — chegada no dia ${arrivalDay}${delayed ? " (atraso pela chuva)" : ""}${storm ? " (tempestade no mar!)" : ""}.`);
}

export function advanceLife(world: WorldState, log: (message: string) => void) {
  // Roupas (v0.12.0, RF-29): desgaste de 1 dia por virada; ao gastar, a pessoa
  // repõe o conjunto — adulto paga do próprio dinheiro (sem dinheiro, segue
  // com a roupa gasta até poder comprar); menor ganha da família, sem custo
  // próprio (a reposição não cria dinheiro: é provisão familiar desta fase).
  for (const resident of world.residents) {
    if (!resident.alive) continue;
    resident.outfit.wearDays += 1;
    if (!outfitNeedsReplacement(resident.outfit)) continue;
    const next = outfitForId(resident.id, resident.outfit.generation + 1, {
      ageYears: resident.ageYears,
      hasJob: resident.jobFactoryId !== "",
    });
    if (resident.ageYears < 18) {
      resident.outfit = next;
      log(`${resident.name} ganhou um conjunto novo da família.`);
    } else if (resident.money >= outfitCost(next)) {
      resident.money -= outfitCost(next);
      resident.outfit = next;
      log(`${resident.name} comprou roupa nova (R$ ${outfitCost(next)}).`);
    }
    // Sem dinheiro para repor: mantém o conjunto gasto e tenta de novo no
    // próximo dia (o HUD conta quem está com roupa gasta).
  }

  for (const resident of world.residents) {
    if (!resident.alive) continue;
    if (shouldDieByAge(resident.ageYears, resident.lifespanYears)) {
      killResident(world, resident, "morte natural", log);
    } else if (resident.health <= 0) {
      killResident(world, resident, "saúde crítica", log);
    }
  }

  // Separação (v0.11.0): rolagem determinística rara por casal; os dois lados
  // são limpos e voltam a ser solteiros (podem namorar de novo em outro dia).
  for (const resident of world.residents) {
    if (!resident.alive || !resident.partnerId || resident.id > resident.partnerId) continue;
    const partner = world.residents.find((item) => item.id === resident.partnerId);
    if (!partner || !partner.alive) continue;
    if (!separationDueToday(resident.id, partner.id, world.day)) continue;
    log(`${resident.name} e ${partner.name} se separaram.`);
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
    partner.partnerId = undefined;
    partner.relationshipDay = undefined;
  }

  // Casais: adultos vivos sem parceiro na mesma casa formam um casal F+M.
  const byHouse = new Map<string, Resident[]>();
  for (const resident of world.residents) {
    if (!resident.alive || resident.ageYears < 18 || resident.partnerId) continue;
    const group = byHouse.get(resident.homeId) ?? [];
    group.push(resident);
    byHouse.set(resident.homeId, group);
  }
  for (const group of byHouse.values()) {
    const female = group.find((resident) => resident.sex === "F");
    const male = group.find((resident) => resident.sex === "M");
    if (female && male) {
      female.partnerId = male.id;
      male.partnerId = female.id;
      female.relationshipDay = world.day;
      male.relationshipDay = world.day;
      log(`${female.name} e ${male.name} formaram um casal.`);
    }
  }

  // Namoro entre casas (v0.11.0): solteiro adulto restante pode começar um
  // relacionamento com solteiro(a) de outra casa no dia determinístico do par.
  // Quem mora na casa mais cheia se muda para a casa do outro, se houver vaga
  // (limite MAX_HOUSEHOLD_SIZE); sem vaga, o casal fica morando separado e os
  // nascimentos esperam uma mesma casa (regra já existente).
  for (const resident of [...world.residents]) {
    if (!resident.alive || resident.ageYears < 18 || resident.partnerId) continue;
    const singles = world.residents.filter(
      (item) => item.alive && item.ageYears >= 18 && !item.partnerId,
    );
    const candidate = pickDatingPartner(resident, singles, world.day);
    if (!candidate) continue;
    const partner = world.residents.find((item) => item.id === candidate.id);
    if (!partner) continue;
    resident.partnerId = partner.id;
    partner.partnerId = resident.id;
    resident.relationshipDay = world.day;
    partner.relationshipDay = world.day;
    log(`${resident.name} e ${partner.name} começaram a namorar.`);
    if (resident.homeId !== partner.homeId) {
      const occupancy = new Map<string, number>();
      for (const item of world.residents) {
        if (item.alive) occupancy.set(item.homeId, (occupancy.get(item.homeId) ?? 0) + 1);
      }
      const residentOccupancy = occupancy.get(resident.homeId) ?? 0;
      const partnerOccupancy = occupancy.get(partner.homeId) ?? 0;
      // Fica quem está na casa menos cheia; o outro se muda, se houver vaga.
      const [stayer, mover] = partnerOccupancy <= residentOccupancy
        ? [partner, resident]
        : [resident, partner];
      const stayerOccupancy = occupancy.get(stayer.homeId) ?? 0;
      if (stayerOccupancy < capacityForHome(world, stayer.homeId)) {
        const targetHouse = houseLotById(stayer.homeId) ?? cityLayout.houses[0];
        const door = homeDoor(targetHouse);
        mover.homeId = stayer.homeId;
        mover.position = { x: door.x, z: door.z };
        mover.path = [];
        mover.destination = undefined;
        if (mover.location === "home") {
          mover.location = "city";
          mover.state = "idle";
        }
        log(`${mover.name} se mudou para a casa de ${stayer.name}.`);
      }
    }
  }

  // Casas novas (v0.24.0): se todas as casas construídas encheram, a cidade
  // constrói o próximo lote antes da mudança abaixo — quem precisava sair
  // já pode usar a casa nova no mesmo dia.
  advanceConstruction(world, log);

  // Segunda cidade (v0.43.0, Fase 7): fundação por demanda na Ilha da
  // Gaivota e migração de barco nos dois sentidos.
  // DESLIGADA no modelo final (PLANO-FINAL §2.2/§13 — volta depois da
  // 1.4.0): `SECOND_CITY_ENABLED = false` em shared/secondCity.ts. O
  // código segue inteiro e testado; só o motor diário não o aciona.
  if (SECOND_CITY_ENABLED) {
    advanceSecondCity(world, log);
  }

  // Crescimento do povoado (v0.45.0, Fase 7): nascimentos, mais uma casa
  // por dia até abrigar a população, mercado com 3 casas e escolinha com 6.
  if (SECOND_CITY_ENABLED) {
    advanceSecondCityGrowth(world, log);
  }

  // Governo local do povoado (v0.46.0, Fase 7): imposto e manutenção no
  // dia 1º do mês, eleição a cada 4 anos com rodízio entre os fundadores.
  if (SECOND_CITY_ENABLED) {
    advanceSecondCityGovernment(world, log);
  }

  // Serviços do povoado (v0.57.0, Fase 7): assinaturas mensais pagas pela
  // tesouraria no dia 1º — depois do imposto do mês (para o imposto de hoje
  // já contar) e antes das obras (para o compromisso mensal ter prioridade
  // sobre começar obra nova).
  if (SECOND_CITY_ENABLED) {
    advanceSecondCityServices(world, log);
  }

  // Comércio entre cidades (v0.44.0, Fase 7): barco semanal com o excedente
  // das fábricas e a matéria-prima que a segunda cidade vende.
  if (SECOND_CITY_ENABLED) {
    advanceTrade(world, log);
  }

  // Especialização dinâmica do povoado (v0.50.0, Fase 7): revisão anual
  // da vocação conforme a demanda acumulada do comércio — depois do
  // comércio do dia, para a chegada de hoje já contar no ciclo.
  if (SECOND_CITY_ENABLED) {
    advanceSecondCitySpecialization(world, log);
  }

  // Obras do povoado (v0.53.0, Fase 7): a tesouraria financia uma obra
  // por vez — depois da revisão anual, para a transição de vocação de
  // hoje (R$ 200) ter prioridade sobre a obra do dia.
  if (SECOND_CITY_ENABLED) {
    advanceSecondCityWorks(world, log);
  }

  // Sair da casa dos pais (v0.8.0): adulto que ainda mora com um dos pais e
  // cumpre a regra (casal jovem sai junto; solteiro 22+ com emprego) muda para
  // a casa menos ocupada com vaga (só casas construídas). Sem vaga — nem
  // lote para construir (advanceConstruction acima já tentou) —, fica.
  const byIdAll = new Map(world.residents.map((resident) => [resident.id, resident]));
  for (const resident of [...world.residents]) {
    if (!resident.alive || resident.movedOutDay !== undefined || resident.parentIds.length === 0) continue;
    const livesWithParent = resident.parentIds.some((parentId) => {
      const parent = byIdAll.get(parentId);
      return parent?.alive && parent.homeId === resident.homeId;
    });
    if (!livesWithParent) continue;
    const partner = resident.partnerId ? byIdAll.get(resident.partnerId) : undefined;
    const hasPartnerHere = Boolean(partner?.alive && partner.homeId === resident.homeId);
    if (!shouldMoveOut({
      ageYears: resident.ageYears,
      livesWithParent,
      hasPartnerHere,
      hasJob: resident.jobFactoryId !== "",
    })) continue;

    const movers = hasPartnerHere && partner ? [resident, partner] : [resident];
    const occupancy = new Map<string, number>();
    for (const item of world.residents) {
      if (item.alive) occupancy.set(item.homeId, (occupancy.get(item.homeId) ?? 0) + 1);
    }
    const targetHomeId = pickMoveOutHouse(
      world.houses.filter((house) => isHouseBuilt(house)),
      occupancy,
      resident.homeId,
      movers.length,
      new Map(world.houses.map((house) => [house.id, houseCapacityFor(house)])),
    );
    if (!targetHomeId) continue;
    const targetHouse = houseLotById(targetHomeId) ?? cityLayout.houses[0];
    const door = homeDoor(targetHouse);
    for (const mover of movers) {
      mover.homeId = targetHomeId;
      mover.movedOutDay = world.day;
      mover.position = { x: door.x, z: door.z };
      mover.path = [];
      mover.destination = undefined;
      if (mover.location === "home") {
        mover.location = "city";
        mover.state = "idle";
      }
    }
    log(movers.length > 1
      ? `${movers[0].name} e ${movers[1].name} saíram da casa dos pais e foram morar juntos na casa ${targetHomeId.replace("casa-", "")}.`
      : `${resident.name} saiu da casa dos pais e foi morar na ${targetHomeId.startsWith("vila-") ? "casinha " : targetHomeId.startsWith("cond-") ? "unidade " : targetHomeId.startsWith("predio-") ? "" : "casa "}${houseLabelFor(targetHomeId)}.`);
  }

  // Mercado de trabalho (v0.10.0): postos, desqualificados e contratações do dia.
  advanceJobMarket(world, log);

  // Desempenho (v0.19.0): revisões trimestrais de quem está empregado.
  advancePerformanceReviews(world, log);

  // Reputação da fábrica (v0.63.0, RF-33): marca mensal pelo desempenho da equipe.
  advanceFactoryReputation(world, log);

  // Conservação das casas (v0.21.0): decadência diária e reforma paga.
  advanceHousing(world, log);

  // Aluguel mensal (v0.22.0): cobrança no dia 1º, divisão entre adultos.
  advanceRent(world, log);

  // Taxa de condomínio (v0.30.0): cobrança no dia 1º, divisão entre adultos.
  advanceCondoFees(world, log);

  // Compra de moradia (v0.23.0): morador mais rico compra a própria casa.
  advancePurchases(world, log);

  // Financiamento (v0.37.0): parcelas mensais das casas financiadas, no dia 1º.
  advanceFinancing(world, log);

  // Venda de casa própria (v0.38.0): dono realiza o valor e segue de aluguel.
  advanceSales(world, log);

  // Nascimentos: um por casal elegível por dia, com rolagem determinística.
  for (const mother of [...world.residents]) {
    if (!mother.alive || mother.sex !== "F" || !mother.partnerId) continue;
    const partner = world.residents.find((item) => item.id === mother.partnerId);
    if (!partner || !partner.alive || partner.sex !== "M" || partner.homeId !== mother.homeId) continue;
    if (mother.ageYears < BIRTH_MIN_AGE || mother.ageYears > BIRTH_MAX_AGE) continue;
    if (partner.ageYears > PARTNER_MAX_BIRTH_AGE) continue;
    if (mother.lastBirthDay !== undefined && world.day - mother.lastBirthDay < BIRTH_COOLDOWN_DAYS) continue;
    const household = world.residents.filter((item) => item.alive && item.homeId === mother.homeId);
    if (household.length >= capacityForHome(world, mother.homeId)) continue;
    const children = world.residents.filter((item) => item.parentIds.includes(mother.id));
    if (children.length >= MAX_CHILDREN_PER_BIRTH_PARENT) continue;
    if (!birthDueToday(mother.id, world.day)) continue;

    const seq = nextResidentSeq(world);
    const id = `resident-${seq}`;
    const sex = sexForId(id);
    const namePool = sex === "F" ? FEMALE_NAMES : MALE_NAMES;
    const house = houseLotById(mother.homeId) ?? cityLayout.houses[0];
    const door = homeDoor(house);
    const baby: Resident = {
      id,
      name: namePool[seq % namePool.length],
      color: NEWBORN_COLORS[seq % NEWBORN_COLORS.length],
      sex,
      alive: true,
      partnerId: undefined,
      relationshipDay: undefined,
      parentIds: [mother.id, partner.id],
      // Fase E: o bebê herda pele/cabelo/porte dos pais, com variação.
      appearance: inheritedAppearanceForId(id, 0, [
        mother.appearance ?? appearanceForId(mother.id),
        partner.appearance ?? appearanceForId(partner.id),
      ]),
      homeId: mother.homeId,
      jobFactoryId: "",
      // Bebê nasce dentro de casa (Fase B): no seu canto, não na porta.
      position: homeInteriorSlot(houseLotById(mother.homeId)!, world.residents.filter((item) => item.homeId === mother.homeId).length),
      path: [],
      location: "home",
      insideId: mother.homeId,
      collisionRadius: collisionRadiusFor(id, 0),
      state: "sleeping",
      thought: "bebê recém-nascido",
      needs: { energy: 80, hunger: 75, fun: 60, social: 60 },
      personality: personalityForId(id),
      happiness: 80,
      money: 0,
      wagePerHour: 0,
      actionUntilTick: world.tick + 1200,
      nextDecisionTick: world.tick + 1200,
      lastWorkDay: 0,
      skippedWorkDays: 0,
      workedTicksToday: 0,
      birthDay: world.day,
      ageYears: 0,
      health: 88,
      lifespanYears: lifespanForId(id),
      lastBirthDay: undefined,
      educationLevel: "nenhum",
      educationDays: 0,
      lastSchoolDay: 0,
      movedOutDay: undefined,
      higherTrack: "nenhum",
      higherDays: 0,
      lastHigherDay: 0,
      profession: "ajudante",
      // Bebê nasce com o primeiro conjunto (v11), escolhido pela geração 0.
      outfit: outfitForId(id, 0, { ageYears: 0, hasJob: false }),
      // Desempenho neutro até a primeira revisão de emprego (v13).
      performance: 50,
      lastReviewDay: world.day,
      workedDaysSinceReview: 0,
      skippedDaysSinceReview: 0,
      performanceWarnings: 0,
      // Turno e ficha de prova zerados ao nascer (v14); o turno real vem na contratação.
      shift: "manha",
      applicationDay: 0,
      examAttempts: 0,
      examCooldownUntilDay: 0,
      lastExamScore: 0,
      lastExamFactoryId: "",
      // Bebê nunca foi pedreiro (v26).
      builderRenovations: 0,
      // Bebê nunca vendeu casa própria (v29).
      housesSold: 0,
      saleTotal: 0,
      lastSaleDay: 0,
      // Bebê nunca recebeu aluguel de segunda moradia (v31).
      rentalIncomeTotal: 0,
      skills: [],
    };
    world.residents.push(baby);
    mother.lastBirthDay = world.day;
    log(`Nasceu ${baby.name}, filho(a) de ${mother.name} e ${partner.name}.`);
  }
}

// Motor diário (v0.62.0, balanceamento): a virada de dia que `tickWorld`
// roda ao fechar 24h — aniversários, matrícula, profissão e `advanceLife`.
// Exportado para a varredura de balanceamento rodar dias sem os ticks
// (a simulação por ticks gera renda/produção; o driver diário estressa
// só o motor diário). `world.day` já deve estar incrementado, como em
// `tickWorld`.
export function advanceDay(world: WorldState, log: (message: string) => void) {
  const previous = { year: world.year, month: world.month };
  const date = dateFromAbsoluteDay(world.day);
  world.year = date.year;
  world.month = date.month;
  if (!world.growth) world.growth = createGrowthState();
  // Faculdade (Fase D, §7.5): os professores por matéria são recalculados
  // todo dia — quem morre, aposenta ou conclui a faculdade muda o quadro,
  // e matéria sem professor fecha na hora (sem inventar professor).
  refreshCollegeTeachers(world);

  for (const resident of world.residents) {
    if (!resident.alive) continue;
    // Presença do dia que acabou de fechar alimenta a próxima revisão (v13).
    if (resident.workedTicksToday > 0) resident.workedDaysSinceReview += 1;
    resident.workedTicksToday = 0;
    resident.ageYears = ageFromBirthDay(resident.birthDay, world.day);
    const previousLevel = resident.educationLevel;
    resident.educationLevel = educationLevelFor(resident.ageYears, resident.educationDays);
    if (isBirthday(resident.birthDay, world.day)) {
      log(`${resident.name} fez ${resident.ageYears} anos (${stageForAge(resident.ageYears)}).`);
      if (resident.ageYears === 65) log(`${resident.name} se aposentou.`);
      if (resident.educationLevel === "concluido" && previousLevel !== "concluido") {
        log(`${resident.name} concluiu os estudos.`);
        // História da cidade (Fase F, §9.4): a primeira turma formada é
        // o primeiro morador a concluir os estudos depois da fundação.
        if (recordMilestone(world.milestones, world.day, "primeira-turma",
          `Primeira turma formada — ${resident.name} concluiu os estudos`)) {
          log(`Marco da cidade: a primeira turma se formou (${resident.name}).`);
        }
      } else if (resident.educationLevel === "medio" && previousLevel === "fundamental") {
        log(`${resident.name} entrou para o ensino médio.`);
      }
    }
    // Faculdade (Fase D, §7.5): matrícula quando há prédio e matéria
    // aberta (a com menos alunos); frequência conta 1 dia por dia, como a
    // escola; aos 1460 dias, forma-se na matéria aberta — se a matéria
    // fechou (sem professor), espera sem se formar e o HUD mostra o motivo.
    const growth = world.growth;
    if (resident.higherTrack === "nenhum" && canEnrollHigherEd(resident)) {
      const open = openCollegeSubjects(growth.college.teachers);
      if (growth.college.buildingDeliveredDay !== undefined && open.length > 0) {
        const counts = new Map<SubjectId, number>();
        for (const other of world.residents) {
          if (other.alive && other.higherTrack === "faculdade" && other.higherSubject) {
            counts.set(other.higherSubject, (counts.get(other.higherSubject) ?? 0) + 1);
          }
        }
        const subject = [...open].sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
        resident.higherTrack = "faculdade";
        resident.higherSubject = subject;
        resident.higherDays = 0;
        resident.lastHigherDay = world.day;
        log(`${resident.name} se matriculou na faculdade (${COLLEGE_SUBJECT_LABELS[subject]}).`);
      }
    }
    if (resident.higherTrack === "faculdade" && resident.higherSubject) {
      const subject = resident.higherSubject;
      const graduated = growth.college.graduates[resident.id] !== undefined;
      if (!graduated && resident.lastHigherDay !== world.day) {
        resident.higherDays += 1;
        resident.lastHigherDay = world.day;
      }
      if (!graduated && resident.higherDays >= FACULDADE_COMPLETION_DAYS) {
        if (openCollegeSubjects(growth.college.teachers).includes(subject)) {
          growth.college.graduates[resident.id] = subject;
          delete growth.college.graduationWaits[resident.id];
          log(`${resident.name} se formou na faculdade (${COLLEGE_SUBJECT_LABELS[subject]}).`);
        } else if (!growth.college.graduationWaits[resident.id]) {
          growth.college.graduationWaits[resident.id] = { subject, sinceDay: world.day };
          log(`${resident.name} concluiu a faculdade mas ${collegeWaitingLabel(subject)} para se formar.`);
        }
      }
    }
    // A profissão acompanha a escolaridade (ex.: concluiu o médio → operador),
    // com o salário ajustado uma vez pela mudança de multiplicador.
    const nextProfession = professionFor(resident);
    if (nextProfession !== resident.profession) {
      resident.wagePerHour = wageAfterProfessionChange(
        resident.wagePerHour, resident.profession, nextProfession,
      );
      resident.profession = nextProfession;
    }
  }
  advanceLife(world, log);

  // História da cidade (Fase F, §9.4): marcos de população ao cruzar cada
  // limiar — contados depois de advanceLife, quando nascimentos, mortes e
  // migrações do dia já entraram.
  const aliveNow = world.residents.filter((resident) => resident.alive).length;
  for (const threshold of populationMilestonesCrossed(aliveNow)) {
    if (recordMilestone(world.milestones, world.day, "populacao",
      `Cidade chegou a ${threshold} moradores`, String(threshold))) {
      log(`Marco da cidade: ${threshold} moradores vivendo na cidade.`);
    }
  }

  if (date.year !== previous.year) {
    log(`Começou o ano ${date.year}.`);
  } else if (date.month !== previous.month) {
    log(`Começou ${MONTH_NAMES[date.month - 1]} — ${seasonForMonth(date.month)}.`);
  }
}

export function tickWorld(world: WorldState) {
  if (world.paused) return;
  const log = (message: string) => {
    world.events.unshift({ tick: world.tick, day: world.day, time: formatTime(world.minuteOfDay), message });
    world.events = world.events.slice(0, 30);
  };

  world.tick += 1;
  world.minuteOfDay += 0.25;
  if (world.minuteOfDay >= 24 * 60) {
    world.minuteOfDay -= 24 * 60;
    world.day += 1;
    log(`Começou o dia ${world.day}.`);
    advanceDay(world, log);
  }

  tickResidents(world, log);
  tickFactories(world, log);
  tickMarket(world, log);
  // Economia visível (Fase C): preço do dia, importações, recuperação de
  // escassez e base da conservação do dinheiro.
  tickEconomy(world, log);
}
