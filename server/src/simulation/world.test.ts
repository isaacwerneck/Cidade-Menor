import assert from "node:assert/strict";
import type { ItemId } from "../../../shared/types";
import { advanceCondoFees, advanceConstruction, advanceFinancing, advanceHousing, advanceJobMarket, advanceLife, advancePerformanceReviews, advancePurchases, advanceRent, advanceSales, advanceSecondCity, advanceSecondCityGovernment, advanceSecondCityGrowth, advanceSecondCitySpecialization, advanceTrade, createWorld, houseLabelFor, migrateWorld, tickWorld } from "./world";
import {
  clampHouseCondition, CONDO_FEE_PER_MONTH, condoFeeFor, CONDOMINIUM_CONSTRUCTION_COST_FACTOR, CONDOMINIUM_CONSTRUCTION_DURATION_DAYS, CONDOMINIUM_HOUSE_CAPACITY,
  CONSTRUCTION_COOLDOWN_DAYS, CONSTRUCTION_DURATION_DAYS, constructionCostFor, constructionDurationForFloors, constructionProgressFor,
  createBuiltHouseRecord, createHouseRecord, createUnderConstructionHouseRecord, isHouseBuilt,
  HOUSE_CONDITION_FLOOR, HOUSE_CONSTRUCTION_BASE, houseBandFor, houseDecayPerDayForId, houseKindFor, houseKindForId,
  HOUSE_PURCHASE_BASE, houseCapacityFor, houseFloorsFor, houseValueFor, initialHouseConditionForId, monthlyRentFor, purchasePriceFor, RENT_BASE_PER_MONTH, rentShareFor, RENOVATION_THRESHOLD,
  canStartFinancing, FINANCING_INSTALLMENTS, FINANCING_MAX_MISSED_INSTALLMENTS, financingTermsFor, isHouseFinanced, locationValueFactorFor, missedInstallmentsFor,
  renovationConditionFor, renovationCostFor, RENOVATION_COMPONENTS_PRICE, renovationDurationFor, renovationLaborCostFor, RENOVATION_LABOR_PER_DAY,
  renovationMaterialCostFor, renovationMaterialFor, RENOVATION_METAL_PRICE, renovationTotalCostFor, isHouseUnderRenovation,
  isBuilderWorkTime, pickRenovationBuilder,
  canBuyAfterSale, canFinanceSecondHome, canFinanceThirdHome, canBuySecondHome, canBuyThirdHome, countFinancedHouses, countOwnedHouses, hasFinancingArrears, MAX_FINANCED_HOUSES, MAX_OWNED_HOUSES,
  saleDebtFor, saleDueToday, saleFeeFor, saleNetFor, SALE_FEE_RATE, SALE_MIN_OWNERSHIP_DAYS, SALE_REBUY_COOLDOWN_DAYS, SALE_ROLL_DAYS, secondHomePurchaseDueToday, SECOND_HOME_ROLL_DAYS, thirdHomePurchaseDueToday, THIRD_HOME_ROLL_DAYS,
  VILLAGE_CONSTRUCTION_COST_FACTOR, VILLAGE_CONSTRUCTION_DURATION_DAYS, VILLAGE_HOUSE_CAPACITY,
} from "../../../shared/housing";
import { tickResidents } from "../agents/residents";
import { dateFromAbsoluteDay, seasonForMonth } from "../../../shared/calendar";
import { allHouseLots, buildingFootprints, cityLayout, collegeDoor, condominiumForUnitId, condominiumUnits, factoryDoor, homeDoor, houseDoor, houseLotById, schoolDoor, villageForUnitId, villageUnits } from "../../../shared/layout";
import { findPath, isPositionBlocked, pathLength } from "../../../shared/navigation";
import {
  clampViewSize, distanceMeters, distanceToPolyline, elevationAt, formatDistance, generateTerrain,
  hydrologyForSeed, MAX_VIEW_SIZE, METERS_PER_UNIT, MIN_VIEW_SIZE, RIVER_HALF_WIDTH_UNITS,
  SECONDARY_ISLAND_CENTER_X, SECONDARY_ISLAND_CENTER_Z, SECONDARY_ISLAND_DEPTH_UNITS, SECONDARY_ISLAND_NAME,
  SECONDARY_ISLAND_WIDTH_UNITS, secondaryIslandGridForSeed, secondaryIslandSummaryForSeed, smoothedElevationAt, summarizeTerrain, terrainAt,
  travelTimeMinutes, viewWidthMeters, walkingMinutesBetween,
  ZOOM_LEVELS, zoomLevelForViewSize,
} from "../../../shared/terrain";
import {
  AWNING_COLORS, busStopPositions, factoryDetailForId, factoryGatehouseForId, factoryGatehousePosition,
  houseDetailForId, isInsideFootprint, pierLayout, playgroundRect, plazaBenchPositions, sportsCourtRect,
  streetLampPositions, streetSignPositions, trashBinPositions, VEGETATION_SCATTER_COUNT, vegetationScatterForSeed,
  HOUSE_ROOF_COLORS, HOUSE_WALL_COLORS,
} from "../../../shared/cityDetail";
import {
  DEFAULT_VIEW_OPTIONS, detailDistanceForQuality, detailVisibleForQuality, normalizeViewOptions, pixelRatioForQuality, resolveTheme, resolveThemePalette, shadowsEnabledForQuality,
  THEME_TRANSITION_MINUTES, themeBlendForHour, themeForHour, themePaletteFor, themePaletteForHour, blendPalettes, vegetationDensityForQuality,
} from "../../../shared/viewOptions";
import {
  ALERT_LABELS, alertSummaryFor, alertsForHouse, focusPlaces, focusTargetForPlace, houseMarkersFor, landPriceBandFor, landPriceTiles, landUseZones, transportLayer,
  workForHouse, worstAlertForHouse, WORK_LABELS,
} from "../../../shared/mapLayers";
import { fogFactorFor, rainDropCountFor, weatherForDay, WEATHER_LABELS } from "../../../shared/weather";
import {
  accumulateTradeDemand, bestSpecializationFor, canAffordSpecializationTransition, councilSizeFor, councilVotesFor, electionDueToday, FOUNDER_MAX_AGE, FOUNDER_MIN_AGE, hasHousingVacancy,
  hasSettlementMarket, hasSettlementSchool, housesForPopulation, housingOccupancyRatioFor, mayorForTerm,
  migrantAgeFor, migrantMoneyFor, migrantProfessionFor, migrationInDueToday,
  migrationOutDueToday, MIGRATION_IN_ROLL_DAYS, MIGRATION_OUT_ROLL_DAYS,
  monthlyTaxFor, monthlyUpkeepFor, nextElectionDay, pickFounders, PRODUCTION_BUILDING_LABELS,
  REGIONAL_PRODUCTION_BASE, replenishSettlementStock, settlementStockCapFor,
  settlementStockTotalFor, SETTLEMENT_PRODUCTION_SPOT, SETTLEMENT_STOCK_CAP_WEEKS,
  secondCityBirthDueToday, secondCityDueToday, secondCityNameFor, settlementBoatAnchor,
  settlementVotersFor, shouldChangeSpecialization, specializationDecisionFor, specializationReviewDueToday,
  specializationTransitionCompleteToday, specializationTransitionCostFor, specializationTransitionProgressFor,
  specializationVoteSummaryFor, topTradeDemandFor, totalTradeDemandFor, voterVoteFor,
  SPECIALIZATION_CHANGE_MARGIN, SPECIALIZATION_MIN_DEMAND, SPECIALIZATION_REVIEW_INTERVAL_DAYS,
  SPECIALIZATION_TRANSITION_BASE_COST,
  SECOND_CITY_BIRTH_ROLL_DAYS, SECOND_CITY_FOUNDERS_MAX, SECOND_CITY_FOUNDERS_MIN, SECOND_CITY_HOUSE_CAPACITY,
  SECOND_CITY_MARKET_HOUSES, SECOND_CITY_MAX_HOUSES, SECOND_CITY_MAYOR_TERM_DAYS, SECOND_CITY_MIN_DAY,
  SECOND_CITY_OCCUPANCY_THRESHOLD, SECOND_CITY_PRESSURE_DAYS,
  SECOND_CITY_MIN_POPULATION, SECOND_CITY_SCHOOL_HOUSES, SECOND_CITY_TAX_PER_RESIDENT_PER_MONTH,
  SECOND_CITY_UPKEEP_PER_HOUSE_PER_MONTH, SETTLEMENT_HOUSE_SPOTS, SETTLEMENT_MARKET_SPOT,
  SETTLEMENT_SCHOOL_SPOT, SETTLEMENT_TOWNHALL_SPOT, specializationForIsland, weeklyProductionFor,
} from "../../../shared/secondCity";
import {
  BOAT_LEG_LABELS, BOAT_MOORED_ANGLE, BOAT_RETURN_DAYS, boatHeadingOnRoute, boatPointOnRoute, boatPositionFor, boatRoute, floatDayFor,
} from "../../../shared/boat";
import {
  BOAT_CAPACITY_UNITS, deliveredImportUnits, exportPriceFor, exportRevenueFor, importPriceFor,
  isStormWeather, lostUnitsForLot, nextDepartureDay, pickExportLots, pickImportLots,
  shipmentLostUnitsFor, shipmentTariffFor, tariffFor, tradeDepartureDueToday, TRADE_INTERVAL_DAYS,
  TRADE_RESERVE_UNITS, tripDaysFor,
} from "../../../shared/trade";
import {
  ageFromBirthDay, appearanceForId, applicationDueToday, areRelatives, birthDueToday, canEnrollHigherEd, canFormCouple, canWork,
  coupleKey, DATING_ROLL_DAYS, datingDueToday, educationLevelFor, EXAM_COOLDOWN_DAYS, examPassed, examScoreFor,
  examThresholdFor, FACULDADE_COMPLETION_DAYS, higherTrackForId, hiringWageFor, hoursIntoShift, isBirthday,
  isEnrolledHigherEd, isFormalBuilder, isHigherEdCompleted, isHigherEdTime, isSchoolTime, isShiftWorkTime, lifespanForId,
  MAX_HOUSEHOLD_SIZE, meetsProfessionRequirement, PEDREIRO_FORMALIZATION_RENOVATIONS, pickDatingPartner, pickHire, pickMoveOutHouse,
  outfitCost, outfitDurabilityDays, outfitForId, outfitNeedsReplacement, PERFORMANCE_REVIEW_DAYS,
  performanceBandFor, performanceReviewFor, performanceScoreFor, presumedHigherEd, presumedOutfitWearDays,
  presumedPerformanceForId, presumedSchoolDays, professionFor, professionTier, SEPARATION_ROLL_DAYS, separationDueToday,
  sexForId, shiftForId, shouldDieByAge, shouldMoveOut,
  stageForAge, TECNICO_COMPLETION_DAYS, wageAfterProfessionChange, wageForShift, wageMultiplierForProfession,
} from "../../../shared/life";

// Calendário puro: fronteiras de mês/ano e estações (hemisfério sul).
assert.deepEqual(dateFromAbsoluteDay(1), { year: 1, month: 1, dayOfMonth: 1 });
assert.deepEqual(dateFromAbsoluteDay(32), { year: 1, month: 2, dayOfMonth: 1 });
assert.deepEqual(dateFromAbsoluteDay(365), { year: 1, month: 12, dayOfMonth: 31 });
assert.deepEqual(dateFromAbsoluteDay(366), { year: 2, month: 1, dayOfMonth: 1 });
assert.equal(seasonForMonth(1), "verão");
assert.equal(seasonForMonth(7), "inverno");

// Vida pura: estágios, trabalho/aposentadoria, idade e expectativa determinística.
assert.equal(stageForAge(1), "bebê");
assert.equal(stageForAge(10), "criança");
assert.equal(stageForAge(15), "adolescente");
assert.equal(stageForAge(25), "jovem adulto");
assert.equal(stageForAge(40), "adulto");
assert.equal(stageForAge(65), "idoso");
assert.equal(canWork(15), false);
assert.equal(canWork(16), true);
assert.equal(canWork(64), true);
assert.equal(canWork(65), false);
assert.equal(ageFromBirthDay(-364, 1), 1);
assert.equal(isBirthday(-364, 1), true);
assert.equal(isBirthday(-364, 2), false);
assert.equal(lifespanForId("resident-1"), lifespanForId("resident-1"));
assert.ok(lifespanForId("resident-1") >= 68 && lifespanForId("resident-1") <= 92);
assert.equal(sexForId("resident-2"), "F");
assert.equal(sexForId("resident-3"), "M");
assert.equal(shouldDieByAge(70, 70), true);
assert.equal(shouldDieByAge(69, 70), false);
// A rolagem de nascimento é determinística e encontra um dia em até 730 dias.
assert.equal(birthDueToday("resident-1", 42), birthDueToday("resident-1", 42));
let birthDayFound = -1;
for (let day = 2; day <= 732; day += 1) {
  if (birthDueToday("resident-1", day)) { birthDayFound = day; break; }
}
assert.ok(birthDayFound > 0, "nenhum dia de nascimento em 730 dias para resident-1");
// Escola pura (v0.7.0): idade escolar, horário e níveis derivados.
assert.equal(isSchoolTime(10, 9), true);
assert.equal(isSchoolTime(10, 13), false);
assert.equal(isSchoolTime(5, 9), false);
assert.equal(isSchoolTime(18, 9), false);
assert.equal(educationLevelFor(4, 0), "nenhum");
assert.equal(educationLevelFor(10, 100), "fundamental");
assert.equal(educationLevelFor(16, 2000), "medio");
assert.equal(educationLevelFor(25, 4380), "concluido");
assert.equal(educationLevelFor(25, 100), "fundamental", "adulto sem frequência suficiente não ganha diploma inventado");
assert.equal(presumedSchoolDays(3), 0);
assert.ok(presumedSchoolDays(30) >= 1800);
// Moradia pura (v0.8.0): quem pode sair da casa dos pais e para onde vai.
assert.equal(shouldMoveOut({ ageYears: 17, livesWithParent: true, hasPartnerHere: true, hasJob: true }), false, "menor nunca sai de casa");
assert.equal(shouldMoveOut({ ageYears: 24, livesWithParent: true, hasPartnerHere: false, hasJob: true }), true, "adulto 22+ com emprego sai sozinho");
assert.equal(shouldMoveOut({ ageYears: 24, livesWithParent: true, hasPartnerHere: false, hasJob: false }), false, "solteiro sem emprego fica");
assert.equal(shouldMoveOut({ ageYears: 20, livesWithParent: true, hasPartnerHere: false, hasJob: true }), false, "solteiro com 20 anos ainda fica");
assert.equal(shouldMoveOut({ ageYears: 20, livesWithParent: true, hasPartnerHere: true, hasJob: false }), true, "casal jovem sai junto mesmo sem emprego dela");
assert.equal(shouldMoveOut({ ageYears: 30, livesWithParent: false, hasPartnerHere: true, hasJob: true }), false, "quem não mora com os pais não sai de novo");
const moveHouses = [{ id: "casa-1" }, { id: "casa-2" }, { id: "casa-3" }];
assert.equal(pickMoveOutHouse(moveHouses, new Map([["casa-2", 2], ["casa-3", 1]]), "casa-1", 1), "casa-3", "vai para a casa menos ocupada");
assert.equal(pickMoveOutHouse(moveHouses, new Map([["casa-2", 2], ["casa-3", 1]]), "casa-1", 5), null, "sem vaga para o grupo, ninguém sai");
assert.equal(pickMoveOutHouse(moveHouses, new Map([["casa-1", 0], ["casa-2", 4], ["casa-3", 4]]), "casa-1", 1), "casa-2", "casa atual nunca é destino");
// Aparência determinística (v0.8.0): mesma pessoa, mesma aparência, faixas válidas.
assert.deepEqual(appearanceForId("resident-7"), appearanceForId("resident-7"));
const appearance = appearanceForId("resident-7");
assert.ok(appearance.skinTone >= 0 && appearance.skinTone <= 4);
assert.ok(appearance.hairColor >= 0 && appearance.hairColor <= 5);
assert.ok(appearance.accessory >= 0 && appearance.accessory <= 3);
assert.ok(appearance.heightScale >= 0.92 && appearance.heightScale <= 1.08);
// Faculdade/profissões puras (v0.9.0): trilha determinística, matrícula, conclusão e profissão.
assert.equal(higherTrackForId("resident-7"), higherTrackForId("resident-7"));
assert.ok(higherTrackForId("resident-7") === "tecnico" || higherTrackForId("resident-7") === "faculdade");
assert.equal(canEnrollHigherEd({ ageYears: 20, educationLevel: "concluido" }), true);
assert.equal(canEnrollHigherEd({ ageYears: 17, educationLevel: "concluido" }), false, "menor não entra para a faculdade");
assert.equal(canEnrollHigherEd({ ageYears: 20, educationLevel: "fundamental" }), false, "sem médio concluído não entra");
assert.equal(canEnrollHigherEd({ ageYears: 25, educationLevel: "concluido" }), false, "fora da janela 18–24 não entra");
assert.equal(isHigherEdTime({ ageYears: 20, educationLevel: "concluido", higherTrack: "faculdade", higherDays: 100 }, 14), true);
assert.equal(isHigherEdTime({ ageYears: 20, educationLevel: "concluido", higherTrack: "faculdade", higherDays: 100 }, 9), false);
assert.equal(
  isHigherEdTime({ ageYears: 20, educationLevel: "concluido", higherTrack: "faculdade", higherDays: FACULDADE_COMPLETION_DAYS }, 14),
  false,
  "formado não continua cursando",
);
assert.equal(isHigherEdCompleted("tecnico", TECNICO_COMPLETION_DAYS), true);
assert.equal(isHigherEdCompleted("tecnico", TECNICO_COMPLETION_DAYS - 1), false);
assert.equal(isEnrolledHigherEd({ ageYears: 22, educationLevel: "concluido", higherTrack: "tecnico", higherDays: 10 }), true);
assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "faculdade", higherDays: FACULDADE_COMPLETION_DAYS }), "especialista");
assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "tecnico", higherDays: TECNICO_COMPLETION_DAYS }), "tecnico");
assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "nenhum", higherDays: 0 }), "operador");
assert.equal(professionFor({ educationLevel: "medio", higherTrack: "nenhum", higherDays: 0 }), "ajudante");
assert.ok(wageMultiplierForProfession("especialista") > wageMultiplierForProfession("tecnico"));
assert.ok(wageMultiplierForProfession("tecnico") > wageMultiplierForProfession("operador"));
assert.ok(wageMultiplierForProfession("operador") > wageMultiplierForProfession("ajudante"));
assert.ok(wageAfterProfessionChange(10, "operador", "especialista") > 10, "salário deveria subir ao virar especialista");
assert.ok(wageAfterProfessionChange(10, "operador", "ajudante") < 10, "salário deveria cair ao virar ajudante");
assert.equal(wageAfterProfessionChange(0, "operador", "especialista"), 0, "sem salário, nada a escalar");
const presumedYoung = presumedHigherEd("resident-3", 20, "concluido");
assert.ok(presumedYoung.track !== "nenhum" && presumedYoung.days >= 0);
assert.deepEqual(presumedHigherEd("resident-3", 12, "fundamental"), { track: "nenhum", days: 0 });

// Mercado de trabalho puro (v0.10.0): níveis, exigência mínima e escolha de contratação.
assert.equal(professionTier("ajudante"), 0);
assert.equal(professionTier("operador"), 1);
assert.equal(professionTier("tecnico"), 2);
assert.equal(professionTier("especialista"), 3);
assert.equal(meetsProfessionRequirement("operador", "tecnico"), false, "operador não atende posto de técnico");
assert.equal(meetsProfessionRequirement("tecnico", "tecnico"), true);
assert.equal(meetsProfessionRequirement("especialista", "tecnico"), true, "especialista pode ocupar posto de técnico");
assert.equal(meetsProfessionRequirement("ajudante", "ajudante"), true);
const hirePick = pickHire([
  { id: "resident-901", profession: "especialista", ambition: 0.99 },
  { id: "resident-902", profession: "operador", ambition: 0.99 },
  { id: "resident-903", profession: "tecnico", ambition: 0.5 },
], "tecnico");
assert.equal(hirePick?.id, "resident-903", "contrata o menor nível qualificado (preserva o especialista)");
const hireTie = pickHire([
  { id: "resident-904", profession: "tecnico", ambition: 0.4 },
  { id: "resident-905", profession: "tecnico", ambition: 0.8 },
], "tecnico");
assert.equal(hireTie?.id, "resident-905", "desempate pela ambição");
assert.equal(pickHire([{ id: "resident-906", profession: "ajudante", ambition: 0.9 }], "operador"), null, "sem qualificado, ninguém é contratado");
assert.ok(hiringWageFor(0.5, "especialista") > hiringWageFor(0.5, "operador"), "salário de contratação deveria respeitar a profissão");
assert.ok(hiringWageFor(0.5, "operador") > 0);

// Migração v3 → v4 preserva a cidade e preenche os campos de vida.
const legacy = createWorld();
const legacyV3 = JSON.parse(JSON.stringify(legacy)) as Record<string, unknown>;
legacyV3.version = 3;
delete legacyV3.year;
delete legacyV3.month;
for (const resident of legacyV3.residents as Record<string, unknown>[]) {
  delete resident.birthDay;
  delete resident.ageYears;
  delete resident.health;
  delete resident.lifespanYears;
}
const migrated = migrateWorld(legacyV3);
assert.ok(migrated, "migração v3→v4 retornou nula");
assert.equal(migrated.version, 44);
assert.equal(migrated.seed, legacy.seed);
assert.equal(migrated.residents.length, legacy.residents.length);
assert.equal(migrated.factories.length, legacy.factories.length);
assert.ok(migrated.residents.every((r) => Number.isFinite(r.birthDay) && r.health >= 0 && r.health <= 100 && r.lifespanYears >= 68));
assert.equal(migrateWorld({ foo: 1 }), null);
assert.equal(migrateWorld(null), null);

// Migração v4 → v5: preenche vida/família sem apagar ninguém e forma casais da casa.
const legacyV4 = JSON.parse(JSON.stringify(migrated)) as Record<string, unknown>;
legacyV4.version = 4;
for (const resident of legacyV4.residents as Record<string, unknown>[]) {
  delete resident.sex;
  delete resident.alive;
  delete resident.partnerId;
  delete resident.parentIds;
  delete resident.lastBirthDay;
}
const migratedV5 = migrateWorld(legacyV4);
assert.ok(migratedV5, "migração v4→v5 retornou nula");
assert.equal(migratedV5.version, 44);
assert.equal(migratedV5.residents.length, migrated.residents.length);
assert.ok(migratedV5.residents.every((r) => (r.sex === "F" || r.sex === "M") && r.alive === true && Array.isArray(r.parentIds)));
assert.ok(migratedV5.residents.slice(0, 2).every((r) => r.partnerId), "casal inicial da casa 1 não formado na migração");

// Migração v5 → v6: escolaridade presumida pela idade, sem apagar ninguém.
const legacyV5 = JSON.parse(JSON.stringify(migratedV5)) as Record<string, unknown>;
legacyV5.version = 5;
for (const resident of legacyV5.residents as Record<string, unknown>[]) {
  delete resident.educationLevel;
  delete resident.educationDays;
  delete resident.lastSchoolDay;
}
const migratedV6 = migrateWorld(legacyV5);
assert.ok(migratedV6, "migração v5→v6 retornou nula");
assert.equal(migratedV6.version, 44);
assert.equal(migratedV6.residents.length, migratedV5.residents.length);
assert.ok(migratedV6.residents.every((r) => ["nenhum", "fundamental", "medio", "concluido"].includes(r.educationLevel) && r.educationDays >= 0));
assert.ok(migratedV6.residents.slice(0, 12).every((r) => r.educationLevel === "concluido"), "adultos iniciais deveriam vir com estudos concluídos na migração");

// Migração v6 → v7: saída de casa começa como "ainda não saiu", sem apagar ninguém.
const legacyV6 = JSON.parse(JSON.stringify(migratedV6)) as Record<string, unknown>;
legacyV6.version = 6;
for (const resident of legacyV6.residents as Record<string, unknown>[]) delete resident.movedOutDay;
const migratedV7 = migrateWorld(legacyV6);
assert.ok(migratedV7, "migração v6→v7 retornou nula");
assert.equal(migratedV7.version, 44);
assert.equal(migratedV7.residents.length, migratedV6.residents.length);
assert.equal(migratedV7.seed, migratedV6.seed);
assert.ok(migratedV7.residents.every((r) => r.movedOutDay === undefined), "save antigo não deveria nascer com saída de casa registrada");

// Migração v7 → v8: faculdade/profissão presumidos pela idade/id, sem apagar ninguém.
const legacyV7 = JSON.parse(JSON.stringify(migratedV7)) as Record<string, unknown>;
legacyV7.version = 7;
for (const resident of legacyV7.residents as Record<string, unknown>[]) {
  delete resident.higherTrack;
  delete resident.higherDays;
  delete resident.lastHigherDay;
  delete resident.profession;
}
const migratedV8 = migrateWorld(legacyV7);
assert.ok(migratedV8, "migração v7→v8 retornou nula");
assert.equal(migratedV8.version, 44);
assert.equal(migratedV8.residents.length, migratedV7.residents.length);
assert.equal(migratedV8.seed, migratedV7.seed);
assert.ok(migratedV8.residents.every((r) =>
  ["nenhum", "tecnico", "faculdade"].includes(r.higherTrack)
  && r.higherDays >= 0
  && ["ajudante", "operador", "tecnico", "especialista"].includes(r.profession)
  && Number.isFinite(r.wagePerHour) && r.wagePerHour >= 0));
assert.ok(
  migratedV8.residents.slice(0, 12).every((r) => r.profession === professionFor(r)),
  "profissão presumida deveria derivar da escolaridade",
);
assert.ok(
  migratedV8.residents.some((r) => r.profession === "tecnico" || r.profession === "especialista"),
  "nenhum adulto presumido com profissão qualificada",
);

// Migração v8 → v9: exigência de profissão por fábrica preenchida, sem apagar ninguém.
const legacyV8 = JSON.parse(JSON.stringify(migratedV8)) as Record<string, unknown>;
legacyV8.version = 8;
for (const factory of legacyV8.factories as Record<string, unknown>[]) delete factory.requiredProfession;
const migratedV9 = migrateWorld(legacyV8);
assert.ok(migratedV9, "migração v8→v9 retornou nula");
assert.equal(migratedV9.version, 44);
assert.equal(migratedV9.residents.length, migratedV8.residents.length);
assert.equal(migratedV9.factories.length, migratedV8.factories.length);
assert.ok(migratedV9.factories.every((f) => ["ajudante", "operador", "tecnico", "especialista"].includes(f.requiredProfession)));
assert.equal(migratedV9.factories.find((f) => f.id === "componentes")?.requiredProfession, "tecnico");
assert.equal(migratedV9.factories.find((f) => f.id === "mina")?.requiredProfession, "ajudante");

// Morte natural ao atingir a expectativa; parceiro fica sem parceiro.
const deathWorld = createWorld();
const dying = deathWorld.residents[0];
const survivingPartner = deathWorld.residents.find((r) => r.id === dying.partnerId)!;
dying.ageYears = 70;
dying.lifespanYears = 70;
const deathLog: string[] = [];
advanceLife(deathWorld, (message) => deathLog.push(message));
assert.equal(dying.alive, false);
assert.equal(dying.deathDay, deathWorld.day);
assert.equal(dying.causeOfDeath, "morte natural");
assert.equal(survivingPartner.partnerId, undefined);
assert.ok(deathLog.some((message) => message.includes(`${dying.name} morreu`)));

// Morte por saúde crítica.
const healthWorld = createWorld();
healthWorld.residents[0].health = 0;
advanceLife(healthWorld, () => undefined);
assert.equal(healthWorld.residents[0].alive, false);
assert.equal(healthWorld.residents[0].causeOfDeath, "saúde crítica");

// Nascimento: casal elegível, dia da rolagem, bebê registrado e cooldown aplicado.
const birthWorld = createWorld();
const mother = birthWorld.residents.find((r) => r.sex === "F")!;
const father = birthWorld.residents.find((r) => r.id === mother.partnerId)!;
mother.ageYears = 25;
father.ageYears = 27;
let dueDay = -1;
for (let day = birthWorld.day + 1; day <= birthWorld.day + 731; day += 1) {
  if (birthDueToday(mother.id, day)) { dueDay = day; break; }
}
assert.ok(dueDay > 0, "sem dia de nascimento para a mãe do teste");
birthWorld.day = dueDay;
const beforeBirth = birthWorld.residents.length;
const birthLog: string[] = [];
advanceLife(birthWorld, (message) => birthLog.push(message));
assert.equal(birthWorld.residents.length, beforeBirth + 1);
const baby = birthWorld.residents[birthWorld.residents.length - 1];
assert.deepEqual(baby.parentIds, [mother.id, father.id]);
assert.equal(baby.ageYears, 0);
assert.equal(baby.birthDay, dueDay);
assert.equal(baby.jobFactoryId, "");
assert.equal(mother.lastBirthDay, dueDay);
assert.ok(birthLog.some((message) => message.includes(`Nasceu ${baby.name}`)));
// Cooldown: nova chamada no mesmo dia não gera outro bebê.
advanceLife(birthWorld, () => undefined);
assert.equal(birthWorld.residents.filter((r) => r.parentIds.includes(mother.id)).length, 1);

// Capacidade da casa: com 5 vivos na casa, nenhum nascimento acontece.
const fullWorld = createWorld();
const fullMother = fullWorld.residents.find((r) => r.sex === "F")!;
fullMother.ageYears = 25;
let fullDueDay = -1;
for (let day = fullWorld.day + 1; day <= fullWorld.day + 731; day += 1) {
  if (birthDueToday(fullMother.id, day)) { fullDueDay = day; break; }
}
fullWorld.day = fullDueDay;
for (let extra = 0; extra < 3; extra += 1) {
  fullWorld.residents.push({
    ...fullWorld.residents[0],
    id: `resident-9${extra}`,
    name: `Extra ${extra}`,
    alive: true,
    parentIds: [],
    partnerId: undefined,
    homeId: fullMother.homeId,
    jobFactoryId: "",
    ageYears: 30,
  });
}
const fullBefore = fullWorld.residents.length;
advanceLife(fullWorld, () => undefined);
assert.equal(fullWorld.residents.length, fullBefore, "casa cheia não deveria gerar nascimento");

// Bebê nunca trabalha: ticks de simulação não colocam o bebê em fábrica.
const childWorld = createWorld();
const childMother = childWorld.residents.find((r) => r.sex === "F")!;
childMother.ageYears = 25;
childWorld.residents.find((r) => r.id === childMother.partnerId)!.ageYears = 27;
let childDueDay = -1;
for (let day = childWorld.day + 1; day <= childWorld.day + 731; day += 1) {
  if (birthDueToday(childMother.id, day)) { childDueDay = day; break; }
}
childWorld.day = childDueDay;
advanceLife(childWorld, () => undefined);
const child = childWorld.residents[childWorld.residents.length - 1];
child.state = "idle";
child.nextDecisionTick = 0;
for (let index = 0; index < 3000; index += 1) tickWorld(childWorld);
assert.notEqual(child.state, "working", "bebê/criança não pode estar trabalhando");
assert.equal(child.jobFactoryId, "");
assert.equal(child.alive, true);

// Escola: criança de 10 anos frequenta a aula das 8h às 12h, conta presença 1×/dia e não trabalha.
const schoolWorld = createWorld();
const pupil = schoolWorld.residents[0];
pupil.ageYears = 10;
pupil.birthDay = schoolWorld.day - 10 * 365;
pupil.educationLevel = "fundamental";
pupil.educationDays = 100;
pupil.lastSchoolDay = 0;
pupil.state = "idle";
pupil.nextDecisionTick = 0;
pupil.needs = { energy: 90, hunger: 90, fun: 80, social: 80 };
pupil.position = { x: 0, z: 0 };
schoolWorld.minuteOfDay = 7 * 60; // 07:00, antes da aula
let sawStudying = false;
for (let index = 0; index < 2880; index += 1) {
  tickWorld(schoolWorld);
  const currentState: string = pupil.state;
  if (currentState === "studying") sawStudying = true;
  assert.notEqual(currentState, "working", "estudante não pode estar trabalhando");
}
assert.ok(sawStudying, "criança em idade escolar nunca foi vista estudando");
assert.ok(pupil.educationDays > 100, "presença escolar não foi contada");
assert.equal(pupil.educationLevel, "fundamental");

// Faculdade (v0.9.0): universitária de 20 anos cursa das 13h às 17h, conta
// presença 1×/dia e sai do trabalho na hora da aula (nunca trabalha 13h–17h).
const collegeWorld = createWorld();
const undergrad = collegeWorld.residents[0];
undergrad.ageYears = 20;
undergrad.birthDay = collegeWorld.day - 20 * 365;
undergrad.educationLevel = "concluido";
undergrad.educationDays = 4380;
undergrad.higherTrack = "faculdade";
undergrad.higherDays = 100;
undergrad.lastHigherDay = 0;
undergrad.profession = "operador";
undergrad.jobFactoryId = "mina";
undergrad.state = "idle";
undergrad.nextDecisionTick = 0;
undergrad.needs = { energy: 95, hunger: 95, fun: 85, social: 85 };
undergrad.position = { x: 0, z: 0 };
collegeWorld.minuteOfDay = 12 * 60 + 30; // 12h30, antes da aula
let sawCollege = false;
for (let index = 0; index < 1440; index += 1) {
  tickWorld(collegeWorld);
  const hourNow = collegeWorld.minuteOfDay / 60;
  const undergradState: string = undergrad.state;
  if (undergradState === "studying" && undergrad.location === "college") sawCollege = true;
  if (hourNow >= 13 && hourNow < 17) {
    assert.notEqual(undergradState, "working", "universitário não pode estar trabalhando na hora da aula");
  }
}
assert.ok(sawCollege, "universitária nunca foi vista na faculdade");
assert.ok(undergrad.higherDays > 100, "presença na faculdade não foi contada");
assert.ok(undergrad.lastHigherDay >= 1, "dia de aula superior não foi registrado");

// Conclusão: a uma aula de formar, a chegada completa a faculdade, vira
// especialista e o salário sobe.
const graduatingWorld = createWorld();
const senior = graduatingWorld.residents[1];
senior.ageYears = 22;
senior.birthDay = graduatingWorld.day - 22 * 365;
senior.educationLevel = "concluido";
senior.educationDays = 4380;
senior.higherTrack = "faculdade";
senior.higherDays = FACULDADE_COMPLETION_DAYS - 1;
senior.lastHigherDay = 0;
senior.profession = "operador";
const wageBeforeGraduation = senior.wagePerHour;
senior.state = "idle";
senior.nextDecisionTick = 0;
senior.needs = { energy: 95, hunger: 95, fun: 85, social: 85 };
senior.position = { x: 0, z: 0 };
graduatingWorld.minuteOfDay = 12 * 60 + 30;
for (let index = 0; index < 2000; index += 1) tickWorld(graduatingWorld);
assert.equal(isHigherEdCompleted(senior.higherTrack, senior.higherDays), true, "não concluiu a faculdade no teste");
assert.equal(senior.profession, "especialista");
assert.ok(senior.wagePerHour > wageBeforeGraduation, "salário não subiu ao virar especialista");

// Sair da casa dos pais (v0.8.0): adulta com emprego muda para a casa com vaga;
// menor fica; casal jovem sai junto; população inicial (sem pais) nunca sai.
const moveWorld = createWorld();
const moveMother = moveWorld.residents[0];
const moveFather = moveWorld.residents[1];
const adultChild = {
  ...moveMother,
  id: "resident-101",
  name: "Filha Teste",
  sex: "F" as const,
  ageYears: 24,
  birthDay: moveWorld.day - 24 * 365,
  parentIds: [moveMother.id, moveFather.id],
  partnerId: undefined,
  homeId: moveMother.homeId,
  jobFactoryId: "mina",
  alive: true,
  health: 90,
  lifespanYears: 90,
  movedOutDay: undefined,
};
const minorChild = {
  ...adultChild,
  id: "resident-102",
  name: "Menor Teste",
  sex: "M" as const,
  ageYears: 15,
  birthDay: moveWorld.day - 15 * 365,
  jobFactoryId: "",
};
moveWorld.residents.push(adultChild, minorChild);
const moveLog: string[] = [];
advanceLife(moveWorld, (message) => moveLog.push(message));
assert.equal(adultChild.movedOutDay, moveWorld.day, "adulta com emprego deveria sair da casa dos pais");
assert.notEqual(adultChild.homeId, moveMother.homeId, "adulta deveria ter mudado de casa");
assert.ok(moveLog.some((message) => message.includes("saiu da casa dos pais")), "evento de saída de casa ausente");
assert.equal(minorChild.movedOutDay, undefined, "menor não sai da casa dos pais");
assert.equal(minorChild.homeId, moveMother.homeId);
assert.ok(moveWorld.residents.slice(0, 12).every((r) => r.movedOutDay === undefined), "população inicial não sai de casa (sem pais no mundo)");

// Casal jovem: filha de 20 com parceiro na mesma casa sai junto com ele.
const coupleWorld = createWorld();
const coupleMother = coupleWorld.residents[0];
const coupleFather = coupleWorld.residents[1];
const youngDaughter = {
  ...coupleMother,
  id: "resident-201",
  name: "Filha Casal",
  sex: "F" as const,
  ageYears: 20,
  birthDay: coupleWorld.day - 20 * 365,
  parentIds: [coupleMother.id, coupleFather.id],
  partnerId: "resident-202",
  homeId: coupleMother.homeId,
  jobFactoryId: "",
  alive: true,
  health: 90,
  lifespanYears: 90,
  movedOutDay: undefined,
};
const sonInLaw = {
  ...coupleFather,
  id: "resident-202",
  name: "Genro Teste",
  sex: "M" as const,
  ageYears: 21,
  birthDay: coupleWorld.day - 21 * 365,
  parentIds: [],
  partnerId: "resident-201",
  homeId: coupleMother.homeId,
  jobFactoryId: "",
  alive: true,
  health: 90,
  lifespanYears: 90,
  movedOutDay: undefined,
};
coupleWorld.residents.push(youngDaughter, sonInLaw);
const coupleLog: string[] = [];
advanceLife(coupleWorld, (message) => coupleLog.push(message));
assert.equal(youngDaughter.movedOutDay, coupleWorld.day, "filha em casal jovem deveria sair");
assert.equal(sonInLaw.movedOutDay, coupleWorld.day, "parceiro deveria sair junto");
assert.equal(youngDaughter.homeId, sonInLaw.homeId, "casal deveria morar junto na casa nova");
assert.notEqual(youngDaughter.homeId, coupleMother.homeId);
assert.ok(coupleLog.some((message) => message.includes("saíram da casa dos pais")), "evento de saída do casal ausente");

// Mercado de trabalho (v0.10.0): operador perde o posto de técnico, técnico
// desempregado é contratado, menor nunca entra e aposentado sai do posto.
const marketWorld = createWorld();
for (const resident of marketWorld.residents) {
  resident.ageYears = 10;
  resident.jobFactoryId = "";
  resident.wagePerHour = 0;
}
const underqualifiedWorker = marketWorld.residents[0];
underqualifiedWorker.ageYears = 30;
underqualifiedWorker.profession = "operador";
underqualifiedWorker.jobFactoryId = "componentes";
underqualifiedWorker.wagePerHour = 12;
const qualifiedUnemployed = marketWorld.residents[1];
qualifiedUnemployed.ageYears = 28;
qualifiedUnemployed.profession = "tecnico";
// Prova (v0.20.0): diligência alta garante nota acima do limiar de técnico.
qualifiedUnemployed.personality.diligence = 0.95;
const minorUnemployed = marketWorld.residents[2];
minorUnemployed.ageYears = 15;
minorUnemployed.profession = "especialista";
const retireeWorker = marketWorld.residents[3];
retireeWorker.ageYears = 66;
retireeWorker.profession = "operador";
retireeWorker.jobFactoryId = "mina";
retireeWorker.wagePerHour = 12;
const marketLog: string[] = [];
// Candidatura espontânea + prova (v0.20.0): ele se candidata no seu dia
// determinístico (ciclo de 3 dias) e passa na prova; o mercado roda por
// dias até a contratação acontecer.
for (let attemptDay = 0; attemptDay < 90 && qualifiedUnemployed.jobFactoryId === ""; attemptDay += 1) {
  advanceJobMarket(marketWorld, (message) => marketLog.push(message));
  marketWorld.day += 1;
}
assert.notEqual(underqualifiedWorker.jobFactoryId, "componentes", "operador não pode ficar no posto de técnico");
assert.ok(marketLog.some((m) => m.includes(`${underqualifiedWorker.name} perdeu o posto na Componentes`)), "evento de desqualificação ausente");
assert.equal(qualifiedUnemployed.jobFactoryId, "componentes", "técnico desempregado deveria ser contratado após a prova");
assert.ok(qualifiedUnemployed.wagePerHour > 0, "contratado deveria receber salário");
assert.ok(qualifiedUnemployed.examAttempts >= 1 && qualifiedUnemployed.lastExamScore >= examThresholdFor("tecnico"), "contratação deveria registrar a prova aprovada");
assert.ok(["manha", "tarde", "noite"].includes(qualifiedUnemployed.shift), "contratado deveria ter turno atribuído");
assert.equal(minorUnemployed.jobFactoryId, "", "menor nunca é contratado, mesmo especialista");
assert.equal(retireeWorker.jobFactoryId, "", "aposentado sai do posto");
assert.equal(retireeWorker.wagePerHour, 0);

// Mudança de carreira: sem desempregado qualificado, técnico da mina (exigência
// menor) sobe para a vaga de técnico em Componentes.
const poachWorld = createWorld();
for (const resident of poachWorld.residents) {
  resident.ageYears = 12;
  resident.jobFactoryId = "";
  resident.wagePerHour = 0;
}
const climbingWorker = poachWorld.residents[0];
climbingWorker.ageYears = 32;
climbingWorker.profession = "tecnico";
climbingWorker.jobFactoryId = "mina";
// Mobilidade também exige candidatura + prova (v0.20.0); diligência alta passa.
climbingWorker.personality.diligence = 0.95;
const poachLog: string[] = [];
for (let attemptDay = 0; attemptDay < 90 && climbingWorker.jobFactoryId !== "componentes"; attemptDay += 1) {
  advanceJobMarket(poachWorld, (message) => poachLog.push(message));
  poachWorld.day += 1;
}
assert.equal(climbingWorker.jobFactoryId, "componentes", "técnico deveria subir para a vaga mais exigente");
assert.ok(poachLog.some((m) => m.includes("trocou a Mina pela Componentes")), "evento de mudança de carreira ausente");

// Aniversário na virada do dia: envelhece 1 ano e registra o evento.
const aging = createWorld();
const celebrant = aging.residents[0];
celebrant.birthDay = aging.day + 1 - 365; // aniversário exatamente no próximo dia
celebrant.ageYears = ageFromBirthDay(celebrant.birthDay, aging.day);
assert.equal(celebrant.ageYears, 0);
aging.minuteOfDay = 24 * 60 - 0.25;
tickWorld(aging);
assert.equal(celebrant.ageYears, 1);
assert.ok(aging.events.some((event) => event.message.includes(`${celebrant.name} fez`)), "evento de aniversário ausente");

const world = createWorld();
for (let index = 0; index < 28800; index += 1) tickWorld(world);

assert.ok(world.residents.length >= 12, "população inicial sumiu");
assert.equal(world.factories.length, 6);
assert.equal(world.mode, "observer");
assert.ok(world.procedural.resources.length >= 30);
assert.ok(world.day >= 5, `esperava vários dias simulados, veio dia ${world.day}`);
assert.ok(world.factories.every((factory) => Number.isFinite(factory.money)));
assert.ok(world.factories.some((factory) => factory.producedTotal > 0), "nenhuma fábrica produziu");
assert.ok(world.factories.some((factory) => factory.revenueTotal > 0), "nenhuma venda aconteceu");
assert.ok(world.residents.every((resident) => resident.happiness >= 0 && resident.happiness <= 100));
assert.ok(world.residents.every((resident) => Object.values(resident.needs).every((need) => need >= 0 && need <= 100)));
assert.ok(world.residents.every((resident) => resident.health >= 0 && resident.health <= 100), "saúde fora de 0–100");
assert.ok(world.residents.slice(0, 12).every((resident) => resident.ageYears >= 18), "população inicial deveria ser adulta");
assert.equal(new Set(world.residents.slice(0, 12).map((resident) => resident.ageYears)).size > 3, true, "idades iniciais deveriam variar");
assert.ok(world.residents.every((resident) => resident.alive !== undefined && resident.health >= 0 && resident.health <= 100), "invariantes de vida quebrados");
assert.ok(world.residents.filter((r) => r.alive).every((r) => r.ageYears < r.lifespanYears || r.ageYears >= 0), "vivo além da expectativa sem morrer");
for (const houseId of new Set(world.residents.map((r) => r.homeId))) {
  const occupants = world.residents.filter((r) => r.alive && r.homeId === houseId).length;
  assert.ok(occupants <= 5, `casa ${houseId} passou da capacidade (5): ${occupants}`);
}
assert.ok(world.residents.filter((r) => r.movedOutDay !== undefined).every((r) => r.ageYears >= 18), "menor nunca sai da casa dos pais");
assert.ok(
  world.residents.every((r) => ["ajudante", "operador", "tecnico", "especialista"].includes(r.profession) && r.higherDays >= 0),
  "profissão/trilha inválida após simulação longa",
);
assert.ok(
  world.residents.filter((r) => isHigherEdCompleted(r.higherTrack, r.higherDays))
    .every((r) => r.profession === "tecnico" || r.profession === "especialista"),
  "formado sem profissão qualificada",
);
const factoryById = new Map(world.factories.map((factory) => [factory.id, factory]));
assert.ok(
  world.residents.filter((r) => r.alive && r.jobFactoryId !== "")
    .every((r) => factoryById.has(r.jobFactoryId) && meetsProfessionRequirement(r.profession, factoryById.get(r.jobFactoryId)!.requiredProfession)),
  "empregado sem qualificação para o posto após o mercado diário",
);
assert.ok(world.residents.filter((r) => !r.alive).every((r) => r.jobFactoryId === ""), "morto não pode continuar empregado");
assert.ok(
  world.residents.every((r) => ["manha", "tarde", "noite"].includes(r.shift) && r.examAttempts >= 0 && r.examCooldownUntilDay >= 0 && r.lastExamScore >= 0 && r.lastExamScore <= 100),
  "turno/ficha de prova inválidos após simulação longa",
);
assert.ok(
  world.residents.filter((r) => r.alive && r.jobFactoryId !== "").every((r) => r.shift !== undefined),
  "empregado sem turno atribuído",
);
assert.equal(world.year, dateFromAbsoluteDay(world.day).year);
assert.equal(world.month, dateFromAbsoluteDay(world.day).month);
assert.ok(world.events.length > 0, "nenhum evento foi registrado");

// Relacionamentos puros (v0.11.0): quem pode namorar, parentesco e rolagens.
const datingPerson = (overrides: Partial<Parameters<typeof canFormCouple>[0]>) => ({
  id: "resident-1", sex: "F" as const, ageYears: 30, alive: true, partnerId: undefined,
  parentIds: [] as string[], homeId: "casa-1", ...overrides,
});
assert.equal(canFormCouple(datingPerson({}), datingPerson({ id: "resident-2", sex: "M", homeId: "casa-2" })), true, "casal F+M adulto de casas diferentes pode namorar");
assert.equal(canFormCouple(datingPerson({ ageYears: 17 }), datingPerson({ id: "resident-2", sex: "M" })), false, "menor não namora");
assert.equal(canFormCouple(datingPerson({ partnerId: "resident-9" }), datingPerson({ id: "resident-2", sex: "M" })), false, "quem já tem parceiro(a) não namora");
assert.equal(canFormCouple(datingPerson({}), datingPerson({ id: "resident-2", sex: "F" })), false, "regra desta fase é F+M");
assert.equal(canFormCouple(datingPerson({ alive: false }), datingPerson({ id: "resident-2", sex: "M" })), false, "morto não namora");
assert.equal(areRelatives(datingPerson({ parentIds: ["resident-2"] }), datingPerson({ id: "resident-2", sex: "M" })), true, "filho(a) e pai/mãe são parentes");
assert.equal(areRelatives(datingPerson({ parentIds: ["resident-50"] }), datingPerson({ id: "resident-2", sex: "M", parentIds: ["resident-50", "resident-51"] })), true, "irmãos (mesmo pai ou mãe) são parentes");
assert.equal(canFormCouple(datingPerson({ parentIds: ["resident-50"] }), datingPerson({ id: "resident-2", sex: "M", parentIds: ["resident-50"] })), false, "irmãos não formam casal");
assert.equal(coupleKey("resident-2", "resident-1"), coupleKey("resident-1", "resident-2"));
assert.equal(datingDueToday("resident-1", "resident-2", 42), datingDueToday("resident-2", "resident-1", 42), "rolagem de namoro é determinística e simétrica");
let datingDayFound = -1;
for (let day = 2; day <= 2 + DATING_ROLL_DAYS; day += 1) {
  if (datingDueToday("resident-1", "resident-2", day)) { datingDayFound = day; break; }
}
assert.ok(datingDayFound > 0, "par elegível encontra seu dia de namoro em até 365 dias");
let separationDayFound = -1;
for (let day = 2; day <= 2 + SEPARATION_ROLL_DAYS; day += 1) {
  if (separationDueToday("resident-1", "resident-2", day)) { separationDayFound = day; break; }
}
assert.ok(separationDayFound > 0, "casal encontra seu dia de separação em até 3650 dias");
assert.equal(separationDueToday("resident-1", "resident-2", 42), separationDueToday("resident-2", "resident-1", 42), "rolagem de separação é determinística e simétrica");

// Migração v9→v10: casais existentes ganham relationshipDay = dia da migração.
const legacyV9 = JSON.parse(JSON.stringify(migratedV9)) as Record<string, unknown>;
legacyV9.version = 9;
for (const resident of legacyV9.residents as Array<Record<string, unknown>>) delete resident.relationshipDay;
const migratedV10 = migrateWorld(legacyV9);
assert.ok(migratedV10, "migração v9→v10 retornou nula");
assert.equal(migratedV10.version, 44);
assert.equal(migratedV10.residents.length, migratedV9.residents.length);
assert.ok(
  migratedV10.residents.filter((r) => r.partnerId).every((r) => r.relationshipDay === migratedV10.day),
  "casal migrado deveria ganhar relationshipDay = dia da migração",
);
assert.ok(
  migratedV10.residents.filter((r) => !r.partnerId).every((r) => r.relationshipDay === undefined),
  "solteiro migrado não deveria ganhar relationshipDay",
);

// Namoro entre casas na simulação: dois solteiros adultos de casas diferentes
// formam casal no dia determinístico do par e um se muda para a casa com vaga.
{
  const datingWorld = createWorld(777);
  const female = datingWorld.residents.find((r) => r.alive && r.sex === "F" && r.ageYears >= 18)!;
  const male = datingWorld.residents.find((r) => r.alive && r.sex === "M" && r.ageYears >= 18 && r.homeId !== female.homeId)!;
  for (const resident of datingWorld.residents) {
    resident.partnerId = undefined;
    resident.relationshipDay = undefined;
    // Isola o par de teste: os outros viram menores para não formar casal da
    // mesma casa antes do namoro entre casas (passo anterior do advanceLife).
    if (resident.id !== female.id && resident.id !== male.id) resident.ageYears = 10;
  }
  let coupleDay = -1;
  for (let day = datingWorld.day + 1; day <= datingWorld.day + 1 + DATING_ROLL_DAYS; day += 1) {
    if (datingDueToday(female.id, male.id, day) && pickDatingPartner(female, datingWorld.residents.filter((r) => r.alive && r.ageYears >= 18 && !r.partnerId), day)?.id === male.id) {
      coupleDay = day;
      break;
    }
  }
  assert.ok(coupleDay > 0, "nenhum dia de namoro do par de teste em 365 dias");
  datingWorld.day = coupleDay;
  const logs: string[] = [];
  advanceLife(datingWorld, (message) => logs.push(message));
  const femaleNow = datingWorld.residents.find((r) => r.id === female.id)!;
  const maleNow = datingWorld.residents.find((r) => r.id === male.id)!;
  assert.equal(femaleNow.partnerId, male.id, "namoro entre casas não formou o casal");
  assert.equal(maleNow.partnerId, female.id);
  assert.equal(femaleNow.relationshipDay, coupleDay);
  assert.equal(femaleNow.homeId, maleNow.homeId, "um dos dois deveria se mudar para a casa do outro (havia vaga)");
  assert.ok(logs.some((message) => message.includes("começaram a namorar")), "evento de namoro não registrado");
}

// Separação na simulação: no dia determinístico do casal, os dois lados limpam.
{
  const splitWorld = createWorld(778);
  const first = splitWorld.residents.find((r) => r.alive && r.partnerId)!;
  const second = splitWorld.residents.find((r) => r.id === first.partnerId)!;
  // Isola o casal de teste: ninguém morre antes da separação e os dois moram
  // em casas diferentes (senão o passo de casal da mesma casa os reuniria no
  // mesmo dia) e o dia escolhido não é dia de namoro do par.
  first.lifespanYears = 999;
  second.lifespanYears = 999;
  first.health = 90;
  second.health = 90;
  const otherHouse = splitWorld.residents.find((r) => r.homeId !== first.homeId && r.id !== second.id)!.homeId;
  second.homeId = otherHouse;
  let splitDay = -1;
  for (let day = splitWorld.day + 1; day <= splitWorld.day + 1 + 2 * SEPARATION_ROLL_DAYS; day += 1) {
    if (separationDueToday(first.id, second.id, day) && !datingDueToday(first.id, second.id, day)) { splitDay = day; break; }
  }
  assert.ok(splitDay > 0, "nenhum dia de separação do casal de teste em 7300 dias");
  splitWorld.day = splitDay;
  const logs: string[] = [];
  advanceLife(splitWorld, (message) => logs.push(message));
  const firstNow = splitWorld.residents.find((r) => r.id === first.id)!;
  const secondNow = splitWorld.residents.find((r) => r.id === second.id)!;
  assert.equal(firstNow.partnerId, undefined, "separação não limpou o parceiro dela");
  assert.equal(secondNow.partnerId, undefined, "separação não limpou o parceiro dele");
  assert.equal(firstNow.relationshipDay, undefined);
  assert.ok(logs.some((message) => message.includes("se separaram")), "evento de separação não registrado");
}

// Kit de roupas (v0.12.0, RF-29): conjunto determinístico por id+geração,
// estilo pela rotina, durabilidade/custo por qualidade.
assert.deepEqual(
  outfitForId("resident-7", 0, { ageYears: 30, hasJob: true }),
  outfitForId("resident-7", 0, { ageYears: 30, hasJob: true }),
  "conjunto é determinístico para o mesmo id+geração",
);
assert.equal(outfitForId("resident-7", 0, { ageYears: 10, hasJob: false }).style, "escolar", "6–17 anos usa roupa escolar");
assert.equal(outfitForId("resident-7", 0, { ageYears: 30, hasJob: true }).style, "trabalho", "quem trabalha usa roupa de trabalho");
assert.equal(outfitDurabilityDays("simples"), 365);
assert.equal(outfitDurabilityDays("boa"), 730);
assert.equal(outfitDurabilityDays("fina"), 1095);
assert.ok(outfitCost(outfitForId("resident-7", 0, { ageYears: 30, hasJob: false })) > 0);
assert.ok(presumedOutfitWearDays("resident-7") >= 0 && presumedOutfitWearDays("resident-7") < 365);

// Migração v10→v11: todo mundo ganha conjunto (geração 0) sem apagar ninguém.
const legacyV10 = JSON.parse(JSON.stringify(migratedV10)) as Record<string, unknown>;
legacyV10.version = 10;
for (const resident of legacyV10.residents as Array<Record<string, unknown>>) delete resident.outfit;
const migratedV11 = migrateWorld(legacyV10);
assert.ok(migratedV11, "migração v10→v11 retornou nula");
assert.equal(migratedV11.version, 44);
assert.equal(migratedV11.residents.length, migratedV10.residents.length);
assert.ok(migratedV11.residents.every((r) => r.outfit && r.outfit.generation === 0), "todo migrado ganha conjunto geração 0");
assert.ok(
  migratedV11.residents.every((r) => r.outfit.top >= 0 && r.outfit.top < 8 && r.outfit.bottom >= 0 && r.outfit.bottom < 8 && r.outfit.shoes >= 0 && r.outfit.shoes < 6),
  "índices de cor dentro das paletas",
);

// Migração v11→v12: resumo do terreno derivado da seed, sem apagar ninguém
// nem trocar o mapa (a cidade atual vira o núcleo da ilha).
const legacyV11 = JSON.parse(JSON.stringify(migratedV11)) as Record<string, unknown>;
legacyV11.version = 11;
delete legacyV11.terrain;
const migratedV12 = migrateWorld(legacyV11);
assert.ok(migratedV12, "migração v11→v12 retornou nula");
assert.equal(migratedV12.version, 44);
assert.equal(migratedV12.seed, migratedV11.seed);
assert.equal(migratedV12.residents.length, migratedV11.residents.length);
assert.equal(migratedV12.terrain.seed, migratedV12.seed);
assert.equal(migratedV12.terrain.metersPerUnit, METERS_PER_UNIT);
assert.equal(migratedV12.terrain.coreKind, "planicie", "núcleo da cidade atual é planície na ilha");
assert.ok(migratedV12.terrain.maxElevationMeters > 100, "ilha tem relevo acima do núcleo");
assert.ok(migratedV12.terrain.seaPercent > 10 && migratedV12.terrain.seaPercent < 90, "ilha cercada por mar sem ser só mar");
assert.deepEqual(migratedV12.terrain, terrainSummaryForSeedSafe(migratedV12.seed));
function terrainSummaryForSeedSafe(seed: number) {
  return summarizeTerrain(generateTerrain(seed));
}

// Zoom por níveis tipo mapa (v0.16.0): faixas contíguas sem buraco, agregado
// longe (cidade ou mais), detalhe perto, limites e largura da tela coerentes
// com a escala 1u = 100 m.
{
  assert.equal(ZOOM_LEVELS[0].id, "arquipelago");
  assert.equal(ZOOM_LEVELS[ZOOM_LEVELS.length - 1].id, "predio");
  for (let i = 1; i < ZOOM_LEVELS.length; i += 1) {
    assert.equal(ZOOM_LEVELS[i].maxViewSize, ZOOM_LEVELS[i - 1].minViewSize, `níveis contíguos em ${ZOOM_LEVELS[i].id}`);
  }
  assert.equal(zoomLevelForViewSize(200).id, "arquipelago");
  assert.equal(zoomLevelForViewSize(100).id, "ilha");
  assert.equal(zoomLevelForViewSize(40).id, "cidade");
  assert.equal(zoomLevelForViewSize(20).id, "bairro");
  assert.equal(zoomLevelForViewSize(8).id, "rua");
  assert.equal(zoomLevelForViewSize(4.5).id, "predio");
  assert.ok(zoomLevelForViewSize(40).aggregate, "na cidade as pessoas são agregadas");
  assert.ok(zoomLevelForViewSize(100).aggregate, "na ilha as pessoas são agregadas");
  assert.ok(!zoomLevelForViewSize(20).aggregate, "no bairro há corpo detalhado");
  assert.equal(clampViewSize(0), MIN_VIEW_SIZE);
  assert.equal(clampViewSize(10000), MAX_VIEW_SIZE);
  assert.equal(clampViewSize(Number.NaN), MIN_VIEW_SIZE);
  assert.equal(viewWidthMeters(10, 2), 4000, "viewSize 10 com tela 2:1 cobre 4 km");
  assert.equal(viewWidthMeters(10, 2), distanceMeters({ x: 0, z: 0 }, { x: 40, z: 0 }));
}

// Desgaste e reposição na virada do dia: adulto com dinheiro compra conjunto
// novo (próxima geração, custo deduzido); adulto sem dinheiro mantém o gasto;
// menor troca sem custo próprio.
{
  const outfitWorld = createWorld(4242);
  const adult = outfitWorld.residents.find((r) => r.alive && r.ageYears >= 18)!;
  adult.money = 10000;
  adult.outfit = { ...adult.outfit, wearDays: outfitDurabilityDays(adult.outfit.quality) - 1 };
  const adultGen = adult.outfit.generation;
  const adultMoney = adult.money;
  const broke = outfitWorld.residents.find((r) => r.alive && r.ageYears >= 18 && r.id !== adult.id)!;
  broke.money = 0;
  broke.outfit = { ...broke.outfit, wearDays: outfitDurabilityDays(broke.outfit.quality) - 1 };
  const brokeGen = broke.outfit.generation;
  const minor = outfitWorld.residents.find((r) => r.alive && r.ageYears >= 18 && r.id !== adult.id && r.id !== broke.id)!;
  minor.ageYears = 10;
  minor.money = 0;
  minor.outfit = { ...minor.outfit, wearDays: outfitDurabilityDays(minor.outfit.quality) - 1 };
  const minorGen = minor.outfit.generation;
  const logs: string[] = [];
  advanceLife(outfitWorld, (message) => logs.push(message));
  assert.equal(adult.outfit.generation, adultGen + 1, "adulto com dinheiro repõe o conjunto gasto");
  assert.equal(adult.outfit.wearDays, 0, "conjunto novo começa com desgaste 0");
  assert.ok(adult.money < adultMoney, "reposição deduz o custo do dinheiro da pessoa");
  assert.equal(broke.outfit.generation, brokeGen, "sem dinheiro, mantém a roupa gasta");
  assert.ok(outfitNeedsReplacement(broke.outfit), "roupa sem reposição segue gasta");
  assert.equal(minor.outfit.generation, minorGen + 1, "menor troca o conjunto sem custo próprio");
  assert.equal(minor.money, 0, "troca do menor não mexe no dinheiro dele");
  assert.ok(logs.some((m) => m.includes("comprou roupa nova")), "compra de roupa registrada no evento");
}

// Pathfinding (v0.13.0, Fase 0 restante): A* em grade contorna os prédios,
// prefere as ruas, chega no destino exato quando ele é livre e nunca termina
// dentro de um obstáculo (fonte da praça).
{
  const segmentSamplesClear = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.2));
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps;
      if (isPositionBlocked(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)) return false;
    }
    return true;
  };
  const from = houseDoor(cityLayout.houses[0]);
  const to = factoryDoor(cityLayout.factories[0]);
  const route = findPath(from, to);
  assert.deepEqual(findPath(from, to), route, "rota é determinística para a mesma origem/destino");
  assert.ok(route.length > 0, "casa→fábrica tem rota");
  assert.deepEqual(route[route.length - 1], to, "destino livre é alcançado exatamente (porta da fábrica)");
  let previous: { x: number; z: number } = from;
  for (const point of route) {
    assert.ok(segmentSamplesClear(previous, point), `trecho até (${point.x.toFixed(1)},${point.z.toFixed(1)}) não atravessa prédio`);
    previous = point;
  }
  const straight = Math.hypot(to.x - from.x, to.z - from.z);
  assert.ok(pathLength(from, route) >= straight - 0.001, "rota não é menor que a reta (geometria)");
  assert.ok(pathLength(from, route) < straight * 2 + 10, "desvio não é absurdo");
  // Par cuja reta cruza a Mina e a Fundição: a rota precisa contornar (mais longa que a reta).
  const crossFrom = { x: -21, z: -8 };
  const crossTo = { x: 0, z: -8 };
  const crossRoute = findPath(crossFrom, crossTo);
  assert.ok(pathLength(crossFrom, crossRoute) > Math.hypot(crossTo.x - crossFrom.x, crossTo.z - crossFrom.z), "reta através de prédios vira contorno");
  let crossPrevious: { x: number; z: number } = crossFrom;
  for (const point of crossRoute) {
    assert.ok(segmentSamplesClear(crossPrevious, point), "contorno não atravessa prédio");
    crossPrevious = point;
  }

  // Toda porta de casa alcança toda porta de fábrica, escola e faculdade.
  const doors = [
    ...cityLayout.factories.map((factory) => factoryDoor(factory)),
    schoolDoor(), collegeDoor(),
    ...cityLayout.houses.map((house) => houseDoor(house)),
  ];
  for (const house of cityLayout.houses) {
    for (const door of doors) {
      const houseRoute = findPath(houseDoor(house), door);
      assert.ok(houseRoute.length > 0, `rota ${house.id} → porta existe`);
      const end = houseRoute[houseRoute.length - 1];
      assert.equal(isPositionBlocked(end.x, end.z), false, `rota ${house.id} termina fora de prédio`);
    }
  }

  // Destino dentro da fonte da praça: a rota termina na área livre mais próxima.
  const fountainRoute = findPath({ x: 0, z: 0 }, cityLayout.plaza);
  const fountainEnd = fountainRoute[fountainRoute.length - 1];
  assert.equal(isPositionBlocked(fountainEnd.x, fountainEnd.z), false, "ninguém anda para dentro da fonte");
  assert.ok(Math.hypot(fountainEnd.x - cityLayout.plaza.x, fountainEnd.z - cityLayout.plaza.z) < 3, "termina encostado na fonte, não longe");

  // Integração: em 12h simuladas, morador andando na cidade nunca fica dentro de prédio.
  const navWorld = createWorld(777);
  for (let tick = 0; tick < 2880; tick += 1) {
    tickWorld(navWorld);
    for (const resident of navWorld.residents) {
      if (!resident.alive || resident.location !== "city") continue;
      assert.equal(
        isPositionBlocked(resident.position.x, resident.position.z), false,
        `${resident.name} dentro de prédio no tick ${tick} (${resident.position.x.toFixed(1)},${resident.position.z.toFixed(1)})`,
      );
    }
  }
}

// Cidade detalhada (v0.14.0, RF-31): detalhe determinístico por casa/fábrica,
// postes fora de prédios e bancos fora da fonte — visual sem campo novo no save.
{
  for (const house of cityLayout.houses) {
    const detail = houseDetailForId(house.id);
    assert.deepEqual(detail, houseDetailForId(house.id), `${house.id}: detalhe estável entre chamadas`);
    assert.ok(HOUSE_WALL_COLORS.includes(detail.wallColor as never), `${house.id}: parede da paleta`);
    assert.ok(HOUSE_ROOF_COLORS.includes(detail.roofColor as never), `${house.id}: telhado da paleta`);
    assert.equal(detail.litWindows.length, 2);
    assert.ok(["round", "pine", "none"].includes(detail.treeKind));
  }
  const details = cityLayout.houses.map((house) => houseDetailForId(house.id));
  assert.ok(details.some((detail) => detail.hasPorch) && details.some((detail) => !detail.hasPorch),
    "casas variam varanda");
  assert.ok(details.some((detail) => detail.hasChimney) && details.some((detail) => detail.treeKind !== "none"),
    "algumas casas têm chaminé e árvore");
  for (const factory of cityLayout.factories) {
    const detail = factoryDetailForId(factory.id);
    assert.deepEqual(detail, factoryDetailForId(factory.id), `${factory.id}: detalhe estável`);
    assert.ok(detail.crateCount >= 2 && detail.crateCount <= 3, `${factory.id}: caixas na doca`);
    assert.equal(detail.litSideWindows.length, 2);
  }
  const lamps = streetLampPositions();
  assert.ok(lamps.length >= 12, "ruas têm postes suficientes");
  for (const lamp of lamps) {
    assert.equal(isInsideFootprint(lamp.x, lamp.z, 0.35), false, `poste fora de prédio (${lamp.x},${lamp.z})`);
    assert.ok(Math.abs(lamp.x) <= cityLayout.width / 2 && Math.abs(lamp.z) <= cityLayout.depth / 2);
  }
  const benches = plazaBenchPositions();
  assert.equal(benches.length, 4);
  for (const bench of benches) {
    assert.equal(isInsideFootprint(bench.x, bench.z, 0.35), false, "banco fora da fonte");
    const distance = Math.hypot(bench.x - cityLayout.plaza.x, bench.z - cityLayout.plaza.z);
    assert.ok(distance > 1.5 && distance < 2.4, "banco ao redor da fonte");
  }
}

// Cidade detalhada parte 2 (v0.18.0, RF-31): garagem/pintura por casa, pontos de
// ônibus e lixeiras fora de prédios, quadrazinha sem sobrepor nenhum footprint.
{
  const details = cityLayout.houses.map((house) => houseDetailForId(house.id));
  assert.ok(details.some((detail) => detail.hasGarage) && details.some((detail) => !detail.hasGarage),
    "algumas casas têm garagem e outras não");
  assert.ok(details.some((detail) => detail.paintWorn) && details.some((detail) => !detail.paintWorn),
    "algumas casas estão com pintura gasta e outras não");
  for (const detail of details) {
    assert.ok(detail.garageSide === -1 || detail.garageSide === 1, "lado da garagem válido");
  }
  const stops = busStopPositions();
  assert.equal(stops.length, 3, "três pontos de ônibus");
  for (const stop of stops) {
    assert.equal(isInsideFootprint(stop.x, stop.z, 0.8), false, `ponto fora de prédio (${stop.x},${stop.z})`);
    assert.ok(Number.isFinite(stop.angle), "ponto tem rotação");
  }
  const bins = trashBinPositions();
  assert.equal(bins.length, 7, "quatro lixeiras na praça e uma por ponto de ônibus");
  for (const bin of bins) {
    assert.equal(isInsideFootprint(bin.x, bin.z, 0.5), false, `lixeira fora de prédio (${bin.x},${bin.z})`);
  }
  const court = sportsCourtRect();
  assert.ok(court.width >= 6 && court.depth >= 3.5, "quadra tem tamanho jogável");
  const courtCorners = [
    { x: court.x - court.width / 2, z: court.z - court.depth / 2 },
    { x: court.x + court.width / 2, z: court.z - court.depth / 2 },
    { x: court.x - court.width / 2, z: court.z + court.depth / 2 },
    { x: court.x + court.width / 2, z: court.z + court.depth / 2 },
    { x: court.x, z: court.z },
  ];
  for (const corner of courtCorners) {
    assert.equal(isInsideFootprint(corner.x, corner.z, 0.3), false,
      `quadra fora de prédio (${corner.x},${corner.z})`);
  }
}

// Cidade detalhada parte 3 (v0.25.0, RF-31): toldo/ar-condicionado por casa,
// placas de rua nos cantos do cruzamento, parquinho a leste da praça e píer
// com barco ao sul — tudo fora dos footprints, sem campo novo no save.
{
  const details = cityLayout.houses.map((house) => houseDetailForId(house.id));
  assert.ok(details.some((detail) => detail.hasAwning) && details.some((detail) => !detail.hasAwning),
    "algumas casas têm toldo e outras não");
  assert.ok(details.some((detail) => detail.hasAirConditioner) && details.some((detail) => !detail.hasAirConditioner),
    "algumas casas têm ar-condicionado e outras não");
  for (const detail of details) {
    assert.ok(AWNING_COLORS.includes(detail.awningColor as never), "cor do toldo da paleta");
  }
  const signs = streetSignPositions();
  assert.equal(signs.length, 4, "quatro placas de rua no cruzamento central");
  for (const sign of signs) {
    assert.equal(isInsideFootprint(sign.x, sign.z, 0.5), false, `placa fora de prédio (${sign.x},${sign.z})`);
    assert.ok(Number.isFinite(sign.angle), "placa tem rotação");
    assert.ok(Math.abs(sign.x) > 1.5 && Math.abs(sign.z) > 1.5, "placa no canto do cruzamento");
  }
  const playground = playgroundRect();
  assert.ok(playground.width >= 3 && playground.depth >= 2.4, "parquinho tem tamanho jogável");
  const playgroundCorners = [
    { x: playground.x - playground.width / 2, z: playground.z - playground.depth / 2 },
    { x: playground.x + playground.width / 2, z: playground.z - playground.depth / 2 },
    { x: playground.x - playground.width / 2, z: playground.z + playground.depth / 2 },
    { x: playground.x + playground.width / 2, z: playground.z + playground.depth / 2 },
    { x: playground.x, z: playground.z },
  ];
  for (const corner of playgroundCorners) {
    assert.equal(isInsideFootprint(corner.x, corner.z, 0.3), false,
      `parquinho fora de prédio (${corner.x},${corner.z})`);
  }
  const pier = pierLayout();
  assert.ok(pier.zEnd > pier.zStart && pier.width > 0, "píer tem comprimento e largura");
  assert.equal(pier.zStart, cityLayout.depth / 2, "píer começa na borda sul da cidade");
  assert.ok(pier.boat.z > pier.zEnd, "barco ancorado além do fim do píer, no mar");
  assert.equal(isInsideFootprint(pier.x, pier.zStart + 0.5, 0.3), false, "píer fora dos footprints");
  assert.equal(isInsideFootprint(pier.boat.x, pier.boat.z, 0.3), false, "barco fora dos footprints");
}

// Portaria de fábrica + vegetação por altitude (v0.32.0, RF-31/RF-32):
// guarita ao lado da porta de cada fábrica, fora dos footprints e do lado da
// rua; vegetação do entorno determinística, fora da laje/da água/dos prédios,
// com o tipo coerente com o terreno do ponto e densidade por qualidade.
{
  for (const factory of cityLayout.factories) {
    const gatehouse = factoryGatehouseForId(factory.id);
    assert.deepEqual(factoryGatehouseForId(factory.id), gatehouse, "portaria determinística por fábrica");
    assert.ok(gatehouse.side === -1 || gatehouse.side === 1, "guarita tem lado válido");
    const pos = factoryGatehousePosition(factory);
    assert.equal(isInsideFootprint(pos.x, pos.z, 0.3), false,
      `portaria da ${factory.id} fora dos footprints (${pos.x},${pos.z})`);
    assert.ok(Math.abs(pos.z) < Math.abs(factory.z), "portaria entre a fábrica e a rua");
    assert.ok(Math.abs(pos.x - factory.x) > 2, "portaria ao lado da porta, não na frente dela");
  }
  assert.equal(vegetationDensityForQuality("baixo"), 0.4, "baixo poda a vegetação para 40%");
  assert.equal(vegetationDensityForQuality("medio"), 0.7, "médio poda a vegetação para 70%");
  assert.equal(vegetationDensityForQuality("alto"), 1, "alto mostra toda a vegetação");

  const scatter = vegetationScatterForSeed(20261211);
  assert.deepEqual(vegetationScatterForSeed(20261211), scatter, "mesma seed, mesmo espalhamento");
  assert.equal(scatter.length, VEGETATION_SCATTER_COUNT, `espalhamento completo: ${scatter.length} pés`);
  const grid = generateTerrain(20261211);
  const kinds = new Set<string>();
  for (let i = 0; i < scatter.length; i += 1) {
    const item = scatter[i];
    kinds.add(item.kind);
    assert.ok(Math.abs(item.x) > 28 || Math.abs(item.z) > 21, `pé ${i} fora da laje da cidade`);
    assert.equal(isInsideFootprint(item.x, item.z, 0.5), false, `pé ${i} fora de prédio`);
    assert.ok(item.scale >= 0.7 && item.scale <= 1.4, `pé ${i} com escala 0,7–1,4`);
    const sample = terrainAt(grid, item.x, item.z);
    assert.notEqual(sample.kind, "mar", `pé ${i} nunca no mar`);
    assert.equal(sample.waterBody, "nenhuma", `pé ${i} nunca em rio/lago`);
    const expected = sample.kind === "praia"
      ? "palm"
      : sample.kind === "colina" || sample.kind === "montanha"
        ? "pine"
        : sample.kind === "vale"
          ? "round"
          : sample.vegetation === "floresta"
            ? "round"
            : "bush";
    assert.equal(item.kind, expected, `pé ${i} com tipo do terreno (${sample.kind}/${sample.vegetation})`);
    for (let j = 0; j < i; j += 1) {
      assert.ok(Math.hypot(item.x - scatter[j].x, item.z - scatter[j].z) >= 1.4,
        `pés ${i} e ${j} com espaçamento mínimo`);
    }
  }
  assert.ok(kinds.has("round") && kinds.has("bush"), "planície tem redonda e arbusto");
  assert.ok(kinds.has("pine"), "colina/montanha tem pinheiro");
  assert.notDeepEqual(vegetationScatterForSeed(777), scatter, "seed diferente, espalhamento diferente");
}

// Clima visual (v0.26.0, RF-31): determinístico por dia+seed, faixas de
// intensidade por tipo, neblina encurta a vista e chuva só quando chove.
{
  assert.deepEqual(weatherForDay(40, 20261211), weatherForDay(40, 20261211), "mesmo dia+seed, mesmo clima");
  assert.deepEqual(weatherForDay(40, 20261211), weatherForDay(40, 20261211), "clima estável entre chamadas");
  const counts: Record<string, number> = {};
  for (let day = 0; day < 2000; day += 1) {
    const weather = weatherForDay(day, 20261211);
    counts[weather.kind] = (counts[weather.kind] ?? 0) + 1;
    assert.equal(weather.label, WEATHER_LABELS[weather.kind], "rótulo do clima");
    if (weather.kind === "clear") assert.equal(weather.intensity, 0, "limpo sem intensidade");
    if (weather.kind === "cloudy") assert.ok(weather.intensity >= 0.3 && weather.intensity <= 0.8, "nublado 0,3–0,8");
    if (weather.kind === "rain") assert.ok(weather.intensity >= 0.4 && weather.intensity <= 1, "chuva 0,4–1");
    if (weather.kind === "fog") assert.ok(weather.intensity >= 0.4 && weather.intensity <= 1, "neblina 0,4–1");
    assert.ok(rainDropCountFor(weather) === 0 || weather.kind === "rain", "gotas só na chuva");
    const factor = fogFactorFor(weather);
    assert.ok(factor > 0 && factor <= 1, "fator de neblina em (0,1]");
  }
  assert.ok((counts.clear ?? 0) > 900 && (counts.clear ?? 0) < 1300, `limpo é o mais comum: ${counts.clear}`);
  assert.ok((counts.rain ?? 0) > 150 && (counts.fog ?? 0) > 80, "chuva e neblina aparecem");
  assert.ok(fogFactorFor({ kind: "fog", intensity: 1, label: "neblina" }) < fogFactorFor({ kind: "rain", intensity: 0.4, label: "chuva" }), "neblina fecha mais que chuva fraca");
  assert.ok(fogFactorFor({ kind: "clear", intensity: 0, label: "limpo" }) === 1, "limpo não altera a vista");
  assert.ok(rainDropCountFor({ kind: "rain", intensity: 1, label: "chuva" }) > rainDropCountFor({ kind: "rain", intensity: 0.4, label: "chuva" }), "chuva forte tem mais gotas");
  assert.equal(rainDropCountFor({ kind: "fog", intensity: 1, label: "neblina" }), 0, "neblina sem gotas");
}

// Mundo/escala (v0.15.0, Fase 0.5): escala fixa, ilha determinística por seed,
// núcleo construível preservado e custo de obra por terreno.
{
  assert.equal(METERS_PER_UNIT, 100);
  assert.equal(distanceMeters({ x: 0, z: 0 }, { x: 1, z: 0 }), 100, "1 unidade = 100 m");
  assert.equal(formatDistance(350), "350 m");
  assert.equal(formatDistance(1800), "1,8 km");
  assert.equal(travelTimeMinutes(5000, "pe"), 60, "5 km a pé a 5 km/h = 60 min");
  assert.equal(travelTimeMinutes(15000, "bicicleta"), 60, "15 km de bicicleta a 15 km/h = 60 min");
  const commute = walkingMinutesBetween(houseDoor(cityLayout.houses[0]), factoryDoor(cityLayout.factories[0]));
  assert.ok(commute > 5 && commute < 60, `deslocamento casa→fábrica coerente: ${commute} min a pé`);

  const grid = generateTerrain(20261211);
  assert.deepEqual(generateTerrain(20261211).heightsMeters, grid.heightsMeters, "mesma seed, mesma ilha");
  assert.notDeepEqual(generateTerrain(777).heightsMeters, grid.heightsMeters, "seed diferente, ilha diferente");
  const summary = summarizeTerrain(grid);
  assert.equal(summary.islandWidthKm, 36);
  assert.equal(summary.islandDepthKm, 26);
  assert.equal(summary.coreKind, "planicie");
  assert.ok(summary.maxElevationMeters > 180, "ilha tem montanha");
  assert.ok(summary.seaPercent > 20 && summary.seaPercent < 80, "mar ao redor sem engolir a ilha");

  const center = terrainAt(grid, 0, 0);
  assert.equal(center.kind, "planicie", "cidade atual fica na planície do núcleo");
  assert.equal(center.buildable, true);
  assert.ok(center.buildCostMultiplier >= 1 && center.buildCostMultiplier < 1.4, `núcleo barato de construir: ${center.buildCostMultiplier}×`);
  assert.ok(center.floodRisk < 0.4, `núcleo com risco de inundação baixo: ${center.floodRisk}`);
  assert.equal(terrainAt(grid, -170, -120).kind, "mar", "canto do mapa é mar aberto");
  assert.ok(elevationAt(grid, -170, -120) < 0);
  assert.equal(terrainAt(grid, -170, -120).buildable, false, "mar não é construível");

  // Toda a cidade atual (lotes, casas, fábricas, escola, faculdade) é construível.
  for (const lot of gridSeedLots()) {
    const sample = terrainAt(grid, lot.x, lot.z);
    assert.equal(sample.buildable, true, `lote ${lot.id} construível`);
    assert.ok(sample.buildCostMultiplier >= 1 && sample.buildCostMultiplier < 1.6, `lote ${lot.id} custo são: ${sample.buildCostMultiplier}×`);
  }
  for (const house of cityLayout.houses) {
    assert.equal(terrainAt(grid, house.x, house.z).buildable, true, `${house.id} em terreno construível`);
  }

  // Terreno difícil custa mais: pico da ilha × núcleo, e praia alaga mais que o núcleo.
  const peak = terrainAt(grid, summary.peakX, summary.peakZ);
  assert.ok(peak.elevationMeters >= 180, "pico classificado como montanha pela elevação");
  assert.ok(peak.buildCostMultiplier > center.buildCostMultiplier * 1.8, `montanha custa mais que planície (${peak.buildCostMultiplier}× vs ${center.buildCostMultiplier}×)`);
  let beachFlood = -1;
  for (let row = 0; row < grid.rows && beachFlood < 0; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const sample = terrainAt(grid, (col + 0.5) * grid.cellUnits - grid.widthUnits / 2, (row + 0.5) * grid.cellUnits - grid.depthUnits / 2);
      if (sample.kind === "praia") { beachFlood = sample.floodRisk; break; }
    }
  }
  assert.ok(beachFlood > center.floodRisk, "praia alaga mais que o núcleo");
  assert.ok(beachFlood >= 0, "ilha tem praia");

  // Mundo novo já nasce na v12 com o resumo da sua seed.
  assert.equal(createWorld(555).version, 44);
  assert.equal(createWorld(555).terrain.seed, 555);
}

// Opções visuais (v0.17.0, RF-32): padrões, normalização defensiva do
// localStorage e tetos de qualidade — preferência da tela, fora do save.
{
  assert.deepEqual(normalizeViewOptions(null), DEFAULT_VIEW_OPTIONS, "nada guardado = padrões");
  assert.deepEqual(normalizeViewOptions(undefined), DEFAULT_VIEW_OPTIONS);
  assert.deepEqual(normalizeViewOptions("lixo"), DEFAULT_VIEW_OPTIONS);
  assert.deepEqual(
    normalizeViewOptions({ quality: "alto", showNames: false, showResources: true, showDetail: false }),
    {
      quality: "alto", showNames: false, showResources: true, showDetail: false,
      theme: "dia",
      showLandUse: false, showTransport: false, showLandPrice: false,
      showWorks: false, showAlerts: false,
    },
    "opções válidas passam intactas (camadas de mapa ausentes usam o padrão desligado)",
  );
  assert.deepEqual(
    normalizeViewOptions({ quality: "ultra", showNames: "sim", showResources: 1 }),
    DEFAULT_VIEW_OPTIONS,
    "campo inválido volta ao padrão sem lançar",
  );
  assert.equal(pixelRatioForQuality("baixo", 3), 1, "baixo fixa 1×");
  assert.equal(pixelRatioForQuality("medio", 3), 1.5, "médio teto 1,5×");
  assert.equal(pixelRatioForQuality("medio", 1.25), 1.25, "médio respeita dpr menor");
  assert.equal(pixelRatioForQuality("alto", 3), 2, "alto teto 2×");
  assert.equal(pixelRatioForQuality("alto", 0), 1, "dpr inválido cai para 1");
  assert.equal(shadowsEnabledForQuality("baixo"), false, "baixo desliga sombras");
  assert.equal(shadowsEnabledForQuality("medio"), true);
  assert.equal(shadowsEnabledForQuality("alto"), true);
  // Opção visual não entra no save: mundo novo continua v13 com os mesmos campos.
  assert.equal(createWorld(999).version, 44);
}
// Desempenho (v0.19.0): nota pura, desfechos de revisão, migração v12→v13 e
// revisão trimestral na simulação (promoção, negociação, advertências, demissão).
{
  assert.ok(performanceScoreFor({ diligence: 0.95, health: 95, workedDays: 80, skippedDays: 2 }) >= 85, "diligente e presente tira nota alta");
  assert.ok(performanceScoreFor({ diligence: 0.3, health: 40, workedDays: 5, skippedDays: 40 }) < 40, "faltoso e doente tira nota baixa");
  assert.equal(
    performanceScoreFor({ diligence: 0.6, health: 80, workedDays: 0, skippedDays: 0 }),
    performanceScoreFor({ diligence: 0.6, health: 80, workedDays: 0, skippedDays: 0 }),
    "sem dias registrados a nota é determinística (presença neutra)",
  );
  assert.equal(performanceBandFor(90), "excelente");
  assert.equal(performanceBandFor(70), "bom");
  assert.equal(performanceBandFor(50), "regular");
  assert.equal(performanceBandFor(30), "ruim");
  assert.equal(performanceBandFor(10), "critico");
  assert.deepEqual(performanceReviewFor(90, 0.3, 2), { kind: "promocao", wageFactor: 1.1, nextWarnings: 0, fired: false });
  assert.deepEqual(performanceReviewFor(70, 0.8, 0), { kind: "aumento-negociado", wageFactor: 1.05, nextWarnings: 0, fired: false });
  assert.deepEqual(performanceReviewFor(70, 0.3, 1), { kind: "mantido", wageFactor: 1, nextWarnings: 0, fired: false });
  assert.deepEqual(performanceReviewFor(50, 0.9, 2), { kind: "mantido", wageFactor: 1, nextWarnings: 0, fired: false });
  assert.deepEqual(performanceReviewFor(30, 0.5, 0), { kind: "advertencia", wageFactor: 1, nextWarnings: 1, fired: false });
  assert.deepEqual(performanceReviewFor(30, 0.5, 1), { kind: "rebaixamento-salarial", wageFactor: 0.9, nextWarnings: 2, fired: false });
  assert.deepEqual(performanceReviewFor(30, 0.5, 2), { kind: "demissao", wageFactor: 0, nextWarnings: 3, fired: true });
  const presumedA = presumedPerformanceForId("resident-1", 0.8, 90);
  assert.equal(presumedA, presumedPerformanceForId("resident-1", 0.8, 90), "desempenho presumido é determinístico");
  assert.ok(presumedA >= 0 && presumedA <= 100);

  // Migração v12→v13: desempenho presumido, contadores zerados, ninguém apagado.
  const legacyV12 = createWorld(4242);
  (legacyV12 as { version: number }).version = 12;
  for (const resident of legacyV12.residents) {
    delete (resident as Partial<typeof resident>).performance;
    delete (resident as Partial<typeof resident>).lastReviewDay;
    delete (resident as Partial<typeof resident>).workedDaysSinceReview;
    delete (resident as Partial<typeof resident>).skippedDaysSinceReview;
    delete (resident as Partial<typeof resident>).performanceWarnings;
  }
  const migratedV13 = migrateWorld(JSON.parse(JSON.stringify(legacyV12)));
  assert.ok(migratedV13, "save v12 migra para v13");
  assert.equal(migratedV13.version, 44);
  assert.equal(migratedV13.residents.length, legacyV12.residents.length, "ninguém some na migração v13");
  assert.ok(migratedV13.residents.every((r) => r.performance >= 0 && r.performance <= 100 && r.performanceWarnings === 0 && r.workedDaysSinceReview === 0));

  // Revisão trimestral: empregada excelente sobe salário; empregada ruim acumula.
  const reviewWorld = createWorld(777);
  const star = reviewWorld.residents.find((r) => r.alive && r.jobFactoryId !== "")!;
  star.personality.diligence = 0.98;
  star.health = 98;
  star.workedDaysSinceReview = 85;
  star.skippedDaysSinceReview = 0;
  star.lastReviewDay = reviewWorld.day - PERFORMANCE_REVIEW_DAYS;
  const starWageBefore = star.wagePerHour;
  const reviewLog: string[] = [];
  advancePerformanceReviews(reviewWorld, (message) => reviewLog.push(message));
  assert.ok(star.performance >= 80, `estrela tira nota de promoção (${star.performance})`);
  assert.ok(star.wagePerHour > starWageBefore, "promoção aumenta o salário");
  assert.equal(star.workedDaysSinceReview, 0, "contadores zeram após a revisão");
  assert.equal(star.lastReviewDay, reviewWorld.day);

  const slacker = reviewWorld.residents.find((r) => r.alive && r.jobFactoryId !== "" && r.id !== star.id)!;
  slacker.personality.diligence = 0.05;
  slacker.health = 25;
  slacker.workedDaysSinceReview = 2;
  slacker.skippedDaysSinceReview = 60;
  slacker.lastReviewDay = reviewWorld.day - PERFORMANCE_REVIEW_DAYS;
  slacker.performanceWarnings = 2;
  const slackerFactory = slacker.jobFactoryId;
  advancePerformanceReviews(reviewWorld, (message) => reviewLog.push(message));
  assert.ok(slacker.performance < 45, `nota baixa de advertência (${slacker.performance})`);
  assert.equal(slacker.jobFactoryId, "", "3ª advertência seguida demite");
  assert.equal(slacker.wagePerHour, 0);
  assert.ok(reviewLog.some((m) => m.includes("demitido")), "demissão registrada no log");
  assert.ok(slackerFactory !== "");
}

// Candidatura, prova e turno (v0.20.0): regras puras, migração v13→v14,
// reprovação com cooldown e nova tentativa, turno por pessoa+fábrica.
{
  assert.equal(examThresholdFor("ajudante"), 35);
  assert.equal(examThresholdFor("operador"), 50);
  assert.equal(examThresholdFor("tecnico"), 60);
  assert.equal(examThresholdFor("especialista"), 70);
  const strongExam = { id: "resident-1", factoryId: "componentes", day: 10, diligence: 0.95, profession: "tecnico" as const, requiredProfession: "tecnico" as const };
  assert.equal(examScoreFor(strongExam), examScoreFor(strongExam), "nota da prova é determinística para a mesma tentativa");
  assert.ok(examPassed(examScoreFor(strongExam), "tecnico"), "diligência alta com profissão à altura passa na prova de técnico");
  const weakExam = { id: "resident-1", factoryId: "montadora", day: 10, diligence: 0.05, profession: "ajudante" as const, requiredProfession: "especialista" as const };
  assert.ok(!examPassed(examScoreFor(weakExam), "especialista"), "diligência mínima e profissão abaixo da exigência reprova");
  assert.ok(examScoreFor(weakExam) >= 0 && examScoreFor(weakExam) <= 100);
  assert.equal(applicationDueToday("resident-1", 7), applicationDueToday("resident-1", 7), "dia de candidatura é determinístico");
  let dueDays = 0;
  for (let day = 1; day <= 30; day += 1) if (applicationDueToday("resident-1", day)) dueDays += 1;
  assert.ok(dueDays >= 5, `candidatura espontânea deveria voltar em até 3 dias (veio ${dueDays} em 30)`);

  // Turno: determinístico, janelas e prêmio.
  assert.equal(shiftForId("resident-3", "mina"), shiftForId("resident-3", "mina"), "turno é determinístico por pessoa+fábrica");
  const shiftCounts = { manha: 0, tarde: 0, noite: 0 };
  for (let index = 1; index <= 100; index += 1) shiftCounts[shiftForId(`resident-${index}`, "mina")] += 1;
  assert.equal(shiftCounts.manha + shiftCounts.tarde + shiftCounts.noite, 100);
  assert.ok(shiftCounts.manha > shiftCounts.tarde && shiftCounts.manha > shiftCounts.noite, `manhã deveria ser o turno comum (${JSON.stringify(shiftCounts)})`);
  assert.equal(isShiftWorkTime("manha", 8), true);
  assert.equal(isShiftWorkTime("manha", 7.9), false);
  assert.equal(isShiftWorkTime("manha", 17), false);
  assert.equal(isShiftWorkTime("tarde", 11), true);
  assert.equal(isShiftWorkTime("tarde", 10.9), false);
  assert.equal(isShiftWorkTime("tarde", 19), false);
  assert.equal(isShiftWorkTime("noite", 19), true);
  assert.equal(isShiftWorkTime("noite", 2), true);
  assert.equal(isShiftWorkTime("noite", 3), false);
  assert.equal(isShiftWorkTime("noite", 12), false);
  assert.equal(hoursIntoShift("manha", 10), 2);
  assert.equal(hoursIntoShift("noite", 21), 2);
  assert.equal(hoursIntoShift("noite", 1), 6);
  assert.equal(wageForShift(100, "manha"), 100);
  assert.ok(wageForShift(100, "tarde") > 100 && wageForShift(100, "noite") > wageForShift(100, "tarde"), "tarde/noite pagam prêmio sobre a manhã");

  // Migração v13→v14: turno determinístico e ficha de prova zerada, sem apagar ninguém.
  const legacyV13 = createWorld(3131);
  (legacyV13 as { version: number }).version = 13;
  for (const resident of legacyV13.residents) {
    delete (resident as Partial<typeof resident>).shift;
    delete (resident as Partial<typeof resident>).applicationDay;
    delete (resident as Partial<typeof resident>).examAttempts;
    delete (resident as Partial<typeof resident>).examCooldownUntilDay;
    delete (resident as Partial<typeof resident>).lastExamScore;
    delete (resident as Partial<typeof resident>).lastExamFactoryId;
  }
  const migratedV14 = migrateWorld(JSON.parse(JSON.stringify(legacyV13)));
  assert.ok(migratedV14, "save v13 migra para v14");
  assert.equal(migratedV14.version, 44);
  assert.equal(migratedV14.residents.length, legacyV13.residents.length, "ninguém some na migração v14");
  assert.ok(migratedV14.residents.every((r) => ["manha", "tarde", "noite"].includes(r.shift) && r.examAttempts === 0 && r.examCooldownUntilDay === 0 && r.lastExamScore === 0 && r.lastExamFactoryId === ""));

  // Reprovação: diligência mínima nunca passa na prova de técnico; ganha
  // cooldown de 30 dias e pode tentar de novo quando a espera acaba.
  const failWorld = createWorld(2020);
  for (const resident of failWorld.residents) {
    resident.ageYears = 10;
    resident.jobFactoryId = "";
    resident.wagePerHour = 0;
  }
  const failingCandidate = failWorld.residents[0];
  failingCandidate.ageYears = 30;
  failingCandidate.profession = "tecnico";
  failingCandidate.personality.diligence = 0.05;
  const failLog: string[] = [];
  for (let attemptDay = 0; attemptDay < 30 && failingCandidate.examAttempts === 0; attemptDay += 1) {
    advanceJobMarket(failWorld, (message) => failLog.push(message));
    if (failingCandidate.examAttempts === 0) failWorld.day += 1;
  }
  assert.ok(failingCandidate.examAttempts >= 1, "candidato deveria se candidatar e fazer a prova");
  assert.equal(failingCandidate.jobFactoryId, "", "reprovado não é contratado");
  assert.ok(failingCandidate.lastExamScore < examThresholdFor("tecnico"), `nota de reprovação (${failingCandidate.lastExamScore}) abaixo do limiar`);
  assert.equal(failingCandidate.examCooldownUntilDay, failingCandidate.applicationDay + EXAM_COOLDOWN_DAYS, "reprovação entra em cooldown de 30 dias");
  assert.ok(failLog.some((m) => m.includes("não passou na prova")), "reprovação registrada no log");
  const attemptsAfterFirst = failingCandidate.examAttempts;
  failWorld.day = failingCandidate.examCooldownUntilDay;
  for (let attemptDay = 0; attemptDay < 30 && failingCandidate.examAttempts === attemptsAfterFirst; attemptDay += 1) {
    advanceJobMarket(failWorld, (message) => failLog.push(message));
    if (failingCandidate.examAttempts === attemptsAfterFirst) failWorld.day += 1;
  }
  assert.ok(failingCandidate.examAttempts > attemptsAfterFirst, "após o cooldown, candidato tenta a prova de novo");
  assert.equal(failingCandidate.jobFactoryId, "", "diligência mínima segue reprovando nas novas tentativas");
}

// Moradias e conservação (v0.21.0, Fase 3): regras puras, migração v14→v15,
// decadência diária e reforma paga pelo morador adulto mais rico.
{
  // Condição inicial e decadência determinísticas, dentro das faixas.
  for (const house of cityLayout.houses) {
    const condition = initialHouseConditionForId(house.id);
    assert.equal(condition, initialHouseConditionForId(house.id), "condição inicial é determinística");
    assert.ok(condition >= 55 && condition <= 95, `condição inicial de ${house.id} em 55–95 (${condition})`);
    const decay = houseDecayPerDayForId(house.id);
    assert.equal(decay, houseDecayPerDayForId(house.id), "decadência é determinística");
    assert.ok(decay >= 0.04 && decay <= 0.1, `decadência de ${house.id} em 0,04–0,10/dia (${decay})`);
  }
  const houseConditions = cityLayout.houses.map((house) => initialHouseConditionForId(house.id));
  assert.ok(new Set(houseConditions).size >= 3, `casas nascem com condições variadas (${houseConditions.join(",")})`);

  // Custo por ponto faltante e faixas.
  assert.equal(renovationCostFor(100), 0);
  assert.equal(renovationCostFor(35), 390);
  assert.ok(renovationCostFor(10) > renovationCostFor(35) && renovationCostFor(35) > renovationCostFor(90));
  assert.equal(houseBandFor(95), "boa");
  assert.equal(houseBandFor(50), "regular");
  assert.equal(houseBandFor(40), "ruim");
  assert.equal(houseBandFor(RENOVATION_THRESHOLD), "crítica");
  assert.equal(clampHouseCondition(3), HOUSE_CONDITION_FLOOR);
  assert.equal(clampHouseCondition(140), 100);
  const record = createHouseRecord("casa-9", 12);
  assert.equal(record.lastRenovationDay, 12);
  assert.equal(record.renovations, 0);

  // Migração v14→v15: as 6 casas ganham registro sem apagar ninguém; save
  // já na v15 mantém a conservação guardada.
  const legacyV14 = createWorld(4242);
  (legacyV14 as { version: number }).version = 14;
  delete (legacyV14 as Partial<typeof legacyV14>).houses;
  const migratedV15 = migrateWorld(JSON.parse(JSON.stringify(legacyV14)));
  assert.ok(migratedV15, "save v14 migra para v15");
  assert.equal(migratedV15.version, 44, "migração leva o save à versão atual");
  assert.equal(migratedV15.residents.length, legacyV14.residents.length, "ninguém some na migração v15");
  assert.deepEqual(migratedV15.houses.map((house) => house.id), cityLayout.houses.map((house) => house.id));
  assert.ok(migratedV15.houses.every((house) => house.condition >= 55 && house.condition <= 95 && house.renovations === 0));
  migratedV15.houses[0].condition = 42.5;
  migratedV15.houses[0].renovations = 3;
  migratedV15.houses[0].lastRenovationDay = 77;
  const remigratedV15 = migrateWorld(JSON.parse(JSON.stringify(migratedV15)));
  assert.ok(remigratedV15);
  assert.equal(remigratedV15.houses[0].condition, 42.5, "condição guardada é preservada na remigração");
  assert.equal(remigratedV15.houses[0].renovations, 3);
  assert.equal(remigratedV15.houses[0].lastRenovationDay, 77);

  // Reforma com material e mão de obra (v0.34.0): regras puras.
  assert.deepEqual(renovationMaterialFor(0), { metal: 0, components: 0 });
  assert.deepEqual(renovationMaterialFor(65), { metal: 5, components: 4 });
  assert.deepEqual(renovationMaterialFor(100), { metal: 7, components: 5 });
  assert.equal(renovationDurationFor(0), 0);
  assert.equal(renovationDurationFor(5), 2, "reforma mínima de 2 dias");
  assert.equal(renovationDurationFor(65), 7);
  assert.equal(renovationDurationFor(100), 10, "reforma máxima de 10 dias");
  assert.equal(
    renovationMaterialCostFor({ metal: 5, components: 4 }),
    5 * RENOVATION_METAL_PRICE + 4 * RENOVATION_COMPONENTS_PRICE,
  );
  assert.equal(renovationLaborCostFor(7), 7 * RENOVATION_LABOR_PER_DAY);
  assert.equal(
    renovationTotalCostFor(65),
    renovationMaterialCostFor({ metal: 5, components: 4 }) + 7 * RENOVATION_LABOR_PER_DAY,
  );
  assert.equal(renovationConditionFor(35, 0), 35);
  assert.equal(renovationConditionFor(35, 50), 67.5);
  assert.equal(renovationConditionFor(35, 100), 100);
  assert.ok(isHouseUnderRenovation({ renovationStartedDay: 10, renovationProgress: 42 }));
  assert.ok(!isHouseUnderRenovation({ renovationStartedDay: 0, renovationProgress: 100 }));
  assert.ok(!isHouseUnderRenovation({ renovationStartedDay: 10, renovationProgress: 100 }));

  // Reforma paga por etapas: casa abaixo do limiar abre uma obra — o
  // material sai do estoque real das fábricas (metal da Fundição,
  // componentes da fábrica de Componentes) e a mão de obra é paga dia a
  // dia; a condição sobe gradualmente até 100 no fim da obra.
  const housingWorld = createWorld(777);
  const targetHouse = housingWorld.houses[0];
  const payer = housingWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(payer, "mundo inicial tem adulto para pagar a reforma");
  for (const resident of housingWorld.residents) {
    resident.money = 0;
    if (resident.id !== payer.id) resident.ageYears = Math.min(resident.ageYears, 10);
    resident.homeId = targetHouse.id;
  }
  payer.ageYears = 40;
  payer.money = 10000;
  const foundry = housingWorld.factories.find((factory) => factory.id === "fundicao")!;
  const componentsFactory = housingWorld.factories.find((factory) => factory.id === "componentes")!;
  foundry.inventory.metal = 10;
  componentsFactory.inventory.components = 10;
  targetHouse.condition = 34.5;
  const decay = houseDecayPerDayForId(targetHouse.id);
  const conditionAfterDecay = Math.max(HOUSE_CONDITION_FLOOR, 34.5 - decay);
  const missing = 100 - conditionAfterDecay;
  const expectedMaterial = renovationMaterialFor(missing);
  const expectedDuration = renovationDurationFor(missing);
  const expectedMaterialCost = renovationMaterialCostFor(expectedMaterial);
  const housingLog: string[] = [];
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  assert.equal(targetHouse.renovationStartedDay, housingWorld.day, "reforma começa no dia atual");
  assert.equal(targetHouse.renovationProgress, 0, "reforma começa em 0%");
  assert.equal(targetHouse.renovationStartCondition, conditionAfterDecay);
  assert.equal(targetHouse.renovationDurationDays, expectedDuration);
  assert.equal(targetHouse.renovationMaterialMetal, expectedMaterial.metal);
  assert.equal(targetHouse.renovationMaterialComponents, expectedMaterial.components);
  assert.equal(targetHouse.renovationMaterialCost, expectedMaterialCost);
  assert.equal(targetHouse.renovations, 0, "reforma em andamento ainda não conta como feita");
  assert.equal(payer.money, 10000 - expectedMaterialCost, "morador mais rico paga o material no início");
  assert.equal(foundry.inventory.metal, 10 - expectedMaterial.metal, "metal sai do estoque da Fundição");
  assert.equal(componentsFactory.inventory.components, 10 - expectedMaterial.components, "componentes saem do estoque da fábrica");
  assert.ok(housingLog.some((m) => m.includes("começou a reforma")), "início da reforma registrado no log");

  // A obra avança um dia de cada vez, com mão de obra paga diariamente.
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  assert.equal(targetHouse.renovationProgress, Math.floor((3 * 100) / expectedDuration), "3 dias pagos avançam a obra");
  assert.equal(
    targetHouse.condition,
    renovationConditionFor(conditionAfterDecay, targetHouse.renovationProgress),
    "condição sobe junto com o progresso",
  );
  assert.equal(targetHouse.renovationLaborPaidTotal, 3 * RENOVATION_LABOR_PER_DAY);
  assert.equal(payer.money, 10000 - expectedMaterialCost - 3 * RENOVATION_LABOR_PER_DAY);

  // Sem saldo no meio da obra, ela pausa (sem decair nem avançar).
  payer.money = 0;
  const pausedProgress = targetHouse.renovationProgress;
  const pausedCondition = targetHouse.condition;
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  assert.equal(targetHouse.renovationProgress, pausedProgress, "sem saldo a obra pausa");
  assert.equal(targetHouse.condition, pausedCondition, "casa em reforma não decai na pausa");
  payer.money = 1000;
  advanceHousing(housingWorld, (message) => housingLog.push(message));
  assert.ok(targetHouse.renovationProgress > pausedProgress, "com saldo a obra retoma");

  // A obra termina exatamente após os dias de obra pagos: condição 100,
  // contador de reformas e campos da reforma limpos.
  let guard = 0;
  while (targetHouse.renovationProgress < 100 && guard < 30) {
    advanceHousing(housingWorld, (message) => housingLog.push(message));
    guard += 1;
  }
  assert.equal(targetHouse.renovationProgress, 100, "obra termina em 100%");
  assert.equal(targetHouse.condition, 100, "reforma devolve a casa à condição 100");
  assert.equal(targetHouse.renovations, 1);
  assert.equal(targetHouse.lastRenovationDay, housingWorld.day);
  // Os campos da reforma são limpos ao terminar; o total pago fica no log.
  assert.equal(targetHouse.renovationLaborPaidTotal, 0, "campos da reforma são limpos ao terminar");
  assert.ok(
    housingLog.some((m) => m.includes(`mão de obra R$ ${expectedDuration * RENOVATION_LABOR_PER_DAY}`)),
    "log da reforma registra a mão de obra total paga",
  );
  assert.equal(targetHouse.renovationStartedDay, 0, "campos da reforma são limpos ao terminar");
  // Mão de obra total da obra: 3 dias pagos antes da pausa (do saldo inicial)
  // + os demais dias pagos do saldo de R$ 1.000 após a retomada.
  assert.equal(payer.money, 1000 - (expectedDuration - 3) * RENOVATION_LABOR_PER_DAY, "mão de obra total sai do bolso do morador");
  assert.ok(housingLog.some((m) => m.includes("terminou a reforma")), "término da reforma registrado no log");

  // Sem material em estoque, a reforma nem começa (a casa só decai).
  targetHouse.condition = 20;
  foundry.inventory.metal = 0;
  payer.money = 10000;
  const noMaterialLog: string[] = [];
  advanceHousing(housingWorld, (message) => noMaterialLog.push(message));
  assert.equal(targetHouse.renovationStartedDay, 0, "sem metal no estoque não há reforma");
  assert.ok(targetHouse.condition < 20, "sem material a casa só decai");
  assert.equal(targetHouse.renovations, 1, "sem material não há reforma nova");
  assert.ok(!noMaterialLog.some((m) => m.includes("reforma")), "sem material nenhum evento de reforma");

  // Sem saldo: a casa segue degradando até o piso, sem reforma nem gasto.
  foundry.inventory.metal = 10;
  payer.money = 0;
  const noPayLog: string[] = [];
  advanceHousing(housingWorld, (message) => noPayLog.push(message));
  assert.ok(targetHouse.condition < 20 && targetHouse.condition >= HOUSE_CONDITION_FLOOR, "sem saldo a casa só decai");
  assert.equal(targetHouse.renovations, 1, "sem saldo não há reforma nova");
  assert.ok(!noPayLog.some((m) => m.includes("reforma")), "sem saldo nenhum evento de reforma");
  targetHouse.condition = HOUSE_CONDITION_FLOOR + 0.01;
  advanceHousing(housingWorld, (message) => noPayLog.push(message));
  assert.equal(targetHouse.condition, HOUSE_CONDITION_FLOOR, "condição para no piso");

  // Casa acima do limiar só decai (sem cobrar ninguém).
  const soundHouse = housingWorld.houses[1];
  soundHouse.condition = 80;
  const beforeDecay = soundHouse.condition;
  advanceHousing(housingWorld, (message) => noPayLog.push(message));
  assert.equal(soundHouse.condition, beforeDecay - houseDecayPerDayForId(soundHouse.id));

  // Migração v24→v25: casas ganham os campos da reforma zerados; reforma em
  // andamento guardada é preservada na remigração.
  const legacyV24 = createWorld(4344);
  (legacyV24 as { version: number }).version = 24;
  for (const house of legacyV24.houses) {
    delete (house as Partial<typeof house>).renovationStartedDay;
    delete (house as Partial<typeof house>).renovationProgress;
    delete (house as Partial<typeof house>).renovationStartCondition;
    delete (house as Partial<typeof house>).renovationDurationDays;
    delete (house as Partial<typeof house>).renovationMaterialMetal;
    delete (house as Partial<typeof house>).renovationMaterialComponents;
    delete (house as Partial<typeof house>).renovationLaborPaidTotal;
    delete (house as Partial<typeof house>).renovationMaterialCost;
  }
  const migratedV25 = migrateWorld(JSON.parse(JSON.stringify(legacyV24)));
  assert.ok(migratedV25, "save v24 migra para v25");
  assert.equal(migratedV25.version, 44);
  assert.ok(
    migratedV25.houses.every((house) => house.renovationStartedDay === 0 && house.renovationProgress === 100),
    "save antigo começa sem reforma em andamento",
  );
  migratedV25.houses[0].renovationStartedDay = 50;
  migratedV25.houses[0].renovationProgress = 42;
  migratedV25.houses[0].renovationStartCondition = 30;
  migratedV25.houses[0].renovationDurationDays = 7;
  migratedV25.houses[0].renovationMaterialMetal = 5;
  migratedV25.houses[0].renovationMaterialComponents = 4;
  migratedV25.houses[0].renovationLaborPaidTotal = 75;
  migratedV25.houses[0].renovationMaterialCost = 330;
  const remigratedV25 = migrateWorld(JSON.parse(JSON.stringify(migratedV25)));
  assert.ok(remigratedV25);
  assert.equal(remigratedV25.houses[0].renovationProgress, 42, "reforma em andamento é preservada na remigração");
  assert.equal(remigratedV25.houses[0].renovationLaborPaidTotal, 75);
  assert.equal(remigratedV25.houses[0].renovationMaterialCost, 330);
}

// Pedreiro da reforma (v0.35.0, Fase 3): a mão de obra tem um rosto — um
// morador adulto da casa trabalha no canteiro das 8h às 17h, recebe a diária
// de R$ 25 (o dinheiro circula na cidade) e ganha experiência a cada reforma.
{
  // Regras puras: horário de obra e escolha do pedreiro.
  assert.equal(isBuilderWorkTime(8), true);
  assert.equal(isBuilderWorkTime(12), true);
  assert.equal(isBuilderWorkTime(16.99), true);
  assert.equal(isBuilderWorkTime(17), false);
  assert.equal(isBuilderWorkTime(7.99), false);
  assert.equal(isBuilderWorkTime(23), false);
  assert.equal(isBuilderWorkTime(Number.NaN), false);
  const builderCandidates = [
    { id: "resident-2", alive: true, ageYears: 30, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 20 },
    { id: "resident-1", alive: true, ageYears: 40, homeId: "casa-1", jobFactoryId: "", wagePerHour: 0 },
    { id: "resident-3", alive: true, ageYears: 25, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 12 },
    { id: "resident-4", alive: true, ageYears: 10, homeId: "casa-1", jobFactoryId: "", wagePerHour: 0 },
    { id: "resident-5", alive: false, ageYears: 50, homeId: "casa-1", jobFactoryId: "", wagePerHour: 0 },
    { id: "resident-6", alive: true, ageYears: 35, homeId: "casa-2", jobFactoryId: "", wagePerHour: 0 },
  ];
  assert.equal(pickRenovationBuilder(builderCandidates, "casa-1"), "resident-1", "desempregado da casa primeiro");
  assert.equal(
    pickRenovationBuilder(builderCandidates.filter((candidate) => candidate.id !== "resident-1"), "casa-1"),
    "resident-3",
    "sem desempregado, o de menor salário",
  );
  assert.equal(pickRenovationBuilder(builderCandidates, "casa-2"), "resident-6");
  assert.equal(pickRenovationBuilder(builderCandidates, "casa-9"), null, "sem adulto na casa não há pedreiro");
  assert.equal(
    pickRenovationBuilder([
      { id: "resident-b", alive: true, ageYears: 30, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 15 },
      { id: "resident-a", alive: true, ageYears: 30, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 15 },
    ], "casa-1"),
    "resident-a",
    "empate de salário resolve por id",
  );

  // advanceHousing com pedreiro: o pagador paga a diária e o pedreiro recebe.
  const builderWorld = createWorld(778);
  const builderHouse = builderWorld.houses[0];
  const builderPayer = builderWorld.residents[0];
  const builder = builderWorld.residents[1];
  for (const resident of builderWorld.residents) {
    resident.money = 0;
    resident.homeId = builderHouse.id;
    resident.ageYears = 10;
  }
  builderPayer.ageYears = 40;
  builderPayer.money = 10000;
  builder.ageYears = 30;
  builder.money = 100;
  builder.jobFactoryId = ""; // desempregado: é o pedreiro, não o pagador
  const builderFoundry = builderWorld.factories.find((factory) => factory.id === "fundicao")!;
  const builderComponents = builderWorld.factories.find((factory) => factory.id === "componentes")!;
  builderFoundry.inventory.metal = 10;
  builderComponents.inventory.components = 10;
  builderHouse.condition = 34.5;
  const builderDecay = houseDecayPerDayForId(builderHouse.id);
  const builderConditionAfterDecay = Math.max(HOUSE_CONDITION_FLOOR, 34.5 - builderDecay);
  const builderMissing = 100 - builderConditionAfterDecay;
  const builderDuration = renovationDurationFor(builderMissing);
  const builderMaterialCost = renovationMaterialCostFor(renovationMaterialFor(builderMissing));
  const builderLog: string[] = [];
  advanceHousing(builderWorld, (message) => builderLog.push(message));
  assert.equal(builderHouse.renovationBuilderId, builder.id, "pedreiro escolhido no início da obra");
  assert.equal(builderPayer.money, 10000 - builderMaterialCost, "pagador paga só o material no início");
  assert.equal(builder.money, 100, "pedreiro ainda não recebeu diária no dia do início");
  assert.ok(builderLog.some((m) => m.includes(`pedreiro: ${builder.name}`)), "início da reforma nomeia o pedreiro");

  // Um dia de obra: o pagador paga R$ 25 e o pedreiro recebe R$ 25.
  advanceHousing(builderWorld, (message) => builderLog.push(message));
  assert.equal(builderPayer.money, 10000 - builderMaterialCost - RENOVATION_LABOR_PER_DAY);
  assert.equal(builder.money, 100 + RENOVATION_LABOR_PER_DAY, "diária vai para o pedreiro, não some da cidade");
  assert.equal(builderHouse.renovationLaborPaidTotal, RENOVATION_LABOR_PER_DAY);

  // A obra termina: o pedreiro ganha experiência e o dinheiro ficou na cidade.
  let builderGuard = 0;
  while (builderHouse.renovationProgress < 100 && builderGuard < 30) {
    advanceHousing(builderWorld, (message) => builderLog.push(message));
    builderGuard += 1;
  }
  assert.equal(builderHouse.renovationProgress, 100);
  assert.equal(builder.builderRenovations, 1, "reforma concluída conta na ficha do pedreiro");
  assert.equal(builder.money, 100 + builderDuration * RENOVATION_LABOR_PER_DAY, "pedreiro recebeu todas as diárias");
  assert.equal(builderPayer.money, 10000 - builderMaterialCost - builderDuration * RENOVATION_LABOR_PER_DAY);
  assert.equal(builderHouse.renovationBuilderId, null, "pedreiro é limpo ao terminar a obra");
  assert.ok(builderLog.some((m) => m.includes("terminou a reforma") && m.includes(builder.name)), "término nomeia o pedreiro");

  // Pedreiro inválido no meio da obra (morreu): reescolhe no dia seguinte.
  builderHouse.condition = 20;
  builderFoundry.inventory.metal = 10;
  builderComponents.inventory.components = 10;
  advanceHousing(builderWorld, (message) => builderLog.push(message));
  assert.equal(builderHouse.renovationBuilderId, builder.id, "nova obra reescolhe o mesmo pedreiro");
  builder.alive = false;
  advanceHousing(builderWorld, (message) => builderLog.push(message));
  assert.equal(builderHouse.renovationBuilderId, builderPayer.id, "pedreiro morto é substituído pelo outro adulto");
  assert.ok(builderHouse.renovationProgress > 0, "a obra continua com o novo pedreiro");

  // Migração v25→v26: casas ganham o pedreiro zerado; pedreiro e contador
  // guardados são preservados na remigração.
  const legacyV25 = createWorld(4345);
  (legacyV25 as { version: number }).version = 25;
  for (const house of legacyV25.houses) {
    delete (house as Partial<typeof house>).renovationBuilderId;
  }
  for (const resident of legacyV25.residents) {
    delete (resident as Partial<typeof resident>).builderRenovations;
  }
  const migratedV26 = migrateWorld(JSON.parse(JSON.stringify(legacyV25)));
  assert.ok(migratedV26, "save v25 migra para v26");
  assert.equal(migratedV26.version, 44);
  assert.ok(migratedV26.houses.every((house) => house.renovationBuilderId === null), "save antigo começa sem pedreiro");
  assert.ok(migratedV26.residents.every((resident) => resident.builderRenovations === 0), "save antigo começa sem reforma de pedreiro");
  migratedV26.houses[0].renovationBuilderId = migratedV26.residents[1].id;
  migratedV26.residents[1].builderRenovations = 3;
  const remigratedV26 = migrateWorld(JSON.parse(JSON.stringify(migratedV26)));
  assert.ok(remigratedV26);
  assert.equal(remigratedV26.houses[0].renovationBuilderId, migratedV26.residents[1].id, "pedreiro guardado é preservado");
  assert.equal(remigratedV26.residents[1].builderRenovations, 3, "contador de pedreiro é preservado");

  // Rotina do pedreiro: em horário de obra ele vai ao canteiro em vez da
  // fábrica, sem contar falta nem receber salário de fábrica naquele dia.
  const routineWorld = createWorld(779);
  const routineHouse = routineWorld.houses[0];
  const routineBuilder = routineWorld.residents[1];
  for (const resident of routineWorld.residents) {
    resident.homeId = routineHouse.id;
  }
  routineBuilder.ageYears = 30;
  routineBuilder.homeId = routineHouse.id;
  routineBuilder.shift = "manha";
  routineBuilder.needs.energy = 90;
  routineBuilder.needs.hunger = 90;
  routineBuilder.needs.fun = 80;
  routineBuilder.needs.social = 80;
  routineBuilder.state = "idle";
  routineBuilder.location = "home";
  const routineDoor = homeDoor(houseLotById(routineHouse.id)!);
  routineBuilder.position = { ...routineDoor };
  routineBuilder.nextDecisionTick = routineWorld.tick;
  routineHouse.renovationStartedDay = routineWorld.day;
  routineHouse.renovationProgress = 10;
  routineHouse.renovationDurationDays = 7;
  routineHouse.renovationStartCondition = 30;
  routineHouse.renovationBuilderId = routineBuilder.id;
  routineWorld.minuteOfDay = 10 * 60;
  const routineLog: string[] = [];
  let routineGuard = 0;
  while ((routineBuilder.state as string) !== "building" && routineGuard < 60) {
    tickResidents(routineWorld, (message) => routineLog.push(message));
    routineGuard += 1;
  }
  assert.equal(routineBuilder.state, "building", "pedreiro chega ao canteiro em horário de obra");
  assert.equal(routineBuilder.thought, "reformando a casa");
  assert.equal(routineBuilder.location, "home", "canteiro é na própria casa");
  assert.equal(routineBuilder.skippedWorkDays, 0, "obra não conta como falta");
  assert.ok(!routineLog.some((message) => message.startsWith(`${routineBuilder.name} matou`)), "obra não registra falta no log");
}

// Pedreiro como profissão formal (v0.39.0, Fase 3): 3 reformas concluídas sem
// diploma de técnico/faculdade formalizam o ofício — nível de operador,
// multiplicador 1,2×, prioridade na escolha do pedreiro e salário ajustado.
{
  // Regras puras: formalização por experiência; diploma mantém precedência.
  const baseState = { educationLevel: "concluido" as const, higherTrack: "nenhum" as const, higherDays: 0 };
  assert.equal(professionFor({ ...baseState, builderRenovations: 0 }), "operador");
  assert.equal(professionFor({ ...baseState, builderRenovations: 2 }), "operador", "2 reformas ainda não formalizam");
  assert.equal(professionFor({ ...baseState, builderRenovations: 3 }), "pedreiro", "3 reformas formalizam o ofício");
  assert.equal(professionFor({ ...baseState, builderRenovations: 10 }), "pedreiro");
  assert.equal(professionFor({ educationLevel: "nenhum", higherTrack: "nenhum", higherDays: 0, builderRenovations: 3 }), "pedreiro", "sem o médio também formaliza");
  assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "tecnico", higherDays: TECNICO_COMPLETION_DAYS, builderRenovations: 5 }), "tecnico", "diploma de técnico mantém precedência");
  assert.equal(professionFor({ educationLevel: "concluido", higherTrack: "faculdade", higherDays: FACULDADE_COMPLETION_DAYS, builderRenovations: 5 }), "especialista", "diploma de faculdade mantém precedência");
  assert.equal(PEDREIRO_FORMALIZATION_RENOVATIONS, 3);
  assert.equal(isFormalBuilder("pedreiro"), true);
  assert.equal(isFormalBuilder("operador"), false);
  assert.equal(wageMultiplierForProfession("pedreiro"), 1.2, "pedreiro ganha 1,2×");
  assert.equal(professionTier("pedreiro"), 1, "pedreiro tem nível de operador");
  assert.equal(meetsProfessionRequirement("pedreiro", "ajudante"), true);
  assert.equal(meetsProfessionRequirement("pedreiro", "operador"), true, "pedreiro atende posto de operador");
  assert.equal(meetsProfessionRequirement("pedreiro", "tecnico"), false, "pedreiro não atende posto de técnico");
  assert.equal(wageAfterProfessionChange(100, "operador", "pedreiro"), 120, "salário sobe 1,0→1,2 na formalização");

  // Escolha do pedreiro: o formal passa na frente do desempregado.
  const formalCandidates = [
    { id: "resident-2", alive: true, ageYears: 30, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 20, profession: "operador" as const },
    { id: "resident-1", alive: true, ageYears: 40, homeId: "casa-1", jobFactoryId: "", wagePerHour: 0, profession: "ajudante" as const },
    { id: "resident-3", alive: true, ageYears: 25, homeId: "casa-1", jobFactoryId: "mina", wagePerHour: 12, profession: "pedreiro" as const },
  ];
  assert.equal(pickRenovationBuilder(formalCandidates, "casa-1"), "resident-3", "pedreiro formal primeiro, mesmo empregado");
  assert.equal(
    pickRenovationBuilder(formalCandidates.filter((candidate) => candidate.id !== "resident-3"), "casa-1"),
    "resident-1",
    "sem formal, volta a valer desempregado primeiro",
  );

  // Integração: a 3ª reforma concluída formaliza na hora, com salário maior.
  const formalWorld = createWorld(780);
  const formalHouse = formalWorld.houses[0];
  const formalPayer = formalWorld.residents[0];
  const formalBuilder = formalWorld.residents[1];
  for (const resident of formalWorld.residents) {
    resident.money = 0;
    resident.homeId = formalHouse.id;
    resident.ageYears = 10;
  }
  formalPayer.ageYears = 40;
  formalPayer.money = 100000;
  formalBuilder.ageYears = 30;
  formalBuilder.money = 100;
  formalBuilder.jobFactoryId = ""; // desempregado: é o pedreiro, não o pagador
  formalBuilder.profession = "operador";
  formalBuilder.wagePerHour = 10;
  formalBuilder.builderRenovations = 2; // falta 1 para formalizar
  formalBuilder.educationLevel = "concluido";
  formalBuilder.higherTrack = "nenhum";
  formalBuilder.higherDays = 0;
  const formalFoundry = formalWorld.factories.find((factory) => factory.id === "fundicao")!;
  const formalComponents = formalWorld.factories.find((factory) => factory.id === "componentes")!;
  formalFoundry.inventory.metal = 100;
  formalComponents.inventory.components = 100;
  formalHouse.condition = 34.5;
  const formalLog: string[] = [];
  advanceHousing(formalWorld, (message) => formalLog.push(message));
  let formalGuard = 0;
  while (formalHouse.renovationProgress < 100 && formalGuard < 30) {
    advanceHousing(formalWorld, (message) => formalLog.push(message));
    formalGuard += 1;
  }
  assert.equal(formalBuilder.builderRenovations, 3);
  assert.equal(formalBuilder.profession, "pedreiro", "3ª reforma formaliza na hora");
  assert.equal(formalBuilder.wagePerHour, 12, "salário ajustado 10 → 12 (×1,2)");
  assert.ok(formalLog.some((message) => message.includes("virou pedreiro(a) formal")), "formalização registrada no log");

  // Migração v29→v30: quem já tem 3+ reformas sem diploma formaliza; com
  // diploma mantém a profissão; "pedreiro" guardado é preservado.
  const legacyV29 = createWorld(4346);
  (legacyV29 as { version: number }).version = 29;
  const migBuilder = legacyV29.residents[0];
  migBuilder.profession = "ajudante";
  migBuilder.builderRenovations = 3;
  migBuilder.higherTrack = "nenhum";
  migBuilder.higherDays = 0;
  migBuilder.educationLevel = "concluido";
  const migTech = legacyV29.residents[1];
  migTech.profession = "tecnico";
  migTech.builderRenovations = 5;
  migTech.higherTrack = "tecnico";
  migTech.higherDays = TECNICO_COMPLETION_DAYS;
  const migJunior = legacyV29.residents[2];
  migJunior.profession = "operador";
  migJunior.builderRenovations = 2;
  migJunior.higherTrack = "nenhum";
  migJunior.higherDays = 0;
  const migratedV30 = migrateWorld(JSON.parse(JSON.stringify(legacyV29)));
  assert.ok(migratedV30, "save v29 migra para v30");
  assert.equal(migratedV30.version, 44);
  assert.equal(migratedV30.residents[0].profession, "pedreiro", "3 reformas formalizam na migração");
  assert.equal(migratedV30.residents[1].profession, "tecnico", "diploma mantém precedência na migração");
  assert.equal(migratedV30.residents[2].profession, "operador", "2 reformas não formalizam");
  assert.equal(migratedV30.residents[0].builderRenovations, 3, "contador preservado");
}

// Aluguel mensal das moradias (v0.22.0, Fase 3): regras puras por faixa de
// condição, migração v15→v16 e cobrança no dia 1º dividida entre adultos.
{
  assert.equal(monthlyRentFor(90), Math.round(RENT_BASE_PER_MONTH * 1.2), "casa boa paga ×1,2");
  assert.equal(monthlyRentFor(50), RENT_BASE_PER_MONTH, "casa regular paga a base");
  assert.equal(monthlyRentFor(40), Math.round(RENT_BASE_PER_MONTH * 0.85), "casa ruim paga ×0,85");
  assert.equal(monthlyRentFor(35), Math.round(RENT_BASE_PER_MONTH * 0.7), "casa crítica paga ×0,7");
  assert.ok(monthlyRentFor(90) > monthlyRentFor(50) && monthlyRentFor(50) > monthlyRentFor(40) && monthlyRentFor(40) > monthlyRentFor(35));
  assert.equal(rentShareFor(300, 2), 150);
  assert.equal(rentShareFor(301, 2), 151, "divisão arredonda para cima");
  assert.equal(rentShareFor(300, 0), 0, "sem adultos ninguém paga");
  const freshRecord = createHouseRecord("casa-9", 12);
  assert.equal(freshRecord.rentArrears, 0);
  assert.equal(freshRecord.lastRentDay, 12);
  assert.equal(freshRecord.rentPaidTotal, 0);

  // Migração v15→v16: casas ganham o controle de aluguel zerado; save já na
  // v16 mantém atraso, última cobrança e total pago que guardou.
  const legacyV15 = createWorld(4343);
  (legacyV15 as { version: number }).version = 15;
  for (const house of legacyV15.houses) {
    delete (house as Partial<typeof house>).rentArrears;
    delete (house as Partial<typeof house>).lastRentDay;
    delete (house as Partial<typeof house>).rentPaidTotal;
  }
  const migratedV16 = migrateWorld(JSON.parse(JSON.stringify(legacyV15)));
  assert.ok(migratedV16, "save v15 migra para v16");
  assert.equal(migratedV16.version, 44);
  assert.equal(migratedV16.residents.length, legacyV15.residents.length, "ninguém some na migração v16");
  assert.ok(migratedV16.houses.every((house) => house.rentArrears === 0 && house.rentPaidTotal === 0 && house.lastRentDay === migratedV16.day));
  migratedV16.houses[0].rentArrears = 175;
  migratedV16.houses[0].lastRentDay = 40;
  migratedV16.houses[0].rentPaidTotal = 900;
  const remigratedV16 = migrateWorld(JSON.parse(JSON.stringify(migratedV16)));
  assert.ok(remigratedV16);
  assert.equal(remigratedV16.houses[0].rentArrears, 175, "atraso guardado é preservado na remigração");
  assert.equal(remigratedV16.houses[0].lastRentDay, 40);
  assert.equal(remigratedV16.houses[0].rentPaidTotal, 900);

  // Cobrança no dia 1º (dia 32 = 1º de fevereiro): 2 adultos dividem o
  // aluguel da casa regular (R$ 300 → R$ 150 cada), sem cobrar duas vezes.
  const rentWorld = createWorld(888);
  const rentHouse = rentWorld.houses[0];
  rentHouse.condition = 50;
  rentHouse.lastRentDay = 1;
  rentWorld.day = 32;
  const adults = rentWorld.residents.filter((resident) => resident.ageYears >= 18).slice(0, 2);
  assert.equal(adults.length, 2, "mundo inicial tem 2 adultos para o teste");
  for (const resident of rentWorld.residents) {
    resident.homeId = rentHouse.id;
    resident.money = 0;
    if (!adults.includes(resident)) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  for (const adult of adults) {
    adult.ageYears = 40;
    adult.money = 1000;
  }
  const rentLog: string[] = [];
  advanceRent(rentWorld, (message) => rentLog.push(message));
  assert.equal(rentHouse.lastRentDay, 32, "cobrança registrada no dia 1º");
  assert.equal(rentHouse.rentArrears, 0, "aluguel quitado");
  assert.equal(rentHouse.rentPaidTotal, 300);
  assert.ok(adults.every((adult) => adult.money === 850), "cada adulto paga metade");
  assert.ok(rentLog.some((m) => m.includes("pagou R$ 300 de aluguel")), "pagamento registrado no log");
  advanceRent(rentWorld, (message) => rentLog.push(message));
  assert.equal(rentHouse.rentPaidTotal, 300, "mesmo dia não cobra duas vezes");
  assert.ok(rentWorld.houses.slice(1).every((house) => house.rentArrears === 0), "casa vazia não é cobrada");

  // Fora do dia 1º não há cobrança.
  rentWorld.day = 33;
  advanceRent(rentWorld, (message) => rentLog.push(message));
  assert.equal(rentHouse.lastRentDay, 32, "dia 33 não cobra");

  // Sem saldo suficiente: paga o que tem (nunca negativo) e o resto vira atraso.
  rentHouse.lastRentDay = 32;
  rentWorld.day = 60; // 1º de março (31 + 28 dias)
  adults[0].money = 50;
  adults[1].money = 0;
  advanceRent(rentWorld, (message) => rentLog.push(message));
  assert.equal(adults[0].money, 0, "paga até zerar, nunca negativo");
  assert.equal(rentHouse.rentArrears, 250, "resto vira atraso");
  assert.equal(rentHouse.rentPaidTotal, 350);
  assert.ok(rentLog.some((m) => m.includes("ainda deve R$ 250")), "atraso parcial registrado");

  // Sem adulto morador: nada é pago e o mês inteiro vira atraso.
  for (const adult of adults) adult.ageYears = 10;
  rentHouse.lastRentDay = 60;
  rentWorld.day = 91; // 1º de abril (31 + 28 + 31 dias)
  adults[0].money = 1000;
  advanceRent(rentWorld, (message) => rentLog.push(message));
  assert.equal(rentHouse.rentArrears, 550, "mês sem adulto soma inteiro ao atraso");
  assert.equal(adults[0].money, 1000, "menor não paga aluguel");
  assert.ok(rentLog.some((m) => m.includes("não pagou o aluguel")), "não pagamento registrado");
}

// Compra de moradia (v0.23.0, Fase 3): preço por faixa, migração v16→v17,
// compra pelo adulto morador mais rico sem atraso, isenção de aluguel e
// transferência de posse quando o dono morre ou sai.
{
  assert.equal(purchasePriceFor(90), Math.round(HOUSE_PURCHASE_BASE * 1.2), "casa boa custa ×1,2");
  assert.equal(purchasePriceFor(50), HOUSE_PURCHASE_BASE, "casa regular custa a base");
  assert.equal(purchasePriceFor(40), Math.round(HOUSE_PURCHASE_BASE * 0.85), "casa ruim custa ×0,85");
  assert.equal(purchasePriceFor(35), Math.round(HOUSE_PURCHASE_BASE * 0.7), "casa crítica custa ×0,7");
  const fresh = createHouseRecord("casa-9", 12);
  assert.equal(fresh.ownerId, null, "casa nova nasce alugada");
  assert.equal(fresh.boughtDay, 0);
  assert.equal(fresh.purchaseTotal, 0);

  // Migração v16→v17: save antigo segue alugado, sem apagar ninguém; save
  // já na v17 mantém dono, dia e preço guardados.
  const legacyV16 = createWorld(3131);
  (legacyV16 as { version: number }).version = 16;
  for (const house of legacyV16.houses) delete (house as Partial<typeof house>).ownerId;
  const migratedV17 = migrateWorld(JSON.parse(JSON.stringify(legacyV16)));
  assert.ok(migratedV17, "save v16 migra para v17");
  assert.equal(migratedV17.version, 44, "migração leva o save à versão atual");
  assert.equal(migratedV17.residents.length, legacyV16.residents.length, "ninguém some na migração v17");
  assert.ok(migratedV17.houses.every((house) => house.ownerId === null && house.boughtDay === 0 && house.purchaseTotal === 0), "save antigo segue alugado");
  const donor = migratedV17.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(donor, "mundo migrado tem adulto");
  migratedV17.houses[0].ownerId = donor.id;
  migratedV17.houses[0].boughtDay = 44;
  migratedV17.houses[0].purchaseTotal = 9000;
  const remigratedV17 = migrateWorld(JSON.parse(JSON.stringify(migratedV17)));
  assert.ok(remigratedV17);
  assert.equal(remigratedV17.houses[0].ownerId, donor.id, "posse guardada é preservada na remigração");
  assert.equal(remigratedV17.houses[0].boughtDay, 44);
  assert.equal(remigratedV17.houses[0].purchaseTotal, 9000);

  // Compra: adulto morador mais rico, sem atraso, paga o preço exato e a
  // casa fica isenta de aluguel no dia 1º seguinte.
  const buyWorld = createWorld(2026);
  const buyHouse = buyWorld.houses[0];
  const buyer = buyWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(buyer, "mundo de compra tem adulto");
  for (const resident of buyWorld.residents) {
    resident.money = 0;
    if (resident.id !== buyer.id) resident.ageYears = Math.min(resident.ageYears, 10);
    resident.homeId = buyHouse.id;
  }
  buyer.ageYears = 40;
  buyHouse.condition = 50;
  buyHouse.rentArrears = 0;
  // O preço agora é o valor de mercado (tabela × localização do lote).
  const buyLot = houseLotById(buyHouse.id);
  const buyMultiplier = buyLot ? terrainAt(generateTerrain(2026), buyLot.x, buyLot.z).buildCostMultiplier : 1;
  const price = houseValueFor(50, 1, buyMultiplier);
  buyer.money = price + 500;
  const buyLog: string[] = [];
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(buyHouse.ownerId, buyer.id, "morador mais rico vira dono");
  assert.equal(buyHouse.boughtDay, buyWorld.day);
  assert.equal(buyHouse.purchaseTotal, price);
  assert.equal(buyer.money, 500, "comprador paga o preço exato do próprio dinheiro");
  assert.ok(buyLog.some((m) => m.includes("comprou a casa")), "compra registrada no log");
  buyWorld.day = 32; // 01/02 do ano 1
  buyHouse.lastRentDay = 1;
  const ownedRentLog: string[] = [];
  advanceRent(buyWorld, (message) => ownedRentLog.push(message));
  assert.equal(buyHouse.rentArrears, 0, "casa própria não gera aluguel");
  assert.equal(buyHouse.lastRentDay, 32, "cobrança avança sem cobrar");
  assert.ok(!ownedRentLog.some((m) => m.includes("aluguel")), "casa própria não anuncia aluguel");

  // Com atraso, ninguém compra (mesmo com saldo).
  const arrearsHouse = buyWorld.houses[1];
  arrearsHouse.ownerId = null;
  arrearsHouse.rentArrears = 100;
  arrearsHouse.condition = 50;
  buyer.homeId = arrearsHouse.id;
  buyer.money = price + 5000;
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(arrearsHouse.ownerId, null, "casa com atraso não é comprada");

  // Sem saldo para o preço, também não compra (nem à vista, nem com a
  // entrada do financiamento — aqui o saldo não cobre nem a entrada).
  arrearsHouse.rentArrears = 0;
  const arrearsLot = houseLotById(arrearsHouse.id);
  const arrearsMultiplier = arrearsLot ? terrainAt(generateTerrain(2026), arrearsLot.x, arrearsLot.z).buildCostMultiplier : 1;
  const arrearsPrice = houseValueFor(50, 1, arrearsMultiplier);
  buyer.money = financingTermsFor(arrearsPrice).downPayment - 1;
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(arrearsHouse.ownerId, null, "sem saldo nem para a entrada não compra");

  // Dono morre: posse passa ao adulto morador mais rico; sem adulto, volta
  // a alugada (preço zerado).
  buyer.money = price + 5000;
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(arrearsHouse.ownerId, buyer.id, "compra após quitar o atraso");
  const heir = buyWorld.residents.find((resident) => resident.id !== buyer.id);
  assert.ok(heir, "existe segundo morador");
  heir.ageYears = 35;
  heir.money = 10;
  heir.homeId = arrearsHouse.id;
  buyer.alive = false;
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(arrearsHouse.ownerId, heir.id, "posse passa ao adulto morador mais rico");
  heir.alive = false;
  advancePurchases(buyWorld, (message) => buyLog.push(message));
  assert.equal(arrearsHouse.ownerId, null, "sem adulto morador a casa volta a alugada");
  assert.equal(arrearsHouse.boughtDay, 0);
  assert.equal(arrearsHouse.purchaseTotal, 0);
}

// Financiamento e valorização (v0.37.0, Fase 3): valor de mercado por
// localização, condições do financiamento (entrada 20%, 24 parcelas, 10%
// de juros), migração v27→v28, compra financiada, parcelas mensais,
// cancelamento após 3 parcelas em atraso, quitação e herança do financiamento.
{
  // Regras puras: fator de localização, valor de mercado e condições.
  assert.equal(locationValueFactorFor(1), 1, "terreno plano vale o preço de tabela");
  assert.equal(locationValueFactorFor(2), 0.85, "terreno caro de construir vale menos (piso)");
  assert.equal(locationValueFactorFor(3), 0.85, "fator nunca passa do piso");
  assert.equal(locationValueFactorFor(0.5), 1.075, "terreno barato vale mais");
  assert.equal(locationValueFactorFor(Number.NaN), 1, "multiplicador inválido cai para 1");
  assert.equal(houseValueFor(50), HOUSE_PURCHASE_BASE, "valor no plano é o preço de tabela");
  assert.equal(houseValueFor(90), Math.round(HOUSE_PURCHASE_BASE * 1.2), "casa boa vale mais");
  assert.equal(houseValueFor(50, 4), HOUSE_PURCHASE_BASE * 4, "prédio soma os andares no valor");
  assert.equal(houseValueFor(50, 1, 2), Math.round(HOUSE_PURCHASE_BASE * 0.85), "colina desvaloriza");
  const terms = financingTermsFor(9000);
  assert.equal(terms.downPayment, 1800, "entrada é 20% do valor");
  assert.equal(terms.financedTotal, 7920, "financiado é o restante com 10% de juros");
  assert.equal(terms.monthlyInstallment, 330, "parcela é o financiado dividido em 24");
  assert.equal(terms.installments, FINANCING_INSTALLMENTS, "são 24 parcelas");
  assert.equal(canStartFinancing(1800, 9000), true, "com a entrada exata financia");
  assert.equal(canStartFinancing(1799, 9000), false, "sem a entrada não financia");
  assert.equal(missedInstallmentsFor(660, 330), 2, "duas parcelas em atraso");
  assert.equal(missedInstallmentsFor(989, 330), 2, "atraso parcial não vira parcela inteira");
  assert.equal(missedInstallmentsFor(990, 330), 3, "três parcelas em atraso");
  assert.equal(missedInstallmentsFor(0, 330), 0, "sem atraso, nenhuma parcela");

  // Migração v27→v28: save antigo segue sem financiamento; casa financiada
  // guardada mantém total, parcelas, valor da parcela, dia e atraso.
  const legacyV27 = createWorld(4242);
  (legacyV27 as { version: number }).version = 27;
  for (const house of legacyV27.houses) {
    delete (house as Partial<typeof house>).financedTotal;
    delete (house as Partial<typeof house>).installmentsLeft;
    delete (house as Partial<typeof house>).monthlyInstallment;
    delete (house as Partial<typeof house>).financedDay;
    delete (house as Partial<typeof house>).financingArrears;
  }
  const migratedV28 = migrateWorld(JSON.parse(JSON.stringify(legacyV27)));
  assert.ok(migratedV28, "save v27 migra para v28");
  assert.equal(migratedV28.version, 44);
  assert.ok(migratedV28.houses.every((house) => house.financedTotal === 0 && house.installmentsLeft === 0 && house.monthlyInstallment === 0 && house.financedDay === 0 && house.financingArrears === 0), "save antigo segue sem financiamento");
  assert.equal(migratedV28.residents.length, legacyV27.residents.length, "ninguém some na migração v28");
  const donor = migratedV28.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(donor, "mundo migrado tem adulto");
  const financedHouse = migratedV28.houses[0];
  financedHouse.ownerId = donor.id;
  financedHouse.boughtDay = 90;
  financedHouse.purchaseTotal = 9000;
  financedHouse.financedTotal = 3960;
  financedHouse.installmentsLeft = 12;
  financedHouse.monthlyInstallment = 330;
  financedHouse.financedDay = 90;
  financedHouse.financingArrears = 0;
  const remigratedV28 = migrateWorld(JSON.parse(JSON.stringify(migratedV28)));
  assert.ok(remigratedV28);
  const kept = remigratedV28.houses[0];
  assert.equal(kept.ownerId, donor.id, "financiamento guardado é preservado na remigração");
  assert.equal(kept.financedTotal, 3960);
  assert.equal(kept.installmentsLeft, 12);
  assert.equal(kept.monthlyInstallment, 330);
  assert.equal(kept.financedDay, 90);
  assert.equal(isHouseFinanced(kept), true, "casa com parcelas é financiada");
  assert.equal(isHouseFinanced({ ...kept, installmentsLeft: 0 }), false, "casa quitada não é financiada");

  // Compra financiada: com a entrada (mas sem o valor à vista), o morador
  // mais rico vira dono na hora e assume as 24 parcelas.
  const financeWorld = createWorld(2026);
  const financeHouse = financeWorld.houses[0];
  const financeBuyer = financeWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(financeBuyer, "mundo de financiamento tem adulto");
  for (const resident of financeWorld.residents) {
    resident.money = 0;
    if (resident.id !== financeBuyer.id) resident.ageYears = Math.min(resident.ageYears, 10);
    resident.homeId = financeHouse.id;
  }
  financeBuyer.ageYears = 40;
  financeHouse.condition = 50;
  financeHouse.rentArrears = 0;
  const financeLot = houseLotById(financeHouse.id);
  const financeMultiplier = financeLot ? terrainAt(generateTerrain(2026), financeLot.x, financeLot.z).buildCostMultiplier : 1;
  const financePrice = houseValueFor(50, 1, financeMultiplier);
  const financeTerms = financingTermsFor(financePrice);
  financeBuyer.money = financeTerms.downPayment + 100;
  const financeLog: string[] = [];
  advancePurchases(financeWorld, (message) => financeLog.push(message));
  assert.equal(financeHouse.ownerId, financeBuyer.id, "com a entrada, vira dono financiado");
  assert.equal(financeHouse.boughtDay, financeWorld.day);
  assert.equal(financeHouse.purchaseTotal, financePrice);
  assert.equal(financeHouse.financedTotal, financeTerms.financedTotal, "total financiado registrado");
  assert.equal(financeHouse.installmentsLeft, FINANCING_INSTALLMENTS, "assume as 24 parcelas");
  assert.equal(financeHouse.monthlyInstallment, financeTerms.monthlyInstallment);
  assert.equal(financeHouse.financedDay, financeWorld.day);
  assert.equal(financeBuyer.money, 100, "entrada sai do bolso do comprador");
  assert.ok(financeLog.some((m) => m.includes("financiada")), "compra financiada registrada no log");

  // Parcelas mensais: no dia 1º o dono paga a parcela e as parcelas e o
  // total a pagar diminuem; fora do dia 1º nada é cobrado.
  financeWorld.day = 32; // 01/02 do ano 1
  financeBuyer.money = 1000;
  const parcelLog: string[] = [];
  advanceFinancing(financeWorld, (message) => parcelLog.push(message));
  assert.equal(financeHouse.installmentsLeft, FINANCING_INSTALLMENTS - 1, "uma parcela paga");
  assert.equal(financeHouse.financedTotal, financeTerms.financedTotal - financeTerms.monthlyInstallment, "total a pagar cai uma parcela");
  assert.equal(financeHouse.financingArrears, 0, "sem atraso quando paga em dia");
  assert.equal(financeBuyer.money, 1000 - financeTerms.monthlyInstallment, "parcela sai do bolso do dono");
  assert.ok(parcelLog.some((m) => m.includes("parcela")), "pagamento da parcela registrado");
  financeWorld.day = 33;
  const beforeMoney = financeBuyer.money;
  advanceFinancing(financeWorld, () => {});
  assert.equal(financeBuyer.money, beforeMoney, "fora do dia 1º não cobra parcela");
  assert.equal(financeHouse.installmentsLeft, FINANCING_INSTALLMENTS - 1, "fora do dia 1º não baixa parcela");

  // Atraso e cancelamento: sem dinheiro, o atraso acumula e com 3 parcelas
  // em atraso o financiamento é cancelado e a casa volta a ser alugada.
  financeBuyer.money = 0;
  financeWorld.day = 60; // 01/03 do ano 1
  advanceFinancing(financeWorld, () => {});
  assert.equal(financeHouse.financingArrears, financeTerms.monthlyInstallment, "um mês sem pagar soma uma parcela ao atraso");
  assert.equal(financeHouse.installmentsLeft, FINANCING_INSTALLMENTS - 1, "mês sem pagar não baixa parcela");
  financeWorld.day = 91; // 01/04 do ano 1
  advanceFinancing(financeWorld, () => {});
  assert.equal(financeHouse.financingArrears, financeTerms.monthlyInstallment * 2, "dois meses sem pagar somam duas parcelas ao atraso");
  assert.equal(financeHouse.ownerId, financeBuyer.id, "com 2 parcelas em atraso ainda não cancela");
  financeWorld.day = 121; // 01/05 do ano 1
  const cancelLog: string[] = [];
  advanceFinancing(financeWorld, (message) => cancelLog.push(message));
  assert.equal(financeHouse.ownerId, null, "3 parcelas em atraso cancelam o financiamento");
  assert.equal(financeHouse.financedTotal, 0, "cancelamento zera o financiamento");
  assert.equal(financeHouse.installmentsLeft, 0);
  assert.equal(financeHouse.monthlyInstallment, 0);
  assert.equal(financeHouse.financedDay, 0);
  assert.equal(financeHouse.financingArrears, 0);
  assert.equal(financeHouse.purchaseTotal, 0, "casa cancelada volta a alugada sem preço");
  assert.ok(cancelLog.some((m) => m.includes("cancelado")), "cancelamento registrado no log");

  // Quitação: na última parcela (com o atraso zerado) o financiamento some
  // e a casa segue própria, sem parcelas.
  const payoffWorld = createWorld(2026);
  const payoffHouse = payoffWorld.houses[0];
  const payoffOwner = payoffWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(payoffOwner, "mundo de quitação tem adulto");
  payoffOwner.homeId = payoffHouse.id;
  payoffOwner.ageYears = 40;
  payoffOwner.money = 1000;
  payoffHouse.ownerId = payoffOwner.id;
  payoffHouse.boughtDay = 10;
  payoffHouse.purchaseTotal = 9000;
  payoffHouse.financedTotal = 330;
  payoffHouse.installmentsLeft = 1;
  payoffHouse.monthlyInstallment = 330;
  payoffHouse.financedDay = 10;
  payoffHouse.financingArrears = 0;
  payoffWorld.day = 32;
  const payoffLog: string[] = [];
  advanceFinancing(payoffWorld, (message) => payoffLog.push(message));
  assert.equal(payoffHouse.ownerId, payoffOwner.id, "quitação mantém o dono");
  assert.equal(payoffHouse.installmentsLeft, 0, "última parcela baixa as parcelas a zero");
  assert.equal(payoffHouse.financedTotal, 0, "quitação zera o total a pagar");
  assert.equal(payoffHouse.monthlyInstallment, 0, "quitação zera a parcela mensal");
  assert.equal(payoffOwner.money, 670, "última parcela sai do bolso do dono");
  assert.ok(payoffLog.some((m) => m.includes("quitou")), "quitação registrada no log");

  // Herança do financiamento: morrendo o dono, o adulto morador mais rico
  // assume a casa com as parcelas que faltam.
  const heirWorld = createWorld(2026);
  const heirHouse = heirWorld.houses[0];
  const heirOwner = heirWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(heirOwner, "mundo de herança tem adulto");
  const heir = heirWorld.residents.find((resident) => resident.id !== heirOwner.id);
  assert.ok(heir, "existe segundo morador");
  heir.ageYears = 35;
  heir.money = 10;
  heir.homeId = heirHouse.id;
  heirOwner.homeId = heirHouse.id;
  heirHouse.ownerId = heirOwner.id;
  heirHouse.boughtDay = 10;
  heirHouse.purchaseTotal = 9000;
  heirHouse.financedTotal = 3960;
  heirHouse.installmentsLeft = 12;
  heirHouse.monthlyInstallment = 330;
  heirHouse.financedDay = 10;
  heirOwner.alive = false;
  advancePurchases(heirWorld, () => {});
  assert.equal(heirHouse.ownerId, heir.id, "herdeiro assume a casa financiada");
  assert.equal(heirHouse.installmentsLeft, 12, "herdeiro assume as parcelas que faltam");
  assert.equal(heirHouse.financedTotal, 3960, "herdeiro assume o total que falta");
}

// Venda de casa própria (v0.38.0, Fase 3): regras puras, migração v28→v29,
// venda à vista e financiada, travas (posse mínima, reforma, líquido) e a
// carência de 1 ano para recomprar depois de vender.
{
  // Regras puras: taxa de 5%, dívida soma o que falta + atraso, líquido
  // nunca negativo.
  assert.equal(SALE_FEE_RATE, 0.05, "taxa da venda é 5% do valor");
  assert.equal(saleFeeFor(10000), 500, "taxa de R$ 10.000 é R$ 500");
  assert.equal(saleFeeFor(9999), 500, "taxa arredonda para o inteiro mais próximo");
  assert.equal(saleFeeFor(0), 0, "sem valor não há taxa");
  assert.equal(saleDebtFor(3960, 660), 4620, "dívida soma o que falta + atraso");
  assert.equal(saleDebtFor(0, 0), 0, "casa à vista não tem dívida");
  assert.equal(saleNetFor(10000, 0, 0), 9500, "líquido à vista é valor − taxa");
  assert.equal(saleNetFor(10000, 3960, 660), 4880, "líquido financiado quita a dívida na venda");
  assert.equal(saleNetFor(5000, 6000, 0), 0, "dívida maior que o valor não gera líquido negativo");
  // Rolagem determinística: exatamente 1 dia em 1095 por par dono-casa.
  let saleDueDays = 0;
  for (let day = 1; day <= SALE_ROLL_DAYS; day += 1) {
    if (saleDueToday("r-1", "casa-1", day)) saleDueDays += 1;
  }
  assert.equal(saleDueDays, 1, "rolagem abre 1 dia a cada 1095 por par dono-casa");
  const onlyDueDay = Array.from({ length: SALE_ROLL_DAYS }, (_, index) => index + 1)
    .find((day) => saleDueToday("r-1", "casa-1", day));
  assert.ok(onlyDueDay !== undefined, "há um único dia de venda na janela");
  assert.equal(saleDueToday("r-1", "casa-1", onlyDueDay), true, "o dia da rolagem abre a venda");
  assert.equal(saleDueToday("r-1", "casa-1", onlyDueDay + 1), false, "o dia seguinte já não abre");
  assert.equal(saleDueToday("r-2", "casa-1", onlyDueDay), false, "outro dono não herda o dia da rolagem");
  // Carência de recompra: 1 ano após a venda, sem comprar outra casa.
  assert.equal(canBuyAfterSale(0, 500), true, "nunca vendeu pode comprar");
  assert.equal(canBuyAfterSale(100, 464), false, "364 dias depois ainda está na carência");
  assert.equal(canBuyAfterSale(100, 465), true, "365 dias depois pode comprar de novo");
  assert.equal(SALE_REBUY_COOLDOWN_DAYS, 365, "carência de recompra é 1 ano");

  // Migração v28→v29: save antigo segue sem venda registrada; venda
  // guardada é preservada na remigração, sem apagar ninguém.
  const legacyV28 = createWorld(4242);
  (legacyV28 as { version: number }).version = 28;
  for (const resident of legacyV28.residents) {
    delete (resident as Partial<typeof resident>).housesSold;
    delete (resident as Partial<typeof resident>).saleTotal;
    delete (resident as Partial<typeof resident>).lastSaleDay;
  }
  const migratedV29 = migrateWorld(JSON.parse(JSON.stringify(legacyV28)));
  assert.ok(migratedV29, "save v28 migra para v29");
  assert.equal(migratedV29.version, 44);
  assert.ok(migratedV29.residents.every((resident) => resident.housesSold === 0 && resident.saleTotal === 0 && resident.lastSaleDay === 0), "save antigo segue sem venda registrada");
  assert.equal(migratedV29.residents.length, legacyV28.residents.length, "ninguém some na migração v29");
  const seller = migratedV29.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(seller, "mundo migrado tem adulto");
  seller.housesSold = 2;
  seller.saleTotal = 17500;
  seller.lastSaleDay = 400;
  const remigratedV29 = migrateWorld(JSON.parse(JSON.stringify(migratedV29)));
  assert.ok(remigratedV29);
  const keptSeller = remigratedV29.residents.find((resident) => resident.id === seller.id);
  assert.equal(keptSeller?.housesSold, 2, "vendas guardadas são preservadas na remigração");
  assert.equal(keptSeller?.saleTotal, 17500);
  assert.equal(keptSeller?.lastSaleDay, 400);

  // Primeiro dia de rolagem para o par dono-casa a partir de um dia mínimo.
  const saleDayFor = (ownerId: string, houseId: string, fromDay: number) => {
    for (let day = fromDay; day < fromDay + SALE_ROLL_DAYS + 1; day += 1) {
      if (saleDueToday(ownerId, houseId, day)) return day;
    }
    return -1;
  };

  // Venda à vista: dono recebe o líquido, casa volta a alugada, ficha soma.
  const saleWorld = createWorld(2026);
  const saleHouse = saleWorld.houses[0];
  const saleOwner = saleWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(saleOwner, "mundo de venda tem adulto");
  saleOwner.homeId = saleHouse.id;
  saleOwner.ageYears = 40;
  saleOwner.money = 100;
  saleHouse.ownerId = saleOwner.id;
  saleHouse.boughtDay = 10;
  saleHouse.purchaseTotal = 9000;
  saleHouse.condition = 80;
  const saleLot = houseLotById(saleHouse.id);
  const saleMultiplier = saleLot ? terrainAt(generateTerrain(2026), saleLot.x, saleLot.z).buildCostMultiplier : 1;
  const salePrice = houseValueFor(80, 1, saleMultiplier);
  const saleDay = saleDayFor(saleOwner.id, saleHouse.id, 10 + SALE_MIN_OWNERSHIP_DAYS);
  assert.ok(saleDay > 0, "rolagem abre um dia de venda no período");
  saleWorld.day = saleDay;
  const expectedNet = saleNetFor(salePrice, 0, 0);
  const saleLog: string[] = [];
  advanceSales(saleWorld, (message) => saleLog.push(message));
  assert.equal(saleHouse.ownerId, null, "casa vendida volta a alugada");
  assert.equal(saleHouse.boughtDay, 0, "venda limpa o dia da compra");
  assert.equal(saleHouse.purchaseTotal, 0, "venda limpa o preço da compra");
  assert.equal(saleOwner.money, 100 + expectedNet, "dono recebe o líquido da venda");
  assert.equal(saleOwner.housesSold, 1, "venda soma na ficha do dono");
  assert.equal(saleOwner.saleTotal, expectedNet, "total realizado soma o líquido");
  assert.equal(saleOwner.lastSaleDay, saleDay, "última venda registra o dia");
  assert.ok(saleLog.some((message) => message.includes("vendeu")), "venda registrada no log");

  // Travas: posse menor que 1 ano não vende, mesmo no dia da rolagem.
  const earlyWorld = createWorld(2026);
  const earlyHouse = earlyWorld.houses[0];
  const earlyOwner = earlyWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(earlyOwner, "mundo de posse curta tem adulto");
  earlyOwner.homeId = earlyHouse.id;
  earlyOwner.ageYears = 40;
  earlyOwner.money = 100;
  earlyHouse.ownerId = earlyOwner.id;
  earlyHouse.purchaseTotal = 9000;
  earlyHouse.condition = 80;
  const earlyDay = saleDayFor(earlyOwner.id, earlyHouse.id, 500);
  assert.ok(earlyDay > 0, "rolagem abre um dia de venda");
  earlyHouse.boughtDay = earlyDay - 100; // só 100 dias de posse no dia da rolagem
  earlyWorld.day = earlyDay;
  advanceSales(earlyWorld, () => {});
  assert.equal(earlyHouse.ownerId, earlyOwner.id, "posse menor que 1 ano não vende");
  assert.equal(earlyOwner.housesSold, 0, "sem venda, a ficha não soma");

  // Casa em reforma não se vende, mesmo no dia da rolagem e com 1 ano de posse.
  const RenoWorld = createWorld(2026);
  const renoHouse = RenoWorld.houses[0];
  const renoOwner = RenoWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(renoOwner, "mundo de reforma tem adulto");
  renoOwner.homeId = renoHouse.id;
  renoOwner.ageYears = 40;
  renoOwner.money = 100;
  renoHouse.ownerId = renoOwner.id;
  renoHouse.boughtDay = 10;
  renoHouse.purchaseTotal = 9000;
  renoHouse.condition = 30;
  renoHouse.renovationStartedDay = 400;
  renoHouse.renovationProgress = 50;
  const renoDay = saleDayFor(renoOwner.id, renoHouse.id, 10 + SALE_MIN_OWNERSHIP_DAYS);
  RenoWorld.day = renoDay;
  advanceSales(RenoWorld, () => {});
  assert.equal(renoHouse.ownerId, renoOwner.id, "casa em reforma não se vende");

  // Venda financiada: quita a dívida na venda e o dono fica só com o resto.
  const debtWorld = createWorld(2026);
  const debtHouse = debtWorld.houses[0];
  const debtOwner = debtWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(debtOwner, "mundo de dívida tem adulto");
  debtOwner.homeId = debtHouse.id;
  debtOwner.ageYears = 40;
  debtOwner.money = 100;
  debtHouse.ownerId = debtOwner.id;
  debtHouse.boughtDay = 10;
  debtHouse.purchaseTotal = 9000;
  debtHouse.condition = 80;
  debtHouse.financedTotal = 3960;
  debtHouse.installmentsLeft = 12;
  debtHouse.monthlyInstallment = 330;
  debtHouse.financedDay = 10;
  debtHouse.financingArrears = 660;
  const debtLot = houseLotById(debtHouse.id);
  const debtMultiplier = debtLot ? terrainAt(generateTerrain(2026), debtLot.x, debtLot.z).buildCostMultiplier : 1;
  const debtPrice = houseValueFor(80, 1, debtMultiplier);
  const debtDay = saleDayFor(debtOwner.id, debtHouse.id, 10 + SALE_MIN_OWNERSHIP_DAYS);
  debtWorld.day = debtDay;
  const debtNet = saleNetFor(debtPrice, 3960, 660);
  assert.ok(debtNet > 0, "neste preço o líquido financiado é positivo");
  const debtLog: string[] = [];
  advanceSales(debtWorld, (message) => debtLog.push(message));
  assert.equal(debtHouse.ownerId, null, "casa financiada vendida volta a alugada");
  assert.equal(debtHouse.financedTotal, 0, "venda zera o total financiado");
  assert.equal(debtHouse.installmentsLeft, 0, "venda zera as parcelas");
  assert.equal(debtHouse.monthlyInstallment, 0, "venda zera a parcela mensal");
  assert.equal(debtHouse.financingArrears, 0, "venda zera o atraso do financiamento");
  assert.equal(debtOwner.money, 100 + debtNet, "dono recebe o líquido já quitada a dívida");
  assert.equal(debtOwner.housesSold, 1, "venda financiada soma na ficha");
  assert.ok(debtLog.some((message) => message.includes("quitou")), "venda financiada registra a quitação no log");

  // Carência de recompra: no dia da venda o ex-dono não recompra a casa;
  // 365 dias depois, com o dinheiro no bolso, ele compra de novo.
  const rebuyWorld = createWorld(2026);
  const rebuyHouse = rebuyWorld.houses[0];
  const rebuyOwner = rebuyWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(rebuyOwner, "mundo de recompra tem adulto");
  for (const resident of rebuyWorld.residents) {
    resident.money = 0;
    if (resident.id !== rebuyOwner.id) resident.ageYears = Math.min(resident.ageYears, 10);
    resident.homeId = rebuyHouse.id;
  }
  rebuyOwner.ageYears = 40;
  rebuyOwner.money = 100;
  rebuyHouse.ownerId = rebuyOwner.id;
  rebuyHouse.boughtDay = 10;
  rebuyHouse.purchaseTotal = 9000;
  rebuyHouse.condition = 80;
  rebuyHouse.rentArrears = 0;
  const rebuyDay = saleDayFor(rebuyOwner.id, rebuyHouse.id, 10 + SALE_MIN_OWNERSHIP_DAYS);
  rebuyWorld.day = rebuyDay;
  advanceSales(rebuyWorld, () => {});
  assert.equal(rebuyHouse.ownerId, null, "venda da carência aconteceu");
  assert.equal(rebuyOwner.lastSaleDay, rebuyDay, "última venda registrada");
  advancePurchases(rebuyWorld, () => {});
  assert.equal(rebuyHouse.ownerId, null, "no dia da venda o ex-dono não recompra a casa");
  rebuyWorld.day = rebuyDay + SALE_REBUY_COOLDOWN_DAYS;
  advancePurchases(rebuyWorld, () => {});
  assert.equal(rebuyHouse.ownerId, rebuyOwner.id, "365 dias depois o ex-dono pode comprar de novo");
}

// Casas novas por construção (v0.24.0, Fase 3): custo pelo terreno, migração
// v17→v18 preservando casa construída, construção quando tudo enche, cooldown
// entre obras e fim dos lotes.
{
  assert.equal(constructionCostFor(1), HOUSE_CONSTRUCTION_BASE, "planície custa a base");
  assert.equal(constructionCostFor(1.5), Math.round(HOUSE_CONSTRUCTION_BASE * 1.5));
  assert.equal(constructionCostFor(0), HOUSE_CONSTRUCTION_BASE, "multiplicador inválido cai para 1");
  assert.equal(constructionCostFor(Number.NaN), HOUSE_CONSTRUCTION_BASE);
  const built = createBuiltHouseRecord("casa-7", 40, 6300);
  assert.equal(built.condition, 100, "casa construída nasce como nova");
  assert.equal(built.builtDay, 40);
  assert.equal(built.constructionCost, 6300);
  assert.equal(built.ownerId, null, "casa construída nasce alugada");
  assert.ok(cityLayout.futureHouseLots.length >= 4, "há lotes futuros no layout");
  for (const lot of cityLayout.futureHouseLots) {
    assert.equal(houseLotById(lot.id)?.id, lot.id, `lote ${lot.id} resolve pela casa`);
    assert.ok(!isPositionBlocked(houseDoor(lot).x, houseDoor(lot).z), `porta do lote ${lot.id} é alcançável`);
  }
  assert.equal(allHouseLots().length, cityLayout.houses.length + cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length);

  // Migração v17→v18: casa original sem builtDay segue 0; casa construída
  // guardada no save é preservada (ordem dos lotes), ninguém some.
  const legacyV17 = createWorld(4242);
  (legacyV17 as { version: number }).version = 17;
  for (const house of legacyV17.houses) delete (house as Partial<typeof house>).builtDay;
  for (const house of legacyV17.houses) delete (house as Partial<typeof house>).constructionCost;
  legacyV17.houses.push(createBuiltHouseRecord("casa-7", 33, 6100));
  const migratedV18 = migrateWorld(JSON.parse(JSON.stringify(legacyV17)));
  assert.ok(migratedV18, "save v17 migra para v18");
  assert.equal(migratedV18.version, 44);
  assert.equal(migratedV18.residents.length, legacyV17.residents.length, "ninguém some na migração v18");
  assert.ok(migratedV18.houses.slice(0, 6).every((house) => house.builtDay === 0 && house.constructionCost === 0), "casas originais seguem sem obra registrada");
  const keptBuilt = migratedV18.houses.find((house) => house.id === "casa-7");
  assert.ok(keptBuilt, "casa construída guardada é preservada na migração");
  assert.equal(keptBuilt.builtDay, 33);
  assert.equal(keptBuilt.constructionCost, 6100);

  // Obra por etapas (v0.27.0): regras puras de progresso e prontidão.
  assert.equal(constructionProgressFor(10, 10), 0, "dia do início: fundação");
  assert.equal(constructionProgressFor(10, 15), 50, "metade da duração: metade da obra");
  assert.equal(constructionProgressFor(10, 10 + CONSTRUCTION_DURATION_DAYS), 100, "duração completa: pronta");
  assert.equal(constructionProgressFor(10, 99), 100, "progresso não passa de 100");
  assert.equal(constructionProgressFor(0, 99), 100, "sem início de obra = pronta (original)");
  assert.equal(constructionProgressFor(10, 9), 0, "antes do início, zero");
  assert.equal(isHouseBuilt(createHouseRecord("casa-1", 5)), true, "casa original é pronta");
  assert.equal(isHouseBuilt(createUnderConstructionHouseRecord("casa-9", 5, 6000)), false, "canteiro não é pronto");
  assert.equal(built.constructionProgress, 100, "casa construída (legado) segue pronta");

  // Migração v18→v19: save antigo ganha obra pronta (100); obra em andamento
  // guardada no save é preservada com início e progresso.
  const legacyV18 = createWorld(31337);
  (legacyV18 as { version: number }).version = 18;
  for (const house of legacyV18.houses) {
    delete (house as Partial<typeof house>).constructionStartedDay;
    delete (house as Partial<typeof house>).constructionProgress;
  }
  legacyV18.houses.push(createUnderConstructionHouseRecord("casa-8", 50, 6200));
  const migratedV19 = migrateWorld(JSON.parse(JSON.stringify(legacyV18)));
  assert.ok(migratedV19, "save v18 migra para v19");
  assert.equal(migratedV19.version, 44);
  assert.ok(migratedV19.houses.slice(0, 6).every((house) => house.constructionProgress === 100 && house.constructionStartedDay === 0), "casas antigas seguem prontas após a migração v19");
  const keptSite = migratedV19.houses.find((house) => house.id === "casa-8");
  assert.ok(keptSite, "obra em andamento guardada é preservada na migração");
  assert.equal(keptSite.constructionStartedDay, 50);
  assert.equal(keptSite.constructionProgress, 0);
  assert.equal(keptSite.builtDay, 0);
  assert.equal(keptSite.constructionCost, 6200);

  // Construção: com vaga em qualquer casa, nada é construído.
  const buildWorld = createWorld(777);
  const buildLog: string[] = [];
  assert.equal(advanceConstruction(buildWorld, (m) => buildLog.push(m)), null, "com vaga não constrói");
  assert.equal(buildWorld.houses.length, 6);

  // Enche todas as casas (5 moradores vivos cada): constrói o próximo lote.
  const fillHouses = (target: typeof buildWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < 5; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillHouses(buildWorld);
  const startDay = buildWorld.day;
  const firstStarted = advanceConstruction(buildWorld, (m) => buildLog.push(m));
  assert.ok(firstStarted, "tudo cheio abre a obra da próxima casa");
  assert.equal(firstStarted.id, cityLayout.futureHouseLots[0].id, "constrói o primeiro lote da fila");
  assert.equal(firstStarted.constructionStartedDay, startDay, "obra por etapas: começa hoje");
  assert.equal(firstStarted.constructionProgress, 0, "obra começa na fundação");
  assert.equal(firstStarted.builtDay, 0, "em obra ainda não é casa pronta");
  assert.equal(firstStarted.condition, 100);
  assert.ok(firstStarted.constructionCost >= HOUSE_CONSTRUCTION_BASE, "obra registrada com custo do terreno");
  assert.ok(buildLog.some((m) => m.includes("começou a construir")), "início da obra é registrado em evento");
  assert.equal(isHouseBuilt(firstStarted), false, "canteiro não é morável");

  // Enquanto a obra anda, nada de segunda obra; o progresso deriva dos dias.
  assert.equal(advanceConstruction(buildWorld, (m) => buildLog.push(m)), null, "obra em andamento segura a próxima");
  buildWorld.day = startDay + 5;
  assert.equal(advanceConstruction(buildWorld, (m) => buildLog.push(m)), null, "meio da obra ainda não entrega");
  assert.equal(firstStarted.constructionProgress, 50, "5 dias de 10 = meio da obra");
  buildWorld.day = startDay + CONSTRUCTION_DURATION_DAYS;
  const firstBuilt = advanceConstruction(buildWorld, (m) => buildLog.push(m));
  assert.ok(firstBuilt, "completada a duração, a casa fica pronta");
  assert.equal(firstBuilt.id, firstStarted.id);
  assert.equal(firstBuilt.builtDay, buildWorld.day, "builtDay é o dia da entrega");
  assert.equal(firstBuilt.constructionProgress, 100);
  assert.equal(firstBuilt.condition, 100, "casa entregue nasce como nova");
  assert.ok(buildLog.some((m) => m.includes("terminou")), "entrega da obra é registrada em evento");

  // A casa nova tem vaga: segunda chamada no mesmo dia não abre outra obra.
  assert.equal(advanceConstruction(buildWorld, (m) => buildLog.push(m)), null, "casa nova com vaga segura a próxima obra");

  // Encheu de novo no mesmo dia: cooldown segura; após o intervalo, abre a próxima.
  fillHouses(buildWorld);
  assert.equal(advanceConstruction(buildWorld, (m) => buildLog.push(m)), null, "cooldown entre obras é respeitado");
  buildWorld.day += CONSTRUCTION_COOLDOWN_DAYS;
  const secondStarted = advanceConstruction(buildWorld, (m) => buildLog.push(m));
  assert.ok(secondStarted, "passado o cooldown, abre o próximo lote");
  assert.equal(secondStarted.id, cityLayout.futureHouseLots[1].id);
  assert.equal(secondStarted.builtDay, 0, "segunda obra também começa em andamento");

  // Canteiro não decai, não cobra aluguel, não se compra e não recebe
  // quem sai da casa dos pais (v0.27.0).
  {
    const siteWorld = createWorld(2468);
    const siteLog: string[] = [];
    const site = createUnderConstructionHouseRecord("casa-7", siteWorld.day, 6000);
    site.condition = 20;
    siteWorld.houses.push(site);
    const richAdult = siteWorld.residents.find((r) => r.alive && r.ageYears >= 18);
    assert.ok(richAdult, "há adulto para o teste do canteiro");
    richAdult.homeId = site.id;
    richAdult.money = 999999;
    const moneyBefore = richAdult.money;
    advanceHousing(siteWorld, (m) => siteLog.push(m));
    assert.equal(site.condition, 20, "canteiro não decai nem pede reforma");
    siteWorld.day = 32; // dia 1º de fevereiro
    site.lastRentDay = 0;
    advanceRent(siteWorld, (m) => siteLog.push(m));
    assert.equal(site.rentArrears, 0, "canteiro não cobra aluguel");
    advancePurchases(siteWorld, (m) => siteLog.push(m));
    assert.equal(site.ownerId, null, "canteiro não se compra");
    assert.equal(richAdult.money, moneyBefore, "ninguém pagou nada pelo canteiro");
    const occupancy = new Map<string, number>();
    for (const house of siteWorld.houses) {
      occupancy.set(house.id, house.id === site.id ? 0 : MAX_HOUSEHOLD_SIZE);
    }
    assert.equal(
      pickMoveOutHouse(siteWorld.houses.filter((h) => isHouseBuilt(h)), occupancy, siteWorld.houses[0].id, 1),
      null,
      "sair da casa dos pais ignora canteiro mesmo sem vaga nas prontas",
    );
  }

  // Mundo inicial normal (12 moradores em 6 casas) nunca constrói nos 5 dias
  // de invariantes — a checagem final abaixo cobre esse caminho.
}

function gridSeedLots() {
  return createWorld(20261211).procedural.emptyLots;
}

console.log(JSON.stringify({
  day: world.day,
  tick: world.tick,
  seed: world.seed,
  terrain: world.terrain,
  resources: world.procedural.resources.length,
  population: {
    total: world.residents.length,
    alive: world.residents.filter((r) => r.alive).length,
    children: world.residents.filter((r) => r.alive && r.ageYears < 16).length,
    deaths: world.residents.filter((r) => !r.alive).length,
    students: world.residents.filter((r) => r.alive && (r.educationLevel === "fundamental" || r.educationLevel === "medio")).length,
    movedOut: world.residents.filter((r) => r.alive && r.movedOutDay !== undefined).length,
    higherEnrolled: world.residents.filter((r) => r.alive && isEnrolledHigherEd(r)).length,
    higherDone: world.residents.filter((r) => r.alive && isHigherEdCompleted(r.higherTrack, r.higherDays)).length,
    unemployed: world.residents.filter((r) => r.alive && canWork(r.ageYears) && r.jobFactoryId === "").length,
    couples: world.residents.filter((r) => r.alive && r.partnerId).length / 2,
    singleAdults: world.residents.filter((r) => r.alive && r.ageYears >= 18 && !r.partnerId).length,
    wornOutfits: world.residents.filter((r) => r.alive && outfitNeedsReplacement(r.outfit)).length,
    averagePerformance: Math.round(world.residents.filter((r) => r.alive && r.jobFactoryId !== "").reduce((sum, r) => sum + r.performance, 0) / Math.max(1, world.residents.filter((r) => r.alive && r.jobFactoryId !== "").length)),
    performanceWarnings: world.residents.filter((r) => r.alive && r.performanceWarnings > 0).length,
    shifts: {
      manha: world.residents.filter((r) => r.alive && r.jobFactoryId !== "" && r.shift === "manha").length,
      tarde: world.residents.filter((r) => r.alive && r.jobFactoryId !== "" && r.shift === "tarde").length,
      noite: world.residents.filter((r) => r.alive && r.jobFactoryId !== "" && r.shift === "noite").length,
    },
    examAttempts: world.residents.reduce((sum, r) => sum + r.examAttempts, 0),
    examCooldown: world.residents.filter((r) => r.alive && r.jobFactoryId === "" && world.day < r.examCooldownUntilDay).length,
  },
  housing: {
    count: world.houses.length,
    averageCondition: Math.round(world.houses.reduce((sum, house) => sum + house.condition, 0) / Math.max(1, world.houses.length)),
    needingRenovation: world.houses.filter((house) => house.condition <= RENOVATION_THRESHOLD).length,
    renovations: world.houses.reduce((sum, house) => sum + house.renovations, 0),
    owned: world.houses.filter((house) => house.ownerId).length,
    builtNew: world.houses.filter((house) => house.builtDay > 0).length,
    rentArrears: world.houses.reduce((sum, house) => sum + house.rentArrears, 0),
  },
  averageHappiness: Math.round(world.residents.reduce((sum, resident) => sum + resident.happiness, 0) / world.residents.length),
  factories: world.factories.map((factory) => ({
    id: factory.id,
    money: Math.round(factory.money),
    produced: factory.producedTotal,
    revenue: factory.revenueTotal,
    status: factory.status,
  })),
  skippedWork: world.residents.map((resident) => ({ name: resident.name, days: resident.skippedWorkDays })),
}, null, 2));

// Prédio com andares (v0.28.0, Fase 3): capacidade/custo/duração por andar,
// migração v19→v20, construção do prédio após os lotes e aluguel/compra escalados.
{
  assert.equal(houseFloorsFor(4), 4);
  assert.equal(houseFloorsFor(0), 1, "andar inválido vira casa");
  assert.equal(houseFloorsFor(undefined), 1);
  assert.equal(houseCapacityFor({ floors: 1 }), 5, "casa cabe um domicílio");
  assert.equal(houseCapacityFor({ floors: 4 }), 20, "prédio de 4 andares cabe 4 domicílios");
  assert.equal(houseCapacityFor({}), 5, "sem floors é casa");
  assert.equal(constructionDurationForFloors(1), CONSTRUCTION_DURATION_DAYS);
  assert.equal(constructionDurationForFloors(4), 25, "cada andar extra soma 5 dias de obra");
  assert.equal(constructionCostFor(1, 1), HOUSE_CONSTRUCTION_BASE);
  assert.equal(constructionCostFor(1, 4), Math.round(HOUSE_CONSTRUCTION_BASE * 4 * 1.45), "prédio custa por andar + fator de altura");
  assert.equal(monthlyRentFor(50, 4), RENT_BASE_PER_MONTH * 4, "aluguel do prédio soma os andares");
  assert.equal(purchasePriceFor(50, 4), HOUSE_PURCHASE_BASE * 4);
  assert.equal(constructionProgressFor(10, 20, 25), 40, "progresso respeita a duração maior do prédio");

  const buildingLot = cityLayout.apartmentBuildings[0];
  assert.ok(buildingLot.floors >= 2, "há prédio com andares no layout");
  assert.equal(houseLotById(buildingLot.id)?.id, buildingLot.id, "prédio resolve pela casa");
  assert.ok(!isPositionBlocked(homeDoor(buildingLot).x, homeDoor(buildingLot).z), "porta do prédio é alcançável");

  // Migração v19→v20: casas antigas ganham 1 andar; prédio guardado é preservado.
  const legacyV19 = createWorld(60606);
  (legacyV19 as { version: number }).version = 19;
  for (const house of legacyV19.houses) delete (house as Partial<typeof house>).floors;
  legacyV19.houses.push(createUnderConstructionHouseRecord(buildingLot.id, 50, 34000, buildingLot.floors));
  const migratedV20 = migrateWorld(JSON.parse(JSON.stringify(legacyV19)));
  assert.ok(migratedV20, "save v19 migra para v20");
  assert.equal(migratedV20.version, 44);
  assert.ok(migratedV20.houses.slice(0, 6).every((house) => house.floors === 1), "casas antigas seguem com 1 andar");
  const keptBuilding = migratedV20.houses.find((house) => house.id === buildingLot.id);
  assert.ok(keptBuilding, "prédio em obra guardado é preservado na migração");
  assert.equal(keptBuilding.floors, buildingLot.floors);
  assert.equal(keptBuilding.constructionProgress, 0);

  // Construção: casas e lotes cheios (cooldown passado) sobem o prédio da fila.
  const towerWorld = createWorld(777);
  const towerLog: string[] = [];
  for (const lot of cityLayout.futureHouseLots) {
    towerWorld.houses.push(createBuiltHouseRecord(lot.id, 1, 6000));
  }
  const fillToCapacity = (target: typeof towerWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      if ((house.constructionProgress ?? 100) < 100) continue;
      const capacity = houseCapacityFor(house);
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < capacity; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `tower-filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillToCapacity(towerWorld);
  towerWorld.day = 200; // cooldown de 60 dias desde a última obra (dia 1) já passou
  const towerStarted = advanceConstruction(towerWorld, (m) => towerLog.push(m));
  assert.ok(towerStarted, "tudo cheio sobe o prédio da fila");
  assert.equal(towerStarted.id, buildingLot.id);
  assert.equal(towerStarted.floors, buildingLot.floors);
  assert.equal(towerStarted.constructionProgress, 0, "obra do prédio começa na fundação");
  assert.ok(towerStarted.constructionCost >= 20000, "obra do prédio custa por andar e altura");
  assert.ok(towerLog.some((m) => m.includes("andares")), "início da obra do prédio é registrado");
  towerWorld.day += CONSTRUCTION_DURATION_DAYS; // dia +10: casa estaria pronta, prédio não
  assert.equal(advanceConstruction(towerWorld, (m) => towerLog.push(m)), null, "prédio leva mais que uma casa");
  assert.ok(towerStarted.constructionProgress < 100);
  towerWorld.day += constructionDurationForFloors(buildingLot.floors) - CONSTRUCTION_DURATION_DAYS;
  const towerBuilt = advanceConstruction(towerWorld, (m) => towerLog.push(m));
  assert.ok(towerBuilt, "prédio fica pronto na própria duração");
  assert.equal(towerBuilt.id, buildingLot.id);
  assert.equal(towerBuilt.builtDay, towerWorld.day);
  fillToCapacity(towerWorld);
  assert.equal(advanceConstruction(towerWorld, (m) => towerLog.push(m)), null, "cooldown de 60 dias segura a próxima obra (a fila continua)");

  // Aluguel do prédio: soma dos andares, dividida pelos adultos moradores.
  const towerRentWorld = createWorld(888);
  const towerRent = createBuiltHouseRecord(buildingLot.id, 10, 34000);
  towerRent.floors = buildingLot.floors;
  towerRent.condition = 50;
  towerRent.lastRentDay = 1;
  towerRentWorld.houses.push(towerRent);
  towerRentWorld.day = 32; // dia 1º de fevereiro
  const towerAdults = towerRentWorld.residents.filter((r) => r.ageYears >= 18).slice(0, 2);
  for (const resident of towerRentWorld.residents) {
    resident.homeId = towerRent.id;
    resident.money = 0;
    if (!towerAdults.includes(resident)) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  for (const adult of towerAdults) {
    adult.ageYears = 40;
    adult.money = 5000;
  }
  advanceRent(towerRentWorld, () => {});
  assert.equal(towerRent.rentPaidTotal, RENT_BASE_PER_MONTH * buildingLot.floors, "prédio paga o aluguel de todos os andares");
  assert.ok(towerAdults.every((adult) => adult.money === 5000 - (RENT_BASE_PER_MONTH * buildingLot.floors) / 2), "adultos dividem o aluguel do prédio");

  // Compra do prédio: preço soma os andares; o morador mais rico quita.
  const towerBuyWorld = createWorld(999);
  const towerBuy = createBuiltHouseRecord(buildingLot.id, 10, 34000);
  towerBuy.floors = buildingLot.floors;
  towerBuy.condition = 50;
  towerBuyWorld.houses.push(towerBuy);
  const towerBuyer = towerBuyWorld.residents.find((r) => r.ageYears >= 18);
  assert.ok(towerBuyer, "mundo de compra do prédio tem adulto");
  for (const resident of towerBuyWorld.residents) {
    resident.money = 0;
    if (resident.id !== towerBuyer.id) resident.ageYears = Math.min(resident.ageYears, 10);
    resident.homeId = towerBuy.id;
  }
  towerBuyer.ageYears = 40;
  const towerLot = houseLotById(buildingLot.id);
  const towerMultiplier = towerLot ? terrainAt(generateTerrain(999), towerLot.x, towerLot.z).buildCostMultiplier : 1;
  const towerPrice = houseValueFor(50, buildingLot.floors, towerMultiplier);
  towerBuyer.money = towerPrice;
  advancePurchases(towerBuyWorld, () => {});
  assert.equal(towerBuy.ownerId, towerBuyer.id, "morador mais rico compra o prédio inteiro");
  assert.equal(towerBuy.purchaseTotal, towerPrice);
  assert.equal(towerBuyer.money, 0, "preço do prédio sai do bolso do comprador");
}

// Vila / conjunto residencial (v0.29.0, Fase 3): tipo de moradia, capacidade
// pequena, custo e obra da vila, migração v20→v21, construção do conjunto
// como um projeto único depois do prédio e portas alcançáveis.
{
  // Regras puras: tipo derivado do id, capacidade, custo e duração da vila.
  assert.equal(houseKindForId("vila-1a"), "village");
  assert.equal(houseKindForId("predio-1"), "apartment");
  assert.equal(houseKindForId("casa-1"), "house");
  assert.equal(houseKindFor("lixo", "vila-1a"), "village", "tipo inválido cai para o derivado do id");
  assert.equal(houseKindFor("apartment", "predio-1"), "apartment", "tipo válido guardado é mantido");
  assert.equal(houseCapacityFor({ kind: "village" }), VILLAGE_HOUSE_CAPACITY);
  assert.equal(houseCapacityFor({ kind: "village" }), 3, "casinha de vila cabe um domicílio pequeno");
  assert.equal(houseCapacityFor({ floors: 4 }), 20, "prédio mantém a capacidade por andar");
  assert.equal(houseCapacityFor({}), 5, "sem tipo nem andar é casa");
  assert.equal(constructionDurationForFloors(1, "village"), VILLAGE_CONSTRUCTION_DURATION_DAYS);
  assert.equal(constructionDurationForFloors(1, "village"), 8, "casinha de vila leva 8 dias de obra");
  assert.equal(constructionDurationForFloors(4, "apartment"), 25, "prédio mantém a duração por andar");
  assert.equal(constructionCostFor(1, 1, "village"), Math.round(HOUSE_CONSTRUCTION_BASE * VILLAGE_CONSTRUCTION_COST_FACTOR));
  assert.equal(constructionCostFor(1, 1, "village"), 3600, "casinha de vila custa 60% da base");
  assert.equal(constructionCostFor(1, 4, "apartment"), Math.round(HOUSE_CONSTRUCTION_BASE * 4 * 1.45), "prédio mantém o custo por andar + altura");
  assert.equal(houseLabelFor("vila-1a"), "vila 1a");
  assert.equal(houseLabelFor("predio-1"), "prédio 1");

  // Layout: a vila existe, as unidades resolvem e os footprints não se sobrepõem.
  const village = cityLayout.villages[0];
  assert.ok(village, "há uma vila no layout");
  assert.equal(village.name, "Vila das Acácias");
  assert.equal(village.units.length, 3, "vila tem 3 casinhas ao redor do pátio");
  assert.equal(villageForUnitId("vila-1b")?.id, village.id, "casinha pertence à vila");
  assert.equal(villageForUnitId("casa-1"), undefined, "casa solta não pertence a vila");
  assert.equal(villageUnits().length, 9, "9 casinhas de vila no total (3 vilas de 3)");
  assert.equal(allHouseLots().length, cityLayout.houses.length + cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length);
  for (const unit of village.units) {
    assert.equal(houseLotById(unit.id)?.id, unit.id, "casinha resolve pela posição");
    assert.ok(!isPositionBlocked(homeDoor(unit).x, homeDoor(unit).z), "porta da casinha é alcançável");
  }
  const footprints = buildingFootprints();
  const villagePrints = footprints.filter((print) => village.units.some((unit) => unit.id === print.id));
  assert.equal(villagePrints.length, 3, "3 footprints de casinha no pathfinding");
  for (const villagePrint of villagePrints) {
    for (const other of footprints) {
      if (other.id === villagePrint.id) continue;
      const overlapX = Math.abs(villagePrint.x - other.x) < villagePrint.halfWidth + other.halfWidth;
      const overlapZ = Math.abs(villagePrint.z - other.z) < villagePrint.halfDepth + other.halfDepth;
      assert.ok(!(overlapX && overlapZ), `footprint da ${villagePrint.id} não sobrepõe ${other.id}`);
    }
  }
  // Pátio comum livre: o centro do pátio não está dentro de nenhum footprint.
  assert.ok(!isPositionBlocked(village.x, village.z + 0.2), "pátio da vila é livre para circular");
  // Portas da vila alcançam trabalho e escola pelo pathfinding (mesmo padrão
  // dos testes v0.13.0: rota existe, termina na porta exata e fora de prédio).
  for (const unit of village.units) {
    const toFactory = findPath(homeDoor(unit), factoryDoor(cityLayout.factories[0]));
    assert.ok(toFactory.length > 0, "casinha da vila alcança a fábrica");
    assert.deepEqual(toFactory[toFactory.length - 1], factoryDoor(cityLayout.factories[0]), "rota da casinha termina na porta da fábrica");
    assert.ok(toFactory.every((point) => !isPositionBlocked(point.x, point.z)), "nenhum ponto da rota entra em prédio");
    const toSchool = findPath(homeDoor(unit), schoolDoor());
    assert.ok(toSchool.length > 0, "casinha da vila alcança a escola");
    assert.deepEqual(toSchool[toSchool.length - 1], schoolDoor(), "rota da casinha termina na porta da escola");
  }

  // Migração v20→v21: casas antigas ganham o tipo derivado do id; casinha
  // de vila guardada em obra é preservada com o tipo certo.
  const legacyV20 = createWorld(60607);
  (legacyV20 as { version: number }).version = 20;
  for (const house of legacyV20.houses) delete (house as Partial<typeof house>).kind;
  const vilaRecord = createUnderConstructionHouseRecord("vila-1a", 50, 3600, 1, "village");
  delete (vilaRecord as Partial<typeof vilaRecord>).kind;
  legacyV20.houses.push(vilaRecord);
  const migratedV21 = migrateWorld(JSON.parse(JSON.stringify(legacyV20)));
  assert.ok(migratedV21, "save v20 migra para v21");
  assert.equal(migratedV21.version, 44);
  assert.ok(migratedV21.houses.slice(0, 6).every((house) => house.kind === "house"), "casas antigas seguem casas");
  const keptVila = migratedV21.houses.find((house) => house.id === "vila-1a");
  assert.ok(keptVila, "casinha de vila em obra guardada é preservada na migração");
  assert.equal(keptVila.kind, "village", "tipo da casinha deriva do id no save antigo");
  assert.equal(keptVila.constructionProgress, 0);

  // Construção: casas, lotes e prédio cheios (cooldown passado) constroem a
  // vila como um projeto único; as 3 casinhas terminam juntas no dia 8.
  const vilaWorld = createWorld(7777);
  const vilaLog: string[] = [];
  for (const lot of cityLayout.futureHouseLots) {
    vilaWorld.houses.push(createBuiltHouseRecord(lot.id, 1, 6000));
  }
  const vilaTower = createBuiltHouseRecord(cityLayout.apartmentBuildings[0].id, 1, 34000);
  vilaTower.floors = cityLayout.apartmentBuildings[0].floors;
  vilaWorld.houses.push(vilaTower);
  const fillToCapacity = (target: typeof vilaWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      if ((house.constructionProgress ?? 100) < 100) continue;
      const capacity = houseCapacityFor(house);
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < capacity; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `vila-filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillToCapacity(vilaWorld);
  vilaWorld.day = 200; // cooldown de 60 dias desde a última obra (dia 1) já passou
  const vilaStarted = advanceConstruction(vilaWorld, (m) => vilaLog.push(m));
  assert.ok(vilaStarted, "tudo cheio constrói a vila da fila");
  assert.equal(vilaStarted.id, "vila-1a", "vila começa pela primeira casinha");
  const vilaUnits = vilaWorld.houses.filter((house) => house.id.startsWith("vila-"));
  assert.equal(vilaUnits.length, 3, "o projeto abre as 3 casinhas de uma vez");
  assert.ok(vilaUnits.every((house) => house.kind === "village" && house.constructionStartedDay === 200 && house.constructionProgress === 0), "casinhas começam juntas na fundação");
  assert.ok(vilaLog.some((m) => m.includes("Vila das Acácias")), "início da obra da vila é registrado");
  assert.ok(vilaLog.some((m) => m.includes("8 dias")), "obra da vila dura 8 dias no registro");
  vilaWorld.day += 4;
  assert.equal(advanceConstruction(vilaWorld, () => {}), null, "vila leva 8 dias, não 4");
  assert.ok(vilaUnits.every((house) => house.constructionProgress === 50), "4 dias de 8 = meio da obra da vila");
  vilaWorld.day += 4;
  const vilaBuilt = advanceConstruction(vilaWorld, (m) => vilaLog.push(m));
  assert.ok(vilaBuilt, "vila fica pronta no dia 8");
  assert.ok(vilaUnits.every((house) => house.constructionProgress === 100 && house.builtDay === vilaWorld.day), "as 3 casinhas terminam juntas no mesmo dia");
  fillToCapacity(vilaWorld);
  assert.equal(advanceConstruction(vilaWorld, () => {}), null, "cooldown de 60 dias segura a próxima obra (a fila continua)");

  // Capacidade da vila na mudança: grupo de 4 não cabe na casinha (3);
  // casal (2) cabe e escolhe a casinha menos ocupada.
  const vilaOnly = vilaWorld.houses.filter((house) => house.id.startsWith("vila-"));
  const vilaCaps = new Map(vilaOnly.map((house) => [house.id, houseCapacityFor(house)]));
  assert.equal(pickMoveOutHouse(vilaOnly, new Map([["vila-1a", 0]]), "casa-1", 4, vilaCaps), null, "grupo de 4 não cabe na casinha da vila");
  assert.equal(pickMoveOutHouse(vilaOnly, new Map([["vila-1a", 0], ["vila-1b", 1]]), "casa-1", 2, vilaCaps), "vila-1a", "casal cabe na casinha menos ocupada");
}

// Condomínio com portaria e taxa (v0.30.0, Fase 3): tipo de moradia, capacidade
// média, custo e obra do conjunto, taxa mensal, migração v21→v22, construção
// do projeto único depois da vila e portas alcançáveis.
{
  // Regras puras: tipo derivado do id, capacidade, custo, duração e taxa.
  assert.equal(houseKindForId("cond-1a"), "condominium");
  assert.equal(houseKindForId("vila-1a"), "village");
  assert.equal(houseKindFor("lixo", "cond-1a"), "condominium", "tipo inválido cai para o derivado do id");
  assert.equal(houseKindFor("condominium", "cond-1a"), "condominium", "tipo válido guardado é mantido");
  assert.equal(houseCapacityFor({ kind: "condominium" }), CONDOMINIUM_HOUSE_CAPACITY);
  assert.equal(houseCapacityFor({ kind: "condominium" }), 4, "unidade de condomínio cabe um domicílio médio");
  assert.equal(houseCapacityFor({ kind: "village" }), 3, "casinha de vila mantém a capacidade pequena");
  assert.equal(constructionDurationForFloors(1, "condominium"), CONDOMINIUM_CONSTRUCTION_DURATION_DAYS);
  assert.equal(constructionDurationForFloors(1, "condominium"), 9, "unidade de condomínio leva 9 dias de obra");
  assert.equal(constructionCostFor(1, 1, "condominium"), Math.round(HOUSE_CONSTRUCTION_BASE * CONDOMINIUM_CONSTRUCTION_COST_FACTOR));
  assert.equal(constructionCostFor(1, 1, "condominium"), 4800, "unidade de condomínio custa 80% da base");
  assert.equal(condoFeeFor("condominium"), CONDO_FEE_PER_MONTH);
  assert.equal(condoFeeFor("condominium"), 80, "taxa mensal do condomínio é R$ 80 por unidade");
  assert.equal(condoFeeFor("house"), 0, "casa solta não paga taxa de condomínio");
  assert.equal(condoFeeFor("village"), 0, "casinha de vila não paga taxa de condomínio");
  assert.equal(condoFeeFor("apartment"), 0, "prédio não paga taxa de condomínio");
  assert.equal(houseLabelFor("cond-1a"), "condomínio 1a");

  // Layout: o condomínio existe, as unidades resolvem e os footprints não se sobrepõem.
  const condominium = cityLayout.condominiums[0];
  assert.ok(condominium, "há um condomínio no layout");
  assert.equal(condominium.name, "Condomínio dos Ipês");
  assert.equal(condominium.units.length, 4, "condomínio tem 4 unidades ao redor do pátio");
  assert.equal(condominiumForUnitId("cond-1b")?.id, condominium.id, "unidade pertence ao condomínio");
  assert.equal(condominiumForUnitId("casa-1"), undefined, "casa solta não pertence a condomínio");
  assert.equal(condominiumUnits().length, 12, "12 unidades de condomínio no total (3 condomínios de 4)");
  assert.equal(allHouseLots().length, cityLayout.houses.length + cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length);
  for (const unit of condominium.units) {
    assert.equal(houseLotById(unit.id)?.id, unit.id, "unidade resolve pela posição");
    assert.ok(!isPositionBlocked(homeDoor(unit).x, homeDoor(unit).z), "porta da unidade é alcançável");
  }
  const footprints = buildingFootprints();
  const condoPrints = footprints.filter((print) => condominium.units.some((unit) => unit.id === print.id));
  assert.equal(condoPrints.length, 4, "4 footprints de unidade no pathfinding");
  for (const condoPrint of condoPrints) {
    for (const other of footprints) {
      if (other.id === condoPrint.id) continue;
      const overlapX = Math.abs(condoPrint.x - other.x) < condoPrint.halfWidth + other.halfWidth;
      const overlapZ = Math.abs(condoPrint.z - other.z) < condoPrint.halfDepth + other.halfDepth;
      assert.ok(!(overlapX && overlapZ), `footprint da ${condoPrint.id} não sobrepõe ${other.id}`);
    }
  }
  // Pátio comum livre: o centro do pátio não está dentro de nenhum footprint.
  assert.ok(!isPositionBlocked(condominium.x, condominium.z + 0.2), "pátio do condomínio é livre para circular");
  // Portaria ao sul do pátio fora de qualquer footprint (só visual, mas sem
  // encostar em prédio nem na Mina).
  assert.ok(!isPositionBlocked(condominium.x, condominium.z + 3.4), "portaria do condomínio fica em terreno livre");
  // Terreno dos lotes do condomínio é construível sem custo absurdo (núcleo plano).
  const condoTerrain = generateTerrain(20261211);
  for (const unit of condominium.units) {
    const lotTerrain = terrainAt(condoTerrain, unit.x, unit.z);
    assert.ok(lotTerrain.buildCostMultiplier < 2, "lote do condomínio não tem custo de obra absurdo");
  }
  // Portas do condomínio alcançam trabalho e escola pelo pathfinding (mesmo
  // padrão dos testes v0.13.0: rota existe, termina na porta exata e fora de prédio).
  for (const unit of condominium.units) {
    const toFactory = findPath(homeDoor(unit), factoryDoor(cityLayout.factories[0]));
    assert.ok(toFactory.length > 0, "unidade do condomínio alcança a fábrica");
    assert.deepEqual(toFactory[toFactory.length - 1], factoryDoor(cityLayout.factories[0]), "rota da unidade termina na porta da fábrica");
    assert.ok(toFactory.every((point) => !isPositionBlocked(point.x, point.z)), "nenhum ponto da rota entra em prédio");
    const toSchool = findPath(homeDoor(unit), schoolDoor());
    assert.ok(toSchool.length > 0, "unidade do condomínio alcança a escola");
    assert.deepEqual(toSchool[toSchool.length - 1], schoolDoor(), "rota da unidade termina na porta da escola");
  }

  // Migração v21→v22: casas antigas ganham os campos da taxa zerados; unidade
  // de condomínio guardada em obra é preservada com o tipo certo.
  const legacyV21 = createWorld(60607);
  (legacyV21 as { version: number }).version = 21;
  for (const house of legacyV21.houses) {
    delete (house as Partial<typeof house>).condoArrears;
    delete (house as Partial<typeof house>).lastCondoFeeDay;
    delete (house as Partial<typeof house>).condoFeePaidTotal;
  }
  const condoRecord = createUnderConstructionHouseRecord("cond-1a", 50, 4800, 1, "condominium");
  delete (condoRecord as Partial<typeof condoRecord>).kind;
  legacyV21.houses.push(condoRecord);
  const migratedV22 = migrateWorld(JSON.parse(JSON.stringify(legacyV21)));
  assert.ok(migratedV22, "save v21 migra para v22");
  assert.equal(migratedV22.version, 44);
  assert.ok(migratedV22.houses.slice(0, 6).every((house) => house.condoArrears === 0 && house.condoFeePaidTotal === 0), "casas antigas começam sem taxa de condomínio");
  const keptCondo = migratedV22.houses.find((house) => house.id === "cond-1a");
  assert.ok(keptCondo, "unidade de condomínio em obra guardada é preservada na migração");
  assert.equal(keptCondo.kind, "condominium", "tipo da unidade deriva do id no save antigo");
  assert.equal(keptCondo.constructionProgress, 0);

  // Taxa mensal: no dia 1º, unidade ocupada cobra R$ 80 divididos entre os
  // adultos; sem saldo o resto vira atraso; casa solta e unidade vazia não pagam.
  const feeWorld = createWorld(4242);
  const feeLog: string[] = [];
  const condoHouse = createBuiltHouseRecord("cond-1a", 1, 4800);
  condoHouse.kind = "condominium";
  feeWorld.houses.push(condoHouse);
  const richAdult = { ...feeWorld.residents[0], id: "cond-rico", alive: true, ageYears: 30, homeId: "cond-1a", money: 500 };
  const poorAdult = { ...feeWorld.residents[1], id: "cond-pobre", alive: true, ageYears: 28, homeId: "cond-1a", money: 100 };
  feeWorld.residents.push(richAdult, poorAdult);
  feeWorld.day = 32; // 01/02 do ano 1: dia 1º do mês
  assert.equal(dateFromAbsoluteDay(feeWorld.day).dayOfMonth, 1, "dia 32 é dia 1º do mês no calendário do jogo");
  advanceCondoFees(feeWorld, (m) => feeLog.push(m));
  assert.equal(condoHouse.condoFeePaidTotal, 80, "taxa de R$ 80 paga no dia 1º");
  assert.equal(condoHouse.condoArrears, 0, "sem atraso quando há saldo");
  assert.equal(richAdult.money, 460, "adulto mais rico paga a metade (R$ 40 da divisão)");
  assert.equal(poorAdult.money, 60, "segundo adulto paga a outra metade (R$ 40)");
  assert.ok(feeLog.some((m) => m.includes("taxa de condomínio")), "pagamento da taxa é registrado");
  // Fora do dia 1º não há cobrança.
  feeWorld.day = 33;
  advanceCondoFees(feeWorld, () => {});
  assert.equal(condoHouse.condoFeePaidTotal, 80, "fora do dia 1º não cobra de novo");
  // Sem saldo em ninguém: tudo vira atraso e é quitado no mês seguinte.
  richAdult.money = 0;
  poorAdult.money = 0;
  feeWorld.day = 60; // 01/03 do ano 1
  assert.equal(dateFromAbsoluteDay(feeWorld.day).dayOfMonth, 1, "dia 60 é dia 1º do mês");
  advanceCondoFees(feeWorld, (m) => feeLog.push(m));
  assert.equal(condoHouse.condoArrears, 80, "sem saldo, a taxa vira atraso da unidade");
  richAdult.money = 500;
  poorAdult.money = 500;
  feeWorld.day = 91; // 01/04 do ano 1
  advanceCondoFees(feeWorld, () => {});
  assert.equal(condoHouse.condoArrears, 0, "atraso é quitado quando há saldo no mês seguinte");
  assert.equal(condoHouse.condoFeePaidTotal, 240, "3 meses de taxa pagos no total (80 + 80 + 80)");
  // Dono também paga taxa: unidade própria não fica isenta.
  condoHouse.ownerId = richAdult.id;
  condoHouse.lastCondoFeeDay = 0;
  richAdult.money = 500;
  feeWorld.day = 121; // 01/05 do ano 1
  advanceCondoFees(feeWorld, () => {});
  assert.equal(condoHouse.condoFeePaidTotal, 320, "casa própria de condomínio continua pagando a taxa");
  // Casa solta ocupada no mesmo dia 1º não paga taxa de condomínio.
  const houseFeeWorld = createWorld(5151);
  houseFeeWorld.day = 32;
  const houseBefore = houseFeeWorld.houses[0].condoFeePaidTotal;
  advanceCondoFees(houseFeeWorld, () => {});
  assert.equal(houseFeeWorld.houses[0].condoFeePaidTotal, houseBefore, "casa solta não paga taxa");
  // Unidade vazia não gera dívida: só avança a cobrança.
  const emptyWorld = createWorld(6161);
  const emptyCondo = createBuiltHouseRecord("cond-1a", 1, 4800);
  emptyCondo.kind = "condominium";
  emptyWorld.houses.push(emptyCondo);
  emptyWorld.day = 32;
  advanceCondoFees(emptyWorld, () => {});
  assert.equal(emptyCondo.condoArrears, 0, "unidade vazia não acumula atraso");
  assert.equal(emptyCondo.lastCondoFeeDay, 32, "unidade vazia avança a cobrança sem dívida");

  // Construção: casas, lotes, prédio e vila cheios (cooldown passado) constroem
  // o condomínio como um projeto único; as 4 unidades terminam juntas no dia 9.
  const condoWorld = createWorld(7777);
  const condoLog: string[] = [];
  for (const lot of cityLayout.futureHouseLots) {
    condoWorld.houses.push(createBuiltHouseRecord(lot.id, 1, 6000));
  }
  const condoTower = createBuiltHouseRecord(cityLayout.apartmentBuildings[0].id, 1, 34000);
  condoTower.floors = cityLayout.apartmentBuildings[0].floors;
  condoWorld.houses.push(condoTower);
  for (const unit of villageUnits()) {
    condoWorld.houses.push(createBuiltHouseRecord(unit.id, 1, 3600));
  }
  const fillToCapacity = (target: typeof condoWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      if ((house.constructionProgress ?? 100) < 100) continue;
      const capacity = houseCapacityFor(house);
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < capacity; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `condo-filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillToCapacity(condoWorld);
  condoWorld.day = 200; // cooldown de 60 dias desde a última obra (dia 1) já passou
  const condoStarted = advanceConstruction(condoWorld, (m) => condoLog.push(m));
  assert.ok(condoStarted, "tudo cheio constrói o condomínio da fila");
  assert.equal(condoStarted.id, "cond-1a", "condomínio começa pela primeira unidade");
  const condoUnits = condoWorld.houses.filter((house) => house.id.startsWith("cond-"));
  assert.equal(condoUnits.length, 4, "o projeto abre as 4 unidades de uma vez");
  assert.ok(condoUnits.every((house) => house.kind === "condominium" && house.constructionStartedDay === 200 && house.constructionProgress === 0), "unidades começam juntas na fundação");
  assert.ok(condoLog.some((m) => m.includes("Condomínio dos Ipês")), "início da obra do condomínio é registrado");
  assert.ok(condoLog.some((m) => m.includes("9 dias")), "obra do condomínio dura 9 dias no registro");
  condoWorld.day += 5;
  assert.equal(advanceConstruction(condoWorld, () => {}), null, "condomínio leva 9 dias, não 5");
  assert.ok(condoUnits.every((house) => house.constructionProgress === 55), "5 dias de 9 = 55% da obra do condomínio");
  condoWorld.day += 4;
  const condoBuilt = advanceConstruction(condoWorld, (m) => condoLog.push(m));
  assert.ok(condoBuilt, "condomínio fica pronto no dia 9");
  assert.ok(condoUnits.every((house) => house.constructionProgress === 100 && house.builtDay === condoWorld.day), "as 4 unidades terminam juntas no mesmo dia");
  fillToCapacity(condoWorld);
  assert.equal(advanceConstruction(condoWorld, () => {}), null, "cooldown de 60 dias segura a próxima obra (a fila continua)");

  // Capacidade do condomínio na mudança: grupo de 5 não cabe na unidade (4);
  // casal (2) cabe e escolhe a unidade menos ocupada.
  const condoOnly = condoWorld.houses.filter((house) => house.id.startsWith("cond-"));
  const condoCaps = new Map(condoOnly.map((house) => [house.id, houseCapacityFor(house)]));
  assert.equal(pickMoveOutHouse(condoOnly, new Map([["cond-1a", 0]]), "casa-1", 5, condoCaps), null, "grupo de 5 não cabe na unidade do condomínio");
  assert.equal(pickMoveOutHouse(condoOnly, new Map([["cond-1a", 0], ["cond-1b", 2]]), "casa-1", 2, condoCaps), "cond-1a", "casal cabe na unidade menos ocupada");
}

// Segunda vila e segundo condomínio (v0.33.0, Fase 3): layout, footprints,
// pátios livres, portas alcançáveis, migração v23→v24 e construção dos dois
// projetos na ordem da fila (vila-2 depois da vila-1, cond-2 depois do cond-1).
{
  // Layout: os segundos conjuntos existem, com os nomes e as unidades certas.
  const village2 = cityLayout.villages[1];
  assert.ok(village2, "há uma segunda vila no layout");
  assert.equal(village2.name, "Vila dos Girassóis");
  assert.equal(village2.units.length, 3, "segunda vila tem 3 casinhas ao redor do pátio");
  assert.equal(villageForUnitId("vila-2b")?.id, village2.id, "casinha pertence à segunda vila");
  assert.equal(villageUnits().length, 9, "9 casinhas de vila no total");
  const condominium2 = cityLayout.condominiums[1];
  assert.ok(condominium2, "há um segundo condomínio no layout");
  assert.equal(condominium2.name, "Condomínio das Palmeiras");
  assert.equal(condominium2.units.length, 4, "segundo condomínio tem 4 unidades ao redor do pátio");
  assert.equal(condominiumForUnitId("cond-2c")?.id, condominium2.id, "unidade pertence ao segundo condomínio");
  assert.equal(condominiumUnits().length, 12, "12 unidades de condomínio no total");
  assert.equal(allHouseLots().length, cityLayout.houses.length + cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length);

  // Footprints dos novos conjuntos não se sobrepõem a nenhum outro.
  const footprints = buildingFootprints();
  const newPrints = footprints.filter((print) => print.id.startsWith("vila-2") || print.id.startsWith("cond-2"));
  assert.equal(newPrints.length, 7, "7 footprints novos no pathfinding (3 casinhas + 4 unidades)");
  for (const print of newPrints) {
    for (const other of footprints) {
      if (other.id === print.id) continue;
      const overlapX = Math.abs(print.x - other.x) < print.halfWidth + other.halfWidth;
      const overlapZ = Math.abs(print.z - other.z) < print.halfDepth + other.halfDepth;
      assert.ok(!(overlapX && overlapZ), `footprint da ${print.id} não sobrepõe ${other.id}`);
    }
  }
  // Pátios comuns livres e portaria do segundo condomínio em terreno livre.
  assert.ok(!isPositionBlocked(village2.x, village2.z + 0.2), "pátio da segunda vila é livre para circular");
  assert.ok(!isPositionBlocked(condominium2.x, condominium2.z + 0.2), "pátio do segundo condomínio é livre para circular");
  assert.ok(!isPositionBlocked(condominium2.x, condominium2.z + 3.4), "portaria do segundo condomínio fica em terreno livre");
  // Terreno dos lotes novos é construível sem custo absurdo (núcleo plano).
  const terrain = generateTerrain(20261211);
  for (const unit of [...village2.units, ...condominium2.units]) {
    const lotTerrain = terrainAt(terrain, unit.x, unit.z);
    assert.ok(lotTerrain.buildCostMultiplier < 2, "lote do segundo conjunto não tem custo de obra absurdo");
  }
  // Portas dos novos conjuntos alcançam trabalho e escola pelo pathfinding.
  for (const unit of [...village2.units, ...condominium2.units]) {
    assert.equal(houseLotById(unit.id)?.id, unit.id, "unidade nova resolve pela posição");
    assert.ok(!isPositionBlocked(homeDoor(unit).x, homeDoor(unit).z), "porta da unidade nova é alcançável");
    const toFactory = findPath(homeDoor(unit), factoryDoor(cityLayout.factories[0]));
    assert.ok(toFactory.length > 0, "unidade nova alcança a fábrica");
    assert.deepEqual(toFactory[toFactory.length - 1], factoryDoor(cityLayout.factories[0]), "rota da unidade nova termina na porta da fábrica");
    assert.ok(toFactory.every((point) => !isPositionBlocked(point.x, point.z)), "nenhum ponto da rota entra em prédio");
    const toSchool = findPath(homeDoor(unit), schoolDoor());
    assert.ok(toSchool.length > 0, "unidade nova alcança a escola");
    assert.deepEqual(toSchool[toSchool.length - 1], schoolDoor(), "rota da unidade nova termina na porta da escola");
  }

  // Migração v23→v24: casinha da vila-1 e unidade do cond-1 guardadas são
  // preservadas; o save sobe para a versão atual sem apagar ninguém.
  const legacyV23 = createWorld(60607);
  (legacyV23 as { version: number }).version = 23;
  const vila1Record = createBuiltHouseRecord("vila-1a", 100, 3600);
  vila1Record.kind = "village";
  const condo1Record = createBuiltHouseRecord("cond-1a", 120, 4800);
  condo1Record.kind = "condominium";
  legacyV23.houses.push(vila1Record, condo1Record);
  const migratedV24 = migrateWorld(JSON.parse(JSON.stringify(legacyV23)));
  assert.ok(migratedV24, "save v23 migra para v24");
  assert.equal(migratedV24.version, 44);
  assert.ok(migratedV24.houses.some((house) => house.id === "vila-1a" && house.kind === "village"), "casinha da vila-1 guardada é preservada na migração");
  assert.ok(migratedV24.houses.some((house) => house.id === "cond-1a" && house.kind === "condominium"), "unidade do cond-1 guardada é preservada na migração");
  assert.equal(migratedV24.residents.length, legacyV23.residents.length, "migração não apaga ninguém");

  // Construção em cadeia: a fila é vila-1 → vila-2 → vila-3 → cond-1 →
  // cond-2 → cond-3 (v0.36.0: todas as vilas antes de todos os condomínios).
  // Com lotes, prédio e vila-1 prontos e cheios, a cidade constrói a vila-2;
  // depois da vila-3 pronta e cheia, o cond-1; depois do cond-1 pronto e
  // cheio (com os cooldowns de 60 dias entre as obras), constrói o cond-2 —
  // cada projeto com as unidades juntas.
  const chainWorld = createWorld(7777);
  const chainLog: string[] = [];
  for (const lot of cityLayout.futureHouseLots) {
    chainWorld.houses.push(createBuiltHouseRecord(lot.id, 1, 6000));
  }
  const chainTower = createBuiltHouseRecord(cityLayout.apartmentBuildings[0].id, 1, 34000);
  chainTower.floors = cityLayout.apartmentBuildings[0].floors;
  chainWorld.houses.push(chainTower);
  for (const unit of cityLayout.villages[0].units) {
    chainWorld.houses.push(createBuiltHouseRecord(unit.id, 1, 3600));
  }
  const fillToCapacity = (target: typeof chainWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      if ((house.constructionProgress ?? 100) < 100) continue;
      const capacity = houseCapacityFor(house);
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < capacity; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `chain-filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillToCapacity(chainWorld);
  chainWorld.day = 200; // cooldown de 60 dias desde a última obra (dia 1) já passou
  const vila2Started = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(vila2Started, "tudo cheio constrói a segunda vila da fila");
  assert.equal(vila2Started.id, "vila-2a", "segunda vila começa pela primeira casinha");
  const vila2Units = chainWorld.houses.filter((house) => house.id.startsWith("vila-2"));
  assert.equal(vila2Units.length, 3, "o projeto abre as 3 casinhas da segunda vila de uma vez");
  assert.ok(vila2Units.every((house) => house.kind === "village" && house.constructionStartedDay === 200 && house.constructionProgress === 0), "casinhas da segunda vila começam juntas na fundação");
  assert.ok(chainLog.some((m) => m.includes("Vila dos Girassóis")), "início da obra da segunda vila é registrado");
  assert.ok(chainLog.some((m) => m.includes("8 dias")), "obra da segunda vila dura 8 dias no registro");
  chainWorld.day += 4;
  assert.equal(advanceConstruction(chainWorld, () => {}), null, "segunda vila leva 8 dias, não 4");
  assert.ok(vila2Units.every((house) => house.constructionProgress === 50), "4 dias de 8 = meio da obra da segunda vila");
  chainWorld.day += 4;
  const vila2Built = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(vila2Built, "segunda vila fica pronta no dia 8");
  assert.ok(vila2Units.every((house) => house.constructionProgress === 100 && house.builtDay === chainWorld.day), "as 3 casinhas da segunda vila terminam juntas no mesmo dia");
  // Cooldown de 60 dias antes da vila-3 (v0.36.0): todas as vilas vêm antes
  // dos condomínios na fila; depois dela, o primeiro condomínio.
  fillToCapacity(chainWorld);
  chainWorld.day += 60;
  const vila3StartedHere = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(vila3StartedHere, "passado o cooldown, a fila constrói a terceira vila");
  assert.equal(vila3StartedHere.id, "vila-3a", "terceira vila vem antes do primeiro condomínio");
  chainWorld.day += 8;
  const vila3BuiltHere = advanceConstruction(chainWorld, () => {});
  assert.ok(vila3BuiltHere, "terceira vila fica pronta no dia 8");
  // Cooldown de 60 dias antes do cond-1; depois dele, o primeiro condomínio.
  fillToCapacity(chainWorld);
  chainWorld.day += 60;
  const cond1Started = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(cond1Started, "passado o cooldown, a fila constrói o primeiro condomínio");
  assert.equal(cond1Started.id, "cond-1a", "primeiro condomínio vem antes do segundo");
  chainWorld.day += 9;
  const cond1Built = advanceConstruction(chainWorld, () => {});
  assert.ok(cond1Built, "primeiro condomínio fica pronto no dia 9");
  fillToCapacity(chainWorld);
  chainWorld.day += 60;
  const cond2Started = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(cond2Started, "passado o cooldown, a fila constrói o segundo condomínio");
  assert.equal(cond2Started.id, "cond-2a", "segundo condomínio começa pela primeira unidade");
  const cond2Units = chainWorld.houses.filter((house) => house.id.startsWith("cond-2"));
  assert.equal(cond2Units.length, 4, "o projeto abre as 4 unidades do segundo condomínio de uma vez");
  const cond2StartDay = chainWorld.day;
  assert.ok(cond2Units.every((house) => house.kind === "condominium" && house.constructionStartedDay === cond2StartDay && house.constructionProgress === 0), "unidades do segundo condomínio começam juntas na fundação");
  assert.ok(chainLog.some((m) => m.includes("Condomínio das Palmeiras")), "início da obra do segundo condomínio é registrado");
  assert.ok(chainLog.some((m) => m.includes("9 dias")), "obra do segundo condomínio dura 9 dias no registro");
  chainWorld.day += 5;
  assert.equal(advanceConstruction(chainWorld, () => {}), null, "segundo condomínio leva 9 dias, não 5");
  assert.ok(cond2Units.every((house) => house.constructionProgress === 55), "5 dias de 9 = 55% da obra do segundo condomínio");
  chainWorld.day += 4;
  const cond2Built = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(cond2Built, "segundo condomínio fica pronto no dia 9");
  assert.ok(cond2Units.every((house) => house.constructionProgress === 100 && house.builtDay === chainWorld.day), "as 4 unidades do segundo condomínio terminam juntas no mesmo dia");
  assert.equal(chainWorld.day - cond2StartDay, 9, "segundo condomínio levou 9 dias do início à entrega");
  // Capacidade do segundo condomínio na mudança: grupo de 5 não cabe (4).
  const cond2Only = chainWorld.houses.filter((house) => house.id.startsWith("cond-2"));
  const cond2Caps = new Map(cond2Only.map((house) => [house.id, houseCapacityFor(house)]));
  assert.equal(pickMoveOutHouse(cond2Only, new Map([["cond-2a", 0]]), "casa-1", 5, cond2Caps), null, "grupo de 5 não cabe na unidade do segundo condomínio");
  assert.equal(pickMoveOutHouse(cond2Only, new Map([["cond-2a", 0], ["cond-2b", 2]]), "casa-1", 2, cond2Caps), "cond-2a", "casal cabe na unidade menos ocupada do segundo condomínio");
}

// Terceira vila e terceiro condomínio (v0.36.0, Fase 3): layout, footprints,
// pátios livres, portas alcançáveis, migração v26→v27 e construção dos dois
// projetos na ordem da fila (vila-3 depois da vila-2, cond-3 depois do cond-2).
{
  // Layout: os terceiros conjuntos existem, com os nomes e as unidades certas.
  const village3 = cityLayout.villages[2];
  assert.ok(village3, "há uma terceira vila no layout");
  assert.equal(village3.name, "Vila das Hortênsias");
  assert.equal(village3.units.length, 3, "terceira vila tem 3 casinhas ao redor do pátio");
  assert.equal(villageForUnitId("vila-3b")?.id, village3.id, "casinha pertence à terceira vila");
  assert.equal(villageUnits().length, 9, "9 casinhas de vila no total");
  const condominium3 = cityLayout.condominiums[2];
  assert.ok(condominium3, "há um terceiro condomínio no layout");
  assert.equal(condominium3.name, "Condomínio dos Jacarandás");
  assert.equal(condominium3.units.length, 4, "terceiro condomínio tem 4 unidades ao redor do pátio");
  assert.equal(condominiumForUnitId("cond-3c")?.id, condominium3.id, "unidade pertence ao terceiro condomínio");
  assert.equal(condominiumUnits().length, 12, "12 unidades de condomínio no total");
  assert.equal(allHouseLots().length, cityLayout.houses.length + cityLayout.futureHouseLots.length + cityLayout.apartmentBuildings.length + villageUnits().length + condominiumUnits().length);

  // Footprints dos novos conjuntos não se sobrepõem a nenhum outro.
  const footprints = buildingFootprints();
  const newPrints = footprints.filter((print) => print.id.startsWith("vila-3") || print.id.startsWith("cond-3"));
  assert.equal(newPrints.length, 7, "7 footprints novos no pathfinding (3 casinhas + 4 unidades)");
  for (const print of newPrints) {
    for (const other of footprints) {
      if (other.id === print.id) continue;
      const overlapX = Math.abs(print.x - other.x) < print.halfWidth + other.halfWidth;
      const overlapZ = Math.abs(print.z - other.z) < print.halfDepth + other.halfDepth;
      assert.ok(!(overlapX && overlapZ), `footprint da ${print.id} não sobrepõe ${other.id}`);
    }
  }
  // Pátios comuns livres e portaria do terceiro condomínio em terreno livre.
  assert.ok(!isPositionBlocked(village3.x, village3.z + 0.2), "pátio da terceira vila é livre para circular");
  assert.ok(!isPositionBlocked(condominium3.x, condominium3.z + 0.2), "pátio do terceiro condomínio é livre para circular");
  assert.ok(!isPositionBlocked(condominium3.x, condominium3.z + 3.4), "portaria do terceiro condomínio fica em terreno livre");
  // Terreno dos lotes novos é construível sem custo absurdo (núcleo plano).
  const terrain = generateTerrain(20261211);
  for (const unit of [...village3.units, ...condominium3.units]) {
    const lotTerrain = terrainAt(terrain, unit.x, unit.z);
    assert.ok(lotTerrain.buildCostMultiplier < 2, "lote do terceiro conjunto não tem custo de obra absurdo");
  }
  // Portas dos novos conjuntos alcançam trabalho e escola pelo pathfinding.
  for (const unit of [...village3.units, ...condominium3.units]) {
    assert.equal(houseLotById(unit.id)?.id, unit.id, "unidade nova resolve pela posição");
    assert.ok(!isPositionBlocked(homeDoor(unit).x, homeDoor(unit).z), "porta da unidade nova é alcançável");
    const toFactory = findPath(homeDoor(unit), factoryDoor(cityLayout.factories[0]));
    assert.ok(toFactory.length > 0, "unidade nova alcança a fábrica");
    assert.deepEqual(toFactory[toFactory.length - 1], factoryDoor(cityLayout.factories[0]), "rota da unidade nova termina na porta da fábrica");
    assert.ok(toFactory.every((point) => !isPositionBlocked(point.x, point.z)), "nenhum ponto da rota entra em prédio");
    const toSchool = findPath(homeDoor(unit), schoolDoor());
    assert.ok(toSchool.length > 0, "unidade nova alcança a escola");
    assert.deepEqual(toSchool[toSchool.length - 1], schoolDoor(), "rota da unidade nova termina na porta da escola");
  }

  // Migração v26→v27: casinha da vila-2 e unidade do cond-2 guardadas são
  // preservadas; o save sobe para a versão atual sem apagar ninguém.
  const legacyV26 = createWorld(60607);
  (legacyV26 as { version: number }).version = 26;
  const vila2Record = createBuiltHouseRecord("vila-2a", 200, 3600);
  vila2Record.kind = "village";
  const condo2Record = createBuiltHouseRecord("cond-2a", 260, 4800);
  condo2Record.kind = "condominium";
  legacyV26.houses.push(vila2Record, condo2Record);
  const migratedV27 = migrateWorld(JSON.parse(JSON.stringify(legacyV26)));
  assert.ok(migratedV27, "save v26 migra para v27");
  assert.equal(migratedV27.version, 44);
  assert.ok(migratedV27.houses.some((house) => house.id === "vila-2a" && house.kind === "village"), "casinha da vila-2 guardada é preservada na migração");
  assert.ok(migratedV27.houses.some((house) => house.id === "cond-2a" && house.kind === "condominium"), "unidade do cond-2 guardada é preservada na migração");
  assert.equal(migratedV27.residents.length, legacyV26.residents.length, "migração não apaga ninguém");

  // Construção em cadeia: a fila é vila-1 → vila-2 → vila-3 → cond-1 →
  // cond-2 → cond-3. Com tudo antes da vila-3 pronto e cheio, a cidade
  // constrói a vila-3; depois do cond-2 pronto e cheio (com os cooldowns
  // de 60 dias entre as obras), constrói o cond-3 — cada projeto com as
  // unidades juntas.
  const chainWorld = createWorld(7777);
  const chainLog: string[] = [];
  for (const lot of cityLayout.futureHouseLots) {
    chainWorld.houses.push(createBuiltHouseRecord(lot.id, 1, 6000));
  }
  const chainTower = createBuiltHouseRecord(cityLayout.apartmentBuildings[0].id, 1, 34000);
  chainTower.floors = cityLayout.apartmentBuildings[0].floors;
  chainWorld.houses.push(chainTower);
  for (const village of cityLayout.villages.slice(0, 2)) {
    for (const unit of village.units) {
      chainWorld.houses.push(createBuiltHouseRecord(unit.id, 1, 3600));
    }
  }
  for (const condominium of cityLayout.condominiums.slice(0, 2)) {
    for (const unit of condominium.units) {
      chainWorld.houses.push(createBuiltHouseRecord(unit.id, 1, 4800));
    }
  }
  const fillToCapacity = (target: typeof chainWorld) => {
    const template = target.residents[0];
    let seq = 0;
    for (const house of target.houses) {
      if ((house.constructionProgress ?? 100) < 100) continue;
      const capacity = houseCapacityFor(house);
      const current = target.residents.filter((r) => r.alive && r.homeId === house.id).length;
      for (let i = current; i < capacity; i += 1) {
        seq += 1;
        target.residents.push({ ...template, id: `chain-filler-${house.id}-${seq}`, alive: true, homeId: house.id });
      }
    }
  };
  fillToCapacity(chainWorld);
  chainWorld.day = 200; // cooldown de 60 dias desde a última obra (dia 1) já passou
  const vila3Started = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(vila3Started, "tudo cheio constrói a terceira vila da fila");
  assert.equal(vila3Started.id, "vila-3a", "terceira vila começa pela primeira casinha");
  const vila3Units = chainWorld.houses.filter((house) => house.id.startsWith("vila-3"));
  assert.equal(vila3Units.length, 3, "o projeto abre as 3 casinhas da terceira vila de uma vez");
  assert.ok(vila3Units.every((house) => house.kind === "village" && house.constructionStartedDay === 200 && house.constructionProgress === 0), "casinhas da terceira vila começam juntas na fundação");
  assert.ok(chainLog.some((m) => m.includes("Vila das Hortênsias")), "início da obra da terceira vila é registrado");
  assert.ok(chainLog.some((m) => m.includes("8 dias")), "obra da terceira vila dura 8 dias no registro");
  chainWorld.day += 4;
  assert.equal(advanceConstruction(chainWorld, () => {}), null, "terceira vila leva 8 dias, não 4");
  assert.ok(vila3Units.every((house) => house.constructionProgress === 50), "4 dias de 8 = meio da obra da terceira vila");
  chainWorld.day += 4;
  const vila3Built = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(vila3Built, "terceira vila fica pronta no dia 8");
  assert.ok(vila3Units.every((house) => house.constructionProgress === 100 && house.builtDay === chainWorld.day), "as 3 casinhas da terceira vila terminam juntas no mesmo dia");
  // Cooldown de 60 dias antes do cond-3; depois dele, o terceiro condomínio.
  fillToCapacity(chainWorld);
  chainWorld.day += 60;
  const cond3Started = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(cond3Started, "passado o cooldown, a fila constrói o terceiro condomínio");
  assert.equal(cond3Started.id, "cond-3a", "terceiro condomínio começa pela primeira unidade");
  const cond3Units = chainWorld.houses.filter((house) => house.id.startsWith("cond-3"));
  assert.equal(cond3Units.length, 4, "o projeto abre as 4 unidades do terceiro condomínio de uma vez");
  const cond3StartDay = chainWorld.day;
  assert.ok(cond3Units.every((house) => house.kind === "condominium" && house.constructionStartedDay === cond3StartDay && house.constructionProgress === 0), "unidades do terceiro condomínio começam juntas na fundação");
  assert.ok(chainLog.some((m) => m.includes("Condomínio dos Jacarandás")), "início da obra do terceiro condomínio é registrado");
  assert.ok(chainLog.some((m) => m.includes("9 dias")), "obra do terceiro condomínio dura 9 dias no registro");
  chainWorld.day += 5;
  assert.equal(advanceConstruction(chainWorld, () => {}), null, "terceiro condomínio leva 9 dias, não 5");
  assert.ok(cond3Units.every((house) => house.constructionProgress === 55), "5 dias de 9 = 55% da obra do terceiro condomínio");
  chainWorld.day += 4;
  const cond3Built = advanceConstruction(chainWorld, (m) => chainLog.push(m));
  assert.ok(cond3Built, "terceiro condomínio fica pronto no dia 9");
  assert.ok(cond3Units.every((house) => house.constructionProgress === 100 && house.builtDay === chainWorld.day), "as 4 unidades do terceiro condomínio terminam juntas no mesmo dia");
  assert.equal(chainWorld.day - cond3StartDay, 9, "terceiro condomínio levou 9 dias do início à entrega");
  // Capacidade do terceiro condomínio na mudança: grupo de 5 não cabe (4).
  const cond3Only = chainWorld.houses.filter((house) => house.id.startsWith("cond-3"));
  const cond3Caps = new Map(cond3Only.map((house) => [house.id, houseCapacityFor(house)]));
  assert.equal(pickMoveOutHouse(cond3Only, new Map([["cond-3a", 0]]), "casa-1", 5, cond3Caps), null, "grupo de 5 não cabe na unidade do terceiro condomínio");
  assert.equal(pickMoveOutHouse(cond3Only, new Map([["cond-3a", 0], ["cond-3b", 2]]), "casa-1", 2, cond3Caps), "cond-3a", "casal cabe na unidade menos ocupada do terceiro condomínio");
}

// Hidrologia e arquipélago (v0.31.0, Fase 0.5): rio da nascente à foz, lago e
// segunda ilha — tudo derivado da seed; migração v22→v23 regenera o resumo.
for (const seed of [20261211, 7, 42, 12345]) {
  const grid = generateTerrain(seed);
  const hydro = hydrologyForSeed(seed);
  assert.ok(hydro.river.length >= 10, `seed ${seed}: rio tem ao menos 10 pontos (nascente→foz)`);
  assert.equal(hydrologyForSeed(seed), hydro, `seed ${seed}: hidrologia é a mesma instância em cache`);
  const riverStart = hydro.river[0];
  const riverEnd = hydro.river[hydro.river.length - 1];
  assert.ok(elevationAt(grid, riverStart.x, riverStart.z) > 100, `seed ${seed}: nascente no alto (pico)`);
  assert.ok(elevationAt(grid, riverEnd.x, riverEnd.z) < 0, `seed ${seed}: foz chega ao mar`);
  assert.ok(Math.abs(riverEnd.x - hydro.mouthX) < 0.01 && Math.abs(riverEnd.z - hydro.mouthZ) < 0.01, `seed ${seed}: foz do resumo é o fim do rio`);
  assert.ok(hydro.riverLengthKm > 5, `seed ${seed}: rio tem mais de 5 km`);
  assert.ok(hydro.river.every((point) => !(Math.abs(point.x) <= 38 && Math.abs(point.z) <= 28)), `seed ${seed}: rio não atravessa o núcleo da cidade`);
  // O rio desce (quase) sempre no campo suavizado que ele segue: nenhum
  // trecho sobe mais que 2 m; no bruto, o ruído local admite até 40 m.
  let maxSmoothRise = 0;
  let maxRawRise = 0;
  for (let i = 0; i + 1 < hydro.river.length; i += 1) {
    maxSmoothRise = Math.max(maxSmoothRise, smoothedElevationAt(grid, hydro.river[i + 1].x, hydro.river[i + 1].z) - smoothedElevationAt(grid, hydro.river[i].x, hydro.river[i].z));
    maxRawRise = Math.max(maxRawRise, elevationAt(grid, hydro.river[i + 1].x, hydro.river[i + 1].z) - elevationAt(grid, hydro.river[i].x, hydro.river[i].z));
  }
  assert.ok(maxSmoothRise <= 2, `seed ${seed}: rio não sobe mais que 2 m no terreno suavizado (máx. ${maxSmoothRise} m)`);
  assert.ok(maxRawRise <= 40, `seed ${seed}: rio não sobe mais que 40 m no terreno bruto (máx. ${maxRawRise} m)`);
  // Lago existe, é água no terreno e não é construível.
  assert.ok(hydro.lakeKm2 > 0.5, `seed ${seed}: lago tem mais de 0,5 km²`);
  const lakeSample = terrainAt(grid, hydro.lakeX, hydro.lakeZ);
  assert.equal(lakeSample.waterBody, "lago", `seed ${seed}: centro do lago é água`);
  assert.equal(lakeSample.buildable, false, `seed ${seed}: lago não é construível`);
  assert.equal(lakeSample.floodRisk, 1, `seed ${seed}: lago alaga`);
  assert.ok(lakeSample.resourceAffinity.includes("pesca"), `seed ${seed}: lago tem pesca`);
  // Um ponto do meio do rio é água, não é construível e tem inundação alta.
  const midRiver = hydro.river[Math.floor(hydro.river.length / 2)];
  const riverSample = terrainAt(grid, midRiver.x, midRiver.z);
  assert.equal(riverSample.waterBody, "rio", `seed ${seed}: meio do rio é água`);
  assert.equal(riverSample.buildable, false, `seed ${seed}: rio não é construível`);
  assert.ok(riverSample.floodRisk >= 0.9, `seed ${seed}: margem do rio tem inundação alta`);
  // Longe do rio e do lago, o terreno segue sem água doce.
  const plainSample = terrainAt(grid, 0, 0);
  assert.equal(plainSample.waterBody, "nenhuma", `seed ${seed}: núcleo da cidade não tem rio/lago`);
  assert.ok(distanceToPolyline(hydro.lakeX, hydro.lakeZ, hydro.river) >= 12, `seed ${seed}: lago fica longe do rio`);
  // Segunda ilha: resumo coerente e grade própria com pico e área construível.
  const island = secondaryIslandSummaryForSeed(seed);
  assert.equal(island.name, SECONDARY_ISLAND_NAME, `seed ${seed}: segunda ilha tem nome`);
  assert.equal(island.centerX, SECONDARY_ISLAND_CENTER_X, `seed ${seed}: segunda ilha no leste`);
  assert.equal(island.centerZ, SECONDARY_ISLAND_CENTER_Z, `seed ${seed}: segunda ilha na latitude certa`);
  assert.equal(island.gapKm, 6, `seed ${seed}: 6 km de mar entre as ilhas`);
  assert.ok(island.peakMeters > 50, `seed ${seed}: segunda ilha tem pico acima de 50 m`);
  assert.ok(island.buildablePercent > 0 && island.buildablePercent < 100, `seed ${seed}: segunda ilha tem parte construível`);
  const islandGrid = secondaryIslandGridForSeed(seed);
  assert.ok(elevationAt(islandGrid, 0, 0) > 0, `seed ${seed}: centro da segunda ilha é terra`);
  assert.ok(elevationAt(islandGrid, -70, 0) < 0, `seed ${seed}: fora da segunda ilha é mar`);
  // Resumo do terreno carrega rio, lago e segunda ilha; travessia de barco em minutos.
  const summary = summarizeTerrain(grid);
  assert.equal(summary.riverKm, hydro.riverLengthKm, `seed ${seed}: resumo carrega o rio`);
  assert.equal(summary.lakeKm2, hydro.lakeKm2, `seed ${seed}: resumo carrega o lago`);
  assert.equal(summary.secondaryIsland.name, SECONDARY_ISLAND_NAME, `seed ${seed}: resumo carrega a segunda ilha`);
  assert.ok(travelTimeMinutes(island.gapKm * 1000, "barco") >= 10, `seed ${seed}: travessia de barco leva ao menos 10 min`);
}

// Migração v22→v23: resumo antigo sem rio/lago/segunda ilha é regenerado da seed.
const legacyV22 = createWorld(31337);
(legacyV22 as { version: number }).version = 22;
const legacyTerrain = legacyV22.terrain as unknown as Record<string, unknown>;
delete legacyTerrain.riverKm;
delete legacyTerrain.riverMouthX;
delete legacyTerrain.riverMouthZ;
delete legacyTerrain.lakeKm2;
delete legacyTerrain.lakeX;
delete legacyTerrain.lakeZ;
delete legacyTerrain.secondaryIsland;
const migratedV23 = migrateWorld(JSON.parse(JSON.stringify(legacyV22)));
assert.ok(migratedV23, "save v22 migra para v23");
assert.equal(migratedV23.version, 44);
assert.ok(migratedV23.terrain.riverKm > 5, "migração regenera o rio no resumo");
assert.ok(migratedV23.terrain.lakeKm2 > 0.5, "migração regenera o lago no resumo");
assert.equal(migratedV23.terrain.secondaryIsland.name, SECONDARY_ISLAND_NAME, "migração regenera a segunda ilha no resumo");
assert.equal(migratedV23.residents.length, legacyV22.residents.length, "migração não apaga ninguém");
assert.equal(migratedV23.houses.length, legacyV22.houses.length, "migração não apaga nenhuma casa");

// Segunda moradia (v0.40.0, Fase 3): regras puras, migração v30→v31,
// compra financiada e à vista como investimento, aluguel repassado ao dono,
// parcela cobrada onde o dono mora, posse mantida na mudança e transferida
// só com a morte, e venda da casa de investimento.
{
  // Regras puras: no máximo 3 casas e 3 financiamentos por morador (v0.64.0).
  assert.equal(MAX_OWNED_HOUSES, 3, "limite é 3 casas por morador");
  assert.equal(MAX_FINANCED_HOUSES, 3, "limite é 3 financiamentos por morador");
  assert.equal(SECOND_HOME_ROLL_DAYS, 730, "janela de segunda moradia é 1 dia a cada ~2 anos");
  // Rolagem determinística: exatamente 1 dia em 730 por par dono-casa.
  let secondHomeDueDays = 0;
  for (let day = 1; day <= SECOND_HOME_ROLL_DAYS; day += 1) {
    if (secondHomePurchaseDueToday("r-1", "casa-2", day)) secondHomeDueDays += 1;
  }
  assert.equal(secondHomeDueDays, 1, "rolagem abre 1 dia a cada 730 por par dono-casa");
  const onlySecondHomeDay = Array.from({ length: SECOND_HOME_ROLL_DAYS }, (_, index) => index + 1)
    .find((day) => secondHomePurchaseDueToday("r-1", "casa-2", day));
  assert.ok(onlySecondHomeDay !== undefined, "há um único dia de segunda moradia na janela");
  assert.equal(secondHomePurchaseDueToday("r-1", "casa-2", onlySecondHomeDay), true, "o dia da rolagem abre a compra");
  assert.equal(secondHomePurchaseDueToday("r-1", "casa-2", onlySecondHomeDay + 1), false, "o dia seguinte já não abre");
  assert.equal(secondHomePurchaseDueToday("r-2", "casa-2", onlySecondHomeDay), false, "outro dono não herda o dia da rolagem");
  // Contagens por dono sobre a lista de casas.
  const ownedHousesSample = [
    { ownerId: "r-1", installmentsLeft: 24, financingArrears: 0 },
    { ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 },
    { ownerId: "r-2", installmentsLeft: 12, financingArrears: 330 },
    { ownerId: null, installmentsLeft: 0, financingArrears: 0 },
  ];
  assert.equal(countOwnedHouses("r-1", ownedHousesSample), 2, "dono de 2 casas conta 2");
  assert.equal(countOwnedHouses("r-2", ownedHousesSample), 1, "dono de 1 casa conta 1");
  assert.equal(countOwnedHouses("r-9", ownedHousesSample), 0, "quem não tem casa conta 0");
  assert.equal(countFinancedHouses("r-1", ownedHousesSample), 1, "só 1 das 2 casas está financiada");
  assert.equal(countFinancedHouses("r-2", ownedHousesSample), 1, "casa financiada conta 1");
  assert.equal(hasFinancingArrears("r-1", ownedHousesSample), false, "sem atraso nas casas de r-1");
  assert.equal(hasFinancingArrears("r-2", ownedHousesSample), true, "r-2 tem parcela em atraso");
  // Elegibilidade: adulto vivo com exatamente 1 casa, sem atraso e fora da carência.
  const secondHomeBuyer = (overrides: Partial<{ alive: boolean; ageYears: number; lastSaleDay: number }>) => ({
    id: "r-1", alive: true, ageYears: 40, lastSaleDay: 0, ...overrides,
  });
  const oneHouse = [{ ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 }];
  assert.equal(canBuySecondHome(secondHomeBuyer({}), oneHouse, 500), true, "dono de 1 casa sem atraso pode investir");
  assert.equal(canBuySecondHome(secondHomeBuyer({}), [], 500), false, "sem casa própria não há segunda moradia");
  assert.equal(canBuySecondHome(secondHomeBuyer({}), ownedHousesSample, 500), false, "com 2 casas não compra a terceira");
  assert.equal(canBuySecondHome(secondHomeBuyer({}), [{ ownerId: "r-1", installmentsLeft: 0, financingArrears: 330 }], 500), false, "com atraso de financiamento não financia outra");
  assert.equal(canBuySecondHome(secondHomeBuyer({ ageYears: 17 }), oneHouse, 500), false, "menor não compra segunda moradia");
  assert.equal(canBuySecondHome(secondHomeBuyer({ alive: false }), oneHouse, 500), false, "morto não compra segunda moradia");
  assert.equal(canBuySecondHome(secondHomeBuyer({ lastSaleDay: 400 }), oneHouse, 500), false, "na carência de venda não compra outra casa");
  assert.equal(canBuySecondHome(secondHomeBuyer({ lastSaleDay: 100 }), oneHouse, 500), true, "fora da carência pode comprar de novo");
  // Financiamento da segunda casa: cabe até 3 financiamentos ativos (v0.64.0).
  assert.equal(canFinanceSecondHome("r-1", oneHouse), true, "com 0 financiamentos pode financiar");
  assert.equal(canFinanceSecondHome("r-1", ownedHousesSample), true, "com 1 financiamento pode financiar a segunda");
  assert.equal(canFinanceSecondHome("r-9", ownedHousesSample), true, "sem financiamento pode financiar");
  assert.equal(canFinanceSecondHome("r-1", [
    { ownerId: "r-1", installmentsLeft: 24 },
    { ownerId: "r-1", installmentsLeft: 12 },
  ]), true, "com 2 financiamentos ainda pode financiar a terceira");
  assert.equal(canFinanceSecondHome("r-1", [
    { ownerId: "r-1", installmentsLeft: 24 },
    { ownerId: "r-1", installmentsLeft: 12 },
    { ownerId: "r-1", installmentsLeft: 6 },
  ]), false, "com 3 financiamentos não financia outra");

  // Migração v30→v31: save antigo começa sem renda de aluguel; valor guardado é preservado.
  const legacyV30 = createWorld(4242);
  (legacyV30 as { version: number }).version = 30;
  for (const resident of legacyV30.residents) {
    delete (resident as Partial<typeof resident>).rentalIncomeTotal;
  }
  const migratedV31 = migrateWorld(JSON.parse(JSON.stringify(legacyV30)));
  assert.ok(migratedV31, "save v30 migra para v31");
  assert.equal(migratedV31.version, 44);
  assert.ok(migratedV31.residents.every((resident) => resident.rentalIncomeTotal === 0), "save antigo segue sem renda de aluguel");
  assert.equal(migratedV31.residents.length, legacyV30.residents.length, "ninguém some na migração v31");
  const landlord = migratedV31.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(landlord, "mundo migrado tem adulto");
  landlord.rentalIncomeTotal = 720;
  const remigratedV31 = migrateWorld(JSON.parse(JSON.stringify(migratedV31)));
  assert.ok(remigratedV31);
  assert.equal(remigratedV31.residents.find((resident) => resident.id === landlord.id)?.rentalIncomeTotal, 720, "renda de aluguel guardada é preservada na remigração");

  // Primeiro dia de rolagem de segunda moradia para o par dono-casa.
  const secondHomeDayFor = (ownerId: string, houseId: string, fromDay: number) => {
    for (let day = fromDay; day < fromDay + SECOND_HOME_ROLL_DAYS + 1; day += 1) {
      if (secondHomePurchaseDueToday(ownerId, houseId, day)) return day;
    }
    return -1;
  };
  const targetHousePrice = (isolatedWorld: ReturnType<typeof createWorld>, houseId: string) => {
    const house = isolatedWorld.houses.find((item) => item.id === houseId)!;
    const lot = houseLotById(houseId);
    const multiplier = lot ? terrainAt(generateTerrain(isolatedWorld.seed), lot.x, lot.z).buildCostMultiplier : 1;
    return houseValueFor(house.condition, house.floors, multiplier);
  };

  // Compra financiada da segunda moradia: entrada gasta, 24 parcelas, dono
  // das 2 casas e sem poder comprar a terceira.
  const financedWorld = createWorld(2026);
  const financedInvestor = financedWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(financedInvestor, "mundo financiado tem adulto");
  for (const resident of financedWorld.residents) {
    resident.money = 0;
    if (resident.id !== financedInvestor.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  financedInvestor.ageYears = 40;
  const ownHouse = financedWorld.houses[0];
  const targetHouse = financedWorld.houses[1];
  financedInvestor.homeId = ownHouse.id;
  ownHouse.ownerId = financedInvestor.id;
  ownHouse.boughtDay = 10;
  ownHouse.purchaseTotal = 9000;
  ownHouse.condition = 80;
  targetHouse.condition = 80;
  targetHouse.rentArrears = 0;
  const targetPrice = targetHousePrice(financedWorld, targetHouse.id);
  const targetTerms = financingTermsFor(targetPrice);
  financedInvestor.money = targetTerms.downPayment;
  const financedDay = secondHomeDayFor(financedInvestor.id, targetHouse.id, 1);
  assert.ok(financedDay > 0, "rolagem abre um dia de segunda moradia no período");
  financedWorld.day = financedDay;
  const financedLog: string[] = [];
  advancePurchases(financedWorld, (message) => financedLog.push(message));
  assert.equal(targetHouse.ownerId, financedInvestor.id, "segunda moradia financiada tem dono");
  assert.equal(targetHouse.installmentsLeft, FINANCING_INSTALLMENTS, "financiamento da segunda casa tem 24 parcelas");
  assert.equal(targetHouse.monthlyInstallment, targetTerms.monthlyInstallment, "parcela da segunda casa segue a tabela");
  assert.equal(targetHouse.financedTotal, targetTerms.financedTotal, "total financiado da segunda casa segue a tabela");
  assert.equal(financedInvestor.money, 0, "entrada da segunda moradia foi gasta");
  assert.equal(countOwnedHouses(financedInvestor.id, financedWorld.houses), 2, "investidor agora tem 2 casas");
  assert.equal(canBuySecondHome(financedInvestor, financedWorld.houses, financedDay), false, "com 2 casas não compra a terceira");
  assert.ok(financedLog.some((message) => message.includes("segunda moradia")), "compra de segunda moradia registrada no log");

  // Compra à vista da segunda moradia: sem parcelas, dono das 2 casas.
  const cashWorld = createWorld(2026);
  const cashInvestor = cashWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(cashInvestor, "mundo à vista tem adulto");
  for (const resident of cashWorld.residents) {
    resident.money = 0;
    if (resident.id !== cashInvestor.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  cashInvestor.ageYears = 40;
  const cashOwnHouse = cashWorld.houses[0];
  const cashTargetHouse = cashWorld.houses[1];
  cashInvestor.homeId = cashOwnHouse.id;
  cashOwnHouse.ownerId = cashInvestor.id;
  cashOwnHouse.boughtDay = 10;
  cashOwnHouse.purchaseTotal = 9000;
  cashOwnHouse.condition = 80;
  cashTargetHouse.condition = 80;
  cashTargetHouse.rentArrears = 0;
  const cashPrice = targetHousePrice(cashWorld, cashTargetHouse.id);
  cashInvestor.money = cashPrice;
  const cashDay = secondHomeDayFor(cashInvestor.id, cashTargetHouse.id, 1);
  cashWorld.day = cashDay;
  advancePurchases(cashWorld, () => {});
  assert.equal(cashTargetHouse.ownerId, cashInvestor.id, "segunda moradia à vista tem dono");
  assert.equal(cashTargetHouse.installmentsLeft, 0, "compra à vista não tem parcelas");
  assert.equal(cashInvestor.money, 0, "preço à vista da segunda moradia foi gasto");

  // Aluguel da segunda moradia: no dia 1º, o inquilino paga e o dono recebe
  // — a casa própria do dono, onde ele mora, segue sem aluguel.
  const rentWorld = createWorld(2026);
  const rentInvestor = rentWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(rentInvestor, "mundo de aluguel tem adulto");
  const rentTenant = rentWorld.residents.find((resident) => resident.id !== rentInvestor.id && resident.ageYears >= 18);
  assert.ok(rentTenant, "mundo de aluguel tem inquilino");
  for (const resident of rentWorld.residents) {
    resident.money = 0;
    if (resident.id !== rentInvestor.id && resident.id !== rentTenant.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  rentInvestor.ageYears = 40;
  rentTenant.ageYears = 30;
  const rentOwnHouse = rentWorld.houses[0];
  const rentHouse = rentWorld.houses[1];
  rentInvestor.homeId = rentOwnHouse.id;
  rentTenant.homeId = rentHouse.id;
  rentOwnHouse.ownerId = rentInvestor.id;
  rentOwnHouse.boughtDay = 10;
  rentHouse.ownerId = rentInvestor.id;
  rentHouse.boughtDay = 10;
  rentHouse.purchaseTotal = 9000;
  rentHouse.condition = 80;
  rentHouse.rentArrears = 0;
  rentTenant.money = 1000;
  rentInvestor.money = 100;
  rentWorld.day = 32; // 01/02: dia 1º do mês, dia de cobrança
  const rentLog: string[] = [];
  advanceRent(rentWorld, (message) => rentLog.push(message));
  const expectedRent = monthlyRentFor(80, 1);
  assert.equal(rentTenant.money, 1000 - expectedRent, "inquilino pagou o aluguel da segunda moradia");
  assert.equal(rentInvestor.money, 100 + expectedRent, "dono recebeu o aluguel da segunda moradia");
  assert.equal(rentInvestor.rentalIncomeTotal, expectedRent, "renda de aluguel soma na ficha do dono");
  assert.equal(rentHouse.rentPaidTotal, expectedRent, "aluguel pago soma na casa de investimento");
  assert.equal(rentHouse.rentArrears, 0, "aluguel da segunda moradia quitado no mês");
  assert.equal(rentOwnHouse.rentArrears, 0, "casa própria onde o dono mora não cobra aluguel");
  assert.ok(rentLog.some((message) => message.includes("segunda moradia")), "repasse do aluguel registrado no log");

  // Parcela da segunda moradia: cobrada do dono onde ele mora, mesmo sem
  // ele morar na casa financiada.
  const installmentWorld = createWorld(2026);
  const installmentInvestor = installmentWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(installmentInvestor, "mundo de parcela tem adulto");
  const installmentOwnHouse = installmentWorld.houses[0];
  const installmentHouse = installmentWorld.houses[1];
  installmentInvestor.ageYears = 40;
  installmentInvestor.homeId = installmentOwnHouse.id;
  installmentOwnHouse.ownerId = installmentInvestor.id;
  installmentOwnHouse.boughtDay = 10;
  installmentHouse.ownerId = installmentInvestor.id;
  installmentHouse.boughtDay = 10;
  installmentHouse.purchaseTotal = 9000;
  installmentHouse.condition = 80;
  installmentHouse.financedTotal = 7920;
  installmentHouse.installmentsLeft = 24;
  installmentHouse.monthlyInstallment = 330;
  installmentHouse.financedDay = 10;
  installmentHouse.financingArrears = 0;
  installmentInvestor.money = 330;
  installmentWorld.day = 32; // 01/02: dia 1º do mês, dia da parcela
  advanceFinancing(installmentWorld, () => {});
  assert.equal(installmentHouse.installmentsLeft, 23, "parcela da segunda moradia foi paga");
  assert.equal(installmentHouse.financedTotal, 7920 - 330, "total financiado cai com a parcela");
  assert.equal(installmentInvestor.money, 0, "dono pagou a parcela da segunda moradia");

  // Posse de investimento: dono que muda de casa mantém a segunda moradia;
  // só com a morte a casa passa ao morador mais rico (herdeiro).
  const keepWorld = createWorld(2026);
  const keepInvestor = keepWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(keepInvestor, "mundo de posse tem adulto");
  const keepTenant = keepWorld.residents.find((resident) => resident.id !== keepInvestor.id && resident.ageYears >= 18);
  assert.ok(keepTenant, "mundo de posse tem inquilino");
  for (const resident of keepWorld.residents) {
    resident.money = 0;
    if (resident.id !== keepInvestor.id && resident.id !== keepTenant.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  keepInvestor.ageYears = 40;
  keepTenant.ageYears = 30;
  const keepOwnHouse = keepWorld.houses[0];
  const keepHouse = keepWorld.houses[1];
  keepInvestor.homeId = keepOwnHouse.id;
  keepTenant.homeId = keepHouse.id;
  keepOwnHouse.ownerId = keepInvestor.id;
  keepHouse.ownerId = keepInvestor.id;
  keepHouse.boughtDay = 10;
  advancePurchases(keepWorld, () => {});
  assert.equal(keepHouse.ownerId, keepInvestor.id, "dono vivo fora da casa mantém a segunda moradia");
  keepInvestor.alive = false;
  keepWorld.day = 50;
  const keepLog: string[] = [];
  advancePurchases(keepWorld, (message) => keepLog.push(message));
  assert.equal(keepHouse.ownerId, keepTenant.id, "com a morte, a segunda moradia passa ao morador (herdeiro)");
  assert.ok(keepLog.some((message) => message.includes("morte")), "herança da segunda moradia registrada no log");

  // Venda da segunda moradia: dono recebe o líquido mesmo sem morar nela.
  const investSaleWorld = createWorld(2026);
  const investSeller = investSaleWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(investSeller, "mundo de venda de investimento tem adulto");
  investSeller.ageYears = 40;
  investSeller.money = 100;
  const investOwnHouse = investSaleWorld.houses[0];
  const investHouse = investSaleWorld.houses[1];
  investSeller.homeId = investOwnHouse.id;
  investOwnHouse.ownerId = investSeller.id;
  investOwnHouse.boughtDay = 10;
  investHouse.ownerId = investSeller.id;
  investHouse.boughtDay = 10;
  investHouse.purchaseTotal = 9000;
  investHouse.condition = 80;
  const investPrice = targetHousePrice(investSaleWorld, investHouse.id);
  const investSaleDayFor = (ownerId: string, houseId: string, fromDay: number) => {
    for (let day = fromDay; day < fromDay + SALE_ROLL_DAYS + 1; day += 1) {
      if (saleDueToday(ownerId, houseId, day)) return day;
    }
    return -1;
  };
  const investSaleDay = investSaleDayFor(investSeller.id, investHouse.id, 10 + SALE_MIN_OWNERSHIP_DAYS);
  assert.ok(investSaleDay > 0, "rolagem abre um dia de venda da segunda moradia");
  investOwnHouse.boughtDay = investSaleDay - 100; // casa própria com posse curta: não vende junto
  investSaleWorld.day = investSaleDay;
  const investNet = saleNetFor(investPrice, 0, 0);
  const investSaleLog: string[] = [];
  advanceSales(investSaleWorld, (message) => investSaleLog.push(message));
  assert.equal(investHouse.ownerId, null, "segunda moradia vendida volta a alugada");
  assert.equal(investSeller.money, 100 + investNet, "dono recebe o líquido da segunda moradia");
  assert.equal(investSeller.housesSold, 1, "venda de investimento soma na ficha");
  assert.equal(investOwnHouse.ownerId, investSeller.id, "casa própria com posse curta não vendeu junto");
  assert.ok(investSaleLog.some((message) => message.includes("segunda moradia")), "venda de investimento registrada no log");
}

// Terceira moradia (v0.64.0, Fase 3): regras puras, compra financiada e à
// vista como segundo investimento, e teto de 3 casas por morador.
{
  // Regras puras: janela de 1 dia a cada 730, com dia próprio (passo 211).
  assert.equal(THIRD_HOME_ROLL_DAYS, 730, "janela de terceira moradia é 1 dia a cada ~2 anos");
  let thirdHomeDueDays = 0;
  for (let day = 1; day <= THIRD_HOME_ROLL_DAYS; day += 1) {
    if (thirdHomePurchaseDueToday("r-1", "casa-3", day)) thirdHomeDueDays += 1;
  }
  assert.equal(thirdHomeDueDays, 1, "rolagem abre 1 dia a cada 730 por par dono-casa");
  const onlyThirdHomeDay = Array.from({ length: THIRD_HOME_ROLL_DAYS }, (_, index) => index + 1)
    .find((day) => thirdHomePurchaseDueToday("r-1", "casa-3", day));
  assert.ok(onlyThirdHomeDay !== undefined, "há um único dia de terceira moradia na janela");
  assert.equal(thirdHomePurchaseDueToday("r-1", "casa-3", onlyThirdHomeDay), true, "o dia da rolagem abre a compra");
  assert.equal(thirdHomePurchaseDueToday("r-1", "casa-3", onlyThirdHomeDay + 1), false, "o dia seguinte já não abre");
  assert.equal(thirdHomePurchaseDueToday("r-2", "casa-3", onlyThirdHomeDay), false, "outro dono não herda o dia da rolagem");
  // A rolagem da terceira não coincide com a da segunda no mesmo par.
  const onlySecondHomeDayForPair = Array.from({ length: THIRD_HOME_ROLL_DAYS }, (_, index) => index + 1)
    .find((day) => secondHomePurchaseDueToday("r-1", "casa-3", day));
  assert.notEqual(onlyThirdHomeDay, onlySecondHomeDayForPair, "rolagens de segunda e terceira caem em dias diferentes");
  // Elegibilidade: adulto vivo com exatamente 2 casas, sem atraso e fora da carência.
  const thirdHomeBuyer = (overrides: Partial<{ alive: boolean; ageYears: number; lastSaleDay: number }>) => ({
    id: "r-1", alive: true, ageYears: 40, lastSaleDay: 0, ...overrides,
  });
  const twoHouses = [
    { ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 },
    { ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 },
  ];
  const threeHouses = [...twoHouses, { ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 }];
  assert.equal(canBuyThirdHome(thirdHomeBuyer({}), twoHouses, 500), true, "dono de 2 casas sem atraso pode investir de novo");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({}), [{ ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 }], 500), false, "com 1 casa não compra a terceira (é a segunda)");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({}), threeHouses, 500), false, "com 3 casas não compra a quarta");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({}), [
    { ownerId: "r-1", installmentsLeft: 0, financingArrears: 0 },
    { ownerId: "r-1", installmentsLeft: 0, financingArrears: 120 },
  ], 500), false, "com atraso de financiamento não financia outra");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({ ageYears: 17 }), twoHouses, 500), false, "menor não compra terceira moradia");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({ alive: false }), twoHouses, 500), false, "morto não compra terceira moradia");
  assert.equal(canBuyThirdHome(thirdHomeBuyer({ lastSaleDay: 400 }), twoHouses, 500), false, "na carência de venda não compra outra casa");
  // Financiamento da terceira casa: cabe até 3 financiamentos ativos.
  assert.equal(canFinanceThirdHome("r-1", twoHouses), true, "com 0 financiamentos pode financiar");
  assert.equal(canFinanceThirdHome("r-1", [
    { ownerId: "r-1", installmentsLeft: 24 },
    { ownerId: "r-1", installmentsLeft: 12 },
  ]), true, "com 2 financiamentos pode financiar a terceira");
  assert.equal(canFinanceThirdHome("r-1", threeHouses.map((house) => ({ ...house, installmentsLeft: 12 }))), false, "com 3 financiamentos não financia outra");

  // Primeiro dia de rolagem de terceira moradia para o par dono-casa.
  const thirdHomeDayFor = (ownerId: string, houseId: string, fromDay: number) => {
    for (let day = fromDay; day < fromDay + THIRD_HOME_ROLL_DAYS + 1; day += 1) {
      if (thirdHomePurchaseDueToday(ownerId, houseId, day)) return day;
    }
    return -1;
  };
  const thirdTargetPrice = (isolatedWorld: ReturnType<typeof createWorld>, houseId: string) => {
    const house = isolatedWorld.houses.find((item) => item.id === houseId)!;
    const lot = houseLotById(houseId);
    const multiplier = lot ? terrainAt(generateTerrain(isolatedWorld.seed), lot.x, lot.z).buildCostMultiplier : 1;
    return houseValueFor(house.condition, house.floors, multiplier);
  };

  // Compra financiada da terceira moradia: entrada gasta, 24 parcelas, dono
  // das 3 casas e sem poder comprar a quarta.
  const financedThirdWorld = createWorld(2026);
  const financedThirdInvestor = financedThirdWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(financedThirdInvestor, "mundo financiado tem adulto");
  for (const resident of financedThirdWorld.residents) {
    resident.money = 0;
    if (resident.id !== financedThirdInvestor.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  financedThirdInvestor.ageYears = 40;
  const thirdOwnHouse = financedThirdWorld.houses[0];
  const thirdSecondHouse = financedThirdWorld.houses[1];
  const thirdTargetHouse = financedThirdWorld.houses[2];
  financedThirdInvestor.homeId = thirdOwnHouse.id;
  thirdOwnHouse.ownerId = financedThirdInvestor.id;
  thirdOwnHouse.boughtDay = 10;
  thirdOwnHouse.purchaseTotal = 9000;
  thirdSecondHouse.ownerId = financedThirdInvestor.id;
  thirdSecondHouse.boughtDay = 20;
  thirdSecondHouse.purchaseTotal = 9000;
  thirdOwnHouse.condition = 80;
  thirdSecondHouse.condition = 80;
  thirdTargetHouse.condition = 80;
  thirdTargetHouse.rentArrears = 0;
  const thirdTargetPriceValue = thirdTargetPrice(financedThirdWorld, thirdTargetHouse.id);
  const thirdTargetTerms = financingTermsFor(thirdTargetPriceValue);
  financedThirdInvestor.money = thirdTargetTerms.downPayment;
  const financedThirdDay = thirdHomeDayFor(financedThirdInvestor.id, thirdTargetHouse.id, 1);
  assert.ok(financedThirdDay > 0, "rolagem abre um dia de terceira moradia no período");
  financedThirdWorld.day = financedThirdDay;
  const financedThirdLog: string[] = [];
  advancePurchases(financedThirdWorld, (message) => financedThirdLog.push(message));
  assert.equal(thirdTargetHouse.ownerId, financedThirdInvestor.id, "terceira moradia financiada tem dono");
  assert.equal(thirdTargetHouse.installmentsLeft, FINANCING_INSTALLMENTS, "financiamento da terceira casa tem 24 parcelas");
  assert.equal(thirdTargetHouse.monthlyInstallment, thirdTargetTerms.monthlyInstallment, "parcela da terceira casa segue a tabela");
  assert.equal(financedThirdInvestor.money, 0, "entrada da terceira moradia foi gasta");
  assert.equal(countOwnedHouses(financedThirdInvestor.id, financedThirdWorld.houses), 3, "investidor agora tem 3 casas");
  assert.equal(canBuyThirdHome(financedThirdInvestor, financedThirdWorld.houses, financedThirdDay), false, "com 3 casas não compra a quarta");
  assert.ok(financedThirdLog.some((message) => message.includes("terceira moradia")), "compra de terceira moradia registrada no log");

  // Compra à vista da terceira moradia: sem parcelas, dono das 3 casas.
  const cashThirdWorld = createWorld(2026);
  const cashThirdInvestor = cashThirdWorld.residents.find((resident) => resident.ageYears >= 18);
  assert.ok(cashThirdInvestor, "mundo à vista tem adulto");
  for (const resident of cashThirdWorld.residents) {
    resident.money = 0;
    if (resident.id !== cashThirdInvestor.id) resident.ageYears = Math.min(resident.ageYears, 10);
  }
  cashThirdInvestor.ageYears = 40;
  const cashThirdOwnHouse = cashThirdWorld.houses[0];
  const cashThirdSecondHouse = cashThirdWorld.houses[1];
  const cashThirdTargetHouse = cashThirdWorld.houses[2];
  cashThirdInvestor.homeId = cashThirdOwnHouse.id;
  cashThirdOwnHouse.ownerId = cashThirdInvestor.id;
  cashThirdOwnHouse.boughtDay = 10;
  cashThirdSecondHouse.ownerId = cashThirdInvestor.id;
  cashThirdSecondHouse.boughtDay = 20;
  cashThirdOwnHouse.condition = 80;
  cashThirdSecondHouse.condition = 80;
  cashThirdTargetHouse.condition = 80;
  cashThirdTargetHouse.rentArrears = 0;
  const cashThirdPrice = thirdTargetPrice(cashThirdWorld, cashThirdTargetHouse.id);
  cashThirdInvestor.money = cashThirdPrice;
  const cashThirdDay = thirdHomeDayFor(cashThirdInvestor.id, cashThirdTargetHouse.id, 1);
  cashThirdWorld.day = cashThirdDay;
  advancePurchases(cashThirdWorld, () => {});
  assert.equal(cashThirdTargetHouse.ownerId, cashThirdInvestor.id, "terceira moradia à vista tem dono");
  assert.equal(cashThirdTargetHouse.installmentsLeft, 0, "compra à vista não tem parcelas");
  assert.equal(cashThirdInvestor.money, 0, "preço à vista da terceira moradia foi gasto");
}

// RF-32 (v0.41.0): distância de detalhe por qualidade — baixo some cedo,
// médio segura até 16 e alto até 26 (viewSize, em unidades do mapa).
assert.equal(detailDistanceForQuality("baixo"), 10);
assert.equal(detailDistanceForQuality("medio"), 16);
assert.equal(detailDistanceForQuality("alto"), 26);
assert.ok(detailDistanceForQuality("baixo") < detailDistanceForQuality("medio")
  && detailDistanceForQuality("medio") < detailDistanceForQuality("alto"));
assert.equal(detailVisibleForQuality("medio", 16, true), true, "no limite, o detalhe ainda aparece");
assert.equal(detailVisibleForQuality("medio", 16.01, true), false, "um pouco além do limite, some");
assert.equal(detailVisibleForQuality("alto", 26, true), true);
assert.equal(detailVisibleForQuality("alto", 27, true), false);
assert.equal(detailVisibleForQuality("baixo", 5, false), false, "camada desligada some mesmo perto");
assert.equal(detailVisibleForQuality("medio", NaN, true), false, "vista inválida conta como longe");
// normalizeViewOptions com as camadas novas (v0.41.0): padrão desligado, valor
// guardado volta intacto e lixo volta ao padrão (o localStorage antigo, sem
// os campos novos, continua válido).
assert.deepEqual(normalizeViewOptions({}), { ...DEFAULT_VIEW_OPTIONS });
assert.equal(normalizeViewOptions({ showLandUse: true, showTransport: true, showLandPrice: true }).showLandUse, true);
assert.equal(normalizeViewOptions({ showLandUse: true, showTransport: true, showLandPrice: true }).showLandPrice, true);
assert.equal(normalizeViewOptions({ showLandUse: "sim" }).showLandUse, false, "valor não booleano volta ao padrão");
assert.equal(normalizeViewOptions({ showTransport: true }).showLandPrice, false, "campo ausente usa o padrão");
// Camadas de mapa (v0.41.0): uso do solo cobre fábricas, casas, escola e praça.
const mapZones = landUseZones();
for (const factory of cityLayout.factories) {
  const zone = mapZones.find((item) => item.id === `uso-${factory.id}`);
  assert.ok(zone, `fábrica ${factory.id} tem zona de uso do solo`);
  assert.equal(zone!.kind, "industrial");
  assert.ok(Math.abs(zone!.x - factory.x) < 0.01 && Math.abs(zone!.z - factory.z) < 0.01);
}
const schoolZone = mapZones.find((item) => item.id === "uso-escola");
assert.ok(schoolZone && schoolZone.kind === "institucional");
assert.ok(schoolZone!.x - schoolZone!.width / 2 <= cityLayout.school.x
  && cityLayout.school.x <= schoolZone!.x + schoolZone!.width / 2, "escola dentro da zona institucional");
assert.ok(schoolZone!.x - schoolZone!.width / 2 <= cityLayout.college.x
  && cityLayout.college.x <= schoolZone!.x + schoolZone!.width / 2, "faculdade dentro da zona institucional");
const plazaZone = mapZones.find((item) => item.id === "uso-praca");
assert.ok(plazaZone && plazaZone.kind === "lazer");
assert.equal(new Set(mapZones.map((item) => item.kind)).size, 5, "os 5 tipos de uso do solo existem");
// Preço da terra (v0.41.0): faixas por multiplicador de obra do terreno.
assert.equal(landPriceBandFor(0.85), "barato");
assert.equal(landPriceBandFor(0.94), "barato");
assert.equal(landPriceBandFor(0.95), "medio");
assert.equal(landPriceBandFor(1), "medio");
assert.equal(landPriceBandFor(1.1), "medio");
assert.equal(landPriceBandFor(1.11), "caro");
assert.equal(landPriceBandFor(1.5), "caro");
assert.equal(landPriceBandFor(NaN), "medio", "multiplicador inválido cai no médio");
// Azulejos de preço: um por lote construível, com a faixa coerente com o multiplicador.
const priceTiles = landPriceTiles((x, z) => terrainAt(generateTerrain(20261211), x, z).buildCostMultiplier);
assert.equal(priceTiles.length, allHouseLots().length + cityLayout.apartmentBuildings.length
  + villageUnits().length + condominiumUnits().length, "um azulejo por lote construível");
for (const tile of priceTiles) assert.equal(tile.band, landPriceBandFor(tile.multiplier));
// Focar prédio (v0.41.0): alvo no centro do lugar, com a vista do tipo.
assert.deepEqual(focusTargetForPlace({ kind: "fabrica", x: -16, z: -8 }), { x: -16, z: -8, viewSize: 7 });
assert.deepEqual(focusTargetForPlace({ kind: "casa", x: 9, z: 12 }), { x: 9, z: 12, viewSize: 5 });
assert.deepEqual(focusTargetForPlace({ kind: "praca", x: 0, z: 10 }), { x: 0, z: 10, viewSize: 9 });
assert.ok(focusTargetForPlace({ kind: "casa", x: 0, z: 0 }).viewSize
  < focusTargetForPlace({ kind: "fabrica", x: 0, z: 0 }).viewSize, "casa pede vista mais fechada que fábrica");
const focusList = focusPlaces();
assert.equal(focusList.length, cityLayout.factories.length + 3 + cityLayout.apartmentBuildings.length
  + cityLayout.villages.length + cityLayout.condominiums.length, "fábricas + escola + faculdade + praça + prédio + vilas + condomínios");
assert.ok(focusList.some((place) => place.kind === "escola" && place.label === "Escola"));
assert.ok(focusList.some((place) => place.kind === "praca"));
// Transporte (v0.41.0): as ruas cruzam o mapa inteiro e há 3 pontos de ônibus.
const transport = transportLayer();
assert.equal(transport.horizontalRoad.width, cityLayout.width);
assert.equal(transport.verticalRoad.depth, cityLayout.depth);
assert.equal(transport.busStops.length, 3);
// Camadas de obras e alertas (RF-32, v0.42.0): regras puras por HouseRecord.
// Obra em andamento: construção tem precedência sobre reforma; pronta some.
const workHouse = createHouseRecord("casa-1", 1);
assert.equal(workForHouse(workHouse), null, "casa pronta não tem obra");
workHouse.constructionStartedDay = 10;
workHouse.constructionProgress = 40;
assert.equal(workForHouse(workHouse), "construcao");
workHouse.renovationStartedDay = 12;
workHouse.renovationProgress = 20;
assert.equal(workForHouse(workHouse), "construcao", "construção tem precedência sobre reforma");
workHouse.constructionProgress = 100;
assert.equal(workForHouse(workHouse), "reforma");
workHouse.renovationProgress = 100;
assert.equal(workForHouse(workHouse), null, "obra pronta some do mapa");
// Alertas: condição no limiar pede reforma; em reforma, não pede de novo.
const alertHouse = createHouseRecord("casa-2", 1);
alertHouse.condition = 36;
assert.deepEqual(alertsForHouse(alertHouse), [], "condição 36 não pede reforma");
alertHouse.condition = 35;
assert.deepEqual(alertsForHouse(alertHouse), ["precisa-reforma"], "condição 35 pede reforma");
alertHouse.renovationStartedDay = 20;
alertHouse.renovationProgress = 10;
assert.deepEqual(alertsForHouse(alertHouse), [], "em reforma não pede reforma de novo");
alertHouse.renovationProgress = 100;
alertHouse.rentArrears = 120;
alertHouse.condoArrears = 80;
alertHouse.financingArrears = 200;
assert.deepEqual(alertsForHouse(alertHouse),
  ["precisa-reforma", "aluguel-atrasado", "condominio-atrasado", "financiamento-atrasado"],
  "todos os alertas juntos, na ordem fixa");
// Pior alerta pela severidade: financiamento > aluguel > condomínio > reforma.
assert.equal(worstAlertForHouse(alertHouse), "financiamento-atrasado");
alertHouse.financingArrears = 0;
assert.equal(worstAlertForHouse(alertHouse), "aluguel-atrasado");
alertHouse.rentArrears = 0;
assert.equal(worstAlertForHouse(alertHouse), "condominio-atrasado");
alertHouse.condoArrears = 0;
assert.equal(worstAlertForHouse(alertHouse), "precisa-reforma");
assert.equal(worstAlertForHouse(createHouseRecord("casa-3", 1)), null, "casa saudável não tem alerta");
// Marcadores: um de obra e um de alerta por casa, na posição do lote; órfão some.
// (A workHouse terminou a reforma nos testes acima: rearma a reforma aqui.)
workHouse.renovationProgress = 20;
const markerHouses = [workHouse, alertHouse, { ...createHouseRecord("casa-fantasma", 1), condition: 10 }];
const markers = houseMarkersFor(markerHouses);
assert.equal(markers.filter((marker) => marker.houseId === "casa-1").length, 1, "casa-1 só tem obra");
assert.equal(markers.filter((marker) => marker.houseId === "casa-2").length, 1, "casa-2 só tem o pior alerta");
assert.equal(markers.filter((marker) => marker.houseId === "casa-fantasma").length, 0, "casa sem lote não ganha marcador");
const workMarker = markers.find((marker) => marker.houseId === "casa-1")!;
assert.equal(workMarker.layer, "obras");
assert.equal(workMarker.kind, "reforma");
assert.equal(workMarker.label, WORK_LABELS.reforma);
const alertMarker = markers.find((marker) => marker.houseId === "casa-2")!;
assert.equal(alertMarker.layer, "alertas");
assert.equal(alertMarker.kind, "precisa-reforma");
assert.equal(alertMarker.label, ALERT_LABELS["precisa-reforma"]);
const lot2 = houseLotById("casa-2")!;
assert.deepEqual({ x: alertMarker.x, z: alertMarker.z }, { x: lot2.x, z: lot2.z }, "marcador na posição do lote");
// Resumo para o HUD: obras e alertas por tipo (uma casa conta em mais de um tipo).
// O resumo conta registros, não lotes: a casa-fantasma entra aqui mesmo sem marcador.
const summary = alertSummaryFor(markerHouses);
assert.equal(summary.works, 1);
assert.equal(summary.alerts, 2, "casa-2 e casa-fantasma têm alerta");
assert.equal(summary.byKind["precisa-reforma"], 2);
assert.equal(summary.byKind["aluguel-atrasado"], 0);
assert.equal(summary.byKind["financiamento-atrasado"], 0);
assert.deepEqual(alertSummaryFor([]), {
  works: 0, alerts: 0,
  byKind: { "precisa-reforma": 0, "aluguel-atrasado": 0, "condominio-atrasado": 0, "financiamento-atrasado": 0 },
}, "mundo vazio não tem obra nem alerta");
// normalizeViewOptions com as camadas novas (v0.42.0): padrão desligado, valor
// válido fica, lixo volta ao padrão — sem tocar no save.
assert.equal(normalizeViewOptions({}).showWorks, false);
assert.equal(normalizeViewOptions({}).showAlerts, false);
assert.equal(normalizeViewOptions({ showWorks: true, showAlerts: true }).showWorks, true);
assert.equal(normalizeViewOptions({ showWorks: "sim", showAlerts: 1 }).showAlerts, false);
// Temas de luz (RF-32, v0.48.0): automático segue o relógio, paletas fixas
// por tema e normalização defensiva — preferência da tela, fora do save.
assert.equal(themeForHour(0), "noite");
assert.equal(themeForHour(5.9), "noite");
assert.equal(themeForHour(6), "dourado", "6h já é dourado");
assert.equal(themeForHour(7.9), "dourado");
assert.equal(themeForHour(8), "dia", "8h já é dia");
assert.equal(themeForHour(12), "dia");
assert.equal(themeForHour(16.9), "dia");
assert.equal(themeForHour(17), "dourado", "17h já é dourado");
assert.equal(themeForHour(18.9), "dourado");
assert.equal(themeForHour(19), "noite", "19h já é noite");
assert.equal(themeForHour(23), "noite");
assert.equal(themeForHour(Number.NaN), "dia", "hora inválida conta como meio-dia");
assert.equal(themeForHour(30), "dourado", "hora fora de 0–24 volta ao relógio (30h = 6h)");
assert.equal(resolveTheme("noite", 12), "noite", "tema fixo ignora o relógio");
assert.equal(resolveTheme("dourado", 0), "dourado");
assert.equal(resolveTheme("automatico", 7), "dourado", "automático segue o relógio");
assert.equal(resolveTheme("automatico", 12), "dia");
assert.equal(resolveTheme("automatico", 22), "noite");
assert.equal(resolveTheme("invalido" as never, 12), "dia", "tema inválido cai no dia");
assert.deepEqual(themePaletteFor("dia"), { sky: 0x9fd8ef, sunColor: 0xffffff, sunIntensity: 3, hemiSky: 0xffffff, hemiGround: 0x5d8a4a, hemiIntensity: 2.4 }, "dia repete a luz atual da cena");
assert.notEqual(themePaletteFor("dourado").sky, themePaletteFor("dia").sky, "dourado muda o céu");
assert.ok(themePaletteFor("dourado").sunColor !== themePaletteFor("dia").sunColor, "dourado esquenta o sol");
assert.ok(themePaletteFor("noite").sunIntensity < themePaletteFor("dia").sunIntensity, "à noite a luz cai");
assert.ok(themePaletteFor("noite").hemiIntensity < themePaletteFor("dia").hemiIntensity, "à noite o hemisfério cai");
assert.ok(themePaletteFor("noite").sky < themePaletteFor("dia").sky, "à noite o céu é mais escuro");
assert.equal(normalizeViewOptions({}).theme, "dia", "tema padrão é dia");
assert.equal(normalizeViewOptions({ theme: "noite" }).theme, "noite");
assert.equal(normalizeViewOptions({ theme: "automatico" }).theme, "automatico");
assert.equal(normalizeViewOptions({ theme: "invalido" }).theme, "dia", "tema inválido volta ao padrão");
assert.equal(normalizeViewOptions({ theme: 3 }).theme, "dia");
// Transição gradual de temas (RF-32, v0.51.0): 60 min simulados centrados
// nos limites do relógio — fora da janela o tema é pleno, dentro a luz
// desliza de um tema para o outro sem salto.
assert.equal(THEME_TRANSITION_MINUTES, 60, "janela de 60 min simulados");
assert.deepEqual(themeBlendForHour(12), { from: "dia", to: "dia", t: 0 }, "meio-dia é dia pleno");
assert.deepEqual(themeBlendForHour(5), { from: "noite", to: "noite", t: 0 }, "5h é noite plena");
assert.deepEqual(themeBlendForHour(23.5), { from: "noite", to: "noite", t: 0 }, "23h30 é noite plena");
assert.deepEqual(themeBlendForHour(5.5), { from: "noite", to: "dourado", t: 0 }, "5h30 abre a janela no zero");
assert.deepEqual(themeBlendForHour(5.75), { from: "noite", to: "dourado", t: 0.25 }, "5h45 está a 25% da travessia noite→dourado");
assert.deepEqual(themeBlendForHour(6), { from: "noite", to: "dourado", t: 0.5 }, "6h é o meio da travessia noite→dourado");
assert.deepEqual(themeBlendForHour(6.5), { from: "noite", to: "dourado", t: 1 }, "6h30 fecha a janela no um");
assert.deepEqual(themeBlendForHour(8), { from: "dourado", to: "dia", t: 0.5 }, "8h é o meio da travessia dourado→dia");
assert.deepEqual(themeBlendForHour(17), { from: "dia", to: "dourado", t: 0.5 }, "17h é o meio da travessia dia→dourado");
assert.deepEqual(themeBlendForHour(18.75), { from: "dourado", to: "noite", t: 0.25 }, "18h45 está a 25% da travessia dourado→noite");
assert.deepEqual(themeBlendForHour(19.5), { from: "dourado", to: "noite", t: 1 }, "19h30 fecha a janela");
assert.deepEqual(themeBlendForHour(Number.NaN), { from: "dia", to: "dia", t: 0 }, "hora inválida conta como meio-dia");
const dayPalette = themePaletteFor("dia");
const nightPalette = themePaletteFor("noite");
assert.deepEqual(blendPalettes(dayPalette, nightPalette, 0), dayPalette, "t=0 devolve a primeira paleta");
assert.deepEqual(blendPalettes(dayPalette, nightPalette, 1), nightPalette, "t=1 devolve a segunda paleta");
assert.equal(blendPalettes(dayPalette, nightPalette, 0.5).sunIntensity, 1.9, "meio da travessia dia→noite tem sol 1,9");
assert.ok(blendPalettes(dayPalette, nightPalette, 0.5).sky > nightPalette.sky && blendPalettes(dayPalette, nightPalette, 0.5).sky < dayPalette.sky, "céu do meio fica entre os dois");
assert.deepEqual(blendPalettes(dayPalette, nightPalette, -1), dayPalette, "t abaixo de 0 trava no zero");
assert.deepEqual(blendPalettes(dayPalette, nightPalette, 2), nightPalette, "t acima de 1 trava no um");
assert.deepEqual(themePaletteForHour(12), dayPalette, "meio-dia é a paleta do dia");
assert.equal(themePaletteForHour(6).sunIntensity, 1.6, "6h é o meio exato entre noite (0,8) e dourado (2,4)");
assert.equal(themePaletteForHour(8).sunIntensity, 2.7, "8h é o meio exato entre dourado (2,4) e dia (3)");
assert.deepEqual(resolveThemePalette("noite", 12), nightPalette, "tema fixo ignora o relógio");
assert.deepEqual(resolveThemePalette("automatico", 12), dayPalette, "automático ao meio-dia é dia");
assert.equal(resolveThemePalette("automatico", 6).sunIntensity, 1.6, "automático às 6h já está no meio da travessia");
assert.deepEqual(resolveThemePalette("invalido" as never, 0), dayPalette, "tema inválido cai no dia");
// Segunda cidade (Fase 7, v0.43.0): especialização pelo terreno da Ilha da
// Gaivota, nome por seed, fundação por demanda e migração de barco.
const testIsland = { name: "Ilha da Gaivota", centerX: 300, centerZ: 40, widthKm: 12, depthKm: 9, peakMeters: 100, buildablePercent: 50, gapKm: 6 };
assert.equal(specializationForIsland(testIsland, 0), "industrial", "ilha comum vira industrial");
assert.equal(specializationForIsland({ ...testIsland, peakMeters: 300 }, 0), "turistica", "pico alto vira turística");
assert.equal(specializationForIsland({ ...testIsland, peakMeters: 300 }, 3), "turistica", "pico ganha do lago");
assert.equal(specializationForIsland(testIsland, 3), "agricola", "lago grande vira agrícola");
assert.equal(specializationForIsland({ ...testIsland, buildablePercent: 70 }, 0), "residencial", "muito lote plano vira residencial");
assert.equal(secondCityNameFor(20261211), secondCityNameFor(20261211), "nome determinístico pela seed");
assert.ok(["Porto das Gaivotas", "Vila Maré Alta", "Porto do Farol", "Vila da Gaivota"].includes(secondCityNameFor(20261211)));
// Fundação: 1 ano, 18 vivos, sem vaga, ainda sem segunda cidade.
assert.equal(SECOND_CITY_OCCUPANCY_THRESHOLD, 0.85, "limiar de ocupação é 85%");
assert.equal(SECOND_CITY_PRESSURE_DAYS, 30, "pressão sustentada é de 30 dias");
assert.equal(housingOccupancyRatioFor(18, 0), 0, "sem capacidade não há ocupação");
assert.equal(housingOccupancyRatioFor(17, 20), 0.85, "17 de 20 vagas é 85%");
assert.equal(secondCityDueToday({ day: 364, alivePopulation: 30, occupancyRatio: 1, pressureDays: 30, hasSecondCity: false }), false, "antes de 1 ano não funda");
assert.equal(secondCityDueToday({ day: 365, alivePopulation: 17, occupancyRatio: 1, pressureDays: 30, hasSecondCity: false }), false, "17 moradores não fundam");
assert.equal(secondCityDueToday({ day: 365, alivePopulation: 18, occupancyRatio: 0.84, pressureDays: 30, hasSecondCity: false }), false, "abaixo de 85% não funda");
assert.equal(secondCityDueToday({ day: 365, alivePopulation: 18, occupancyRatio: 0.85, pressureDays: 29, hasSecondCity: false }), false, "29 dias de aperto não fundam");
assert.equal(secondCityDueToday({ day: 365, alivePopulation: 18, occupancyRatio: 0.85, pressureDays: 30, hasSecondCity: true }), false, "já fundada não funda de novo");
assert.equal(secondCityDueToday({ day: 365, alivePopulation: 18, occupancyRatio: 0.85, pressureDays: 30, hasSecondCity: false }), true);
// Vaga: capacidade 5 por casa; 5 moradores lotam, 4 deixam vaga.
const vacancyResidents = Array.from({ length: 5 }, (_, i) => ({ alive: true, homeId: "casa-1", id: `resident-${i + 1}` }));
assert.equal(hasHousingVacancy(vacancyResidents, [{ id: "casa-1", capacity: 5 }]), false, "casa cheia não tem vaga");
assert.equal(hasHousingVacancy(vacancyResidents.slice(0, 4), [{ id: "casa-1", capacity: 5 }]), true, "casa com 4/5 tem vaga");
assert.equal(hasHousingVacancy([], [{ id: "casa-1", capacity: 5 }]), true, "casa vazia tem vaga");
// Fundadores: solteiros primeiro, depois os mais jovens; janela 18–40; no máximo 4.
const founderPool = [
  { id: "resident-1", alive: true, ageYears: 30, partnerId: "resident-2" },
  { id: "resident-2", alive: true, ageYears: 28, partnerId: "resident-1" },
  { id: "resident-3", alive: true, ageYears: 17, partnerId: undefined },
  { id: "resident-4", alive: true, ageYears: 41, partnerId: undefined },
  { id: "resident-5", alive: true, ageYears: 25, partnerId: undefined },
  { id: "resident-6", alive: true, ageYears: 22, partnerId: undefined },
  { id: "resident-7", alive: false, ageYears: 24, partnerId: undefined },
  { id: "resident-8", alive: true, ageYears: 35, partnerId: undefined },
  { id: "resident-9", alive: true, ageYears: 19, partnerId: undefined },
];
assert.deepEqual(pickFounders(founderPool), ["resident-9", "resident-6", "resident-5", "resident-8"], "solteiros jovens primeiro, casal por último, teto de 4");
assert.deepEqual(pickFounders(founderPool.slice(0, 2)), ["resident-2", "resident-1"], "só o casal disponível ainda funda");
assert.deepEqual(pickFounders(founderPool.slice(2, 4)), [], "fora da janela de idade não funda");
// Rolagens: passo coprimo com o ciclo → exatamente 1 acerto por ciclo.
let outHits = 0;
for (let day = 1; day <= MIGRATION_OUT_ROLL_DAYS; day += 1) if (migrationOutDueToday("resident-1", day)) outHits += 1;
assert.equal(outHits, 1, "saída: 1 dia em 3650 por morador");
let inHits = 0;
for (let day = 1; day <= MIGRATION_IN_ROLL_DAYS; day += 1) if (migrationInDueToday(20261211, day)) inHits += 1;
assert.equal(inHits, 1, "chegada: 1 dia em 1825 por mundo");
assert.equal(migrationOutDueToday("resident-1", 0), false, "dia 0 nunca migra");
assert.equal(migrationInDueToday(20261211, 0), false, "dia 0 nunca recebe migrante");
// Perfil do migrante: idade 20–35, profissão válida, dinheiro R$ 100–399.
for (let day = 1; day <= 30; day += 1) {
  const age = migrantAgeFor(20261211, day);
  assert.ok(age >= 20 && age <= 35, `idade do migrante ${age} fora de 20–35`);
  assert.ok(["ajudante", "operador", "tecnico"].includes(migrantProfessionFor(20261211, day)));
  const money = migrantMoneyFor(20261211, day);
  assert.ok(money >= 100 && money <= 399, `dinheiro do migrante R$ ${money} fora de 100–399`);
}
// Migração v31 → v32: mundo antigo ganha a segunda cidade vazia; registro
// válido é preservado; migrante guardado não some.
const legacyV31 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV31.version = 31;
delete legacyV31.secondCity;
const migratedV32 = migrateWorld(legacyV31);
assert.ok(migratedV32, "save v31 migra para v32");
assert.equal(migratedV32.version, 44);
assert.equal(migratedV32.secondCity, undefined, "mundo antigo começa sem segunda cidade");
assert.ok(migratedV32.residents.every((resident) => resident.migratedTo === undefined));
const withCity = JSON.parse(JSON.stringify(migratedV32)) as Record<string, unknown>;
withCity.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
(withCity.residents as Record<string, unknown>[])[0].migratedTo = "Porto das Gaivotas";
const migratedWithCity = migrateWorld(withCity);
assert.ok(migratedWithCity);
assert.equal(migratedWithCity.secondCity?.name, "Porto das Gaivotas", "segunda cidade guardada é preservada");
assert.equal(migratedWithCity.secondCity?.population, 3);
assert.equal(migratedWithCity.residents[0].migratedTo, "Porto das Gaivotas");
const invalidCity = JSON.parse(JSON.stringify(migratedV32)) as Record<string, unknown>;
invalidCity.secondCity = { id: "segunda-cidade", name: "", specialization: "espacial", foundedDay: 0 };
assert.equal(migrateWorld(invalidCity)?.secondCity, undefined, "registro inválido de segunda cidade é descartado");
// Fundação integrada: 18 vivos, dia 365, 3 casas lotadas (sem vaga) → funda
// com 2–4 fundadores, que saem da cidade principal como migrantes.
const foundingWorld = createWorld();
foundingWorld.day = SECOND_CITY_MIN_DAY;
foundingWorld.houses = foundingWorld.houses.slice(0, 3);
foundingWorld.secondCityPressureDays = SECOND_CITY_PRESSURE_DAYS - 1;
const foundingHouseIds = foundingWorld.houses.map((house) => house.id);
for (const resident of foundingWorld.residents) {
  resident.ageYears = 25;
  resident.partnerId = undefined;
  resident.relationshipDay = undefined;
}
for (let i = 0; i < 6; i += 1) {
  const clone = JSON.parse(JSON.stringify(foundingWorld.residents[i])) as typeof foundingWorld.residents[number];
  clone.id = `resident-${100 + i}`;
  clone.name = `Clone${i}`;
  clone.ageYears = 25;
  clone.partnerId = undefined;
  clone.relationshipDay = undefined;
  foundingWorld.residents.push(clone);
}
assert.equal(foundingWorld.residents.filter((resident) => resident.alive).length, SECOND_CITY_MIN_POPULATION);
foundingWorld.residents.forEach((resident, index) => {
  resident.homeId = foundingHouseIds[index % foundingHouseIds.length];
});
const foundingLog: string[] = [];
advanceSecondCity(foundingWorld, (message) => foundingLog.push(message));
assert.ok(foundingWorld.secondCity, "segunda cidade fundada com demanda");
assert.equal(foundingWorld.secondCity!.foundedDay, SECOND_CITY_MIN_DAY);
assert.ok(foundingWorld.secondCity!.population >= SECOND_CITY_FOUNDERS_MIN
  && foundingWorld.secondCity!.population <= SECOND_CITY_FOUNDERS_MAX);
assert.equal(foundingWorld.secondCity!.founders.length, foundingWorld.secondCity!.population);
assert.ok(foundingLog.some((message) => message.includes("Fundada a segunda cidade")));
const foundersLeft = foundingWorld.residents.filter((resident) => resident.migratedTo === foundingWorld.secondCity!.name);
assert.equal(foundersLeft.length, foundingWorld.secondCity!.population, "fundadores registrados como migrantes");
assert.ok(foundersLeft.every((resident) => !resident.alive && resident.jobFactoryId === ""), "fundador sai da simulação principal");
assert.equal(foundingWorld.residents.filter((resident) => resident.alive).length,
  SECOND_CITY_MIN_POPULATION - foundingWorld.secondCity!.population);
// Sem demanda não funda: mesmo dia e população, mas com vaga numa casa.
const noDemandWorld = createWorld();
noDemandWorld.day = SECOND_CITY_MIN_DAY;
const noDemandLog: string[] = [];
advanceSecondCity(noDemandWorld, (message) => noDemandLog.push(message));
assert.equal(noDemandWorld.secondCity, undefined, "12 moradores com vaga não fundam segunda cidade");
// Saída por barco: no dia da rolagem de um adulto, ele migra e a população
// da segunda cidade cresce.
const outWorld = foundingWorld;
const outCandidate = outWorld.residents.find((resident) => resident.alive && resident.ageYears >= 18)!;
let outDay = -1;
for (let day = outWorld.day + 1; day <= outWorld.day + MIGRATION_OUT_ROLL_DAYS; day += 1) {
  if (migrationOutDueToday(outCandidate.id, day)) { outDay = day; break; }
}
assert.ok(outDay > 0, "achou o dia da rolagem de saída");
outWorld.day = outDay;
const popBeforeOut = outWorld.secondCity!.population;
const outBefore = outWorld.secondCity!.migrantsOut;
const outLog: string[] = [];
advanceSecondCity(outWorld, (message) => outLog.push(message));
assert.equal(outCandidate.alive, false, "morador migrou no dia da rolagem");
assert.equal(outCandidate.migratedTo, outWorld.secondCity!.name);
assert.ok(outWorld.secondCity!.population >= popBeforeOut, "população da segunda cidade não cai com a saída (chegada no mesmo dia pode compensar)");
assert.equal(outWorld.secondCity!.migrantsOut, outBefore + 1);
assert.ok(outLog.some((message) => message.includes("migrou de barco")));
// Chegada de barco: no dia da rolagem do mundo, com vaga na cidade, um
// migrante adulto chega e a população da segunda cidade diminui.
const inWorld = outWorld;
let inDay = -1;
for (let day = inWorld.day + 1; day <= inWorld.day + MIGRATION_IN_ROLL_DAYS; day += 1) {
  if (migrationInDueToday(inWorld.seed, day)) { inDay = day; break; }
}
assert.ok(inDay > 0, "achou o dia da rolagem de chegada");
inWorld.day = inDay;
const residentsBeforeIn = inWorld.residents.length;
const popBeforeIn = inWorld.secondCity!.population;
const inLog: string[] = [];
advanceSecondCity(inWorld, (message) => inLog.push(message));
assert.equal(inWorld.residents.length, residentsBeforeIn + 1, "migrante chegou");
assert.equal(inWorld.secondCity!.migrantsIn, 1);
assert.ok(inWorld.secondCity!.population >= Math.max(0, popBeforeIn - 1)
  && inWorld.secondCity!.population <= popBeforeIn, "chegada tira 1 da população (saída no mesmo dia pode compensar)");
const migrant = inWorld.residents[inWorld.residents.length - 1];
assert.equal(migrant.alive, true);
assert.ok(migrant.ageYears >= 20 && migrant.ageYears <= 35, "migrante adulto");
assert.equal(migrant.jobFactoryId, "", "migrante chega desempregado e o mercado contrata");
assert.equal(migrant.thought, "recém-chegado de barco");
assert.ok(inLog.some((message) => message.includes("Chegou de barco")));
// Crescimento do povoado (Fase 7, v0.45.0): casas por população (4 por casa,
// teto de 12), nascimento natural ~2%/ano, mercado com 3 casas e escolinha
// com 6 — tudo determinístico por seed+dia.
assert.equal(housesForPopulation(0), 1, "sem morador o povoado tem 1 casa");
assert.equal(housesForPopulation(1), 1);
assert.equal(housesForPopulation(4), 1, "4 moradores cabem em 1 casa");
assert.equal(housesForPopulation(5), 2, "5 moradores precisam de 2 casas");
assert.equal(housesForPopulation(48), 12, "48 moradores lotam o povoado");
assert.equal(housesForPopulation(49), 12, "acima de 48 o povoado não cresce mais");
assert.equal(housesForPopulation(-3), 1, "população inválida não quebra a conta");
assert.equal(SECOND_CITY_HOUSE_CAPACITY, 4);
assert.equal(SECOND_CITY_MAX_HOUSES, 12);
assert.equal(SECOND_CITY_MARKET_HOUSES, 3);
assert.equal(SECOND_CITY_SCHOOL_HOUSES, 6);
assert.equal(hasSettlementMarket(2), false, "2 casas ainda sem mercado");
assert.equal(hasSettlementMarket(3), true, "3 casas abrem o mercado");
assert.equal(hasSettlementSchool(5), false, "5 casas ainda sem escolinha");
assert.equal(hasSettlementSchool(6), true, "6 casas abrem a escolinha");
assert.equal(SETTLEMENT_HOUSE_SPOTS.length, SECOND_CITY_MAX_HOUSES, "1 posição por casa do teto");
assert.ok(SETTLEMENT_HOUSE_SPOTS.every(([dx, dz]) => Math.abs(dx) <= 40 && Math.abs(dz) <= 30), "posições dentro da ilha");
// Rolagem de nascimento: passo coprimo com o ciclo → exatamente `population`
// acertos por ciclo de 18250 dias (~2% da população por ano).
let birthHits = 0;
for (let day = 1; day <= SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) if (secondCityBirthDueToday(20261211, day, 10)) birthHits += 1;
assert.equal(birthHits, 10, "nascimento: 10 dias em 18250 para população 10");
assert.equal(secondCityBirthDueToday(20261211, 0, 10), false, "dia 0 nunca nasce");
assert.equal(secondCityBirthDueToday(20261211, 100, 1), false, "1 morador não gera nascimento");
assert.equal(secondCityBirthDueToday(20261211, 100, 48), false, "povoado lotado não gera nascimento");
// Migração v34 → v35: mundo antigo ganha os campos do crescimento com
// padrão (0 nascimentos, sem mercado/escolinha); registro válido é preservado.
// Na v0.46.0 o governo local também ganha padrão: o 1º fundador é o prefeito
// desde a fundação, com tesouraria zerada e nenhuma eleição realizada.
const legacyV34 = JSON.parse(JSON.stringify(createWorld())) as Record<string, unknown>;
legacyV34.version = 34;
legacyV34.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const migratedV35 = migrateWorld(legacyV34);
assert.ok(migratedV35, "save v34 migra para v35");
assert.equal(migratedV35.version, 44);
assert.equal(migratedV35.secondCity?.births, 0, "save antigo ganha 0 nascimentos");
assert.equal(migratedV35.secondCity?.marketDay, undefined, "save antigo sem mercado");
assert.equal(migratedV35.secondCity?.schoolDay, undefined, "save antigo sem escolinha");
assert.equal(migratedV35.secondCity?.mayorName, "Alice", "save antigo ganha o 1º fundador como prefeito");
assert.equal(migratedV35.secondCity?.mayorSinceDay, 400, "prefeito desde a fundação");
assert.equal(migratedV35.secondCity?.treasury, 0, "tesouraria do save antigo começa zerada");
assert.equal(migratedV35.secondCity?.taxCollectedTotal, 0, "sem imposto arrecadado no save antigo");
assert.equal(migratedV35.secondCity?.electionsHeld, 0, "nenhuma eleição no save antigo");
const withGrowth = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
withGrowth.secondCity = {
  ...(withGrowth.secondCity as Record<string, unknown>),
  births: 5, houses: 4, population: 14, marketDay: 500, schoolDay: 900,
};
const migratedWithGrowth = migrateWorld(withGrowth);
assert.ok(migratedWithGrowth);
assert.equal(migratedWithGrowth.secondCity?.births, 5, "nascimentos guardados são preservados");
assert.equal(migratedWithGrowth.secondCity?.marketDay, 500, "dia do mercado guardado é preservado");
assert.equal(migratedWithGrowth.secondCity?.schoolDay, 900, "dia da escolinha guardado é preservado");
const dirtyGrowth = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
dirtyGrowth.secondCity = {
  ...(dirtyGrowth.secondCity as Record<string, unknown>),
  births: -2, marketDay: "ontem", schoolDay: 0,
};
const migratedDirtyGrowth = migrateWorld(dirtyGrowth);
assert.ok(migratedDirtyGrowth);
assert.equal(migratedDirtyGrowth.secondCity?.births, 0, "nascimentos inválidos voltam a 0 sem descartar a cidade");
assert.equal(migratedDirtyGrowth.secondCity?.marketDay, undefined, "dia de mercado inválido é descartado");
assert.equal(migratedDirtyGrowth.secondCity?.schoolDay, undefined, "dia de escolinha inválido é descartado");
// Governo guardado é preservado; governo inválido volta ao padrão sem
// descartar a cidade.
const withGovernment = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
withGovernment.secondCity = {
  ...(withGovernment.secondCity as Record<string, unknown>),
  mayorName: "Bruno", mayorSinceDay: 1860, treasury: 500, taxCollectedTotal: 900, electionsHeld: 1,
};
const migratedWithGovernment = migrateWorld(withGovernment);
assert.ok(migratedWithGovernment);
assert.equal(migratedWithGovernment.secondCity?.mayorName, "Bruno", "prefeito guardado é preservado");
assert.equal(migratedWithGovernment.secondCity?.mayorSinceDay, 1860, "dia do mandato guardado é preservado");
assert.equal(migratedWithGovernment.secondCity?.treasury, 500, "tesouraria guardada é preservada");
assert.equal(migratedWithGovernment.secondCity?.taxCollectedTotal, 900, "imposto guardado é preservado");
assert.equal(migratedWithGovernment.secondCity?.electionsHeld, 1, "eleições guardadas são preservadas");
const dirtyGovernment = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
dirtyGovernment.secondCity = {
  ...(dirtyGovernment.secondCity as Record<string, unknown>),
  mayorName: 123, mayorSinceDay: 0, treasury: -50, taxCollectedTotal: "muito", electionsHeld: -1,
};
const migratedDirtyGovernment = migrateWorld(dirtyGovernment);
assert.ok(migratedDirtyGovernment);
assert.equal(migratedDirtyGovernment.secondCity?.mayorName, "Alice", "prefeito inválido volta ao 1º fundador");
assert.equal(migratedDirtyGovernment.secondCity?.mayorSinceDay, 400, "mandato inválido volta à fundação");
assert.equal(migratedDirtyGovernment.secondCity?.treasury, 0, "tesouraria negativa volta a 0");
assert.equal(migratedDirtyGovernment.secondCity?.taxCollectedTotal, 0, "imposto inválido volta a 0");
assert.equal(migratedDirtyGovernment.secondCity?.electionsHeld, 0, "eleições negativas voltam a 0");
// Migração v35 → v36 (v0.47.0, Fase 7): save antigo ganha estoque regional
// vazio e nenhuma venda registrada; estoque válido é preservado e lixo é
// descartado sem rejeitar a cidade.
assert.equal(migratedV35.secondCity?.productionStock?.ore, undefined, "save antigo sem estoque regional");
assert.deepEqual(migratedV35.secondCity?.productionStock, {}, "estoque do save antigo começa vazio");
assert.equal(migratedV35.secondCity?.salesRevenueTotal, 0, "nenhuma venda no save antigo");
const withStock = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
withStock.secondCity = {
  ...(withStock.secondCity as Record<string, unknown>),
  productionStock: { ore: 10, coal: 6, metal: 4 }, salesRevenueTotal: 368,
};
const migratedWithStock = migrateWorld(withStock);
assert.ok(migratedWithStock);
assert.deepEqual(migratedWithStock.secondCity?.productionStock, { ore: 10, coal: 6, metal: 4 }, "estoque guardado é preservado");
assert.equal(migratedWithStock.secondCity?.salesRevenueTotal, 368, "vendas guardadas são preservadas");
const dirtyStock = JSON.parse(JSON.stringify(migratedV35)) as Record<string, unknown>;
dirtyStock.secondCity = {
  ...(dirtyStock.secondCity as Record<string, unknown>),
  productionStock: { ore: -3, coal: "muito", gadgets: 99, metal: 2.7 }, salesRevenueTotal: -10,
};
const migratedDirtyStock = migrateWorld(dirtyStock);
assert.ok(migratedDirtyStock);
assert.deepEqual(migratedDirtyStock.secondCity?.productionStock, { metal: 2 }, "estoque inválido é limpo sem descartar a cidade");
assert.equal(migratedDirtyStock.secondCity?.salesRevenueTotal, 0, "vendas negativas voltam a 0");
// Produção regional pura (v0.47.0): base por especialização, escala com a
// população e teto de 3 semanas de estoque.
assert.deepEqual(weeklyProductionFor("industrial", 3), { ore: 14, coal: 12, metal: 8 }, "industrial produz metal");
assert.deepEqual(weeklyProductionFor("agricola", 3), { ore: 10, coal: 8 }, "agrícola sem metal");
assert.deepEqual(weeklyProductionFor("turistica", 3), { ore: 4, coal: 4 }, "turística produz pouco");
assert.deepEqual(weeklyProductionFor("residencial", 3), { ore: 6, coal: 6 }, "residencial produz pouco");
assert.deepEqual(weeklyProductionFor("industrial", 25), { ore: 42, coal: 36, metal: 24 }, "25 moradores triplicam a produção (3 lotes)");
assert.deepEqual(weeklyProductionFor("industrial", 10), { ore: 28, coal: 24, metal: 16 }, "10 moradores já são 2 lotes");
assert.equal(SETTLEMENT_STOCK_CAP_WEEKS, 3, "teto de 3 semanas de estoque");
assert.deepEqual(settlementStockCapFor("turistica", 3), { ore: 12, coal: 12 }, "teto é 3× a produção semanal");
assert.deepEqual(replenishSettlementStock({}, "industrial", 3), { ore: 14, coal: 12, metal: 8 }, "estoque vazio recebe 1 semana");
assert.deepEqual(replenishSettlementStock({ ore: 40, coal: 30, metal: 20 }, "industrial", 3), { ore: 42, coal: 36, metal: 24 }, "reposição respeita o teto de 3 semanas");
assert.deepEqual(replenishSettlementStock({ ore: 5 }, "turistica", 3), { ore: 9, coal: 4 }, "reposição soma sem mutar o estoque dado");
assert.equal(settlementStockTotalFor({ ore: 6, coal: 4, metal: 0 }), 10, "total do estoque soma os itens");
assert.equal(settlementStockTotalFor(undefined), 0, "sem estoque o total é 0");
assert.equal(PRODUCTION_BUILDING_LABELS.industrial, "galpão");
assert.equal(PRODUCTION_BUILDING_LABELS.agricola, "celeiro");
assert.equal(PRODUCTION_BUILDING_LABELS.turistica, "pousada");
assert.equal(PRODUCTION_BUILDING_LABELS.residencial, "depósito");
assert.deepEqual(SETTLEMENT_PRODUCTION_SPOT, [-30, 27], "prédio de produção a oeste do pátio sul");
assert.ok(SETTLEMENT_PRODUCTION_SPOT[0] !== SETTLEMENT_SCHOOL_SPOT[0] || SETTLEMENT_PRODUCTION_SPOT[1] !== SETTLEMENT_SCHOOL_SPOT[1], "fora da escolinha");
assert.ok(SETTLEMENT_PRODUCTION_SPOT[0] !== SETTLEMENT_TOWNHALL_SPOT[0] || SETTLEMENT_PRODUCTION_SPOT[1] !== SETTLEMENT_TOWNHALL_SPOT[1], "fora da prefeitura");
// Profissão do migrante por especialização (v0.47.0): a industrial forma
// mais técnicos, a turística nunca traz técnico; sem especialização, a
// distribuição antiga (residencial) não muda.
let industrialTechnicians = 0;
let turisticaTechnicians = 0;
let turisticaHelpers = 0;
let residentialTechnicians = 0;
for (let day = 1; day <= 100; day += 1) {
  if (migrantProfessionFor(20261211, day, "industrial") === "tecnico") industrialTechnicians += 1;
  const turisticaProfession = migrantProfessionFor(20261211, day, "turistica");
  if (turisticaProfession === "tecnico") turisticaTechnicians += 1;
  if (turisticaProfession === "ajudante") turisticaHelpers += 1;
  if (migrantProfessionFor(20261211, day, "residencial") === "tecnico") residentialTechnicians += 1;
}
assert.ok(industrialTechnicians > residentialTechnicians, "industrial traz mais técnicos que a residencial");
assert.equal(turisticaTechnicians, 0, "turística nunca traz técnico");
assert.ok(turisticaHelpers > 40, "turística traz maioria de ajudantes");
// Crescimento integrado: povoado com 14 moradores e 1 casa constrói 1 casa
// por dia até 4, ganha mercado no dia em que chega a 3 e escolinha a 6.
const growthWorld = createWorld();
growthWorld.day = 500;
growthWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 14, founders: ["Alice", "Bruno"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
const growthLog: string[] = [];
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
assert.equal(growthWorld.secondCity!.houses, 2, "constrói 1 casa por dia");
assert.equal(growthWorld.secondCity!.marketDay, undefined, "2 casas ainda sem mercado");
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
assert.equal(growthWorld.secondCity!.houses, 3, "3ª casa no 2º dia");
assert.equal(growthWorld.secondCity!.marketDay, 500, "mercado abre com 3 casas");
assert.ok(growthLog.some((message) => message.includes("mercado")));
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
assert.equal(growthWorld.secondCity!.houses, 4, "4 casas abrigam 14 moradores");
assert.equal(growthWorld.secondCity!.schoolDay, undefined, "4 casas ainda sem escolinha");
growthWorld.secondCity!.population = 21;
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
advanceSecondCityGrowth(growthWorld, (message) => growthLog.push(message));
assert.equal(growthWorld.secondCity!.houses, 6, "6 casas para 21 moradores");
assert.equal(growthWorld.secondCity!.schoolDay, 500, "escolinha abre com 6 casas");
assert.ok(growthLog.some((message) => message.includes("escolinha")));
// Nascimento integrado: no dia da rolagem nasce 1 e o contador soma.
const growthBirthWorld = createWorld();
growthBirthWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 10, founders: ["Alice", "Bruno"], houses: 3,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
let growthBirthDay = -1;
for (let day = growthBirthWorld.day + 1; day <= growthBirthWorld.day + SECOND_CITY_BIRTH_ROLL_DAYS; day += 1) {
  if (secondCityBirthDueToday(growthBirthWorld.seed, day, 10)) { growthBirthDay = day; break; }
}
assert.ok(growthBirthDay > 0, "achou o dia do nascimento");
growthBirthWorld.day = growthBirthDay;
const growthBirthLog: string[] = [];
advanceSecondCityGrowth(growthBirthWorld, (message) => growthBirthLog.push(message));
assert.equal(growthBirthWorld.secondCity!.population, 11, "nasceu 1 morador");
assert.equal(growthBirthWorld.secondCity!.births, 1);
assert.ok(growthBirthLog.some((message) => message.includes("Nasceu mais um morador")));
// Sem segunda cidade fundada, o crescimento não faz nada.
const growthNoCityWorld = createWorld();
const growthNoCityLog: string[] = [];
advanceSecondCityGrowth(growthNoCityWorld, (message) => growthNoCityLog.push(message));
assert.equal(growthNoCityWorld.secondCity, undefined);
assert.equal(growthNoCityLog.length, 0);
// Governo local do povoado (v0.46.0, Fase 7, RF-27): prefeito em rodízio,
// imposto mensal, manutenção mensal e conselho.
// Regras puras: mandato de 4 anos com rodízio entre os fundadores.
assert.equal(mayorForTerm(["Alice", "Bruno", "Carla"], 0), "Alice", "mandato 0 é o 1º fundador");
assert.equal(mayorForTerm(["Alice", "Bruno", "Carla"], 1), "Bruno");
assert.equal(mayorForTerm(["Alice", "Bruno", "Carla"], 2), "Carla");
assert.equal(mayorForTerm(["Alice", "Bruno", "Carla"], 3), "Alice", "rodízio volta ao 1º fundador");
assert.equal(mayorForTerm([], 0), "", "sem fundadores não há prefeito");
assert.equal(mayorForTerm(["Alice"], -1), "Alice", "mandato inválido cai no 1º fundador");
// Eleição: fundada no dia 400, mandato de 1460 dias.
assert.equal(SECOND_CITY_MAYOR_TERM_DAYS, 1460, "mandato de 4 anos");
assert.equal(nextElectionDay(400, 0), 1860, "1ª eleição 4 anos depois da fundação");
assert.equal(nextElectionDay(400, 1), 3320, "2ª eleição mais 4 anos");
assert.equal(electionDueToday(400, 0, 1859), false, "véspera não é eleição");
assert.equal(electionDueToday(400, 0, 1860), true, "dia do fim do mandato é eleição");
assert.equal(electionDueToday(400, 0, 1861), false, "dia seguinte não é eleição");
assert.equal(electionDueToday(400, 1, 3320), true, "2ª eleição no dia certo");
// Imposto e manutenção mensais.
assert.equal(SECOND_CITY_TAX_PER_RESIDENT_PER_MONTH, 15, "R$ 15 por morador");
assert.equal(SECOND_CITY_UPKEEP_PER_HOUSE_PER_MONTH, 10, "R$ 10 por casa");
assert.equal(monthlyTaxFor(0), 0, "povoado vazio não arrecada");
assert.equal(monthlyTaxFor(10), 150, "10 moradores pagam R$ 150");
assert.equal(monthlyTaxFor(-3), 0, "população inválida não cobra");
assert.equal(monthlyUpkeepFor(0), 0, "sem casa não há manutenção");
assert.equal(monthlyUpkeepFor(3), 30, "3 casas custam R$ 30");
// Conselho: 1 vereador a cada 10 moradores, até 5.
assert.equal(councilSizeFor(9), 0, "menos de 10 moradores não têm conselho");
assert.equal(councilSizeFor(10), 1);
assert.equal(councilSizeFor(49), 4);
assert.equal(councilSizeFor(50), 5, "teto de 5 vereadores");
assert.equal(councilSizeFor(100), 5);
// Prefeitura no povoado: posição livre das casinhas, do mercado e da escola.
assert.ok(!SETTLEMENT_HOUSE_SPOTS.some(([x, z]) => x === SETTLEMENT_TOWNHALL_SPOT[0] && z === SETTLEMENT_TOWNHALL_SPOT[1]),
  "prefeitura fora das casinhas do povoado");
assert.ok(SETTLEMENT_TOWNHALL_SPOT[0] !== SETTLEMENT_MARKET_SPOT[0] || SETTLEMENT_TOWNHALL_SPOT[1] !== SETTLEMENT_MARKET_SPOT[1],
  "prefeitura fora do mercado");
assert.ok(SETTLEMENT_TOWNHALL_SPOT[0] !== SETTLEMENT_SCHOOL_SPOT[0] || SETTLEMENT_TOWNHALL_SPOT[1] !== SETTLEMENT_SCHOOL_SPOT[1],
  "prefeitura fora da escolinha");
// Fundação integrada com governo: o 1º fundador é o prefeito da fundação.
const govFoundingWorld = createWorld();
govFoundingWorld.day = SECOND_CITY_MIN_DAY;
govFoundingWorld.houses = govFoundingWorld.houses.slice(0, 3);
const govFoundingHouseIds = govFoundingWorld.houses.map((house) => house.id);
for (const resident of govFoundingWorld.residents) {
  resident.ageYears = 25;
  resident.partnerId = undefined;
  resident.relationshipDay = undefined;
}
for (let i = 0; i < 6; i += 1) {
  const clone = JSON.parse(JSON.stringify(govFoundingWorld.residents[i])) as typeof govFoundingWorld.residents[number];
  clone.id = `resident-${100 + i}`;
  clone.name = `Clone${i}`;
  clone.ageYears = 25;
  clone.partnerId = undefined;
  clone.relationshipDay = undefined;
  govFoundingWorld.residents.push(clone);
}
govFoundingWorld.residents.forEach((resident, index) => {
  resident.homeId = govFoundingHouseIds[index % govFoundingHouseIds.length];
});
govFoundingWorld.secondCityPressureDays = SECOND_CITY_PRESSURE_DAYS - 1;
advanceSecondCity(govFoundingWorld, () => {});
assert.ok(govFoundingWorld.secondCity, "segunda cidade fundada com governo");
assert.equal(govFoundingWorld.secondCity!.mayorName, govFoundingWorld.secondCity!.founders[0], "1º fundador é o prefeito");
assert.equal(govFoundingWorld.secondCity!.mayorSinceDay, SECOND_CITY_MIN_DAY, "prefeito desde a fundação");
assert.equal(govFoundingWorld.secondCity!.treasury, 0, "tesouraria começa zerada");
assert.equal(govFoundingWorld.secondCity!.electionsHeld, 0, "nenhuma eleição na fundação");
// Imposto e manutenção no dia 1º do mês (dia 32 = 1º de fevereiro): 14
// moradores pagam R$ 210 e 3 casas custam R$ 30 — tesouraria 100 + 180.
const govTaxWorld = createWorld();
govTaxWorld.day = 32;
govTaxWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 30, population: 14, founders: ["Alice", "Bruno"], houses: 3,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 30,
  treasury: 100, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 30, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
const govTaxLog: string[] = [];
advanceSecondCityGovernment(govTaxWorld, (message) => govTaxLog.push(message));
assert.equal(govTaxWorld.secondCity!.treasury, 280, "imposto menos manutenção entra na tesouraria");
assert.equal(govTaxWorld.secondCity!.taxCollectedTotal, 210, "imposto do mês soma no total");
assert.ok(govTaxLog.some((message) => message.includes("arrecadou R$ 210")), "evento do imposto na linha do tempo");
govTaxWorld.day = 33;
advanceSecondCityGovernment(govTaxWorld, () => {});
assert.equal(govTaxWorld.secondCity!.treasury, 280, "fora do dia 1º não há cobrança");
// Eleição integrada: fundada no dia 30, mandato de 1460 dias — no dia 1490
// o prefeito passa ao próximo fundador em rodízio.
const govElectionWorld = createWorld();
govElectionWorld.day = 1490;
govElectionWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 30, population: 14, founders: ["Alice", "Bruno"], houses: 3,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 30,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 30, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
const govElectionLog: string[] = [];
advanceSecondCityGovernment(govElectionWorld, (message) => govElectionLog.push(message));
assert.equal(govElectionWorld.secondCity!.electionsHeld, 1, "1ª eleição realizada");
assert.equal(govElectionWorld.secondCity!.mayorName, "Bruno", "rodízio passa ao 2º fundador");
assert.equal(govElectionWorld.secondCity!.mayorSinceDay, 1490, "novo mandato começa no dia da eleição");
assert.ok(govElectionLog.some((message) => message.includes("Eleição em Porto das Gaivotas")), "evento da eleição na linha do tempo");
govElectionWorld.day = 1491;
advanceSecondCityGovernment(govElectionWorld, () => {});
assert.equal(govElectionWorld.secondCity!.electionsHeld, 1, "eleição não se repete no dia seguinte");
// Tesouraria nunca fica negativa: povoado vazio com 12 casas e R$ 5 no caixa.
const govPoorWorld = createWorld();
govPoorWorld.day = 32;
govPoorWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 30, population: 0, founders: ["Alice"], houses: 12,
  migrantsIn: 0, migrantsOut: 1, births: 0, mayorName: "Alice", mayorSinceDay: 30,
  treasury: 5, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 30, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
advanceSecondCityGovernment(govPoorWorld, () => {});
assert.equal(govPoorWorld.secondCity!.treasury, 0, "manutenção maior que o caixa zera a tesouraria sem negativar");
assert.equal(govPoorWorld.secondCity!.taxCollectedTotal, 0, "povoado vazio não arrecada");
// Sem segunda cidade fundada, o governo não faz nada.
const govNoCityWorld = createWorld();
const govNoCityLog: string[] = [];
advanceSecondCityGovernment(govNoCityWorld, (message) => govNoCityLog.push(message));
assert.equal(govNoCityWorld.secondCity, undefined);
assert.equal(govNoCityLog.length, 0);
// O mundo novo está na v37.
assert.equal(createWorld().version, 44);

// Comércio entre cidades (Fase 7, RF-27; v0.44.0).

// Preços por especialização sobre os preços-base do mercado.
assert.equal(exportPriceFor("gadgets", "turistica"), 150, "turística paga 30% a mais por móveis");
assert.equal(exportPriceFor("metal", "industrial"), 48);
assert.equal(exportPriceFor("components", "industrial"), 79);
assert.equal(exportPriceFor("ore", "industrial"), 0, "minério fora do catálogo de exportação não sai");
assert.equal(importPriceFor("ore", "industrial"), 16, "industrial vende minério 10% mais barato");
assert.equal(importPriceFor("coal", "industrial"), 13);
assert.equal(importPriceFor("metal", "agricola"), 0, "agrícola não vende metal");
// Cadência semanal e prazo.
assert.equal(tradeDepartureDueToday(407, 400), true);
assert.equal(tradeDepartureDueToday(400, 400), false, "não parte no dia da fundação");
assert.equal(tradeDepartureDueToday(406, 400), false);
assert.equal(tradeDepartureDueToday(414, 400), true);
assert.equal(nextDepartureDay(405, 400), 407);
assert.equal(nextDepartureDay(407, 400), 407, "no dia da partida, a próxima é hoje");
assert.equal(nextDepartureDay(400, 400), 407);
assert.equal(tripDaysFor({ kind: "clear", intensity: 0, label: "limpo" }), 1);
assert.equal(tripDaysFor({ kind: "rain", intensity: 0.5, label: "chuva" }), 2, "chuva atrasa 1 dia");
// Tempestade e tarifa.
assert.equal(isStormWeather({ kind: "rain", intensity: 0.9, label: "chuva" }), true);
assert.equal(isStormWeather({ kind: "rain", intensity: 0.89, label: "chuva" }), false);
assert.equal(isStormWeather({ kind: "fog", intensity: 1, label: "neblina" }), false);
assert.equal(lostUnitsForLot(25, true), 2, "10% de 25 = 2 unidades perdidas");
assert.equal(lostUnitsForLot(9, true), 0, "menos de 10 unidades não perde nada");
assert.equal(lostUnitsForLot(25, false), 0);
assert.equal(tariffFor(1000), 100);
assert.equal(tariffFor(432), 43);
// Escolha da carga de exportação: reserva e capacidade do barco.
const exportFactories = [
  { id: "fundicao", inventory: { metal: 20 } },
  { id: "componentes", inventory: { components: 3 } },
  { id: "sua-fabrica", inventory: { gadgets: 30 } },
];
const turisticaPick = pickExportLots(exportFactories, "turistica");
assert.equal(turisticaPick.totalUnits, 24, "barco cheio com os móveis da oficina");
assert.deepEqual(turisticaPick.lots, [{ factoryId: "sua-fabrica", item: "gadgets", units: 24, unitPrice: 150 }]);
const industrialPick = pickExportLots(exportFactories, "industrial");
assert.equal(industrialPick.totalUnits, 14, "só o metal acima da reserva embarca (componentes com 3 não passam da reserva)");
assert.deepEqual(industrialPick.lots, [{ factoryId: "fundicao", item: "metal", units: 14, unitPrice: 48 }]);
// Escolha da carga de importação: só quem consome o insumo, só o que cabe
// no dinheiro (com tarifa) e no máximo 8 por fábrica.
const importFactories = [
  { id: "fundicao", money: 1000, inventory: {}, recipeInputs: ["ore", "energy"] as ItemId[] },
  { id: "energia", money: 10, inventory: {}, recipeInputs: ["coal"] as ItemId[] },
  { id: "componentes", money: 500, inventory: {}, recipeInputs: ["metal", "energy"] as ItemId[] },
];
const importPick = pickImportLots(importFactories, "industrial");
assert.equal(importPick.totalUnits, 16, "8 minérios + 8 metais; energia sem dinheiro não compra carvão");
// Importação limitada pelo estoque do povoado (v0.47.0): sem estoque passado
// não há limite; com estoque, dois compradores do mesmo insumo dividem o
// que o povoado tem.
const stockPick = pickImportLots(importFactories, "industrial", { ore: 5, coal: 3, metal: 8 });
assert.equal(stockPick.totalUnits, 13, "5 minérios + 8 metais; carvão sem comprador com dinheiro não sai");
assert.deepEqual(stockPick.lots.map((lot) => `${lot.factoryId}:${lot.item}:${lot.units}`),
  ["fundicao:ore:5", "componentes:metal:8"], "minério limitado a 5 pelo estoque");
const emptyStockPick = pickImportLots(importFactories, "industrial", {});
assert.equal(emptyStockPick.totalUnits, 0, "povoado sem estoque não vende nada");
const sharedStockPick = pickImportLots([
  { id: "fundicao", money: 1000, inventory: {}, recipeInputs: ["ore"] as ItemId[] },
  { id: "mina-2", money: 1000, inventory: {}, recipeInputs: ["ore"] as ItemId[] },
], "industrial", { ore: 10 });
assert.equal(sharedStockPick.totalUnits, 10, "duas fábricas dividem 10 minérios: 8 + 2");
assert.equal(importPick.totalCost, 568, "8×R$ 18 de minério + 8×R$ 53 de metal, com tarifa");
assert.deepEqual(importPick.lots.map((lot) => `${lot.factoryId}:${lot.item}:${lot.units}`),
  ["fundicao:ore:8", "componentes:metal:8"]);
// Receita, entrega e tarifa da viagem.
const revenueLots = [{ factoryId: "fundicao", item: "metal" as ItemId, units: 10, unitPrice: 48 }];
assert.equal(exportRevenueFor(revenueLots, false), 432, "480 − 10% de tarifa");
assert.equal(exportRevenueFor(revenueLots, true), 389, "tempestade: 9×48=432 − 43 de tarifa");
assert.equal(deliveredImportUnits([{ factoryId: "fundicao", item: "ore" as ItemId, units: 25, unitPrice: 16 }], true), 23);
assert.equal(shipmentTariffFor(revenueLots, [{ factoryId: "fundicao", item: "ore" as ItemId, units: 8, unitPrice: 16 }], false), 64,
  "48 da exportação + 16 da importação (8×R$ 18 pagos − 8×R$ 16 de bruto)");
assert.equal(shipmentLostUnitsFor(revenueLots, [{ factoryId: "fundicao", item: "ore" as ItemId, units: 25, unitPrice: 16 }], true), 3,
  "1 do metal + 2 do minério");
// Migração v32→v33: comércio guardado é preservado; inválido é descartado.
const withTrade = JSON.parse(JSON.stringify(migratedV32)) as Record<string, unknown>;
withTrade.trade = {
  lastDepartureDay: 407,
  shipmentsCompleted: 2,
  unitsExported: 40,
  unitsImported: 38,
  exportRevenueTotal: 1500,
  importCostTotal: 900,
  tariffTotal: 200,
  lostUnitsTotal: 2,
};
const migratedV33 = migrateWorld(withTrade);
assert.ok(migratedV33);
assert.equal(migratedV33.version, 44);
assert.equal(migratedV33.trade?.shipmentsCompleted, 2, "comércio guardado é preservado");
const invalidTrade = JSON.parse(JSON.stringify(migratedV32)) as Record<string, unknown>;
invalidTrade.trade = { lastDepartureDay: -1, shipmentsCompleted: "muitas" };
assert.equal(migrateWorld(invalidTrade)?.trade, undefined, "registro inválido de comércio é descartado");
assert.equal(migrateWorld(migratedV32)?.trade, undefined, "save v32 sem comércio segue sem comércio");
// Sem segunda cidade não há comércio.
const noCityWorld = createWorld();
noCityWorld.day = 407;
advanceTrade(noCityWorld, () => {});
assert.equal(noCityWorld.trade, undefined, "sem segunda cidade o barco não existe");
// Viagem completa: partida no dia 407 (limpo, seed padrão), chegada no 408.
const tradeWorld = createWorld();
tradeWorld.secondCity = {
  id: "segunda-cidade",
  name: "Porto das Gaivotas",
  specialization: "industrial",
  foundedDay: 400,
  population: 3,
  founders: ["Alice", "Bob"],
  houses: 1,
  migrantsIn: 0,
  migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
tradeWorld.day = 407;
const tradeFundicao = tradeWorld.factories.find((factory) => factory.id === "fundicao")!;
const tradeComponentes = tradeWorld.factories.find((factory) => factory.id === "componentes")!;
const tradeEnergia = tradeWorld.factories.find((factory) => factory.id === "energia")!;
tradeFundicao.inventory.metal = 20;
tradeFundicao.inventory.ore = 0;
tradeComponentes.inventory.components = 20;
tradeComponentes.inventory.metal = 0;
tradeEnergia.inventory.energy = 20;
tradeEnergia.inventory.coal = 0;
const fundicaoMoneyBefore = tradeFundicao.money;
const componentesMoneyBefore = tradeComponentes.money;
const energiaMoneyBefore = tradeEnergia.money;
const tradeLog: string[] = [];
advanceTrade(tradeWorld, (message) => tradeLog.push(message));
assert.ok(tradeWorld.trade?.inTransit, "barco partiu no dia da semana");
assert.equal(tradeWorld.trade!.lastDepartureDay, 407);
assert.equal(tradeFundicao.inventory.metal, 6, "14 de metal embarcaram, 6 de reserva ficaram");
assert.equal(tradeComponentes.inventory.components, 10, "10 componentes embarcaram");
assert.equal(tradeEnergia.inventory.energy, 20, "sem capacidade para a energia");
assert.equal(tradeFundicao.money, fundicaoMoneyBefore - 144, "fundição pagou 8 minérios na partida");
assert.equal(tradeEnergia.money, energiaMoneyBefore - 112, "energia pagou 8 carvões na partida");
assert.equal(tradeComponentes.money, componentesMoneyBefore - 424, "componentes pagou 8 metais na partida");
assert.ok(tradeLog.some((message) => message.includes("partiu para Porto das Gaivotas")));
const tradeShipment = tradeWorld.trade!.inTransit!;
assert.equal(tradeShipment.arrivalDay, 407 + tripDaysFor(weatherForDay(407, tradeWorld.seed)),
  "prazo de 1 dia com tempo limpo na partida");
assert.equal(tradeShipment.exportRevenue, 1316, "14×48 + 10×79 = 1462 − 146 de tarifa");
assert.equal(tradeShipment.importCost, 680);
const moneyBeforeSettle = tradeWorld.factories.reduce((sum, factory) => sum + factory.money, 0);
tradeWorld.day = tradeShipment.arrivalDay;
const settleLog: string[] = [];
advanceTrade(tradeWorld, (message) => settleLog.push(message));
assert.equal(tradeWorld.trade!.inTransit, undefined, "barco chegou e descarregou");
assert.equal(tradeWorld.trade!.shipmentsCompleted, 1);
assert.equal(tradeWorld.trade!.lastArrivalDay, tradeShipment.arrivalDay,
  "chegada registrada para o barco visual voltar no dia seguinte (v0.49.0)");
assert.equal(tradeWorld.trade!.unitsExported, 24);
assert.equal(tradeWorld.trade!.unitsImported, 24, "8 minérios + 8 carvões + 8 metais entregues");
assert.equal(tradeWorld.trade!.exportRevenueTotal, 1316);
assert.equal(tradeWorld.trade!.importCostTotal, 680);
assert.equal(tradeFundicao.inventory.ore, 8, "minério importado no estoque da fundição");
assert.equal(tradeEnergia.inventory.coal, 8);
assert.equal(tradeComponentes.inventory.metal, 8);
assert.equal(tradeWorld.factories.reduce((sum, factory) => sum + factory.money, 0) - moneyBeforeSettle, 1316,
  "receita líquida creditada às fornecedoras na chegada");
assert.ok(settleLog.some((message) => message.includes("voltou de Porto das Gaivotas")));
assert.deepEqual(tradeWorld.secondCity!.productionStock, { ore: 6, coal: 4, metal: 0 },
  "estoque regional após a partida: 14−8 minério, 12−8 carvão, 8−8 metal");
assert.equal(tradeWorld.secondCity!.treasury, 616,
  "povoado recebe o valor dos insumos vendidos na chegada (8×16 + 8×13 + 8×48), sem a tarifa");
assert.equal(tradeWorld.secondCity!.salesRevenueTotal, 616, "vendas do povoado registradas");
// Estoque regional limita a importação (v0.47.0): povoado turístico só
// produz 4 minérios e 4 carvões por semana — o barco volta com 4 de cada,
// mesmo com dinheiro e demanda para 8, e sem metal (a turística não vende).
const stockWorld = createWorld();
stockWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
stockWorld.day = 407;
stockWorld.factories.find((factory) => factory.id === "fundicao")!.inventory.metal = 20;
stockWorld.factories.find((factory) => factory.id === "fundicao")!.inventory.ore = 0;
stockWorld.factories.find((factory) => factory.id === "componentes")!.inventory.components = 20;
stockWorld.factories.find((factory) => factory.id === "componentes")!.inventory.metal = 0;
stockWorld.factories.find((factory) => factory.id === "energia")!.inventory.energy = 20;
stockWorld.factories.find((factory) => factory.id === "energia")!.inventory.coal = 0;
advanceTrade(stockWorld, () => {});
assert.ok(stockWorld.trade?.inTransit, "barco parte com estoque turístico");
assert.deepEqual(stockWorld.trade!.inTransit!.imports.map((lot) => `${lot.item}:${lot.units}`),
  ["ore:4", "coal:4"], "importação limitada à produção semanal do povoado");
assert.deepEqual(stockWorld.secondCity!.productionStock, { ore: 0, coal: 0 }, "estoque embarcado sai do povoado");
stockWorld.day = stockWorld.trade!.inTransit!.arrivalDay;
advanceTrade(stockWorld, () => {});
assert.equal(stockWorld.trade!.shipmentsCompleted, 1, "barco turístico completou a viagem");
assert.equal(stockWorld.secondCity!.treasury, 152, "tesouraria do povoado: 4×22 minério + 4×16 carvão");
assert.equal(stockWorld.secondCity!.salesRevenueTotal, 152, "vendas turísticas registradas");
assert.equal(stockWorld.factories.find((factory) => factory.id === "fundicao")!.inventory.ore, 4, "4 minérios entregues à fundição");
// Atraso pela chuva: dia 435 é chuva (0,67) e dia de partida — chega no 437.
const rainWorld = createWorld();
rainWorld.secondCity = {
  id: "segunda-cidade",
  name: "Porto das Gaivotas",
  specialization: "industrial",
  foundedDay: 400,
  population: 3,
  founders: ["Alice", "Bob"],
  houses: 1,
  migrantsIn: 0,
  migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
rainWorld.day = 435;
rainWorld.factories.find((factory) => factory.id === "fundicao")!.inventory.metal = 20;
advanceTrade(rainWorld, () => {});
assert.ok(rainWorld.trade?.inTransit, "barco partiu mesmo com chuva");
assert.equal(rainWorld.trade!.inTransit!.delayed, true, "chuva na partida atrasa");
assert.equal(rainWorld.trade!.inTransit!.arrivalDay, 437);
assert.equal(rainWorld.trade!.inTransit!.storm, false, "chuva 0,67 não é tempestade");
// Barco vazio não parte: sem excedente e sem dinheiro para importar.
const emptyWorld = createWorld();
emptyWorld.secondCity = {
  id: "segunda-cidade",
  name: "Porto das Gaivotas",
  specialization: "industrial",
  foundedDay: 400,
  population: 3,
  founders: ["Alice", "Bob"],
  houses: 1,
  migrantsIn: 0,
  migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
emptyWorld.day = 407;
for (const factory of emptyWorld.factories) {
  factory.money = 0;
  factory.inventory.energy = 0;
}
advanceTrade(emptyWorld, () => {});
assert.equal(emptyWorld.trade?.inTransit, undefined, "barco vazio não parte");
// Tempestade na chegada: carga montada à mão (a importação já foi paga na
// partida neste cenário), 10% se perde no mar.
const stormWorld = createWorld();
stormWorld.secondCity = {
  id: "segunda-cidade",
  name: "Porto das Gaivotas",
  specialization: "industrial",
  foundedDay: 400,
  population: 3,
  founders: ["Alice", "Bob"],
  houses: 1,
  migrantsIn: 0,
  migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
const stormFundicao = stormWorld.factories.find((factory) => factory.id === "fundicao")!;
stormFundicao.inventory.ore = 0;
const stormExport = [{ factoryId: "fundicao", item: "metal" as ItemId, units: 10, unitPrice: 48 }];
const stormImport = [{ factoryId: "fundicao", item: "ore" as ItemId, units: 25, unitPrice: 16 }];
stormWorld.trade = {
  lastDepartureDay: 407,
  inTransit: {
    id: "viagem-407",
    departedDay: 407,
    arrivalDay: 408,
    delayed: false,
    storm: true,
    exports: stormExport,
    imports: stormImport,
    exportRevenue: exportRevenueFor(stormExport, true),
    importCost: 25 * Math.round(16 * 1.1),
    tariffTotal: shipmentTariffFor(stormExport, stormImport, true),
    lostUnits: shipmentLostUnitsFor(stormExport, stormImport, true),
  },
  shipmentsCompleted: 0,
  unitsExported: 0,
  unitsImported: 0,
  exportRevenueTotal: 0,
  importCostTotal: 0,
  tariffTotal: 0,
  lostUnitsTotal: 0,
};
stormWorld.day = 408;
const stormMoneyBefore = stormFundicao.money;
advanceTrade(stormWorld, () => {});
assert.equal(stormFundicao.money, stormMoneyBefore + 389, "tempestade: 9 metais vendidos, tarifa descontada");
assert.equal(stormFundicao.inventory.ore, 23, "25 minérios − 2 perdidos no mar");
assert.equal(stormWorld.trade!.lostUnitsTotal, 3, "1 do metal + 2 do minério");
assert.equal(stormWorld.trade!.shipmentsCompleted, 1);
// Simulação longa com comércio: mundo fundado no dia 400, 8 dias de ticks
// a partir do dia 406 — o barco parte no 407, chega no 408 e parte de novo
// no 414.
const longTradeWorld = createWorld();
longTradeWorld.secondCity = {
  id: "segunda-cidade",
  name: "Porto das Gaivotas",
  specialization: "industrial",
  foundedDay: 400,
  population: 3,
  founders: ["Alice", "Bob"],
  houses: 1,
  migrantsIn: 0,
  migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
longTradeWorld.day = 406;
for (let index = 0; index < 5760 * 8; index += 1) tickWorld(longTradeWorld);
assert.ok(longTradeWorld.trade && longTradeWorld.trade.shipmentsCompleted >= 1,
  "barco fez ao menos uma viagem em 8 dias");
assert.ok(longTradeWorld.factories.every((factory) => factory.money >= 0
  && Object.values(factory.inventory).every((amount) => amount >= 0)),
  "comércio não negativou dinheiro nem estoque");

// Barco de comércio visível + seguir veículo (RF-27/RF-32, v0.49.0).
// Âncora do povoado: ponta oeste do píer do povoado (o píer do cliente é
// centrado em centerX − 58 com 10u — a ponta fica em centerX − 63).
assert.deepEqual(settlementBoatAnchor(), { x: 238, z: 60 }, "âncora na ponta do píer do povoado");
// Rota: do barco ancorado no píer principal ao povoado, sem cruzar a caixa
// de praia da cidade nem a elipse de areia da Ilha da Gaivota.
const route = boatRoute();
assert.ok(Math.abs(route.from.x - pierLayout().boat.x) < 1e-9 && Math.abs(route.from.z - pierLayout().boat.z) < 1e-9,
  "rota começa no barco ancorado no píer principal");
assert.deepEqual(route.to, { x: 238, z: 60 }, "rota termina na âncora do povoado");
const beachHalfX = (cityLayout.width + 7) / 2;
const beachHalfZ = (cityLayout.depth + 7) / 2;
const sandRadiusX = SECONDARY_ISLAND_WIDTH_UNITS / 2;
const sandRadiusZ = sandRadiusX * (SECONDARY_ISLAND_DEPTH_UNITS / SECONDARY_ISLAND_WIDTH_UNITS);
for (let index = 0; index <= 100; index += 1) {
  const point = boatPointOnRoute(index / 100);
  assert.ok(!(Math.abs(point.x) <= beachHalfX && Math.abs(point.z) <= beachHalfZ),
    `rota cruza a caixa de praia em (${point.x.toFixed(1)}, ${point.z.toFixed(1)})`);
  const ellipseX = (point.x - SECONDARY_ISLAND_CENTER_X) / sandRadiusX;
  const ellipseZ = (point.z - SECONDARY_ISLAND_CENTER_Z) / sandRadiusZ;
  assert.ok(ellipseX * ellipseX + ellipseZ * ellipseZ > 1,
    `rota cruza a areia da Ilha da Gaivota em (${point.x.toFixed(1)}, ${point.z.toFixed(1)})`);
}
// Dia flutuante: dia + minuto/1440, com limites.
assert.equal(floatDayFor(407, 720), 407.5);
assert.equal(floatDayFor(407, 0), 407);
assert.equal(floatDayFor(407, 1439), 407 + 1439 / 1440);
// Sem comércio, o barco fica atracado no píer principal.
const mooredBoat = boatPositionFor(500.5, undefined);
assert.equal(mooredBoat.leg, "moored");
assert.ok(Math.abs(mooredBoat.x - route.from.x) < 1e-9 && Math.abs(mooredBoat.z - route.from.z) < 1e-9);
assert.equal(mooredBoat.progress, 0);
assert.equal(mooredBoat.angle, BOAT_MOORED_ANGLE);
assert.equal(BOAT_LEG_LABELS.moored, "atracado no píer");
// Ida: viagem 407→408 — no meio do dia, no meio da rota; na chegada, no povoado.
const transitTrade = {
  lastDepartureDay: 407, lastArrivalDay: undefined as number | undefined,
  inTransit: {
    id: "viagem-1", departedDay: 407, arrivalDay: 408, delayed: false, storm: false,
    exports: [], imports: [], exportRevenue: 0, importCost: 0, tariffTotal: 0, lostUnits: 0,
  },
  shipmentsCompleted: 0, unitsExported: 0, unitsImported: 0, exportRevenueTotal: 0,
  importCostTotal: 0, tariffTotal: 0, lostUnitsTotal: 0,
};
const midVoyage = boatPositionFor(407.5, transitTrade);
assert.equal(midVoyage.leg, "outbound");
assert.equal(midVoyage.progress, 0.5);
const midPoint = boatPointOnRoute(0.5);
assert.ok(Math.abs(midVoyage.x - midPoint.x) < 1e-9 && Math.abs(midVoyage.z - midPoint.z) < 1e-9,
  "no meio da viagem o barco está no meio da rota");
assert.equal(BOAT_LEG_LABELS.outbound, "a caminho da segunda cidade");
const arrivedBoat = boatPositionFor(408, transitTrade);
assert.equal(arrivedBoat.leg, "outbound");
assert.equal(arrivedBoat.progress, 1);
assert.ok(Math.abs(arrivedBoat.x - 238) < 1e-9 && Math.abs(arrivedBoat.z - 60) < 1e-9,
  "na chegada o barco está no píer do povoado");
// Volta: no dia seguinte à chegada, o barco volta vazio; depois, atraca.
const returnedTrade = { ...transitTrade, inTransit: undefined, lastArrivalDay: 408 };
assert.equal(BOAT_RETURN_DAYS, 1);
const midReturn = boatPositionFor(408.5, returnedTrade);
assert.equal(midReturn.leg, "returning");
assert.equal(midReturn.progress, 0.5);
const midReturnPoint = boatPointOnRoute(0.5);
assert.ok(Math.abs(midReturn.x - midReturnPoint.x) < 1e-9 && Math.abs(midReturn.z - midReturnPoint.z) < 1e-9,
  "no meio da volta o barco está no meio da rota");
assert.equal(BOAT_LEG_LABELS.returning, "voltando ao píer");
assert.equal(boatPositionFor(409.5, returnedTrade).leg, "moored", "depois da volta o barco atraca");
// Save antigo sem lastArrivalDay: sem chegada registrada, fica atracado.
assert.equal(boatPositionFor(408.5, { ...transitTrade, inTransit: undefined }).leg, "moored");
// Rumo: no início da ida aponta para leste-sul (dx > 0, dz > 0); na volta,
// no mesmo ponto da curva, o rumo é o oposto (diferença de 180°).
const outboundHeading = boatHeadingOnRoute(0);
assert.ok(outboundHeading > 0 && outboundHeading < Math.PI / 2, "ida aponta para leste-sul");
const returnHeading = boatPositionFor(408.5, returnedTrade).angle;
const samePointOutbound = boatHeadingOnRoute(0.5);
let headingDiff = Math.abs(returnHeading - samePointOutbound) % (Math.PI * 2);
if (headingDiff > Math.PI) headingDiff = Math.PI * 2 - headingDiff;
assert.ok(Math.abs(headingDiff - Math.PI) < 1e-9, "volta aponta para o sentido oposto");
// Migração v36→v37: comércio guardado é preservado, chegada guardada é
// preservada e chegada inválida é descartada sem rejeitar o comércio.
const withArrival = JSON.parse(JSON.stringify(migratedV33)) as Record<string, unknown>;
(withArrival.trade as Record<string, unknown>).lastArrivalDay = 408;
const migratedV36 = migrateWorld(withArrival);
assert.ok(migratedV36);
assert.equal(migratedV36.version, 44);
assert.equal(migratedV36.trade?.lastArrivalDay, 408, "chegada guardada é preservada");
const dirtyArrival = JSON.parse(JSON.stringify(migratedV33)) as Record<string, unknown>;
(dirtyArrival.trade as Record<string, unknown>).lastArrivalDay = "ontem";
assert.equal(migrateWorld(dirtyArrival)?.trade?.shipmentsCompleted, 2,
  "chegada inválida não rejeita o comércio guardado");
assert.equal(migrateWorld(dirtyArrival)?.trade?.lastArrivalDay, undefined, "chegada inválida é descartada");
assert.equal(migrateWorld(migratedV33)?.trade?.lastArrivalDay, undefined,
  "save v33 sem chegada segue sem chegada registrada");

// Especialização dinâmica do povoado (v0.50.0, Fase 7, RF-27): a vocação
// acompanha o que o povoado compra; revisão anual com margem de 10%.
// Regras puras: demanda por item espelha o catálogo de exportação.
assert.deepEqual(accumulateTradeDemand({}, [
  { item: "gadgets", units: 10 }, { item: "vehicles", units: 5 },
]), { turistica: 19, residencial: 17.5, agricola: 11 }, "aparelhos e veículos puxam a turística");
assert.deepEqual(accumulateTradeDemand({}, [
  { item: "metal", units: 10 }, { item: "components", units: 10 },
]), { industrial: 21, agricola: 21.5, turistica: 9, residencial: 10 }, "metal e componentes puxam a industrial e a agrícola");
assert.deepEqual(accumulateTradeDemand({}, [{ item: "ore", units: 10 }]), {}, "minério não é exportado: sem demanda");
assert.deepEqual(accumulateTradeDemand({ turistica: 10 }, [{ item: "gadgets", units: 10 }]),
  { turistica: 23, agricola: 11, residencial: 12 }, "demanda acumula sobre o ciclo sem mutar o anterior");
assert.equal(totalTradeDemandFor(undefined), 0);
assert.equal(totalTradeDemandFor({ turistica: 10, industrial: 5 }), 15);
assert.equal(totalTradeDemandFor({ turistica: "muita" as unknown as number, industrial: -3 }), 0, "lixo não conta demanda");
// Revisão anual: a cada 365 dias contados do dia da especialização atual.
assert.equal(specializationReviewDueToday(400, 400), false, "no dia da especialização não revisa");
assert.equal(specializationReviewDueToday(400, 764), false);
assert.equal(specializationReviewDueToday(400, 765), true, "365 dias depois revisa");
assert.equal(specializationReviewDueToday(400, 1130), true, "segunda revisão anual");
assert.equal(specializationReviewDueToday(400, 766), false);
// Melhor especialização e margem de 10%.
assert.equal(bestSpecializationFor({ turistica: 30, industrial: 20 }, "industrial"), "turistica");
assert.equal(bestSpecializationFor({ turistica: 20, industrial: 20 }, "industrial"), "industrial", "empate mantém a atual");
assert.equal(bestSpecializationFor({}, "agricola"), "agricola", "sem demanda mantém a atual");
assert.deepEqual(topTradeDemandFor({ turistica: 30, industrial: 20 }), { specialization: "turistica", points: 30 });
assert.deepEqual(topTradeDemandFor({}), { specialization: "industrial", points: 0 });
assert.equal(shouldChangeSpecialization({ turistica: 30, industrial: 20 }, "industrial"), true, "30 ≥ 20×1,1");
assert.equal(shouldChangeSpecialization({ turistica: 21, industrial: 20 }, "industrial"), false, "21 < 22: margem de 10% não bate");
assert.equal(shouldChangeSpecialization({ turistica: 30 }, "industrial"), true, "atual sem demanda muda com o mínimo");
assert.equal(shouldChangeSpecialization({ turistica: 10, industrial: 8 }, "industrial"), false, "18 < 24: sem demanda mínima não muda");
assert.equal(shouldChangeSpecialization({ industrial: 30 }, "industrial"), false, "líder é a atual");
assert.equal(shouldChangeSpecialization({ turistica: 26.1, industrial: 25 }, "industrial"), false,
  "comércio misto de metal e componentes dá só 4% à agrícola: a vocação fica");
assert.equal(SPECIALIZATION_REVIEW_INTERVAL_DAYS, 365);
assert.equal(SPECIALIZATION_MIN_DEMAND, 24);
assert.equal(SPECIALIZATION_CHANGE_MARGIN, 1.1);
// Migração v37→v38: segunda cidade ganha demanda do ciclo, dia da
// especialização vigente e contador de mudanças; demanda guardada é
// preservada e lixo é descartado sem rejeitar a cidade.
const legacyV37 = JSON.parse(JSON.stringify(migratedV33)) as Record<string, unknown>;
legacyV37.version = 37;
legacyV37.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const migratedV38 = migrateWorld(legacyV37);
assert.ok(migratedV38, "save v37 migra para v38");
assert.equal(migratedV38.version, 44);
assert.deepEqual(migratedV38.secondCity?.tradeDemand, {}, "save antigo começa sem demanda");
assert.equal(migratedV38.secondCity?.specializationSinceDay, 400, "especialização vale desde a fundação");
assert.equal(migratedV38.secondCity?.specializationChanges, 0, "nenhuma mudança no save antigo");
const withDemand = JSON.parse(JSON.stringify(migratedV38)) as Record<string, unknown>;
(withDemand.secondCity as Record<string, unknown>).tradeDemand = { turistica: 30, industrial: "muita", agricola: -5 };
(withDemand.secondCity as Record<string, unknown>).specializationSinceDay = 500;
(withDemand.secondCity as Record<string, unknown>).specializationChanges = 2;
const migratedWithDemand = migrateWorld(withDemand);
assert.deepEqual(migratedWithDemand?.secondCity?.tradeDemand, { turistica: 30 }, "só ponto válido é preservado");
assert.equal(migratedWithDemand?.secondCity?.specializationSinceDay, 500);
assert.equal(migratedWithDemand?.secondCity?.specializationChanges, 2);
// Integração da mudança de vocação (v0.50.0, obra de transição v0.54.0):
// um ano de comércio só de metal vira a vocação — o teste vive em
// server/src/simulation/specializationTransition.test.ts (o arquivo
// principal passou do limite de análise de fluxo do TypeScript).
// Revisão anual sem comércio no ciclo: a vocação fica e não há evento.
const quietWorld = createWorld();
quietWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 0, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: {}, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
quietWorld.day = 765;
const quietLog: string[] = [];
advanceSecondCitySpecialization(quietWorld, (message) => quietLog.push(message));
assert.equal(quietWorld.secondCity!.specialization, "industrial");
assert.equal(quietWorld.secondCity!.specializationChanges, 0);
assert.deepEqual(quietWorld.secondCity!.tradeDemand, {});
assert.equal(quietLog.length, 0, "sem mudança não há evento");
// Sem segunda cidade fundada, a revisão não faz nada.
const noCitySpecWorld = createWorld();
advanceSecondCitySpecialization(noCitySpecWorld, () => {});
assert.equal(noCitySpecWorld.secondCity, undefined);

// Decisão do conselho (v0.52.0): eleitores, voto com viés pessoal e
// desempate do prefeito.
// Custo de transição escalando com o povoado (v0.55.0): base R$ 200 +
// R$ 10/morador + R$ 20/casa, arredondado à dezena — o povoado máximo
// (48 moradores, 12 casas) paga R$ 920 e o recém-fundado (3 moradores,
// 1 casa) paga R$ 250.
assert.equal(SPECIALIZATION_TRANSITION_BASE_COST, 200);
assert.equal(specializationTransitionCostFor(0, 0), 200, "sem moradores nem casas, só a base");
assert.equal(specializationTransitionCostFor(3, 1), 250, "povoado recém-fundado");
assert.equal(specializationTransitionCostFor(20, 5), 500, "povoado médio");
assert.equal(specializationTransitionCostFor(48, 12), 920, "povoado no teto");
assert.equal(specializationTransitionCostFor(NaN, -3), 200, "entradas inválidas caem na base");
assert.ok(specializationTransitionCostFor(48, 12) > specializationTransitionCostFor(20, 5)
  && specializationTransitionCostFor(20, 5) > specializationTransitionCostFor(3, 1),
  "o custo cresce com o tamanho do povoado");
assert.equal(canAffordSpecializationTransition(249, 3, 1), false);
assert.equal(canAffordSpecializationTransition(250, 3, 1), true);
assert.equal(canAffordSpecializationTransition(500, 3, 1), true);
assert.equal(canAffordSpecializationTransition(500, 20, 5), true, "500 cobre o povoado médio");
assert.equal(canAffordSpecializationTransition(919, 48, 12), false, "919 não cobre o povoado no teto");
assert.deepEqual(settlementVotersFor(["Alice", "Bob", "Carol"], "Alice", 3), ["Alice"],
  "povoado pequeno, sem conselho: só o prefeito decide");
assert.deepEqual(settlementVotersFor(["Alice", "Bob", "Carol"], "Bob", 25), ["Bob", "Alice"],
  "prefeito primeiro, conselho de 2 com 25 moradores");
assert.deepEqual(settlementVotersFor(["Alice", "Bob", "Carol", "Davi", "Eva", "Fabio"], "Alice", 50),
  ["Alice", "Bob", "Carol", "Davi", "Eva"], "conselho tem no máximo 5 eleitores");
// Voto determinístico e dominado pela demanda quando a folga é grande.
assert.equal(voterVoteFor("Alice", 765, { industrial: 100, agricola: 10 }), "industrial");
assert.equal(voterVoteFor("Alice", 765, { industrial: 100, agricola: 10 }),
  voterVoteFor("Alice", 765, { industrial: 100, agricola: 10 }), "mesmo voto no mesmo dia");
assert.equal(voterVoteFor("Alice", 765, {}), voterVoteFor("Alice", 765, {}),
  "sem demanda o voto também é determinístico");
// Apuração soma os votos dos eleitores.
assert.deepEqual(councilVotesFor(["Alice", "Bob"], 765, { industrial: 100 }), { industrial: 2 },
  "demanda dominante leva todos os votos");
assert.deepEqual(councilVotesFor([], 765, { industrial: 100 }), {}, "sem eleitores não há votos");
assert.equal(specializationVoteSummaryFor({ industrial: 2, agricola: 1 }), "2 industrial, 1 agrícola");
assert.equal(specializationVoteSummaryFor({}), "sem votos");
// Empate no conselho: o voto do prefeito decide.
let tieDay = 1;
while (true) {
  const votes = councilVotesFor(["Alice", "Bob"], tieDay, { industrial: 10, agricola: 10 });
  if ((votes.industrial ?? 0) === 1 && (votes.agricola ?? 0) === 1) break;
  tieDay += 1;
  assert.ok(tieDay < 500, "empate 1 a 1 aparece em poucos dias");
}
const tieDecision = specializationDecisionFor(["Alice", "Bob"], "Alice", tieDay, { industrial: 10, agricola: 10 });
assert.equal(tieDecision.mayorTiebreak, true, "empate 1 a 1 é desempatado pelo prefeito");
assert.equal(tieDecision.winner, voterVoteFor("Alice", tieDay, { industrial: 10, agricola: 10 }),
  "o vencedor do empate é o voto do prefeito");
// Sem empate, não há desempate do prefeito.
const clearDecision = specializationDecisionFor(["Alice", "Bob"], "Alice", 765, { industrial: 100 });
assert.equal(clearDecision.winner, "industrial");
assert.equal(clearDecision.mayorTiebreak, false);
// Migração v38→v39: a segunda cidade ganha o último voto do conselho
// (ausente no save antigo) e o total gasto em transições (zerado); voto
// guardado é preservado e voto inválido é descartado sem rejeitar a cidade.
const legacyV38 = JSON.parse(JSON.stringify(migratedV38)) as Record<string, unknown>;
legacyV38.version = 38;
legacyV38.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "turistica",
  foundedDay: 400, population: 3, founders: ["Alice", "Bruno"], houses: 1, migrantsIn: 1, migrantsOut: 4,
};
const migratedV39 = migrateWorld(legacyV38);
assert.ok(migratedV39, "save v38 migra para v39");
assert.equal(migratedV39.version, 44);
assert.equal(migratedV39.secondCity?.lastSpecializationVote, undefined, "save antigo começa sem voto do conselho");
assert.equal(migratedV39.secondCity?.specializationTransitionCostTotal, 0, "save antigo começa sem gasto de transição");
const withVote = JSON.parse(JSON.stringify(migratedV39)) as Record<string, unknown>;
(withVote.secondCity as Record<string, unknown>).lastSpecializationVote = {
  day: 765, winner: "agricola", votes: { agricola: 2, industrial: 1 }, mayorTiebreak: true, costPaid: 200,
};
(withVote.secondCity as Record<string, unknown>).specializationTransitionCostTotal = 200;
const migratedWithVote = migrateWorld(withVote);
assert.deepEqual(migratedWithVote?.secondCity?.lastSpecializationVote,
  { day: 765, winner: "agricola", votes: { agricola: 2, industrial: 1 }, mayorTiebreak: true, costPaid: 200 },
  "voto do conselho guardado é preservado");
assert.equal(migratedWithVote?.secondCity?.specializationTransitionCostTotal, 200);
const withBadVote = JSON.parse(JSON.stringify(migratedV39)) as Record<string, unknown>;
(withBadVote.secondCity as Record<string, unknown>).lastSpecializationVote = {
  day: 0, winner: "espacial", votes: { agricola: "dois" }, mayorTiebreak: "sim", costPaid: -5,
};
const migratedWithBadVote = migrateWorld(withBadVote);
assert.equal(migratedWithBadVote?.secondCity?.lastSpecializationVote, undefined,
  "voto inválido é descartado sem rejeitar a cidade");
// Integração: o conselho aprova a mudança mas a tesouraria não cobre os
// R$ 250 (povoado de 3 moradores e 1 casa) — a vocação fica, o voto fica
// registrado sem custo e há evento.
const poorWorld = createWorld();
poorWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 100, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: { agricola: 40, industrial: 30 }, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
poorWorld.day = 765;
const poorLog: string[] = [];
advanceSecondCitySpecialization(poorWorld, (message) => poorLog.push(message));
assert.equal(poorWorld.secondCity!.specialization, "industrial", "sem caixa a vocação não muda");
assert.equal(poorWorld.secondCity!.specializationChanges, 0);
assert.equal(poorWorld.secondCity!.treasury, 100);
assert.equal(poorWorld.secondCity!.specializationTransitionCostTotal, 0);
assert.equal(poorWorld.secondCity!.lastSpecializationVote?.winner, "agricola", "o conselho aprovou a agrícola");
assert.equal(poorWorld.secondCity!.lastSpecializationVote?.costPaid, 0);
assert.equal(poorWorld.secondCity!.lastSpecializationVote?.day, 765);
assert.ok(poorLog.some((message) => message.includes("tesouraria")), "o evento explica que faltou dinheiro");
// Integração: o conselho mantém a vocação atual — nada muda, o voto fica
// registrado e a tesouraria não é tocada.
const keepWorld = createWorld();
keepWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 500, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: { industrial: 40, agricola: 10 }, specializationSinceDay: 400, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
keepWorld.day = 765;
const keepLog: string[] = [];
advanceSecondCitySpecialization(keepWorld, (message) => keepLog.push(message));
assert.equal(keepWorld.secondCity!.specialization, "industrial");
assert.equal(keepWorld.secondCity!.specializationChanges, 0);
assert.equal(keepWorld.secondCity!.treasury, 500, "manter a vocação não custa nada");
assert.equal(keepWorld.secondCity!.lastSpecializationVote?.winner, "industrial");
assert.equal(keepWorld.secondCity!.lastSpecializationVote?.costPaid, 0);
assert.ok(keepLog.some((message) => message.includes("manteve")));
// Integração: o conselho prefere outra vocação mas a demanda do ano não
// supera a atual com folga — a vocação fica e o voto fica registrado.
const marginDemand = { agricola: 32, industrial: 30 };
let marginDay = 765;
while (voterVoteFor("Alice", marginDay, marginDemand) !== "agricola") marginDay += 1;
const marginWorld = createWorld();
marginWorld.secondCity = {
  id: "segunda-cidade", name: "Porto das Gaivotas", specialization: "industrial",
  foundedDay: 400, population: 3, founders: ["Alice", "Bob"], houses: 1,
  migrantsIn: 0, migrantsOut: 2, births: 0, mayorName: "Alice", mayorSinceDay: 400,
  treasury: 500, taxCollectedTotal: 0, electionsHeld: 0, productionStock: {}, salesRevenueTotal: 0, tradeDemand: marginDemand, specializationSinceDay: marginDay - 365, specializationChanges: 0, specializationTransitionCostTotal: 0,
};
marginWorld.day = marginDay;
const marginLog: string[] = [];
advanceSecondCitySpecialization(marginWorld, (message) => marginLog.push(message));
assert.equal(marginWorld.secondCity!.specialization, "industrial", "32 < 30×1,1: a margem não bate");
assert.equal(marginWorld.secondCity!.specializationChanges, 0);
assert.equal(marginWorld.secondCity!.treasury, 500);
assert.equal(marginWorld.secondCity!.lastSpecializationVote?.winner, "agricola");
assert.ok(marginLog.some((message) => message.includes("não superou")));

console.log("simulation test passed");
