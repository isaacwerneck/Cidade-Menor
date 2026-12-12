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
import { houseCapacityFor, isHouseBuilt, PROJECT_SPECS, PROJECT_STAGES, RENOVATION_THRESHOLD } from "./housing";
import { SECOND_CITY_HOUSE_CAPACITY, SECOND_CITY_MAX_HOUSES } from "./secondCity";
import { BASE_PRICES, HAUL_LOAD, PRICE_BAND, totalCityMoney } from "./economy";
import { isInsideLotBuilding } from "./layout";
import { MIN_PAIR_DISTANCE_M } from "./navigation";
import type { ItemId, WorldState } from "./types";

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
  /** Economia visível (Fase C): escassez ativa, o que mais vendeu na semana. */
  shortagesActive: number;
  topSellerWeek: string;
  /** Dinheiro total da cidade e o que entrou/saiu dela (Fase C). */
  totalMoney: number;
  externalIn: number;
  externalOut: number;
  /** Transportadores a pé com carga neste instante. */
  carriersNow: number;
  /** Crescimento por demanda (Fase D): obras ativas, demandas aguardando,
   *  matérias da faculdade abertas e formandos. */
  projectsActive: number;
  demandsWaiting: number;
  collegeOpenSubjects: number;
  collegeGraduates: number;
  /** Invariantes novos (Fase F, plano §9): famílias sem casa construída,
   *  necessidades de moradia há +90 dias sem demanda registrada, menor
   *  distância entre pessoas fora de casa e pessoas dentro de footprint
   *  de prédio (só em mundos com ticks — ver `positionViolationsFor`). */
  familiesWithoutHouse: number;
  staleHousingNeeds: number;
  minPairDistanceM: number;
  residentsInsideBuildings: number;
  /** Fundo municipal (Fase F): saldo do fundo e subsídios pagos. */
  municipalFund: number;
  publicSubsidyTotal: number;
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
  const economy = world.economy;
  const growth = world.growth;
  const sales = Object.entries(economy?.weeklySales ?? {}) as [ItemId, number][];
  sales.sort((a, b) => b[1] - a[1]);
  const builtHouseIds = new Set(builtHouses.map((house) => house.id));
  const familiesWithoutHouse = aliveResidents.filter(
    (resident) => !builtHouseIds.has(resident.homeId),
  ).length;
  // Necessidades de moradia há +90 dias sem demanda registrada (Fase D,
  // §7 — a rede de segurança do invariante, agora no resumo da varredura).
  const staleHousingNeeds = growth
    ? Object.entries(growth.housingNeedSince).filter(([key, sinceDay]) =>
      days - sinceDay > 90
      && !growth.demands.some((demand) => demand.key === key && demand.status !== "atendida"),
    ).length
    : 0;
  const positions = positionSummaryFor(world);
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
    shortagesActive: economy?.shortages.length ?? 0,
    topSellerWeek: sales.length > 0 && sales[0][1] > 0 ? `${sales[0][0]} (${sales[0][1]})` : "nenhum",
    totalMoney: totalCityMoney(world),
    externalIn: economy?.externalIn ?? 0,
    externalOut: economy?.externalOut ?? 0,
    carriersNow: world.residents.filter((resident) => resident.alive && resident.carrying).length,
    projectsActive: world.growth?.projects.filter((project) => project.stageIndex < PROJECT_STAGES.length).length ?? 0,
    demandsWaiting: world.growth?.demands.filter((demand) => demand.status !== "atendida").length ?? 0,
    collegeOpenSubjects: Object.keys(world.growth?.college.teachers ?? {}).length,
    collegeGraduates: Object.keys(world.growth?.college.graduates ?? {}).length,
    familiesWithoutHouse,
    staleHousingNeeds,
    minPairDistanceM: positions.minPairDistanceM,
    residentsInsideBuildings: positions.residentsInsideBuildings,
    municipalFund: economy?.municipalFund ?? 0,
    publicSubsidyTotal: economy?.publicSubsidyTotal ?? 0,
  };
}

/**
 * Resumo das posições (Fase F, plano §9): menor distância entre duas
 * pessoas fora de casa e quantas estão dentro de footprint de prédio.
 * Só faz sentido em mundo com ticks: o driver diário não move ninguém
 * (as posições são a colocação inicial — dois membros da família no mesmo
 * ponto da porta, casal que se mudou no mesmo ponto), então sem tick o
 * resumo devolve "sem dados" (Infinity / 0) em vez de falso positivo.
 */
