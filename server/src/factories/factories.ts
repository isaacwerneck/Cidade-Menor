import type { Factory, Inventory, ItemId, ProfessionId, WorldState } from "../../../shared/types";
import { itemNames } from "../../../shared/types";
import { MATERIAL_ORIGINS, shortageCauseFor } from "../../../shared/economy";
import { recordMilestone } from "../../../shared/history";
import type { MaterialItem } from "../../../shared/economy";
import { wageMultiplierForProfession } from "../../../shared/life";

export interface Recipe {
  inputs: Partial<Record<ItemId, number>>;
  outputs: Partial<Record<ItemId, number>>;
  durationTicks: number;
}

/** Receitas do kit inicial (PLANO-FINAL §3.2): a usina, a fazenda, a mata
 *  e a pedreira extraem do nada (recurso local); a padaria transforma
 *  comida+energia em pão; a oficina transforma madeira+energia em gadgets.
 *  Mercado, escola e posto não produzem item — vendem, ensinam e atendem —
 *  então a receita é vazia e a máquina fica "aberta" com funcionário.
 *  As receitas da cadeia industrial antiga (mina→fundição→componentes→
 *  montadora) ficam definidas, sem fábricas, para a Fase D. */
export const recipes: Record<string, Recipe> = {
  usina: { inputs: {}, outputs: { energy: 2 }, durationTicks: 208 },
  fazenda: { inputs: {}, outputs: { comida: 3 }, durationTicks: 272 },
  mata: { inputs: {}, outputs: { madeira: 2 }, durationTicks: 272 },
  pedreira: { inputs: {}, outputs: { pedra: 2 }, durationTicks: 272 },
  padaria: { inputs: { comida: 1, energy: 1 }, outputs: { pao: 3 }, durationTicks: 240 },
  oficina: { inputs: { madeira: 1, energy: 1 }, outputs: { gadgets: 2 }, durationTicks: 272 },
  mercado: { inputs: {}, outputs: {}, durationTicks: 240 },
  escola: { inputs: {}, outputs: {}, durationTicks: 240 },
  posto: { inputs: {}, outputs: {}, durationTicks: 240 },
  mina: { inputs: {}, outputs: { ore: 2, coal: 1 }, durationTicks: 272 },
  energia: { inputs: { coal: 1 }, outputs: { energy: 3 }, durationTicks: 208 },
  fundicao: { inputs: { ore: 2, energy: 1 }, outputs: { metal: 3 }, durationTicks: 304 },
  componentes: { inputs: { metal: 1, energy: 1 }, outputs: { components: 3 }, durationTicks: 288 },
  montadora: { inputs: { components: 2, metal: 1 }, outputs: { vehicles: 1 }, durationTicks: 656 },
  "sua-fabrica": { inputs: { components: 1, energy: 1 }, outputs: { gadgets: 2 }, durationTicks: 272 },
};

const inventory = (partial: Partial<Inventory>): Inventory => ({
  ore: 0, coal: 0, energy: 0, metal: 0, components: 0, vehicles: 0, gadgets: 0,
  madeira: 0, pedra: 0, comida: 0, pao: 0, ...partial,
});

/** Exigência mínima de profissão por fábrica (v0.10.0): quem está abaixo é desqualificado do posto. */
export const factoryRequirements: Record<string, ProfessionId> = {
  usina: "operador",
  escola: "tecnico",
  posto: "tecnico",
  padaria: "ajudante",
  mercado: "ajudante",
  oficina: "ajudante",
  fazenda: "ajudante",
  mata: "ajudante",
  pedreira: "ajudante",
  mina: "ajudante",
  energia: "operador",
  fundicao: "operador",
  componentes: "tecnico",
  montadora: "tecnico",
  "sua-fabrica": "ajudante",
  hospital: "tecnico",
  prefeitura: "tecnico",
  templo: "ajudante",
  delegacia: "ajudante",
  bombeiros: "ajudante",
};

export const requiredProfessionFor = (factoryId: string): ProfessionId =>
  factoryRequirements[factoryId] ?? "ajudante";

