import type { ProceduralWorld } from "./procedural";
import type { Outfit, ShiftId } from "./life";
import type { SecondCity } from "./secondCity";
import type { TradeState } from "./trade";

export type { SecondCity, TradeState };

export type { ShiftId };
import type { TerrainSummary } from "./terrain";
import type { HouseRecord } from "./housing";

export type { HouseRecord };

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
  | "eating" | "leisure" | "socializing" | "studying" | "building";

export type ResidentLocation = "city" | "home" | "factory" | "plaza" | "school" | "college";
export type DestinationKind = "work" | "sleep" | "eat" | "leisure" | "social" | "wander" | "school" | "college" | "building";

/** Nível de escolaridade (v0.7.0): nenhum → fundamental → médio → concluído. */
export type EducationLevel = "nenhum" | "fundamental" | "medio" | "concluido";

/** Trilha de ensino superior/técnico (v0.9.0): nenhuma → técnico ou faculdade. */
export type HigherTrack = "nenhum" | "tecnico" | "faculdade";

/** Profissão ligada à escolaridade (v0.9.0) ou ao ofício formal de pedreiro (v0.39.0). */
export type ProfessionId = "ajudante" | "operador" | "tecnico" | "especialista" | "pedreiro";

export interface Resident {
  id: string;
  name: string;
  color: number;
  /** Sexo usado nas regras de família/nascimento (F = progenitor que dá à luz). */
  sex: "F" | "M";
  /** Vivos participam da simulação; mortos ficam registrados no save como história. */
  alive: boolean;
  /** Id do parceiro/parceira, quando há casal formado (mesma casa ou entre casas, v0.11.0). */
  partnerId?: string;
  /** Dia absoluto em que o casal atual se formou (v10); ausente = sem parceiro. */
  relationshipDay?: number;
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
  /** Escolaridade atual (v6): muda com a idade e os dias letivos frequentados. */
  educationLevel: EducationLevel;
  /** Dias letivos frequentados ao longo da vida. */
  educationDays: number;
  /** Último dia letivo contado (evita contar duas vezes no mesmo dia). */
  lastSchoolDay: number;
  /** Dia absoluto em que saiu da casa dos pais (v7); ausente = nunca saiu. */
  movedOutDay?: number;
  /** Trilha de faculdade/curso técnico (v8): "nenhum" = não matriculado. */
  higherTrack: HigherTrack;
  /** Dias de aula frequentados na faculdade/técnico ao longo da vida. */
  higherDays: number;
  /** Último dia de aula superior contado (evita contar duas vezes no mesmo dia). */
  lastHigherDay: number;
  /** Profissão atual, derivada da escolaridade (v8). */
  profession: ProfessionId;
  /** Conjunto de roupas atual (v11): peças combináveis com desgaste e reposição. */
  outfit: Outfit;
  /** Nota 0–100 da última revisão de desempenho (v13); 50 neutro sem revisão. */
  performance: number;
  /** Dia absoluto da última revisão de desempenho (v13). */
  lastReviewDay: number;
  /** Dias trabalhados desde a última revisão (v13). */
  workedDaysSinceReview: number;
  /** Faltas desde a última revisão (v13). */
  skippedDaysSinceReview: number;
  /** Advertências consecutivas de desempenho (v13); 3 seguidas = demissão. */
  performanceWarnings: number;
  /** Turno de trabalho (v14): atribuído na contratação por pessoa+fábrica. */
  shift: ShiftId;
  /** Dia absoluto da última candidatura espontânea (v14); 0 = nunca se candidatou. */
  applicationDay: number;
  /** Provas já feitas na vida (v14). */
  examAttempts: number;
  /** Só pode se candidatar de novo a partir deste dia (v14); 0 = sem espera. */
  examCooldownUntilDay: number;
  /** Nota da última prova (v14); 0 = nunca fez prova. */
  lastExamScore: number;
  /** Fábrica da última prova (v14); "" = nunca fez prova. */
  lastExamFactoryId: string;
  /** Reformas concluídas como pedreiro (v26, Fase 3); 0 = nunca foi pedreiro. */
  builderRenovations: number;
  /** Casas próprias já vendidas (v29, Fase 3); 0 = nunca vendeu. */
  housesSold: number;
  /** Total líquido já realizado com vendas de casa própria (R$; v29). */
  saleTotal: number;
  /** Dia absoluto da última venda de casa própria (v29); 0 = nunca vendeu. */
  lastSaleDay: number;
  /** Total de aluguel já recebido de segunda(s) moradia(s) (R$; v31). */
  rentalIncomeTotal: number;
  /** Segunda cidade para onde migrou, quando aplicável (v32); ausente = nunca migrou. */
  migratedTo?: string;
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
  /** Profissão mínima exigida dos postos (v9); nível igual ou acima serve. */
  requiredProfession: ProfessionId;
  /** Reputação da marca (v43, RF-33): 0–100, padrão 50; move a prova e a mobilidade. */
  reputation: number;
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
  version: 44;
  mode: "observer";
  seed: number;
  layoutVersion?: number;
  procedural: ProceduralWorld;
  /** Resumo do terreno/ilhas da seed (v12; grade completa é derivada da seed). */
  terrain: TerrainSummary;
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
  /** Registro de conservação das casas do layout (v15); posições seguem no layout. */
  houses: HouseRecord[];
  /** Segunda cidade na Ilha da Gaivota (v32, Fase 7); ausente = ainda não fundada. */
  secondCity?: SecondCity;
  /** Dias seguidos com ocupação ≥85% das moradias construídas (v44, Fase 7):
   *  contador da pressão que funda a segunda cidade — soma 1 por dia de
   *  aperto e zera quando a ocupação cai abaixo do limiar (nova casa
   *  pronta, morte ou saída). Sem segunda cidade fundada, o contador
   *  recomeça do zero a cada alívio; depois da fundação não é mais usado. */
  secondCityPressureDays?: number;
  /** Comércio entre cidades (v33, Fase 7); ausente = barco ainda não partiu. */
  trade?: TradeState;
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
