import type { EconomyState } from "./economy";
import type { CityMilestone } from "./history";
import type { ProceduralWorld } from "./procedural";
import type { Appearance, Outfit, ShiftId, SubjectId } from "./life";
import type { SecondCity } from "./secondCity";
import type { TradeState } from "./trade";

export type { SecondCity, TradeState };

export type { ShiftId };
import type { TerrainSummary } from "./terrain";
import type { GrowthState, HouseRecord } from "./housing";

export type { GrowthState, HouseRecord };

export type ItemId = "ore" | "coal" | "energy" | "metal" | "components" | "vehicles" | "gadgets"
  /** Itens do kit inicial (Fase A, modelo final): a economia do kit é de
   *  madeira, pedra, comida e pão — a cadeia industrial antiga (minério,
   *  metal, componentes, veículos) fica guardada para depois. */
  | "madeira" | "pedra" | "comida" | "pao";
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
  | "eating" | "leisure" | "socializing" | "studying" | "building"
  /** Fase B: esperando na fila (porta, mercado, padaria) e comprando dentro da loja. */
  | "waiting" | "shopping";

/** Onde a pessoa está. `city`/`plaza` = fora, na rua/calçada/praça;
 *  `home` = dentro da própria casa, `factory` = dentro do local de
 *  trabalho (ou da loja, comprando) e `school` = dentro da escola.
 *  `insideId` (abaixo) diz em qual edifício; ninguém "está na fábrica"
 *  estando no meio da rua (Fase B, PLANO-FINAL §5).
 *  (Sem faculdade no kit inicial — ela só existe a partir da Fase D.) */
export type ResidentLocation = "city" | "home" | "factory" | "plaza" | "school";
export type DestinationKind = "work" | "sleep" | "eat" | "leisure" | "social" | "wander" | "school" | "building" | "shop"
  /** Fase C: transporte a pé de material — ir da origem ao consumidor carregando. */
  | "haul"
  /** Fase D: ir para a faculdade (aula 13h–17h, aluno ou professor). */
  | "college";

/** Habilidade do kit inicial (Fase A): cada pessoa tem no máximo 2–3.
 *  Profissão exige habilidade + escolaridade; quem não tem a habilidade
 *  não ocupa a vaga — e o HUD mostra a vaga aberta com o motivo. */
export type SkillId =
  | "operar-usina" | "panificacao" | "atendimento" | "ensino" | "saude"
  | "vendas" | "estoque" | "alvenaria" | "carpintaria" | "extracao"
  | "agricultura" | "culinaria" | "marcenaria" | "carregar";

/** Uso do solo de um lote da grade de ruas (Fase A, modelo final). */
export type LotUse = "residencial" | "comercial" | "serviço" | "praça" | "vazio";

/** Lado do lote que dá para a rua (é onde fica a porta). */
export type Facing = "N" | "S" | "E" | "W";

/** Lote da grade de ruas: dado, não código fixo. x/z é o centro do lote,
 *  w/d são largura (x) e profundidade (z), em metros. */
export interface Lot {
  id: string;
  street: string;
  number: number;
  x: number;
  z: number;
  w: number;
  d: number;
  use: LotUse;
  facing: Facing;
  /** Nome do edifício do lote (usina, padaria...), quando há um. */
  name?: string;
}

/** Rua da grade: `axis: "x"` corre leste–oeste (z constante = `at`);
 *  `axis: "z"` corre norte–sul (x constante = `at`). `from`/`to` são os
 *  extremos ao longo do eixo, em metros. Largura da pista: 7 m, com
 *  calçada de 2 m de cada lado (ver shared/layout.ts). */
export interface Street {
  id: string;
  name: string;
  axis: "x" | "z";
  at: number;
  from: number;
  to: number;
}

/** Sítio de recurso fora do núcleo (fazenda, mata, pedreira): área de
 *  trabalho a pé do centro, não é lote de rua. */
