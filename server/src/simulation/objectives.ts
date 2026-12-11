import type { Objective, Unlock, WorldState } from "../../../shared/types";

export const createObjectives = (): Objective[] => [
  { id: "gadgets", title: "Produzir gadgets", description: "Sua fábrica produz 40 gadgets no total.", current: 0, target: 40, completed: false, reward: "Refinador rápido" },
  { id: "revenue", title: "Faturar com a sua fábrica", description: "Alcance R$ 5.000 de receita acumulada.", current: 0, target: 5000, completed: false, reward: "Nova máquina" },
  { id: "happiness", title: "Cidade feliz", description: "Mantenha a felicidade média em 68 ou mais.", current: 0, target: 68, completed: false, reward: "Treinamento da equipe" },
  { id: "vehicles", title: "Indústria completa", description: "A Montadora produz 12 veículos.", current: 0, target: 12, completed: false, reward: "Expansão do lote" },
];

export const createUnlocks = (): Unlock[] => [
  { id: "refinador", title: "Refinador rápido", description: "Sua fábrica produz 45% mais rápido.", unlocked: false },
  { id: "nova-maquina", title: "Nova máquina", description: "Uma terceira máquina entra na sua fábrica.", unlocked: false },
  { id: "treinamento", title: "Treinamento da equipe", description: "Moradores ganham disciplina e felicidade.", unlocked: false },
  { id: "expansao", title: "Expansão do lote", description: "Um anexo aparece ao lado da sua fábrica.", unlocked: false },
];

export function tickObjectives(world: WorldState, log: (message: string) => void) {
  const playerFactory = world.factories.find((factory) => factory.id === "sua-fabrica")!;
  const montadora = world.factories.find((factory) => factory.id === "montadora")!;
  const averageHappiness = world.residents.reduce((sum, resident) => sum + resident.happiness, 0) / world.residents.length;
  const values: Record<string, number> = {
    gadgets: playerFactory.producedTotal,
    revenue: playerFactory.revenueTotal,
    happiness: Math.round(averageHappiness),
    vehicles: montadora.producedTotal,
  };

  for (const objective of world.objectives) {
    objective.current = Math.min(objective.target, values[objective.id] ?? 0);
    if (!objective.completed && objective.current >= objective.target) {
      objective.completed = true;
      log(`Objetivo concluído: ${objective.title}. Recompensa: ${objective.reward}.`);
      applyReward(world, objective.id);
    }
  }
}

function applyReward(world: WorldState, objectiveId: string) {
  const unlockId = {
    gadgets: "refinador",
    revenue: "nova-maquina",
    happiness: "treinamento",
    vehicles: "expansao",
  }[objectiveId];
  const unlock = world.unlocks.find((item) => item.id === unlockId);
  if (unlock) unlock.unlocked = true;

  if (objectiveId === "revenue") {
    const factory = world.factories.find((item) => item.id === "sua-fabrica")!;
    if (!factory.machines.some((machine) => machine.id === "sua-fabrica-machine-3")) {
      factory.machines.push({ id: "sua-fabrica-machine-3", name: "Linha expandida", level: 1, progress: 0, status: "idle" });
    }
  }
  if (objectiveId === "happiness") {
    for (const resident of world.residents) {
      resident.personality.diligence = Math.min(1, resident.personality.diligence + .08);
      resident.personality.laziness = Math.max(0, resident.personality.laziness - .06);
      resident.needs.fun = Math.min(100, resident.needs.fun + 12);
    }
  }
}