/**
 * Habilidade exigida para trabalhar na fábrica (Fase D, §3.1 — profissão
 * exige habilidade + escolaridade): escola só contrata quem sabe ensinar,
 * posto e hospital só quem sabe cuidar de saúde. Sem a habilidade, a vaga
 * fica aberta e o HUD mostra o motivo — ninguém ocupa o posto sem saber
 * fazer o trabalho. As demais fábricas do kit não exigem habilidade
 * específica (o nível da profissão basta).
 */
export const factorySkillRequirements: Record<string, string> = {
  escola: "ensino",
  posto: "saude",
  hospital: "saude",
};

export const requiredSkillFor = (factoryId: string): string | undefined =>
  factorySkillRequirements[factoryId];

/** Cria uma fábrica de serviço da Fase D (hospital, prefeitura, templo,
 *  delegacia, bombeiros): nasce sem caixa e sem estoque, com as máquinas
 *  do serviço — o mercado de trabalho preenche os postos conforme a
 *  qualificação (e a habilidade, quando exigida). */
export function createServiceFactory(
  id: string,
  name: string,
  machineNames: string[],
): Factory {
  return makeFactory(id, name, 0, {}, machineNames);
}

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
  payrollTotal: 0,
  status: "aguardando turno",
});

/** Kit inicial (PLANO-FINAL §3.3): 9 locais de trabalho, 17 postos (1 por
 *  máquina) para 17 trabalhadores — nenhum posto vago, nenhuma sobra.
 *  Caixas pequenos e estoques visíveis: madeira 20, pedra 15, comida 30,
 *  energia 10, distribuídos entre os locais que os produzem. */