export function positionSummaryFor(world: WorldState): { minPairDistanceM: number; residentsInsideBuildings: number } {
  if (world.tick <= 0) return { minPairDistanceM: Infinity, residentsInsideBuildings: 0 };
  const outdoor = world.residents.filter(
    (resident) => resident.alive && (resident.location === "city" || resident.location === "plaza"),
  );
  let minPairDistanceM = Infinity;
  for (let i = 0; i < outdoor.length; i += 1) {
    for (let j = i + 1; j < outdoor.length; j += 1) {
      const distance = Math.hypot(
        outdoor[i].position.x - outdoor[j].position.x,
        outdoor[i].position.z - outdoor[j].position.z,
      );
      if (distance < minPairDistanceM) minPairDistanceM = distance;
    }
  }
  const residentsInsideBuildings = outdoor.filter(
    (resident) => isInsideLotBuilding(resident.position.x, resident.position.z),
  ).length;
  return { minPairDistanceM, residentsInsideBuildings };
}

/** Violações de posição (Fase F): zero sobreposição fora de casa. */
export function positionViolationsFor(world: WorldState): string[] {
  const violations: string[] = [];
  if (world.tick <= 0) return violations;
  const { minPairDistanceM, residentsInsideBuildings } = positionSummaryFor(world);
  if (minPairDistanceM < MIN_PAIR_DISTANCE_M) {
    violations.push(`duas pessoas a ${minPairDistanceM.toFixed(2)} m uma da outra (mínimo ${MIN_PAIR_DISTANCE_M} m)`);
  }
  if (residentsInsideBuildings > 0) {
    violations.push(`${residentsInsideBuildings} pessoa(s) fora de casa dentro de footprint de prédio`);
  }
  return violations;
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
  // Invariantes do modelo final (Fase F, plano §9): uma casa por família —
  // todo morador vivo mora numa casa construída (não em obra, não sem
  // registro) — e nenhuma necessidade de moradia fica +90 dias sem demanda
  // registrada (o critério da Fase D, agora cobrado na varredura).
  // Nota honesta: "uma casa por família" aqui é "toda família tem teto",
  // não "ninguém divide casa": o modelo permite que o casal jovem se mude
  // para uma casa com vaga (advanceLife/pickMoveOutHouse) — a demanda por
  // casa nova só nasce quando não há vaga nenhuma. Dividir a casa com
  // vaga não é violação; ficar sem casa construída, sim.
  const builtHouseIds = new Set(
    world.houses.filter((house) => isHouseBuilt(house)).map((house) => house.id),
  );
  for (const resident of world.residents) {
    if (resident.alive && !builtHouseIds.has(resident.homeId)) {
      violations.push(`${resident.name} mora em ${resident.homeId || "(sem casa)"} — casa não construída ou sem registro`);
    }
  }
  if (world.growth) {
    for (const [key, sinceDay] of Object.entries(world.growth.housingNeedSince)) {
      if (world.day - sinceDay > 90
        && !world.growth.demands.some((demand) => demand.key === key && demand.status !== "atendida")) {
        violations.push(`necessidade de moradia ${key} há ${world.day - sinceDay} dias sem demanda registrada`);
      }
    }
  }
  // Zero sobreposição (Fase B/Fase F): só vale em mundo com ticks — ver
  // `positionSummaryFor` (o driver diário não move ninguém).
  violations.push(...positionViolationsFor(world));
  // Fundo municipal (Fase F): nunca negativo; subsídio nunca negativo.
  if (world.economy) {
    if (!Number.isFinite(world.economy.municipalFund) || world.economy.municipalFund < 0) {
      violations.push(`fundo municipal negativo: R$ ${world.economy.municipalFund}`);
    }
    if (!Number.isFinite(world.economy.publicSubsidyTotal) || world.economy.publicSubsidyTotal < 0) {
      violations.push(`subsídio público negativo: R$ ${world.economy.publicSubsidyTotal}`);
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
  // Invariantes da economia visível (Fase C, plano §6): preço sempre dentro
  // de ±30% do base; escassez sempre com causa; carga dentro do limite;
  // dinheiro total nunca acima da base + o que entrou de fora (o resto é
  // transferência interna — sem "dinheiro do nada").
  const economy = world.economy;
  if (economy) {
    for (const [item, price] of Object.entries(economy.prices)) {
      const base = BASE_PRICES[item as ItemId];
      // Os limites são arredondados como o preço: base R$ 9 dá teto R$ 12
      // (9 × 1,3 = 11,7 → 12), não 11,7 — sem isso o teto exato vira falso positivo.
      if (!Number.isFinite(price)
        || price < Math.round(base * (1 - PRICE_BAND))
        || price > Math.round(base * (1 + PRICE_BAND))) {
        violations.push(`preço de ${item} fora do teto de ±30%: R$ ${price} (base R$ ${base})`);
      }
    }
    for (const shortage of economy.shortages) {
      if (!shortage.cause || shortage.cause.length < 5) {
        violations.push(`escassez de ${shortage.item} sem causa registrada`);
      }
    }
    for (const pending of economy.importsInTransit) {
      if (pending.arriveDay < world.day) {
        violations.push(`importação de ${pending.item} vencida sem chegar (dia ${pending.arriveDay})`);
      }
    }
    if (economy.moneyBaselineTotal !== undefined) {
      const total = totalCityMoney(world);
      if (total > economy.moneyBaselineTotal + economy.externalIn + 0.01) {
        violations.push(`dinheiro total R$ ${Math.round(total)} acima da base R$ ${Math.round(economy.moneyBaselineTotal)} + entradas R$ ${Math.round(economy.externalIn)}`);
      }
    }
  }
  for (const resident of world.residents) {
    if (resident.alive && resident.carrying) {
      if (resident.carrying.amount <= 0 || resident.carrying.amount > HAUL_LOAD) {
        violations.push(`${resident.name} carregando ${resident.carrying.amount} ${resident.carrying.item}`);
      }
      if (!resident.haulTargetId) violations.push(`${resident.name} carregando sem destino`);
    }
  }
  // Invariantes do crescimento por demanda (Fase D, plano §7): a obra nunca
  // consome mais material do que a especificação; demanda "em obra" tem
  // que ter um projeto ativo correspondente; obra entregue não fica ativa.
  const growth = world.growth;
  if (growth) {
    for (const project of growth.projects) {
      const spec = PROJECT_SPECS[project.kind];
      if (!spec) {
        violations.push(`obra ${project.id} com tipo desconhecido: ${project.kind}`);
        continue;
      }
      if (project.stageIndex < 0 || project.stageIndex > PROJECT_STAGES.length) {
        violations.push(`obra ${project.id} com etapa ${project.stageIndex} fora de 0–${PROJECT_STAGES.length}`);
      }
      if (project.materialPaid.madeira > spec.material.madeira
        || project.materialPaid.pedra > spec.material.pedra) {
        violations.push(`obra ${project.id} consumiu mais material que a especificação (${project.materialPaid.madeira} madeira / ${project.materialPaid.pedra} pedra)`);
      }
      if (project.materialPaid.madeira < 0 || project.materialPaid.pedra < 0) {
        violations.push(`obra ${project.id} com material pago negativo`);
      }
    }
    for (const demand of growth.demands) {
      if (demand.status === "em-obra") {
        const project = demand.projectId
          ? growth.projects.find((item) => item.id === demand.projectId)
          : undefined;
        if (!project || project.stageIndex >= PROJECT_STAGES.length) {
          violations.push(`demanda ${demand.label} marcada "em obra" sem projeto ativo`);
        }
      }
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
    `crescimento: ${summary.projectsActive} obra(s) ativa(s) · ${summary.demandsWaiting} demanda(s) aguardando · faculdade ${summary.collegeOpenSubjects} matéria(s) aberta(s) · ${summary.collegeGraduates} formando(s) · ` +
    `famílias sem casa construída ${summary.familiesWithoutHouse} · necessidades +90d sem demanda ${summary.staleHousingNeeds} · menor distância ${Number.isFinite(summary.minPairDistanceM) ? `${summary.minPairDistanceM.toFixed(2)} m` : "sem ticks"} · dentro de prédio ${summary.residentsInsideBuildings} · fundo municipal R$ ${Math.round(summary.municipalFund)} (subsídios R$ ${Math.round(summary.publicSubsidyTotal)}) · ` +
    `atrasos aluguel R$ ${Math.round(summary.totalRentArrears)} / condomínio R$ ${Math.round(summary.totalCondoArrears)} / financiamento R$ ${Math.round(summary.totalFinancingArrears)} · ` +
    `comércio ${summary.tradeShipments} viagens (${summary.tradeUnitsExported} exp. / ${summary.tradeUnitsImported} imp., receita R$ ${Math.round(summary.tradeRevenue)}) · ` +
    `economia: ${summary.shortagesActive} escassez ativa · mais vendido na semana ${summary.topSellerWeek} · dinheiro total R$ ${Math.round(summary.totalMoney)} (entrou R$ ${Math.round(summary.externalIn)} / saiu R$ ${Math.round(summary.externalOut)}) · ${summary.carriersNow} carregando · ${city}`;
}
