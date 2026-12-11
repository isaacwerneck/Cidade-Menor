// Balanceamento com várias seeds (v0.62.0, Fase 7 / blindagem, RF-34):
// resumo e invariantes de uma simulação longa. O resumo é puro e
// determinístico — a varredura em `server/src/simulation/balanceSweep.test.ts`
// roda o mesmo mundo em várias seeds e cobra que nenhum invariante quebre:
// dinheiro nunca negativo (morador, fábrica, tesouraria do povoado),
// saúde/felicidade em 0–100, condição da casa em [10, 100], ocupação dentro
// da capacidade, povoado dentro do teto (12 casas / 48 moradores) e
// totais de comércio nunca negativos. O resumo também serve de base para
// um futuro painel de balanceamento no HUD — por enquanto alimenta o
// relatório noturno.
import { houseCapacityFor, isHouseBuilt, RENOVATION_THRESHOLD } from "./housing";
import { SECOND_CITY_HOUSE_CAPACITY, SECOND_CITY_MAX_HOUSES } from "./secondCity";
import type { WorldState } from "./types";

export interface BalanceSummary {
  seed: number;
  days: number;
  alive: number;
  /** Mortos de verdade (sem `migratedTo`); migrantes contam em `migrated`. */
  dead: number;
  /** Moradores que saíram da simulação principal para a segunda cidade. */
  migrated: number;
  births: number;
  /** Dinheiro total dos moradores vivos (R$). */
  totalResidentMoney: number;
  minResidentMoney: number;
  /** Dinheiro total das fábricas (R$). */
  totalFactoryMoney: number;
  minFactoryMoney: number;
  /** Menor estoque de qualquer item em qualquer fábrica (unidades). */
  minFactoryInventory: number;
  employed: number;
  unemployed: number;
  housesBuilt: number;
  housesUnderConstruction: number;
  housesNeedingRenovation: number;
  minHouseCondition: number;
  totalRentArrears: number;
  totalCondoArrears: number;
  totalFinancingArrears: number;
  financedHouses: number;
  ownedHouses: number;
  secondCityFounded: boolean;
  secondCityPopulation: number;
  secondCityHouses: number;
  secondCityTreasury: number;
  secondCityWorksBuilt: number;
  secondCityServicesActive: number;
  tradeShipments: number;
  tradeUnitsExported: number;
  tradeUnitsImported: number;
  tradeRevenue: number;
}

export function balanceSummaryFor(world: WorldState, days: number): BalanceSummary {
  const aliveResidents = world.residents.filter((resident) => resident.alive);
  const migratedResidents = world.residents.filter(
    (resident) => !resident.alive && resident.migratedTo !== undefined,
  );
  const births = world.residents.filter((resident) => resident.parentIds.length > 0).length;
  const residentMoney = aliveResidents.map((resident) => resident.money);
  const factoryMoney = world.factories.map((factory) => factory.money);
  const factoryInventory = world.factories.flatMap((factory) => Object.values(factory.inventory));
  const occupantsByHouse = new Map<string, number>();
  for (const resident of aliveResidents) {
    occupantsByHouse.set(resident.homeId, (occupantsByHouse.get(resident.homeId) ?? 0) + 1);
  }
  const builtHouses = world.houses.filter((house) => isHouseBuilt(house));
  const city = world.secondCity;
  return {
    seed: world.seed,
    days,
    alive: aliveResidents.length,
    dead: world.residents.length - aliveResidents.length - migratedResidents.length,
    migrated: migratedResidents.length,
    births,
    totalResidentMoney: residentMoney.reduce((sum, money) => sum + money, 0),
    minResidentMoney: residentMoney.length > 0 ? Math.min(...residentMoney) : 0,
    totalFactoryMoney: factoryMoney.reduce((sum, money) => sum + money, 0),
    minFactoryMoney: factoryMoney.length > 0 ? Math.min(...factoryMoney) : 0,
    minFactoryInventory: factoryInventory.length > 0 ? Math.min(...factoryInventory) : 0,
    employed: aliveResidents.filter(
      (resident) => resident.ageYears >= 18 && resident.ageYears < 65 && resident.jobFactoryId !== "",
    ).length,
    unemployed: aliveResidents.filter(
      (resident) => resident.ageYears >= 18 && resident.ageYears < 65 && resident.jobFactoryId === "",
    ).length,
    housesBuilt: builtHouses.length,
    housesUnderConstruction: world.houses.filter((house) => !isHouseBuilt(house)).length,
    housesNeedingRenovation: builtHouses.filter((house) => house.condition <= RENOVATION_THRESHOLD).length,
    minHouseCondition: builtHouses.length > 0 ? Math.min(...builtHouses.map((house) => house.condition)) : 100,
    totalRentArrears: world.houses.reduce((sum, house) => sum + (house.rentArrears ?? 0), 0),
    totalCondoArrears: world.houses.reduce((sum, house) => sum + (house.condoArrears ?? 0), 0),
    totalFinancingArrears: world.houses.reduce((sum, house) => sum + (house.financingArrears ?? 0), 0),
    financedHouses: world.houses.filter((house) => (house.installmentsLeft ?? 0) > 0).length,
    ownedHouses: world.houses.filter((house) => house.ownerId !== null).length,
    secondCityFounded: city !== undefined,
    secondCityPopulation: city?.population ?? 0,
    secondCityHouses: city?.houses ?? 0,
    secondCityTreasury: city?.treasury ?? 0,
    secondCityWorksBuilt: city?.worksBuiltTotal ?? 0,
    secondCityServicesActive: city?.services?.length ?? 0,
    tradeShipments: world.trade?.shipmentsCompleted ?? 0,
    tradeUnitsExported: world.trade?.unitsExported ?? 0,
    tradeUnitsImported: world.trade?.unitsImported ?? 0,
    tradeRevenue: world.trade?.exportRevenueTotal ?? 0,
  };
}