export interface ResourceSite {
  id: string;
  kind: "fazenda" | "mata" | "pedreira";
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

/** Kit inicial do modelo final (§3 do PLANO-FINAL.md): o mínimo para a
 *  cidade funcionar no dia 1 — 20 pessoas em 7 famílias, 7 casas e os
 *  10 edifícios/sítios do kit. Nada além disso existe no dia 1. */
export interface StarterKit {
  people: number;
  families: number;
  houses: number;
  /** Ids dos 10 edifícios/sítios do kit (lotes + sítios de recurso). */
  buildings: string[];
}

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
  /** Aparência persistente (Fase E): tom de pele, cabelo, corte, porte e
   *  acessório. Filhos herdam dos pais com variação (shared/life.ts);
   *  ausente em saves antigos = derivada do id na migração. */
  appearance?: Appearance;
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
  /** Edifício onde a pessoa está dentro (casa, trabalho, escola ou loja);
   *  undefined = fora, na rua/calçada/praça. Só existe junto com
   *  location "home"/"factory"/"school" (Fase B). */
  insideId?: string;
  /** Raio de colisão da pessoa em metros (Fase B): 0,35 (criança) a 0,45
   *  (adulto); duas pessoas nunca ficam a menos de 0,7 m fora de fila. */
  collisionRadius: number;
  /** Fila em que a pessoa está esperando (Fase B): edifício + posição na
   *  fila (0 = frente, na porta). Undefined = fora de fila. */
  queueBuildingId?: string;
  queueSlot?: number;
  /** Carga que a pessoa está transportando a pé (Fase C): item e unidades.
   *  Quem carrega anda mais devagar e o HUD mostra "voltando com 5 madeira". */
  carrying?: { item: ItemId; amount: number };
  /** Edifício que vai receber a carga (Fase C); undefined = sem carga. */
  haulTargetId?: string;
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
  /** Matéria da faculdade em que está matriculado (Fase D); undefined = sem matéria. */
  higherSubject?: SubjectId;
  /** Dias de aula frequentados na faculdade/técnico ao longo da vida. */
  higherDays: number;
  /** Último dia de aula superior contado (evita contar duas vezes no mesmo dia). */
  lastHigherDay: number;
  /** Habilidades do kit (Fase A): no máximo 2–3 por pessoa; profissão
   *  exige habilidade + escolaridade (ver shared/life.ts). */
  skills: SkillId[];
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
  /** Folha acumulada: salários já pagos por esta empresa (Fase C — a
   *  empresa só paga salário com receita; sem caixa, o salário atrasa). */
  payrollTotal: number;
  status: string;
}

export interface WorldEvent {
  tick: number;
  day: number;
  time: string;
  message: string;
}

/** Telemetria de tick do servidor (Fase G do PLANO-HUD, v1.5.0): campo
 *  OPCIONAL e só de transporte — o servidor anexa em `/api/world` a partir
 *  das medições em memória; nunca entra no save (saveWorld grava o mundo
 *  sem este campo) e clientes antigos simplesmente o ignoram. */
export interface TickTelemetry {
  /** Tempo do último tick executado, em ms. */
  lastMs: number;
  /** Média dos últimos ticks medidos (janela do servidor), em ms. */
  avgMs: number;
  /** p95 da mesma janela, em ms. */
  p95Ms: number;
  /** Quantos ticks compõem a janela atual. */
  samples: number;
}

export interface WorldState {
  /** Versão do save do modelo final: 1. Saves v3–v44 do protótipo de
   *  teste não migram (são arquivados e o mundo recomeça — ver loadWorld). */
  version: 1;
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
  /** História da cidade (Fase F, §9.4): marcos com data — fundação,
   *  primeira casa, primeira turma formada, primeira escassez, primeiro
   *  professor de cada matéria e marcos de população. A linha do tempo
   *  curta (`events`, cap 30) perde os marcos antigos; esta lista fica. */
  milestones: CityMilestone[];
  /** Estado da economia visível (Fase C): preços, vendas da semana,
   *  escassez com causa, importações a caminho e o livro-caixa externo
   *  (dinheiro que entrou/saiu da cidade). */
  economy: EconomyState;
  /** Estado do crescimento por demanda (Fase D): demandas, obras, faculdade,
   *  prédios entregues e ocorrências. Saves v1 da Fase A/B/C ganham o estado
   *  inicial na migração. */
  growth: GrowthState;
  /** Telemetria de tick (Fase G, v1.5.0) — só na resposta de `/api/world`,
   *  nunca no save. Ausente em save/mundo gerado localmente. */
  telemetry?: TickTelemetry;
  /** "Avançar 1 dia" em curso (Fase H, v1.6.0) — só na resposta de
   *  `/api/world`, nunca no save: o servidor roda em 6× até a meia-noite
   *  seguinte e pausa exatamente nela. */
  advancingDay?: boolean;
  /** Lotes atuais da grade (Fase J, v1.8.0) — só na resposta de
   *  `/api/world`, nunca no save, e só quando a grade saiu do kit
   *  (obra renomeou lote vazio / quarteirão novo): sem isso o cliente
   *  não sabe onde a obra/prédio novo fica para desenhar e clicar. */
  layoutLots?: Lot[];
}

export const itemNames: Record<ItemId, string> = {
  ore: "minério",
  coal: "carvão",
  energy: "energia",
  metal: "metal",
  components: "componentes",
  vehicles: "veículos",
  gadgets: "móveis",
  madeira: "madeira",
  pedra: "pedra",
  comida: "comida",
  pao: "pão",
};
