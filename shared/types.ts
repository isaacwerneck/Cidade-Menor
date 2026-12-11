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

export interface Objective {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  completed: boolean;
  reward: string;
}

export interface Unlock {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
}

export interface WorldEvent {
  tick: number;
  day: number;
  time: string;
  message: string;
}

export interface WorldState {
  version: 2;
  tick: number;
  day: number;
  minuteOfDay: number;
  money: number;
  paused: boolean;
  speed: number;
  residents: Resident[];
  factories: Factory[];
  objectives: Objective[];
  unlocks: Unlock[];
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
  gadgets: "gadgets",
};