/** Invariantes que valem em qualquer corrida, em qualquer seed. */
export function balanceViolationsFor(world: WorldState, summary: BalanceSummary): string[] {
  const violations: string[] = [];
  for (const resident of world.residents) {
    if (!Number.isFinite(resident.money) || resident.money < 0) {
      violations.push(`${resident.name} com dinheiro ${resident.money}`);
    }
    if (resident.health < 0 || resident.health > 100) {
      violations.push(`${resident.name} com saúde ${resident.health}`);
    }
    if (resident.happiness < 0 || resident.happiness > 100) {
      violations.push(`${resident.name} com felicidade ${resident.happiness}`);
    }
    if (resident.ageYears < 0) violations.push(`${resident.name} com idade ${resident.ageYears}`);
    if (resident.alive && resident.homeId === "") violations.push(`${resident.name} vivo sem casa`);
  }
  for (const factory of world.factories) {
    if (!Number.isFinite(factory.money) || factory.money < 0) {
      violations.push(`fábrica ${factory.name} com dinheiro ${factory.money}`);
    }
    for (const [item, units] of Object.entries(factory.inventory)) {
      if (!Number.isFinite(units) || units < 0) {
        violations.push(`fábrica ${factory.name} com estoque ${item} = ${units}`);
      }
    }
  }
  for (const house of world.houses) {
    if (house.condition < 10 || house.condition > 100) {
      violations.push(`casa ${house.id} com condição ${house.condition}`);
    }
    const occupants = world.residents.filter(
      (resident) => resident.alive && resident.homeId === house.id,
    ).length;
    const capacity = isHouseBuilt(house) ? houseCapacityFor(house) : 0;
    if (occupants > capacity) {
      violations.push(`casa ${house.id} com ${occupants} moradores (capacidade ${capacity})`);
    }
    if (house.ownerId !== null) {
      const owner = world.residents.find((resident) => resident.id === house.ownerId);
      if (!owner || !owner.alive) violations.push(`casa ${house.id} com dono morto/ausente`);
    }
    for (const arrears of [house.rentArrears ?? 0, house.condoArrears ?? 0, house.financingArrears ?? 0]) {
      if (!Number.isFinite(arrears) || arrears < 0) {
        violations.push(`casa ${house.id} com atraso negativo ${arrears}`);
      }
    }
  }
  const city = world.secondCity;
  if (city) {
    if (!Number.isFinite(city.treasury) || city.treasury < 0) {
      violations.push(`tesouraria do povoado negativa: ${city.treasury}`);
    }
    if (city.population < 0 || city.population > SECOND_CITY_MAX_HOUSES * SECOND_CITY_HOUSE_CAPACITY) {
      violations.push(`população do povoado fora do teto: ${city.population}`);
    }
    if (city.houses < 0 || city.houses > SECOND_CITY_MAX_HOUSES) {
      violations.push(`casas do povoado fora do teto: ${city.houses}`);
    }
  }
  if (world.trade) {
    for (const [field, value] of Object.entries({
      exportRevenueTotal: world.trade.exportRevenueTotal,
      importCostTotal: world.trade.importCostTotal,
      tariffTotal: world.trade.tariffTotal,
      lostUnitsTotal: world.trade.lostUnitsTotal,
    })) {
      if (!Number.isFinite(value) || value < 0) violations.push(`comércio com ${field} = ${value}`);
    }
  }
  if (summary.alive <= 0) violations.push("cidade sem nenhum morador vivo");
  return violations;
}

/** Uma linha compacta por corrida, para o log da varredura e o relatório. */
export function formatBalanceSummary(summary: BalanceSummary): string {
  const city = summary.secondCityFounded
    ? `povoado ${summary.secondCityPopulation} mor. / ${summary.secondCityHouses} casas / tesouraria R$ ${Math.round(summary.secondCityTreasury)} / ${summary.secondCityWorksBuilt} obras`
    : "povoado ainda não fundado";
  return `seed ${summary.seed} · ${summary.days}d · vivos ${summary.alive} · nascimentos ${summary.births} · mortes ${summary.dead} · migrantes ${summary.migrated} · ` +
    `dinheiro moradores R$ ${Math.round(summary.totalResidentMoney)} · fábricas R$ ${Math.round(summary.totalFactoryMoney)} · ` +
    `empregados ${summary.employed} / desempregados ${summary.unemployed} · casas ${summary.housesBuilt} (+${summary.housesUnderConstruction} em obra, ${summary.housesNeedingRenovation} p/ reforma) · ` +
    `atrasos aluguel R$ ${Math.round(summary.totalRentArrears)} / condomínio R$ ${Math.round(summary.totalCondoArrears)} / financiamento R$ ${Math.round(summary.totalFinancingArrears)} · ` +
    `comércio ${summary.tradeShipments} viagens (${summary.tradeUnitsExported} exp. / ${summary.tradeUnitsImported} imp., receita R$ ${Math.round(summary.tradeRevenue)}) · ${city}`;
}
