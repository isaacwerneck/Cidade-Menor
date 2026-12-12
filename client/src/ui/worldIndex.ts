import type { Factory, HouseRecord, Resident, WorldState } from "../../../shared/types";

/**
 * Índices id → entidade do cliente (Fase G do PLANO-HUD, §7.2.2, v1.5.0).
 *
 * Reconstruídos UMA vez por sincronização (250 ms). `animate()` e
 * `renderDetails` consultam os mapas em vez de fazer `find`/`filter`
 * por item por frame — com 500 pessoas era O(n²) por frame só para
 * achar quem é quem.
 */
export interface WorldIndex {
  residentById: Map<string, Resident>;
  houseById: Map<string, HouseRecord>;
  factoryById: Map<string, Factory>;
  /** Moradores vivos, na ordem do mundo. */
  aliveResidents: Resident[];
  /** Funcionários vivos por fábrica (jobFactoryId), para vagas/empregados. */
  staffByFactoryId: Map<string, Resident[]>;
  /** Moradores vivos por casa (homeId), para o livro das famílias. */
  residentsByHomeId: Map<string, Resident[]>;
  /** Ids de quem está em obra de reforma agora (pedreiro em obra). */
  renovatingBuilderIds: Set<string>;
}

export function buildWorldIndex(world: WorldState): WorldIndex {
  const residentById = new Map<string, Resident>();
  const aliveResidents: Resident[] = [];
  const staffByFactoryId = new Map<string, Resident[]>();
  const residentsByHomeId = new Map<string, Resident[]>();
  for (const resident of world.residents) {
    residentById.set(resident.id, resident);
    if (!resident.alive) continue;
    aliveResidents.push(resident);
    if (resident.jobFactoryId) {
      const staff = staffByFactoryId.get(resident.jobFactoryId) ?? [];
      staff.push(resident);
      staffByFactoryId.set(resident.jobFactoryId, staff);
    }
    const household = residentsByHomeId.get(resident.homeId) ?? [];
    household.push(resident);
    residentsByHomeId.set(resident.homeId, household);
  }
  const houseById = new Map<string, HouseRecord>();
  const renovatingBuilderIds = new Set<string>();
  for (const house of world.houses ?? []) {
    houseById.set(house.id, house);
    if (
      house.renovationBuilderId
      && (house.renovationStartedDay ?? 0) > 0
      && (house.renovationProgress ?? 100) < 100
    ) {
      renovatingBuilderIds.add(house.renovationBuilderId);
    }
  }
  const factoryById = new Map<string, Factory>();
  for (const factory of world.factories) factoryById.set(factory.id, factory);
  return {
    residentById, houseById, factoryById, aliveResidents,
    staffByFactoryId, residentsByHomeId, renovatingBuilderIds,
  };
}
