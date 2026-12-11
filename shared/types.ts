import type { ProceduralWorld } from "./procedural";

export type ItemId = "ore" | "coal" | "energy" | "metal" | "components" | "vehicles" | "gadgets";
export type Inventory = Record<ItemId, number>;

export interface Position { x: number; z: number }

export interface Needs {
  energy: number;
  hunger: number;
  fun: number;
  social: number;
}

export interface Personality {
  diligence: number;
  laziness: number;
  sociability: number;
  ambition: number;
  sleepHour: number;
  wakeHour: number;
}

export type ResidentState =
  | "idle" | "walking" | "working" | "sleeping"
  | "eating" | "leisure" | "socializing";

export type ResidentLocation = "city" | "home" | "factory" | "plaza";
export type DestinationKind = "work" | "sleep" | "eat" | "leisure" | "social" | "wander";

export interface Resident {
  id: string;
  name: string;
  color: number;
  /** Sexo usado nas regras de família/nascimento (F = progenitor que dá à luz). */
  sex: "F" | "M";
  /** Vivos participam da simulação; mortos ficam registrados no save como história. */
  alive: boolean;
  /** Id do parceiro/parceira, quando há casal formado na mesma casa. */
  partnerId?: string;
  /** Ids dos pais (vazio para a população inicial). */
  parentIds: string[];
  /** Dia absoluto da morte, quando aplicável. */
  deathDay?: number;
  causeOfDeath?: string;
  /** Dia absoluto do último nascimento deste progenitor (cooldown de 2 anos). */
  lastBirthDay?: number;
  homeId: string;
  jobFactoryId: string;
  position: Position;
  path: Position[];
  location: ResidentLocation;
  state: ResidentState;
  destination?: DestinationKind;
  thought: string;
  needs: Needs;
  personality: Personality;
  happiness: number;
  money: number;
  wagePerHour: number;
  actionUntilTick: number;
  nextDecisionTick: number;
  lastWorkDay: number;
  skippedWorkDays: number;
  workedTicksToday: number;
  /** Dia absoluto do mundo em que nasceu (pode ser negativo em mundos antigos). */
  birthDay: number;
  /** Idade completa em anos simulados, recalculada a cada aniversário. */
  ageYears: number;
  /** Saúde 0–100: responde às necessidades e declina com a idade avançada. */
  health: number;
  /** Expectativa de vida determinística desta pessoa, em anos. */
  lifespanYears: number;
}

export interface Machine {
  id: string;
  name: string;
  level: number;
  progress: number;
  status: "idle" | "working" | "waiting-input" | "waiting-worker";
}

export interface Factory {
  id: string;
  name: string;
  money: number;
  inventory: Inventory;
  machines: Machine[];
  workersPresent: number;
  producedTotal: number;
  revenueTotal: number;
  expensesTotal: number;
  status: string;
}

export interface WorldEvent {
  tick: number;
  day: number;
  time: string;
  message: string;
}

export interface WorldState {
  version: 5;
  mode: "observer";
  seed: number;
  layoutVersion?: number;
  procedural: ProceduralWorld;
  tick: number;
  /** Contador absoluto de dias desde o início do mundo (dia 1 = 01/01 do ano 1). */
  day: number;
  /** Ano e mês do calendário, derivados de `day` (ver shared/calendar.ts). */
  year: number;
  month: number;
  minuteOfDay: number;
  paused: boolean;
  speed: 1 | 2 | 4 | 6;
  residents: Resident[];
  factories: Factory[];
  events: WorldEvent[];
  startedAt: string;
}

export const itemNames: Record<ItemId, string> = {
  ore: "minério",
  coal: "carvão",
  energy: "energia",
  metal: "metal",
  components: "componentes",
  vehicles: "veículos",
  gadgets: "móveis",
};
