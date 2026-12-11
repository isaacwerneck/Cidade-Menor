import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ItemId, Resident, WorldState } from "../../../shared/types";
import { createResidents, tickResidents } from "../agents/residents";
import { createFactories, recipes, requiredProfessionFor, tickFactories } from "../factories/factories";
import { tickMarket } from "../economy/market";
import { generateProceduralWorld } from "../../../shared/procedural";
import { dateFromAbsoluteDay, MONTH_NAMES, seasonForMonth } from "../../../shared/calendar";
import {
  ageFromBirthDay, applicationDueToday, birthDueToday, BIRTH_COOLDOWN_DAYS, BIRTH_MAX_AGE, BIRTH_MIN_AGE,
  canEnrollHigherEd, canWork, educationLevelFor, EXAM_COOLDOWN_DAYS, examPassedAt, examScoreFor, examThresholdFor,
  higherTrackForId, hiringWageFor, initialHealthForAge, isBirthday, isHigherEdCompleted, isShiftId,
  lifespanForId, MAX_CHILDREN_PER_BIRTH_PARENT, MAX_HOUSEHOLD_SIZE, meetsProfessionRequirement, outfitCost, outfitForId,
  outfitNeedsReplacement, PARTNER_MAX_BIRTH_AGE, PEDREIRO_FORMALIZATION_RENOVATIONS, personalityForId, pickDatingPartner, pickHire, pickMoveOutHouse,
  PERFORMANCE_REVIEW_DAYS, performanceBandFor, performanceReviewFor, performanceScoreFor,
  presumedHigherEd, presumedOutfitWearDays, presumedPerformanceForId, presumedSchoolDays, professionFor, PROFESSION_LABELS,
  professionTier, separationDueToday, sexForId, SHIFT_LABELS, shiftForId, shouldDieByAge, shouldMoveOut, stageForAge,
  wageAfterProfessionChange, wageForShift,
} from "../../../shared/life";
import { cityLayout, condominiumForUnitId, condominiumUnits, homeDoor, houseLotById, villageForUnitId, villageUnits } from "../../../shared/layout";
import {
  canBuyAfterSale, canBuySecondHome, canBuyThirdHome, canFinanceSecondHome, canFinanceThirdHome, canStartFinancing, clampHouseCondition, CONDO_FEE_PER_MONTH, condoFeeFor, CONSTRUCTION_COOLDOWN_DAYS, constructionCostFor, constructionDurationForFloors,
  constructionProgressFor, countOwnedHouses, createHouseRecord, createUnderConstructionHouseRecord, FINANCING_MAX_MISSED_INSTALLMENTS, financingTermsFor,
  hasFinancingArrears, houseCapacityFor, houseFloorsFor, houseKindFor, houseValueFor, isHouseBuilt, isHouseFinanced, isHouseUnderRenovation,
  HOUSE_CONDITION_FLOOR, houseDecayPerDayForId,
  initialHouseConditionForId, missedInstallmentsFor, monthlyRentFor, pickRenovationBuilder, RENOVATION_THRESHOLD, rentShareFor, renovationConditionFor,
  renovationDurationFor, RENOVATION_LABOR_PER_DAY, renovationMaterialCostFor, renovationMaterialFor, saleDebtFor, saleDueToday, saleFeeFor,
  saleNetFor, SALE_MIN_OWNERSHIP_DAYS, secondHomePurchaseDueToday, thirdHomePurchaseDueToday,
  type HouseRecord,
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
  SECOND_CITY_FOUNDERS_MIN, SECOND_CITY_OCCUPANCY_THRESHOLD, SECOND_CITY_PRESSURE_DAYS, SPECIALIZATION_MIN_DEMAND,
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
import {
  examThresholdWithReputation, normalizeReputation, reputationAfter, reputationDeltaFor, reputationLabelFor,
} from "../../../shared/reputation";

const currentDir = dirname(fileURLToPath(import.meta.url));
const savePath = resolve(currentDir, "../../../data/world.json");

const clampHealth = (value: unknown, ageYears: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : initialHealthForAge(ageYears);

/** Rótulo curto de moradia para eventos/HUD (v0.28.0): "prédio 1", "vila 1a", "condomínio 1a" ou o número da casa. */
export function houseLabelFor(id: string): string {
  if (id.startsWith("predio-")) return `prédio ${id.slice("predio-".length)}`;
  if (id.startsWith("vila-")) return `vila ${id.slice("vila-".length)}`;
  if (id.startsWith("cond-")) return `condomínio ${id.slice("cond-".length)}`;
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
  const terrain = terrainSummaryForSeed(seed);
  return {
    version: 44,
    mode: "observer",
    seed,
    layoutVersion: 2,
    procedural: generateProceduralWorld(seed),
    terrain,
    tick: 0,
    day: 1,
    year: 1,
    month: 1,
    minuteOfDay: 7 * 60,
    paused: false,
    speed: 1,
    residents: createResidents(),
    factories: createFactories(),
    // v15 (Fase 3): conservação das casas — registro por casa do layout.
    houses: cityLayout.houses.map((house) => createHouseRecord(house.id, 1)),
    // v32 (Fase 7): segunda cidade ainda não fundada neste mundo novo.
    secondCity: undefined,
    // v44 (Fase 7): pressão de fundação zerada — nenhum dia de aperto ainda.
    secondCityPressureDays: 0,
    // v33 (Fase 7): comércio ainda não começou — o primeiro barco parte
    // uma semana depois da fundação da segunda cidade.
    trade: undefined,
    events: [{ tick: 0, day: 1, time: "07:00", message: `Mundo criado com seed ${seed} — ilha de ${terrain.islandWidthKm}×${terrain.islandDepthKm} km, núcleo em planície. Modo observador.` }],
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
export function migrateWorld(raw: unknown): WorldState | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<WorldState> & { residents?: Resident[] };
  if (!Array.isArray(parsed.residents) || !Array.isArray(parsed.factories)) return null;
  if (!parsed.procedural || typeof parsed.seed !== "number") return null;

  const day = typeof parsed.day === "number" && parsed.day >= 1 ? Math.floor(parsed.day) : 1;
  const date = dateFromAbsoluteDay(day);
  const world: WorldState = {
    ...(parsed as WorldState),
    version: 44,
    // v32 (Fase 7): segunda cidade guardada é preservada quando válida;
    // save antigo ou registro inválido começa sem segunda cidade (a
    // fundação acontece pela demanda, nunca por desbloqueio).
    secondCity: normalizeSecondCity(parsed.secondCity),
    // v44 (Fase 7): contador de pressão de fundação — save antigo começa
    // zerado (nenhum dia de aperto acumulado); valor inválido ou negativo
    // é descartado sem rejeitar o resto do mundo.
    secondCityPressureDays: typeof parsed.secondCityPressureDays === "number"
      && Number.isFinite(parsed.secondCityPressureDays) && parsed.secondCityPressureDays >= 0
      ? Math.floor(parsed.secondCityPressureDays) : 0,
    // v33 (Fase 7): comércio guardado é preservado quando válido; save
    // antigo ou registro inválido recomeça sem barco em trânsito (a carga
    // já retirada do estoque não volta — o registro inválido é descartado
    // e o próximo barco parte na data semanal seguinte). v37: a última
    // chegada guardada é preservada quando válida; valor inválido é
    // descartado sem rejeitar o resto do comércio (o barco só volta a
    // atracar no píer principal — a volta visual perde 1 dia).
    trade: normalizeTradeState(parsed.trade),
    // v12 (Fase 0.5): resumo do terreno derivado da seed; save antigo ganha o
    // resumo da sua própria seed sem trocar mapa, posições ou ninguém. A grade
    // completa nunca vai no save — é regenerada de forma determinística.
    terrain: isValidTerrainSummary(parsed.terrain, parsed.seed)
      ? parsed.terrain
      : terrainSummaryForSeed(parsed.seed),
    mode: "observer",
    day,
    year: date.year,
    month: date.month,
    tick: typeof parsed.tick === "number" ? parsed.tick : 0,
    minuteOfDay: typeof parsed.minuteOfDay === "number" ? parsed.minuteOfDay : 7 * 60,
    paused: false,
    speed: ([1, 2, 4, 6].includes(parsed.speed ?? 1) ? parsed.speed : 1) as WorldState["speed"],
    events: Array.isArray(parsed.events) ? parsed.events : [],
    startedAt: parsed.startedAt ?? new Date().toISOString(),
    residents: parsed.residents,
    factories: parsed.factories,
  };

  world.residents = world.residents.map((resident, index) => {
    const fallbackAge = typeof resident.ageYears === "number" ? resident.ageYears : 25;
    const birthDay = typeof resident.birthDay === "number" && Number.isFinite(resident.birthDay)
      ? resident.birthDay
      : day - fallbackAge * 365 - ((index * 53) % 365);
    const ageYears = ageFromBirthDay(birthDay, day);
    const educationDaysValue = typeof resident.educationDays === "number" && resident.educationDays >= 0
      ? resident.educationDays
      : presumedSchoolDays(ageYears);
    const educationLevelValue = (["nenhum", "fundamental", "medio", "concluido"].includes(resident.educationLevel ?? "")
      ? resident.educationLevel
      : educationLevelFor(ageYears, educationDaysValue)) as Resident["educationLevel"];
    // v8: faculdade/técnico presumidos em saves antigos (sem apagar ninguém);
    // saves já na v8 mantêm a trajetória guardada.
    const hasHigherTrack = resident.higherTrack === "nenhum"
      || resident.higherTrack === "tecnico" || resident.higherTrack === "faculdade";
    const presumedHigher = hasHigherTrack
      ? {
        track: resident.higherTrack,
        days: typeof resident.higherDays === "number" && resident.higherDays >= 0 ? resident.higherDays : 0,
      }
      : presumedHigherEd(resident.id, ageYears, educationLevelValue);
    const builderRenovationsValue = typeof resident.builderRenovations === "number" && Number.isFinite(resident.builderRenovations) && resident.builderRenovations >= 0
      ? Math.floor(resident.builderRenovations)
      : 0;
    const professionValue = (["ajudante", "operador", "tecnico", "especialista", "pedreiro"].includes(resident.profession ?? "")
      ? resident.profession
      : professionFor({
        educationLevel: educationLevelValue,
        higherTrack: presumedHigher.track,
        higherDays: presumedHigher.days,
        builderRenovations: builderRenovationsValue,
      })) as Resident["profession"];
    // v30 (Fase 3): pedreiro formal — quem já concluiu 3+ reformas sem
    // diploma de técnico/faculdade formaliza o ofício na migração; o diploma
    // mantém precedência e "pedreiro" guardado é preservado como está.
    const formalizedProfession = (professionValue === "ajudante" || professionValue === "operador")
      && builderRenovationsValue >= PEDREIRO_FORMALIZATION_RENOVATIONS
      && !isHigherEdCompleted(presumedHigher.track, presumedHigher.days)
      ? "pedreiro" as Resident["profession"]
      : professionValue;
    const storedWage = typeof resident.wagePerHour === "number" && resident.wagePerHour >= 0
      ? resident.wagePerHour
      : 0;
    // O salário antigo era a base (operador); ao presumir a profissão, escala uma única vez.
    const wageValue = hasHigherTrack
      ? storedWage
      : wageAfterProfessionChange(storedWage, "operador", formalizedProfession);
    return {
      ...resident,
      birthDay,
      ageYears,
      health: clampHealth(resident.health, ageYears),
      lifespanYears: typeof resident.lifespanYears === "number" && resident.lifespanYears > 0
        ? resident.lifespanYears
        : lifespanForId(resident.id),
      wagePerHour: wageValue,
      workedTicksToday: typeof resident.workedTicksToday === "number" ? resident.workedTicksToday : 0,
      // v5: ciclo de vida completo (preenchido sem apagar ninguém).
      sex: resident.sex === "F" || resident.sex === "M" ? resident.sex : sexForId(resident.id),
      alive: typeof resident.alive === "boolean" ? resident.alive : resident.deathDay === undefined,
      partnerId: typeof resident.partnerId === "string" ? resident.partnerId : undefined,
      // v10: dia em que o casal atual se formou; saves antigos ganham o dia da migração.
      relationshipDay: typeof resident.relationshipDay === "number" && resident.relationshipDay >= 1
        ? resident.relationshipDay
        : typeof resident.partnerId === "string" ? day : undefined,
      parentIds: Array.isArray(resident.parentIds) ? resident.parentIds.filter((item) => typeof item === "string") : [],
      deathDay: typeof resident.deathDay === "number" ? resident.deathDay : undefined,
      causeOfDeath: typeof resident.causeOfDeath === "string" ? resident.causeOfDeath : undefined,
      // v32: destino da migração guardado; save antigo segue sem migração.
      migratedTo: typeof resident.migratedTo === "string" && resident.migratedTo ? resident.migratedTo : undefined,
      lastBirthDay: typeof resident.lastBirthDay === "number" ? resident.lastBirthDay : undefined,
      // v6: escolaridade presumida pela idade em saves antigos (ninguém é apagado).
      educationDays: educationDaysValue,
      lastSchoolDay: typeof resident.lastSchoolDay === "number" ? resident.lastSchoolDay : 0,
      educationLevel: educationLevelValue,
      // v7: saída da casa dos pais — saves antigos começam como "ainda não saiu".
      movedOutDay: typeof resident.movedOutDay === "number" && resident.movedOutDay >= 1
        ? resident.movedOutDay
        : undefined,
      // v8: trilha de faculdade/técnico e profissão (presumidos em saves antigos).
      higherTrack: presumedHigher.track,
      higherDays: presumedHigher.days,
      lastHigherDay: typeof resident.lastHigherDay === "number" ? resident.lastHigherDay : 0,
      profession: formalizedProfession,
      // v11: conjunto de roupas determinístico (geração 0) em saves antigos,
      // com desgaste presumido; saves já na v11 mantêm o conjunto guardado.
      outfit: resident.outfit && typeof resident.outfit === "object"
        && typeof resident.outfit.top === "number" && typeof resident.outfit.bottom === "number"
        && typeof resident.outfit.shoes === "number"
        && ["basico", "trabalho", "social", "esportivo", "escolar", "festa"].includes(resident.outfit.style ?? "")
        && ["simples", "boa", "fina"].includes(resident.outfit.quality ?? "")
        ? {
          top: resident.outfit.top,
          bottom: resident.outfit.bottom,
          shoes: resident.outfit.shoes,
          style: resident.outfit.style,
          quality: resident.outfit.quality,
          wearDays: typeof resident.outfit.wearDays === "number" && resident.outfit.wearDays >= 0
            ? resident.outfit.wearDays
            : 0,
          generation: typeof resident.outfit.generation === "number" && resident.outfit.generation >= 0
            ? resident.outfit.generation
            : 0,
        }
        : {
          ...outfitForId(resident.id, 0, {
            ageYears,
            hasJob: typeof resident.jobFactoryId === "string" && resident.jobFactoryId !== "",
          }),
          wearDays: presumedOutfitWearDays(resident.id),
        },
      // v13: desempenho presumido pela diligência/saúde em saves antigos (sem
      // apagar ninguém); saves já na v13 mantêm nota, contadores e advertências.
      performance: typeof resident.performance === "number" && Number.isFinite(resident.performance)
        ? Math.max(0, Math.min(100, Math.round(resident.performance)))
        : presumedPerformanceForId(
          resident.id,
          typeof resident.personality?.diligence === "number" ? resident.personality.diligence : 0.6,
          clampHealth(resident.health, ageYears),
        ),
      lastReviewDay: typeof resident.lastReviewDay === "number" && resident.lastReviewDay >= 1
        ? Math.floor(resident.lastReviewDay)
        : day,
      workedDaysSinceReview: typeof resident.workedDaysSinceReview === "number" && resident.workedDaysSinceReview >= 0
        ? Math.floor(resident.workedDaysSinceReview)
        : 0,
      skippedDaysSinceReview: typeof resident.skippedDaysSinceReview === "number" && resident.skippedDaysSinceReview >= 0
        ? Math.floor(resident.skippedDaysSinceReview)
        : 0,
      performanceWarnings: typeof resident.performanceWarnings === "number" && resident.performanceWarnings >= 0
        ? Math.floor(resident.performanceWarnings)
        : 0,
      // v14: turno determinístico por pessoa+fábrica atual (ou "manhã" sem
      // emprego) e ficha de candidatura/prova zerada em saves antigos — quem
      // já trabalha mantém o posto sem refazer prova; quem está sem vaga
      // passa a se candidatar sozinho a partir da migração.
      shift: isShiftId(resident.shift)
        ? resident.shift
        : shiftForId(resident.id, typeof resident.jobFactoryId === "string" && resident.jobFactoryId !== "" ? resident.jobFactoryId : "manha"),
      applicationDay: typeof resident.applicationDay === "number" && resident.applicationDay >= 0
        ? Math.floor(resident.applicationDay)
        : 0,
      examAttempts: typeof resident.examAttempts === "number" && resident.examAttempts >= 0
        ? Math.floor(resident.examAttempts)
        : 0,
      examCooldownUntilDay: typeof resident.examCooldownUntilDay === "number" && resident.examCooldownUntilDay >= 0
        ? Math.floor(resident.examCooldownUntilDay)
        : 0,
      lastExamScore: typeof resident.lastExamScore === "number" && Number.isFinite(resident.lastExamScore)
        ? Math.max(0, Math.min(100, Math.round(resident.lastExamScore)))
        : 0,
      lastExamFactoryId: typeof resident.lastExamFactoryId === "string" ? resident.lastExamFactoryId : "",
      // v26: pedreiro da reforma — save antigo começa sem reforma feita como
      // pedreiro; save já na v26 mantém o contador que guardou.
      builderRenovations: builderRenovationsValue,
      // v29: venda de casa própria — save antigo começa sem venda registrada;
      // save já na v29 mantém casas vendidas, total realizado e última venda.
      housesSold: typeof resident.housesSold === "number" && Number.isFinite(resident.housesSold) && resident.housesSold >= 0
        ? Math.floor(resident.housesSold)
        : 0,
      saleTotal: typeof resident.saleTotal === "number" && Number.isFinite(resident.saleTotal) && resident.saleTotal >= 0
        ? Math.floor(resident.saleTotal)
        : 0,
      lastSaleDay: typeof resident.lastSaleDay === "number" && Number.isFinite(resident.lastSaleDay) && resident.lastSaleDay >= 0
        ? Math.floor(resident.lastSaleDay)
        : 0,
      // v31: renda de aluguel de segunda moradia — save antigo começa zerado;
      // save já na v31 mantém o total que guardou.
      rentalIncomeTotal: typeof resident.rentalIncomeTotal === "number" && Number.isFinite(resident.rentalIncomeTotal) && resident.rentalIncomeTotal >= 0
        ? Math.floor(resident.rentalIncomeTotal)
        : 0,
    };
  });

  // v9: exigência mínima de profissão por fábrica (preenchida sem apagar ninguém;
  // o mercado diário ajusta os postos desqualificados na primeira virada de dia).
  // v43 (Fase 4, RF-33): reputação da marca — save antigo começa em 50
  // (regular/boa na borda); save já na v43 mantém a reputação guardada.
  world.factories = world.factories.map((factory) => ({
    ...factory,
    requiredProfession: (["ajudante", "operador", "tecnico", "especialista"].includes(factory.requiredProfession ?? "")
      ? factory.requiredProfession
      : requiredProfessionFor(factory.id)) as typeof factory.requiredProfession,
    reputation: normalizeReputation(factory.reputation),
  }));

  // v15 (Fase 3): conservação das casas. Save antigo ganha o registro das 6
  // casas do layout com condição inicial determinística; save já na v15
  // mantém condição, última reforma e contador que guardou.
  // v16 (Fase 3): aluguel mensal — save antigo começa sem atraso e com a
  // última cobrança no dia da migração (primeira cobrança no próximo dia 1º).
  const savedHouses = new Map<string, HouseRecord>();
  if (Array.isArray(parsed.houses)) {
    for (const entry of parsed.houses as Array<Partial<HouseRecord>>) {
      if (!entry || typeof entry.id !== "string") continue;
      savedHouses.set(entry.id, {
        id: entry.id,
        // v21 (Fase 3): tipo de moradia — save antigo deriva do id
        // (vila- → vila, predio- → prédio, resto casa); save na v21 mantém.
        kind: houseKindFor(entry.kind, entry.id),
        condition: typeof entry.condition === "number" && Number.isFinite(entry.condition)
          ? clampHouseCondition(entry.condition)
          : initialHouseConditionForId(entry.id),
        lastRenovationDay: typeof entry.lastRenovationDay === "number" && entry.lastRenovationDay >= 1
          ? Math.floor(entry.lastRenovationDay)
          : day,
        renovations: typeof entry.renovations === "number" && entry.renovations >= 0
          ? Math.floor(entry.renovations)
          : 0,
        rentArrears: typeof entry.rentArrears === "number" && Number.isFinite(entry.rentArrears) && entry.rentArrears >= 0
          ? Math.floor(entry.rentArrears)
          : 0,
        lastRentDay: typeof entry.lastRentDay === "number" && entry.lastRentDay >= 1
          ? Math.floor(entry.lastRentDay)
          : day,
        rentPaidTotal: typeof entry.rentPaidTotal === "number" && Number.isFinite(entry.rentPaidTotal) && entry.rentPaidTotal >= 0
          ? Math.floor(entry.rentPaidTotal)
          : 0,
        // v17 (Fase 3): compra de moradia — save antigo segue alugado (ownerId
        // null); save já na v17 mantém dono, dia e preço que guardou.
        ownerId: typeof entry.ownerId === "string" && entry.ownerId ? entry.ownerId : null,
        boughtDay: typeof entry.boughtDay === "number" && entry.boughtDay >= 0
          ? Math.floor(entry.boughtDay)
          : 0,
        purchaseTotal: typeof entry.purchaseTotal === "number" && Number.isFinite(entry.purchaseTotal) && entry.purchaseTotal >= 0
          ? Math.floor(entry.purchaseTotal)
          : 0,
        // v18 (Fase 3): casas novas — casa original segue com builtDay 0;
        // casa construída num lote futuro mantém dia e custo que guardou.
        builtDay: typeof entry.builtDay === "number" && Number.isFinite(entry.builtDay) && entry.builtDay >= 0
          ? Math.floor(entry.builtDay)
          : 0,
        constructionCost: typeof entry.constructionCost === "number" && Number.isFinite(entry.constructionCost) && entry.constructionCost >= 0
          ? Math.floor(entry.constructionCost)
          : 0,
        // v19 (Fase 3): obra por etapas — save antigo segue pronto (progresso
        // 100, sem início de obra); obra em andamento guarda início e %.
        constructionStartedDay: typeof entry.constructionStartedDay === "number" && Number.isFinite(entry.constructionStartedDay) && entry.constructionStartedDay >= 0
          ? Math.floor(entry.constructionStartedDay)
          : 0,
        constructionProgress: typeof entry.constructionProgress === "number" && Number.isFinite(entry.constructionProgress)
          ? Math.max(0, Math.min(100, Math.floor(entry.constructionProgress)))
          : 100,
        // v20 (Fase 3): prédios com andares — save antigo é casa (1 andar);
        // prédio guardado mantém os andares do layout/save.
        floors: houseFloorsFor(
          entry.floors ?? cityLayout.apartmentBuildings.find((building) => building.id === entry.id)?.floors ?? 1,
        ),
        // v22 (Fase 3): taxa de condomínio — save antigo começa sem atraso e
        // com a última cobrança no dia da migração (primeira cobrança no
        // próximo dia 1º); unidade guardada mantém atraso e total que guardou.
        condoArrears: typeof entry.condoArrears === "number" && Number.isFinite(entry.condoArrears) && entry.condoArrears >= 0
          ? Math.floor(entry.condoArrears)
          : 0,
        lastCondoFeeDay: typeof entry.lastCondoFeeDay === "number" && entry.lastCondoFeeDay >= 1
          ? Math.floor(entry.lastCondoFeeDay)
          : day,
        condoFeePaidTotal: typeof entry.condoFeePaidTotal === "number" && Number.isFinite(entry.condoFeePaidTotal) && entry.condoFeePaidTotal >= 0
          ? Math.floor(entry.condoFeePaidTotal)
          : 0,
        // v25 (Fase 3): reforma com material e mão de obra — save antigo segue
        // sem reforma em andamento (progresso 100); reforma guardada mantém
        // início, progresso, condição inicial, duração, material e mão de obra.
        renovationStartedDay: typeof entry.renovationStartedDay === "number" && Number.isFinite(entry.renovationStartedDay) && entry.renovationStartedDay >= 0
          ? Math.floor(entry.renovationStartedDay)
          : 0,
        renovationProgress: typeof entry.renovationProgress === "number" && Number.isFinite(entry.renovationProgress)
          ? Math.max(0, Math.min(100, Math.floor(entry.renovationProgress)))
          : 100,
        renovationStartCondition: typeof entry.renovationStartCondition === "number" && Number.isFinite(entry.renovationStartCondition)
          ? clampHouseCondition(entry.renovationStartCondition)
          : 100,
        renovationDurationDays: typeof entry.renovationDurationDays === "number" && Number.isFinite(entry.renovationDurationDays) && entry.renovationDurationDays > 0
          ? Math.floor(entry.renovationDurationDays)
          : 0,
        renovationMaterialMetal: typeof entry.renovationMaterialMetal === "number" && Number.isFinite(entry.renovationMaterialMetal) && entry.renovationMaterialMetal >= 0
          ? Math.floor(entry.renovationMaterialMetal)
          : 0,
        renovationMaterialComponents: typeof entry.renovationMaterialComponents === "number" && Number.isFinite(entry.renovationMaterialComponents) && entry.renovationMaterialComponents >= 0
          ? Math.floor(entry.renovationMaterialComponents)
          : 0,
        renovationLaborPaidTotal: typeof entry.renovationLaborPaidTotal === "number" && Number.isFinite(entry.renovationLaborPaidTotal) && entry.renovationLaborPaidTotal >= 0
          ? Math.floor(entry.renovationLaborPaidTotal)
          : 0,
        renovationMaterialCost: typeof entry.renovationMaterialCost === "number" && Number.isFinite(entry.renovationMaterialCost) && entry.renovationMaterialCost >= 0
          ? Math.floor(entry.renovationMaterialCost)
          : 0,
        // v26 (Fase 3): pedreiro da reforma — save antigo segue sem pedreiro
        // (mão de obra abstrata); reforma guardada mantém o pedreiro que
        // guardou, desde que ainda exista como id (a validação diária em
        // advanceHousing reescolhe se ele morreu ou mudou de casa).
        renovationBuilderId: typeof entry.renovationBuilderId === "string" && entry.renovationBuilderId
          ? entry.renovationBuilderId
          : null,
        // v28 (Fase 3): financiamento da compra — save antigo segue à vista
        // (sem financiamento); casa financiada guardada mantém total,
        // parcelas, valor da parcela, dia e atraso que guardou.
        financedTotal: typeof entry.financedTotal === "number" && Number.isFinite(entry.financedTotal) && entry.financedTotal >= 0
          ? Math.floor(entry.financedTotal)
          : 0,
        installmentsLeft: typeof entry.installmentsLeft === "number" && Number.isFinite(entry.installmentsLeft) && entry.installmentsLeft >= 0
          ? Math.floor(entry.installmentsLeft)
          : 0,
        monthlyInstallment: typeof entry.monthlyInstallment === "number" && Number.isFinite(entry.monthlyInstallment) && entry.monthlyInstallment >= 0
          ? Math.floor(entry.monthlyInstallment)
          : 0,
        financedDay: typeof entry.financedDay === "number" && Number.isFinite(entry.financedDay) && entry.financedDay >= 0
          ? Math.floor(entry.financedDay)
          : 0,
        financingArrears: typeof entry.financingArrears === "number" && Number.isFinite(entry.financingArrears) && entry.financingArrears >= 0
          ? Math.floor(entry.financingArrears)
          : 0,
      });
    }
  }
  // v18: além das 6 casas originais, casas já construídas nos lotes futuros
  // (guardadas no save) são preservadas na ordem dos lotes; lote ainda não
  // construído simplesmente não entra — advanceConstruction cria quando precisar.
  world.houses = [
    ...cityLayout.houses.map(
      (house) => savedHouses.get(house.id) ?? createHouseRecord(house.id, day),
    ),
    ...cityLayout.futureHouseLots.flatMap(
      (lot) => (savedHouses.has(lot.id) ? [savedHouses.get(lot.id)!] : []),
    ),
    // v20: prédios com andares já construídos/em obra também são preservados.
    ...cityLayout.apartmentBuildings.flatMap(
      (building) => (savedHouses.has(building.id) ? [savedHouses.get(building.id)!] : []),
    ),
    // v21: casinhas de vila já construídas/em obra também são preservadas,
    // na ordem das unidades da vila.
    ...villageUnits().flatMap(
      (unit) => (savedHouses.has(unit.id) ? [savedHouses.get(unit.id)!] : []),
    ),
    // v22: unidades de condomínio já construídas/em obra também são
    // preservadas, na ordem das unidades do condomínio.
    ...condominiumUnits().flatMap(
      (unit) => (savedHouses.has(unit.id) ? [savedHouses.get(unit.id)!] : []),
    ),
  ];

  // v5: parceiro inválido (inexistente ou morto) é limpo; adultos sem parceiro
  // na mesma casa formam casal (um F + um M), como na população inicial.
  const byId = new Map(world.residents.map((resident) => [resident.id, resident]));
  for (const resident of world.residents) {
    const partner = resident.partnerId ? byId.get(resident.partnerId) : undefined;
    if (!partner || !partner.alive || partner.id === resident.id) {
      resident.partnerId = undefined;
      resident.relationshipDay = undefined;
    }
  }
  const houses = new Map<string, Resident[]>();
  for (const resident of world.residents) {
    if (!resident.alive || resident.ageYears < 18 || resident.partnerId) continue;
    const group = houses.get(resident.homeId) ?? [];
    group.push(resident);
    houses.set(resident.homeId, group);
  }
  for (const group of houses.values()) {
    const female = group.find((resident) => resident.sex === "F");
    const male = group.find((resident) => resident.sex === "M");
    if (female && male) {
      female.partnerId = male.id;
      male.partnerId = female.id;
    }
  }

  if (world.layoutVersion !== 2) {
    world.layoutVersion = 2;
    world.procedural = generateProceduralWorld(world.seed);
    for (const resident of world.residents) {
      const house = houseLotById(resident.homeId) ?? cityLayout.houses[0];
      resident.position = homeDoor(house);
      resident.path = [];
      resident.location = "city";
      resident.state = "idle";
      resident.destination = undefined;
    }
  }
  return world;
}

export function loadWorld(): WorldState {
  if (!existsSync(savePath)) return createWorld();
  try {
    const migrated = migrateWorld(JSON.parse(readFileSync(savePath, "utf8")) as unknown);
    if (migrated) return migrated;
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
    while (staffOf(factory.id) < factory.machines.length) {
      const unemployed = world.residents.filter(
        (resident) => resident.jobFactoryId === "" && canApplyToday(resident),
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
      // em exigência menor (também com candidatura + prova).
      const movers = world.residents.filter((resident) => {
        if (!canApplyToday(resident) || !resident.jobFactoryId) return false;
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
export function advanceConstruction(world: WorldState, log: (message: string) => void): HouseRecord | null {
  // Obra por etapas (v0.27.0): primeiro avança quem já está no canteiro.
  // Ao completar a duração a casa fica pronta no mesmo dia (builtDay,
  // condição 100, evento) e pode ser morada na sequência da virada. A vila
  // (v0.29.0) abre 3 casinhas no mesmo dia, então todas avançam juntas e
  // terminam juntas — nenhuma casinha fica pronta sozinha no meio do pátio.
  const underConstruction = world.houses.filter((house) => !isHouseBuilt(house));
  for (const house of underConstruction) {
    house.constructionProgress = constructionProgressFor(
      house.constructionStartedDay,
      world.day,
      constructionDurationForFloors(house.floors, house.kind),
    );
  }
  if (underConstruction.some((house) => house.constructionProgress < 100)) return null;
  let firstCompleted: HouseRecord | null = null;
  for (const house of underConstruction) {
    house.builtDay = world.day;
    house.condition = 100;
    house.lastRentDay = world.day;
    const noun = house.floors > 1 ? "do prédio" : house.kind === "village" ? "da casinha" : house.kind === "condominium" ? "da unidade" : "da casa";
    const ready = house.floors > 1 ? "prédio novo pronto" : house.kind === "village" ? "casinha nova pronta" : house.kind === "condominium" ? "unidade nova pronta" : "casa nova pronta";
    log(`A obra ${noun} ${houseLabelFor(house.id)} terminou (R$ ${house.constructionCost}) — ${ready}, com vaga para morar.`);
    firstCompleted ??= house;
  }
  if (firstCompleted) return firstCompleted;
  const occupancy = new Map<string, number>();
  for (const resident of world.residents) {
    if (resident.alive) occupancy.set(resident.homeId, (occupancy.get(resident.homeId) ?? 0) + 1);
  }
  const hasVacancy = world.houses
    .filter((house) => isHouseBuilt(house))
    .some((house) => (occupancy.get(house.id) ?? 0) < houseCapacityFor(house));
  if (hasVacancy) return null;
  const builtIds = new Set(world.houses.map((house) => house.id));
  // Fila de construção (v0.28.0): primeiro os lotes de casas; esgotados e
  // cheios, a cidade sobe o próximo prédio residencial da fila; depois dele,
  // a vila (v0.29.0) — um projeto único com as 3 casinhas do conjunto;
  // depois da vila, o condomínio (v0.30.0) — um projeto único com as 4
  // unidades, o pátio, o muro e a portaria. A segunda vila (v0.33.0) entra
  // depois da primeira e o segundo condomínio depois do primeiro, na mesma
  // ordem do layout — a fila é genérica, sem caso especial por conjunto.
  // A terceira vila e o terceiro condomínio (v0.36.0) entram depois, na
  // mesma ordem: vila-3 depois da vila-2, cond-3 depois do cond-2.
  const constructionQueue: Array<{ id: string; x: number; z: number; floors: number; name?: string; kind: "house" | "apartment" | "village" | "condominium" }> = [
    ...cityLayout.futureHouseLots.map((lot) => ({ ...lot, floors: 1, kind: "house" as const })),
    ...cityLayout.apartmentBuildings.map((building) => ({ ...building, kind: "apartment" as const })),
    ...villageUnits().map((unit) => ({ ...unit, floors: 1, kind: "village" as const })),
    ...condominiumUnits().map((unit) => ({ ...unit, floors: 1, kind: "condominium" as const })),
  ];
  const nextLot = constructionQueue.find((lot) => !builtIds.has(lot.id));
  if (!nextLot) return null;
  const lastBuiltDay = world.houses.reduce(
    (max, house) => Math.max(max, house.builtDay, house.constructionStartedDay),
    0,
  );
  if (lastBuiltDay > 0 && world.day - lastBuiltDay < CONSTRUCTION_COOLDOWN_DAYS) return null;
  // Vila (v0.29.0): o projeto abre as 3 casinhas de uma vez, com o mesmo dia
  // de início — o pátio e o portão só aparecem quando todas ficam prontas.
  const village = nextLot.kind === "village" ? villageForUnitId(nextLot.id) : undefined;
  if (village) {
    const terrain = generateTerrain(world.seed);
    const records = village.units
      .filter((unit) => !builtIds.has(unit.id))
      .map((unit) => {
        const lotTerrain = terrainAt(terrain, unit.x, unit.z);
        const cost = constructionCostFor(lotTerrain.buildCostMultiplier, 1, "village");
        return createUnderConstructionHouseRecord(unit.id, world.day, cost, 1, "village");
      });
    for (const record of records) world.houses.push(record);
    const totalCost = records.reduce((sum, record) => sum + record.constructionCost, 0);
    const durationDays = constructionDurationForFloors(1, "village");
    log(`A cidade começou a construir a ${village.name} (${records.length} casinhas ao redor de um pátio com portão) por R$ ${totalCost} — obra de ${durationDays} dias até ficar pronta.`);
    return records[0] ?? null;
  }
  // Condomínio (v0.30.0): o projeto abre as 4 unidades de uma vez, com o
  // mesmo dia de início — o pátio, o muro e a portaria só aparecem quando
  // todas ficam prontas.
  const condominium = nextLot.kind === "condominium" ? condominiumForUnitId(nextLot.id) : undefined;
  if (condominium) {
    const terrain = generateTerrain(world.seed);
    const records = condominium.units
      .filter((unit) => !builtIds.has(unit.id))
      .map((unit) => {
        const lotTerrain = terrainAt(terrain, unit.x, unit.z);
        const cost = constructionCostFor(lotTerrain.buildCostMultiplier, 1, "condominium");
        return createUnderConstructionHouseRecord(unit.id, world.day, cost, 1, "condominium");
      });
    for (const record of records) world.houses.push(record);
    const totalCost = records.reduce((sum, record) => sum + record.constructionCost, 0);
    const durationDays = constructionDurationForFloors(1, "condominium");
    log(`A cidade começou a construir o ${condominium.name} (${records.length} unidades ao redor de um pátio com portaria e muro) por R$ ${totalCost} — obra de ${durationDays} dias até ficar pronta.`);
    return records[0] ?? null;
  }
  const lotTerrain = terrainAt(generateTerrain(world.seed), nextLot.x, nextLot.z);
  const cost = constructionCostFor(lotTerrain.buildCostMultiplier, nextLot.floors, nextLot.kind);
  const record = createUnderConstructionHouseRecord(nextLot.id, world.day, cost, nextLot.floors, nextLot.kind);
  world.houses.push(record);
  const durationDays = constructionDurationForFloors(nextLot.floors, nextLot.kind);
  log(nextLot.floors > 1
    ? `A cidade começou a construir o ${nextLot.name ?? "prédio"} (${nextLot.floors} andares) por R$ ${cost} — obra de ${durationDays} dias até ficar pronta.`
    : `A cidade começou a construir a casa ${houseLabelFor(nextLot.id)} no lote novo por R$ ${cost} — obra de ${durationDays} dias até ficar pronta.`);
  return record;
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
    homeId: target.id,
    jobFactoryId: "",
    position: { x: door.x, z: door.z },
    path: [],
    location: "home",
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
  };
  world.residents.push(migrant);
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
    if (city.treasury - spent >= cost) {
      next.push(service.id);
      spent += cost;
      if (!active) {
        log(`O povoado de ${city.name} contratou ${service.article} ${service.label} — R$ ${cost}/mês da tesouraria (${service.effect}).`);
      }
    } else if (active) {
      log(`O povoado de ${city.name} cancelou ${service.article} ${service.label} — a tesouraria (R$ ${city.treasury - spent}) não cobre os R$ ${cost} do mês.`);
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
  advanceSecondCity(world, log);

  // Crescimento do povoado (v0.45.0, Fase 7): nascimentos, mais uma casa
  // por dia até abrigar a população, mercado com 3 casas e escolinha com 6.
  advanceSecondCityGrowth(world, log);

  // Governo local do povoado (v0.46.0, Fase 7): imposto e manutenção no
  // dia 1º do mês, eleição a cada 4 anos com rodízio entre os fundadores.
  advanceSecondCityGovernment(world, log);

  // Serviços do povoado (v0.57.0, Fase 7): assinaturas mensais pagas pela
  // tesouraria no dia 1º — depois do imposto do mês (para o imposto de hoje
  // já contar) e antes das obras (para o compromisso mensal ter prioridade
  // sobre começar obra nova).
  advanceSecondCityServices(world, log);

  // Comércio entre cidades (v0.44.0, Fase 7): barco semanal com o excedente
  // das fábricas e a matéria-prima que a segunda cidade vende.
  advanceTrade(world, log);

  // Especialização dinâmica do povoado (v0.50.0, Fase 7): revisão anual
  // da vocação conforme a demanda acumulada do comércio — depois do
  // comércio do dia, para a chegada de hoje já contar no ciclo.
  advanceSecondCitySpecialization(world, log);

  // Obras do povoado (v0.53.0, Fase 7): a tesouraria financia uma obra
  // por vez — depois da revisão anual, para a transição de vocação de
  // hoje (R$ 200) ter prioridade sobre a obra do dia.
  advanceSecondCityWorks(world, log);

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
      homeId: mother.homeId,
      jobFactoryId: "",
      position: { x: door.x + (seq % 2 ? 0.3 : -0.3), z: door.z },
      path: [],
      location: "home",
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
      } else if (resident.educationLevel === "medio" && previousLevel === "fundamental") {
        log(`${resident.name} entrou para o ensino médio.`);
      }
    }
    // v8: jovem de 18–24 anos com o médio concluído entra para o curso
    // técnico ou a faculdade (trilha determinística pelo id). Quem foi
    // presumido sem trilha na migração também pode entrar pela janela.
    if (resident.higherTrack === "nenhum" && canEnrollHigherEd(resident)) {
      resident.higherTrack = higherTrackForId(resident.id);
      log(`${resident.name} entrou para ${resident.higherTrack === "tecnico" ? "o curso técnico" : "a faculdade"}.`);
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
}