export function createFactories(): Factory[] {
  return [
    makeFactory("usina", "Usina", 800, { energy: 10 }, ["Turbina", "Gerador", "Painel"]),
    makeFactory("padaria", "Padaria", 600, { comida: 5, energy: 2 }, ["Forno", "Balcão", "Cozinha"]),
    makeFactory("mercado", "Mercado", 700, { comida: 10, pao: 5 }, ["Caixa", "Estoque"]),
    makeFactory("escola", "Escola", 500, {}, ["Sala 1"]),
    makeFactory("posto", "Posto de Saúde", 500, {}, ["Consultório", "Enfermaria"]),
    makeFactory("oficina", "Oficina", 500, { madeira: 5, energy: 2 }, ["Bancada", "Serra", "Torno"]),
    makeFactory("fazenda", "Fazenda", 400, { comida: 30 }, ["Celeiro"]),
    makeFactory("mata", "Mata", 300, { madeira: 20 }, ["Clareira"]),
    makeFactory("pedreira", "Pedreira", 300, { pedra: 15 }, ["Britador"]),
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

/** Registra (uma vez) a escassez de um insumo numa fábrica, com causa
 *  provável (Fase C, plano §6.3): a obra/fábrica para e o HUD diz por quê.
 *  A recuperação fecha a escassez em `tickEconomy` (market.ts). */
function registerShortage(world: WorldState, factory: Factory, item: ItemId, log: (message: string) => void) {
  const economy = world.economy;
  if (!economy) return;
  if (economy.shortages.some((entry) => entry.factoryId === factory.id && entry.item === item)) return;
  const origin = (Object.keys(MATERIAL_ORIGINS) as MaterialItem[]).includes(item as MaterialItem)
    ? MATERIAL_ORIGINS[item as MaterialItem]
    : undefined;
  const producer = origin ? world.factories.find((candidate) => candidate.id === origin.siteId) : undefined;
  const cause = origin
    ? shortageCauseFor(item as MaterialItem, producer?.inventory[item] ?? 0, factory.name)
    : `${factory.name} sem ${itemNames[item]} — nenhum produtor do item na cidade`;
  economy.shortages.push({ item, factoryId: factory.id, factoryName: factory.name, sinceDay: world.day, cause });
  // História da cidade (Fase F, §9.4): a primeira escassez é um marco —
  // a cidade sentiu a primeira falta, com a causa registrada.
  if (recordMilestone(world.milestones, world.day, "primeira-escassez",
    `Primeira escassez — ${factory.name} sem ${itemNames[item]} (${cause})`)) {
    log(`Marco da cidade: a primeira escassez (${factory.name} sem ${itemNames[item]}).`);
  }
  economy.economyEvents.unshift({
    tick: world.tick, day: world.day, kind: "shortage", item, factoryId: factory.id, cause,
    message: `${factory.name} parada — falta ${itemNames[item]} (${cause}).`,
  });
  economy.economyEvents = economy.economyEvents.slice(0, 40);
  log(`${factory.name} parada — falta ${itemNames[item]} (${cause}).`);
}

export function tickFactories(world: WorldState, log: (message: string) => void) {
  for (const factory of world.factories) {
    const recipe = recipes[factory.id];
    if (!recipe) {
      factory.workersPresent = 0;
      factory.status = "sem receita";
      continue;
    }
    // Corte de fornecimento (Fase C, cenário de teste): a origem do item
    // não produz até o dia marcado — a cidade sente e precisa se recuperar.
    const cut = world.economy?.supplyCut;
    const cutItem = cut && world.day <= cut.untilDay
      ? (Object.entries(recipe.outputs).find(([item]) => item === cut.item)?.[0] as ItemId | undefined)
      : undefined;
    if (cutItem && cut) {
      factory.workersPresent = world.residents.filter(
        (resident) => resident.alive && resident.jobFactoryId === factory.id && resident.state === "working",
      ).length;
      factory.machines.forEach((machine) => { machine.status = "waiting-input"; });
      factory.status = `parada — fornecimento de ${itemNames[cutItem]} cortado até o dia ${cut.untilDay}`;
      continue;
    }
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
    // Receita sem saídas (mercado, escola, posto): a máquina fica "aberta"
    // enquanto há funcionário, sem ciclar progresso.
    const isService = Object.keys(recipe.outputs).length === 0;
    factory.machines.forEach((machine, index) => {
      if (index >= factory.workersPresent) {
        machine.status = "waiting-worker";
        return;
      }
      if (isService) {
        machine.status = "working";
        workingMachines += 1;
        return;
      }
      if (machine.progress === 0) {
        if (!hasInputs(factory, recipe)) {
          machine.status = "waiting-input";
          // Escassez com causa (Fase C): registra o primeiro insumo zerado
          // — é ele que parou a máquina, e o HUD mostra o motivo.
          for (const [item, amount] of Object.entries(recipe.inputs)) {
            if (factory.inventory[item as ItemId] < (amount ?? 0)) {
              registerShortage(world, factory, item as ItemId, log);
              break;
            }
          }
          return;
        }
        consumeInputs(factory, recipe);
      }
      machine.status = "working";
      workingMachines += 1;
      machine.progress += (machine.level * speedBonus) / recipe.durationTicks;
      if (machine.progress >= 1) {
        machine.progress = 0;
        addOutputs(factory, recipe);
      }
    });

    if (workingMachines > 0) {
      factory.status = isService
        ? `aberto com ${workingMachines} funcionário(s)`
        : `produzindo com ${workingMachines} máquina(s)`;
    } else if (factory.workersPresent === 0) factory.status = "sem empregados no turno";
    else {
      // Todas as máquinas paradas por insumo: o status diz o que falta
      // (Fase C — "obra parada — falta madeira", "padaria parada — sem farinha").
      const missing = Object.entries(recipe.inputs)
        .filter(([item, amount]) => factory.inventory[item as ItemId] < (amount ?? 0))
        .map(([item]) => itemNames[item as ItemId]);
      factory.status = missing.length > 0
        ? `parada — falta ${missing.join(", ")}`
        : "aguardando insumos";
    }
  }
}

export function describeInventory(factory: Factory) {
  return (Object.entries(factory.inventory) as [ItemId, number][])
    .filter(([, amount]) => amount > 0)
    .map(([item, amount]) => `${itemNames[item]} ${amount}`)
    .join(" · ") || "estoque vazio";
}
