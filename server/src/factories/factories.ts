import type { Factory, Inventory, ItemId, ProfessionId, WorldState } from "../../../shared/types";
import { itemNames } from "../../../shared/types";
import { wageMultiplierForProfession } from "../../../shared/life";

export interface Recipe {
  inputs: Partial<Record<ItemId, number>>;
  outputs: Partial<Record<ItemId, number>>;
  durationTicks: number;
}

export const recipes: Record<string, Recipe> = {
  mina: { inputs: {}, outputs: { ore: 2, coal: 1 }, durationTicks: 272 },
  energia: { inputs: { coal: 1 }, outputs: { energy: 3 }, durationTicks: 208 },
  fundicao: { inputs: { ore: 2, energy: 1 }, outputs: { metal: 3 }, durationTicks: 304 },
  componentes: { inputs: { metal: 1, energy: 1 }, outputs: { components: 3 }, durationTicks: 288 },
  montadora: { inputs: { components: 2, metal: 1 }, outputs: { vehicles: 1 }, durationTicks: 656 },
  "sua-fabrica": { inputs: { components: 1, energy: 1 }, outputs: { gadgets: 2 }, durationTicks: 272 },
};

const inventory = (partial: Partial<Inventory>): Inventory => ({
  ore: 0, coal: 0, energy: 0, metal: 0, components: 0, vehicles: 0, gadgets: 0, ...partial,
});

/** Exigência mínima de profissão por fábrica (v0.10.0): quem está abaixo é desqualificado do posto. */
export const factoryRequirements: Record<string, ProfessionId> = {
  mina: "ajudante",
  energia: "operador",
  fundicao: "operador",
  componentes: "tecnico",
  montadora: "tecnico",
  "sua-fabrica": "ajudante",
};

export const requiredProfessionFor = (factoryId: string): ProfessionId =>
  factoryRequirements[factoryId] ?? "ajudante";

const makeFactory = (
  id: string, name: string, money: number, stock: Partial<Inventory>, machineNames: string[],
): Factory => ({
  id,
  name,
  requiredProfession: requiredProfessionFor(id),
  reputation: 50,
  money,
  inventory: inventory(stock),
  machines: machineNames.map((machineName, index) => ({
    id: `${id}-machine-${index + 1}`,
    name: machineName,
    level: 1,
    progress: 0,
    status: "idle",
  })),
  workersPresent: 0,
  producedTotal: 0,
  revenueTotal: 0,
  expensesTotal: 0,
  status: "aguardando turno",
});

export function createFactories(): Factory[] {
  return [
    makeFactory("mina", "Mina", 1800, { ore: 8, coal: 6 }, ["Escavadeira", "Britador"]),
    makeFactory("fundicao", "Fundição", 2200, { ore: 6, energy: 5, metal: 3 }, ["Forno", "Laminador"]),
    makeFactory("energia", "Energia", 2000, { coal: 8, energy: 10 }, ["Turbina", "Gerador"]),
    makeFactory("componentes", "Componentes", 2400, { metal: 5, energy: 6, components: 4 }, ["Prensa", "Montagem fina"]),
    makeFactory("montadora", "Montadora", 3600, { components: 6, metal: 4, vehicles: 1 }, ["Linha A", "Linha B"]),
    makeFactory("sua-fabrica", "Oficina de móveis", 1500, { components: 5, energy: 6, gadgets: 2 }, ["Refinador", "Bancada"]),
  ];
}

const hasInputs = (factory: Factory, recipe: Recipe) =>
  Object.entries(recipe.inputs).every(([item, amount]) => factory.inventory[item as ItemId] >= (amount ?? 0));

function consumeInputs(factory: Factory, recipe: Recipe) {
  for (const [item, amount] of Object.entries(recipe.inputs)) {
    factory.inventory[item as ItemId] -= amount ?? 0;
  }
}

function addOutputs(factory: Factory, recipe: Recipe) {
  let produced = 0;
  for (const [item, amount] of Object.entries(recipe.outputs)) {
    factory.inventory[item as ItemId] += amount ?? 0;
    produced += amount ?? 0;
  }
  factory.producedTotal += produced;
  return produced;
}

export function tickFactories(world: WorldState, log: (message: string) => void) {
  for (const factory of world.factories) {
    const recipe = recipes[factory.id];
    const workers = world.residents.filter(
      (resident) => resident.alive && resident.jobFactoryId === factory.id && resident.state === "working",
    );
    factory.workersPresent = workers.length;
    // Profissão qualificada produz mais rápido (e custa mais no salário):
    // velocidade média dos multiplicadores de quem está na máquina, limitada a 0,9–1,6.
    // Desempenho (v0.19.0) entra junto: equipe avaliada acima de 70 acelera,
    // abaixo de 70 desacelera (fator 0,85–1,25), sem passar dos tetos.
    const professionBonus = workers.length
      ? Math.max(0.9, Math.min(1.6,
        workers.reduce((sum, resident) => sum + wageMultiplierForProfession(resident.profession), 0) / workers.length))
      : 1;
    const performanceFactor = workers.length
      ? Math.max(0.85, Math.min(1.25,
        (workers.reduce((sum, resident) => sum + resident.performance, 0) / workers.length) / 70))
      : 1;
    const speedBonus = Math.max(0.8, Math.min(1.8, professionBonus * performanceFactor));

    let workingMachines = 0;
    factory.machines.forEach((machine, index) => {
      if (index >= factory.workersPresent) {
        machine.status = "waiting-worker";
        return;
      }
      if (machine.progress === 0) {
        if (!hasInputs(factory, recipe)) {
          machine.status = "waiting-input";
          return;
        }
        consumeInputs(factory, recipe);
      }
      machine.status = "working";
      workingMachines += 1;
      machine.progress += (machine.level * speedBonus) / recipe.durationTicks;
      if (machine.progress >= 1) {
        machine.progress = 0;
        const produced = addOutputs(factory, recipe);
        if (factory.id === "sua-fabrica" && world.tick % 24 === 0) {
          log(`Sua fábrica produziu ${produced} gadgets.`);
        }
      }
    });

    if (workingMachines > 0) factory.status = `produzindo com ${workingMachines} máquina(s)`;
    else if (factory.workersPresent === 0) factory.status = "sem empregados no turno";
    else factory.status = "aguardando insumos";
  }
}

export function describeInventory(factory: Factory) {
  return (Object.entries(factory.inventory) as [ItemId, number][])
    .filter(([, amount]) => amount > 0)
    .map(([item, amount]) => `${itemNames[item]} ${amount}`)
    .join(" · ") || "estoque vazio";
}
