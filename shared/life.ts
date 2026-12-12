// Regras de vida puras (cliente e servidor compartilham).

export const DAYS_PER_YEAR_LIFE = 365;
export const WORK_MIN_AGE = 16;
export const RETIREMENT_AGE = 65;

export type LifeStage =
  | "bebê" | "criança" | "adolescente"
  | "jovem adulto" | "adulto" | "idoso";

export function stageForAge(ageYears: number): LifeStage {
  if (ageYears < 3) return "bebê";
  if (ageYears < 13) return "criança";
  if (ageYears < 18) return "adolescente";
  if (ageYears < 30) return "jovem adulto";
  if (ageYears < RETIREMENT_AGE) return "adulto";
  return "idoso";
}

export const canWork = (ageYears: number) =>
  ageYears >= WORK_MIN_AGE && ageYears < RETIREMENT_AGE;

export const isRetired = (ageYears: number) => ageYears >= RETIREMENT_AGE;

/** Idade completa em anos a partir do dia absoluto de nascimento. */
export function ageFromBirthDay(birthDay: number, currentDay: number): number {
  return Math.max(0, Math.floor((currentDay - birthDay) / DAYS_PER_YEAR_LIFE));
}

/** Aniversário cai no dia em que (dia atual − nascimento) é múltiplo de 365. */
export function isBirthday(birthDay: number, currentDay: number): boolean {
  return currentDay > birthDay && (currentDay - birthDay) % DAYS_PER_YEAR_LIFE === 0;
}

/**
 * Expectativa de vida determinística por pessoa: 68–92 anos.
 * Mesma pessoa (mesmo id) sempre tem a mesma expectativa, em qualquer mundo.
 */
export function lifespanForId(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return 68 + (hash % 25);
}

/** Saúde inicial coerente com a idade: jovem ~90+, idosos partem mais baixos. */
export function initialHealthForAge(ageYears: number): number {
  return Math.max(35, Math.min(98, Math.round(97 - ageYears * 0.4)));
}

// --- Ciclo de vida completo (v0.6.0) ---

export const MAX_HOUSEHOLD_SIZE = 5;
export const MAX_CHILDREN_PER_BIRTH_PARENT = 4;
export const BIRTH_COOLDOWN_DAYS = 730;
export const BIRTH_MIN_AGE = 20;
export const BIRTH_MAX_AGE = 40;
export const PARTNER_MAX_BIRTH_AGE = 45;

/** Hash estável de string (mesma entrada → mesmo número em qualquer mundo). */
export function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/** Sexo determinístico pelo sufixo numérico do id (par = F, ímpar = M). */
export function sexForId(id: string): "F" | "M" {
  const match = /(\d+)$/.exec(id);
  const numeric = match ? Number(match[1]) : hashString(id);
  return numeric % 2 === 0 ? "F" : "M";
}

/** Personalidade determinística derivada do id (bebês novos não nascem aleatórios). */
export function personalityForId(id: string) {
  const h1 = hashString(`${id}:diligence`);
  const h2 = hashString(`${id}:sociability`);
  const h3 = hashString(`${id}:ambition`);
  const diligence = 0.25 + (h1 % 70) / 100;
  return {
    diligence,
    laziness: Math.max(0.05, Math.min(0.9, 1 - diligence - (h1 % 20) / 100)),
    sociability: 0.2 + (h2 % 75) / 100,
    ambition: 0.2 + (h3 % 75) / 100,
    sleepHour: 21.5 + (h2 % 5) * 0.5,
    wakeHour: 6 + (h3 % 4) * 0.5,
  };
}

/** Morte natural: a pessoa morre ao completar a expectativa de vida. */
export const shouldDieByAge = (ageYears: number, lifespanYears: number) =>
  ageYears >= lifespanYears;

/**
 * Dia de nascimento determinístico: exatamente um dia a cada 730 dias por
 * progenitor (o passo 353 é coprimo com 730, então o resíduo varre o ciclo
 * inteiro). Mesma mãe + mesmo dia = mesmo resultado, sempre.
 */
export function birthDueToday(birthParentId: string, day: number): boolean {
  return (hashString(birthParentId) + day * 353) % BIRTH_COOLDOWN_DAYS === 0;
}

// --- Escola (v0.7.0, Fase 2) ---

export const SCHOOL_MIN_AGE = 6;
export const SCHOOL_MAX_AGE = 17;
export const SCHOOL_START_HOUR = 8;
export const SCHOOL_END_HOUR = 12;
/** Dias letivos frequentados para considerar o médio concluído aos 18 anos. */
export const SCHOOL_COMPLETION_DAYS = 1800;

export const isSchoolAge = (ageYears: number) =>
  ageYears >= SCHOOL_MIN_AGE && ageYears <= SCHOOL_MAX_AGE;

export const isSchoolTime = (ageYears: number, hour: number) =>
  isSchoolAge(ageYears) && hour >= SCHOOL_START_HOUR && hour < SCHOOL_END_HOUR;

export type EducationLevelName = "nenhum" | "fundamental" | "medio" | "concluido";

/**
 * Nível de escolaridade derivado de idade + dias frequentados:
 * 6–14 fundamental, 15–17 médio, 18+ concluído apenas se frequentou o bastante;
 * adulto sem frequência suficiente fica com o fundamental (sem inventar diploma).
 */
export function educationLevelFor(ageYears: number, educationDays: number): EducationLevelName {
  if (ageYears < SCHOOL_MIN_AGE) return "nenhum";
  if (ageYears < 15) return "fundamental";
  if (ageYears <= SCHOOL_MAX_AGE) return "medio";
  return educationDays >= SCHOOL_COMPLETION_DAYS ? "concluido" : "fundamental";
}

/** Dias letivos presumidos na migração de saves antigos (sem apagar ninguém). */
export function presumedSchoolDays(ageYears: number): number {
  if (ageYears < SCHOOL_MIN_AGE) return 0;
  if (ageYears <= SCHOOL_MAX_AGE) return Math.max(0, (ageYears - SCHOOL_MIN_AGE) * 365);
  return 4380; // adulto da população inicial: já passou pela escola no passado do mundo
}

// --- Escola que cresce e faculdade blindada (Fase D, PLANO-FINAL §7.4–7.5) ---

/** Alunos por sala de aula (Fase D): a turma lota quando passa disto. */
export const SCHOOL_ROOM_CAPACITY = 12;

/** Capacidade da escola: salas × alunos por sala. */
export function schoolCapacityFor(rooms: number): number {
  return Math.max(0, Math.floor(rooms)) * SCHOOL_ROOM_CAPACITY;
}

/** Matérias da faculdade (Fase D, §7.5 — lista aprovada no plano §11.6):
 *  matemática, língua, ciências, história e técnica/ofício. */
export type SubjectId = "matematica" | "lingua" | "ciencias" | "historia" | "tecnica";

export const COLLEGE_SUBJECTS: SubjectId[] = [
  "matematica", "lingua", "ciencias", "historia", "tecnica",
];

export const COLLEGE_SUBJECT_LABELS: Record<SubjectId, string> = {
  matematica: "matemática",
  lingua: "língua",
  ciencias: "ciências",
  historia: "história",
  tecnica: "técnica/ofício",
};

/** Professor de faculdade (Fase D, blindagem §7.5): adulto com habilidade
 *  de ensino E faculdade concluída. Sem ele, a matéria não abre — e o HUD
 *  diz "aguardando professor de X". Nunca se inventa professor. */
export interface CollegeTeacherCandidate {
  id: string;
  alive: boolean;
  ageYears: number;
  skills: readonly string[];
  higherTrack: HigherTrack;
  higherDays: number;
}

export function canTeachCollegeSubject(candidate: CollegeTeacherCandidate): boolean {
  return candidate.alive
    && candidate.ageYears >= 18
    && candidate.ageYears < RETIREMENT_AGE
    && candidate.skills.includes("ensino")
    && candidate.higherTrack === "faculdade"
    && isHigherEdCompleted("faculdade", candidate.higherDays);
}

/**
 * Atribuição de professores às matérias (Fase D): os candidatos elegíveis,
 * ordenados por id, pegam as matérias na ordem do catálogo — um professor
 * por matéria, sem repetir professor nem matéria. Matéria sem professor
 * fica fora do mapa (não abre). Puro e determinístico.
 */
export function assignCollegeSubjects(
  candidates: readonly CollegeTeacherCandidate[],
): Partial<Record<SubjectId, string>> {
  const eligible = candidates
    .filter((candidate) => canTeachCollegeSubject(candidate))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const assigned: Partial<Record<SubjectId, string>> = {};
  for (let index = 0; index < COLLEGE_SUBJECTS.length && index < eligible.length; index += 1) {
    assigned[COLLEGE_SUBJECTS[index]] = eligible[index].id;
  }
  return assigned;
}

/** Matérias abertas: as que têm professor atribuído. */
export function openCollegeSubjects(
  teachers: Partial<Record<SubjectId, string>>,
): SubjectId[] {
  return COLLEGE_SUBJECTS.filter((subject) => teachers[subject] !== undefined);
}

/** Texto do HUD para uma matéria fechada (Fase D, §7.5). */
export function collegeWaitingLabel(subject: SubjectId): string {
  return `aguardando professor de ${COLLEGE_SUBJECT_LABELS[subject]}`;
}

// --- Catálogo maior de profissões (Fase D, PLANO-FINAL §7.7) ---

/**
 * Profissão nomeada (Fase D): além dos 5 níveis do `professionFor`
 * (ajudante/operador/técnico/especialista/pedreiro — o sistema de níveis
 * que move o mercado de trabalho, as provas e os salários), cada pessoa
 * tem um ofício pelo que ela sabe fazer: a habilidade principal + a
 * escolaridade exigida. O `professionFor` NÃO foi reescrito: o nível
 * continua derivando só da escolaridade (é ele que decide quem atende a
 * qual posto); o catálogo nomeado é uma camada aditiva — `namedProfessionFor`
 * — usada para vagas que exigem o ofício (professor da escola, médico do
 * posto, professor da faculdade) e para o HUD. Reescrever o `professionFor`
 * para devolver ofícios quebraria os níveis (PROFESSION_TIERS, provas,
 * salários e todos os testes do mercado de trabalho), então o catálogo
 * vive ao lado, sem tocar no nível.
 */
export type NamedProfessionId =
  | "professor" | "medico" | "enfermeiro" | "fazendeiro" | "lenhador"
  | "padeiro" | "vendedor" | "cozinheiro" | "artesao" | "engenheiro" | "contador";

export const NAMED_PROFESSION_LABELS: Record<NamedProfessionId, string> = {
  professor: "professor(a)",
  medico: "médico(a)",
  enfermeiro: "enfermeiro(a)",
  fazendeiro: "fazendeiro(a)",
  lenhador: "lenhador(a)",
  padeiro: "padeiro(a)",
  vendedor: "vendedor(a)",
  cozinheiro: "cozinheiro(a)",
  artesao: "artesão/artesã",
  engenheiro: "engenheiro(a)",
  contador: "contador(a)",
};

/** Nível do ofício nomeado no sistema de níveis (para salário e prova). */
export const NAMED_PROFESSION_TIERS: Record<NamedProfessionId, number> = {
  professor: 2,
  medico: 3,
  enfermeiro: 2,
  fazendeiro: 1,
  lenhador: 1,
  padeiro: 1,
  vendedor: 1,
  cozinheiro: 1,
  artesao: 1,
  engenheiro: 3,
  contador: 2,
};

export const namedProfessionTierFor = (profession: NamedProfessionId) =>
  NAMED_PROFESSION_TIERS[profession];

/** Requisito de cada ofício: habilidade + escolaridade mínima (§3.1). */
export interface NamedProfessionRequirement {
  /** Habilidades aceitas (qualquer uma serve); a primeira é a principal. */
  skills: string[];
  /** Escolaridade mínima exigida. */
  education: EducationLevelName;
  /** Trilha superior exigida (quando há): tem que estar concluída. */
  higher?: Exclude<HigherTrack, "nenhum">;
}

export const NAMED_PROFESSION_REQUIREMENTS: Record<NamedProfessionId, NamedProfessionRequirement> = {
  professor: { skills: ["ensino"], education: "concluido" },
  medico: { skills: ["saude"], education: "concluido", higher: "faculdade" },
  enfermeiro: { skills: ["saude"], education: "concluido", higher: "tecnico" },
  fazendeiro: { skills: ["agricultura"], education: "fundamental" },
  lenhador: { skills: ["extracao"], education: "fundamental" },
  padeiro: { skills: ["panificacao"], education: "fundamental" },
  vendedor: { skills: ["vendas", "atendimento"], education: "fundamental" },
  cozinheiro: { skills: ["culinaria"], education: "fundamental" },
  artesao: { skills: ["marcenaria", "carpintaria"], education: "fundamental" },
  engenheiro: { skills: ["operar-usina", "carpintaria"], education: "concluido", higher: "faculdade" },
  contador: { skills: ["estoque", "vendas"], education: "concluido", higher: "tecnico" },
};

const EDUCATION_RANK: Record<EducationLevelName, number> = {
  nenhum: 0,
  fundamental: 1,
  medio: 2,
  concluido: 3,
};

/** A pessoa atende ao requisito deste ofício (habilidade + escolaridade)? */
export function meetsNamedProfessionRequirement(
  profession: NamedProfessionId,
  state: {
    skills: readonly string[];
    educationLevel: EducationLevelName;
    higherTrack: HigherTrack;
    higherDays: number;
  },
): boolean {
  const requirement = NAMED_PROFESSION_REQUIREMENTS[profession];
  if (!requirement.skills.some((skill) => state.skills.includes(skill))) return false;
  if (EDUCATION_RANK[state.educationLevel] < EDUCATION_RANK[requirement.education]) return false;
  if (requirement.higher && !isHigherEdCompleted(requirement.higher, state.higherDays)) return false;
  if (requirement.higher && state.higherTrack !== requirement.higher) return false;
  return true;
}

/**
 * Ofício nomeado da pessoa (Fase D): pela habilidade PRINCIPAL (a primeira
 * da lista de habilidades, no máximo 3 por pessoa) + escolaridade. A ordem
 * de checagem resolve os empates do kit: quem tem panificação é padeiro
 * antes de cozinheiro; saúde com faculdade é médico, com técnico é
 * enfermeiro; ensino é professor; operar-usina com faculdade é engenheiro.
 * Sem habilidade que vire ofício (ou sem a escolaridade exigida), null —
 * a pessoa segue só com o nível (ajudante/operador/...).
 */
export function namedProfessionFor(state: {
  skills: readonly string[];
  educationLevel: EducationLevelName;
  higherTrack: HigherTrack;
  higherDays: number;
}): NamedProfessionId | null {
  if (state.skills.length === 0) return null;
  const primary = state.skills[0];
  const qualified = (profession: NamedProfessionId) =>
    meetsNamedProfessionRequirement(profession, state);
  switch (primary) {
    case "ensino": return qualified("professor") ? "professor" : null;
    case "saude":
      if (qualified("medico")) return "medico";
      if (qualified("enfermeiro")) return "enfermeiro";
      return null;
    case "agricultura": return qualified("fazendeiro") ? "fazendeiro" : null;
    case "extracao": return qualified("lenhador") ? "lenhador" : null;
    case "panificacao": return qualified("padeiro") ? "padeiro" : null;
    case "culinaria": return qualified("cozinheiro") ? "cozinheiro" : null;
    case "vendas": case "atendimento": return qualified("vendedor") ? "vendedor" : null;
    case "marcenaria": case "carpintaria":
      if (qualified("engenheiro")) return "engenheiro";
      return qualified("artesao") ? "artesao" : null;
    case "operar-usina": return qualified("engenheiro") ? "engenheiro" : null;
    case "estoque": return qualified("contador") ? "contador" : null;
    default: return null;
  }
}

// --- Moradia: sair da casa dos pais (v0.8.0, Fase 2) ---

export const LEAVE_HOME_MIN_AGE = 18;
/** Adulto solteiro só sai com 22+ anos e emprego (regra simples desta fase). */
export const LEAVE_HOME_SINGLE_MIN_AGE = 22;

export interface MoveOutDecision {
  ageYears: number;
  /** Mora com pelo menos um dos pais vivo na mesma casa. */
  livesWithParent: boolean;
  /** Tem parceiro/a vivo/a na mesma casa. */
  hasPartnerHere: boolean;
  hasJob: boolean;
}

/**
 * Pode sair da casa dos pais? Casal jovem (18+) sai junto; solteiro precisa
 * de 22+ anos e emprego. Menor nunca sai; quem já saiu não sai de novo
 * (o chamador checa `movedOutDay`).
 */
export function shouldMoveOut(decision: MoveOutDecision): boolean {
  if (!decision.livesWithParent) return false;
  if (decision.ageYears < LEAVE_HOME_MIN_AGE) return false;
  if (decision.hasPartnerHere) return true;
  return decision.ageYears >= LEAVE_HOME_SINGLE_MIN_AGE && decision.hasJob;
}

/**
 * Casa de destino da mudança: a outra casa menos ocupada que ainda tenha
 * vaga para `movers` pessoas (limite MAX_HOUSEHOLD_SIZE por casa).
 * Desempate determinístico pela ordem da lista. Null = nenhuma casa com vaga.
 */
export function pickMoveOutHouse(
  houses: readonly { id: string }[],
  occupancyByHouse: ReadonlyMap<string, number>,
  currentHomeId: string,
  movers: number,
  capacityByHouse?: ReadonlyMap<string, number>,
): string | null {
  let best: string | null = null;
  let bestOccupancy = Infinity;
  for (const house of houses) {
    if (house.id === currentHomeId) continue;
    const occupancy = occupancyByHouse.get(house.id) ?? 0;
    // Prédios com andares (v0.28.0) têm capacidade maior por moradia.
    const capacity = capacityByHouse?.get(house.id) ?? MAX_HOUSEHOLD_SIZE;
    if (occupancy + movers > capacity) continue;
    if (occupancy < bestOccupancy) {
      best = house.id;
      bestOccupancy = occupancy;
    }
  }
  return best;
}

// --- Aparência única determinística (v0.8.0, arte/personalização) ---

export interface Appearance {
  /** Índice 0–4 na paleta de tons de pele do cliente. */
  skinTone: number;
  /** Índice 0–5 na paleta de cores de cabelo do cliente. */
  hairColor: number;
  /** 0 = sem acessório, 1 = boné, 2 = chapéu, 3 = óculos (leitura visual simples). */
  accessory: number;
  /** Escala de altura 0,92–1,08 derivada do id. */
  heightScale: number;
  /** Corte de cabelo do kit da Fase E (capacete, não esfera). */
  haircut: HaircutId;
  /** Porte do corpo: magro, médio ou forte (muda a largura do tronco). */
  build: BuildId;
}

/** Cortes de cabelo do kit (Fase E, §8.2): cada um é uma malha-capacete
 *  própria que veste o crânio por fora, com volume próprio. */
export type HaircutId = "curto" | "medio" | "longo" | "coque" | "careca" | "grisalho";

export const HAIRCUT_LABELS: Record<HaircutId, string> = {
  curto: "curto",
  medio: "médio",
  longo: "longo",
  coque: "coque",
  careca: "careca",
  grisalho: "grisalho",
};

/** Porte do corpo. */
export type BuildId = "magro" | "medio" | "forte";

export const BUILD_LABELS: Record<BuildId, string> = {
  magro: "magro",
  medio: "médio",
  forte: "forte",
};

/** Corte determinístico por pessoa: 60+ vira grisalho (regra antiga do
 *  cabelo cinza vira corte); criança quase nunca é careca nem de coque. */
export function haircutForId(id: string, ageYears: number): HaircutId {
  if (ageYears >= 60) return "grisalho";
  const roll = hashString(`${id}:haircut`) % 10;
  if (ageYears < 13) return roll < 5 ? "curto" : roll < 8 ? "medio" : "longo";
  if (roll < 4) return "curto";
  if (roll < 6) return "medio";
  if (roll < 8) return "longo";
  if (roll < 9) return sexForId(id) === "F" ? "coque" : "curto";
  return "careca";
}

/**
 * Aparência estável por pessoa: mesma pessoa (mesmo id) sempre tem o mesmo
 * tom de pele, cabelo e acessório, em qualquer mundo e carregamento.
 * Filhos não herdam aqui ainda (fica para a fatia de kit de roupas).
 */
export function appearanceForId(id: string): Appearance {
  const h = hashString(id);
  return {
    skinTone: h % 5,
    hairColor: (h >>> 3) % 6,
    accessory: (h >>> 6) % 4,
    heightScale: 0.92 + ((h >>> 9) % 17) / 100,
    haircut: haircutForId(id, 30),
    build: (["magro", "medio", "forte"] as const)[(h >>> 12) % 3],
  };
}

/**
 * Herança de traços (Fase E, §8.2): o filho herda pele e cabelo dos pais
 * com variação — tom de pele é a média dos pais ±1 passo, cor de cabelo é
 * a de um dos pais (ou a mistura ±1) e o porte segue um dos pais. Sem pais
 * conhecidos, cai na aparência determinística do id. A variação vem do id
 * do filho, então o mesmo filho sempre herda os mesmos traços.
 */
export function inheritedAppearanceForId(
  id: string,
  ageYears: number,
  parents: readonly Appearance[],
): Appearance {
  const base = appearanceForId(id);
  if (parents.length === 0) return { ...base, haircut: haircutForId(id, ageYears) };
  const variation = (hashString(`${id}:inherit`) % 3) - 1; // -1, 0 ou +1
  const skinAvg = parents.reduce((sum, parent) => sum + parent.skinTone, 0) / parents.length;
  const hairAvg = parents.reduce((sum, parent) => sum + parent.hairColor, 0) / parents.length;
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.round(value)));
  return {
    ...base,
    skinTone: clamp(skinAvg + variation, 4),
    hairColor: clamp(hairAvg + (variation === 0 ? 0 : variation), 5),
    build: parents[hashString(`${id}:inherit-build`) % parents.length].build,
    haircut: haircutForId(id, ageYears),
  };
}

// --- Faculdade, curso técnico e profissões (v0.9.0, Fase 2) ---

export const HIGHER_ED_MIN_AGE = 18;
export const HIGHER_ED_MAX_AGE = 24;
export const HIGHER_ED_START_HOUR = 13;
export const HIGHER_ED_END_HOUR = 17;
/** Dias frequentados para concluir o curso técnico (2 anos) e a faculdade (4 anos). */
export const TECNICO_COMPLETION_DAYS = 730;
export const FACULDADE_COMPLETION_DAYS = 1460;

export type HigherTrack = "nenhum" | "tecnico" | "faculdade";
export type ProfessionId = "ajudante" | "operador" | "tecnico" | "especialista" | "pedreiro";

export const PROFESSION_LABELS: Record<ProfessionId, string> = {
  ajudante: "ajudante",
  operador: "operador(a)",
  tecnico: "técnico(a)",
  especialista: "especialista",
  pedreiro: "pedreiro(a)",
};

export const HIGHER_TRACK_LABELS: Record<HigherTrack, string> = {
  nenhum: "",
  tecnico: "curso técnico",
  faculdade: "faculdade",
};

/** Trilha determinística por pessoa: ~40% curso técnico, ~60% faculdade. */
export function higherTrackForId(id: string): Exclude<HigherTrack, "nenhum"> {
  return hashString(`${id}:higher`) % 5 < 2 ? "tecnico" : "faculdade";
}

export const higherCompletionDays = (track: HigherTrack) =>
  track === "tecnico" ? TECNICO_COMPLETION_DAYS
  : track === "faculdade" ? FACULDADE_COMPLETION_DAYS
  : Number.POSITIVE_INFINITY;

export const isHigherEdCompleted = (track: HigherTrack, higherDays: number) =>
  track !== "nenhum" && higherDays >= higherCompletionDays(track);

export interface HigherEdState {
  ageYears: number;
  educationLevel: EducationLevelName;
  higherTrack: HigherTrack;
  higherDays: number;
}

/** Matrícula: 18–24 anos com o médio concluído (que já exige frequência suficiente). */
export function canEnrollHigherEd(state: {
  ageYears: number;
  educationLevel: EducationLevelName;
}): boolean {
  return state.ageYears >= HIGHER_ED_MIN_AGE
    && state.ageYears <= HIGHER_ED_MAX_AGE
    && state.educationLevel === "concluido";
}

/** Está cursando (sem olhar o relógio): matriculado, não concluiu e na janela de idade. */
export const isEnrolledHigherEd = (state: HigherEdState) =>
  state.higherTrack !== "nenhum"
  && !isHigherEdCompleted(state.higherTrack, state.higherDays)
  && state.ageYears >= HIGHER_ED_MIN_AGE
  && state.ageYears <= HIGHER_ED_MAX_AGE;

/** É hora da aula de faculdade/técnico para esta pessoa (13h–17h)? */
export const isHigherEdTime = (state: HigherEdState, hour: number) =>
  isEnrolledHigherEd(state) && hour >= HIGHER_ED_START_HOUR && hour < HIGHER_ED_END_HOUR;

/** Reformas concluídas como pedreiro para virar pedreiro formal (v0.39.0). */
export const PEDREIRO_FORMALIZATION_RENOVATIONS = 3;

/**
 * Profissão derivada da escolaridade — com formalização do pedreiro (v0.39.0,
 * Fase 3): faculdade concluída → especialista, técnico concluído → técnico,
 * médio concluído → operador, resto → ajudante. Quem concluiu 3 reformas
 * como pedreiro sem diploma de técnico/faculdade vira pedreiro formal
 * (ofício reconhecido pela experiência); o diploma mantém precedência sobre
 * o ofício, então técnico/especialista nunca viram pedreiro por obra.
 */
export function professionFor(state: {
  educationLevel: EducationLevelName;
  higherTrack: HigherTrack;
  higherDays: number;
  builderRenovations?: number;
}): ProfessionId {
  if (isHigherEdCompleted(state.higherTrack, state.higherDays)) {
    return state.higherTrack === "faculdade" ? "especialista" : "tecnico";
  }
  if ((state.builderRenovations ?? 0) >= PEDREIRO_FORMALIZATION_RENOVATIONS) {
    return "pedreiro";
  }
  return state.educationLevel === "concluido" ? "operador" : "ajudante";
}

/** A profissão é o ofício formal de pedreiro (não só quem faz a obra)? */
export const isFormalBuilder = (profession: ProfessionId) => profession === "pedreiro";

/** Multiplicador de salário (e de velocidade de máquina) por profissão; ajudante é a base. Pedreiro formal fica entre operador e técnico. */
export function wageMultiplierForProfession(profession: ProfessionId): number {
  switch (profession) {
    case "tecnico": return 1.35;
    case "especialista": return 1.7;
    case "pedreiro": return 1.2;
    case "operador": return 1;
    default: return 0.85;
  }
}

/** Salário ao mudar de profissão: escala pela razão dos multiplicadores. */
export function wageAfterProfessionChange(
  currentWage: number,
  from: ProfessionId,
  to: ProfessionId,
): number {
  if (!(currentWage > 0)) return currentWage;
  return Math.max(1, Math.round(
    currentWage * wageMultiplierForProfession(to) / wageMultiplierForProfession(from),
  ));
}

/**
 * Trajetória presumida na migração de saves antigos (sem inventar diploma para
 * quem não concluiu o médio): quem já passou da janela (25+) pode ter concluído
 * técnico/faculdade conforme o id; quem está na janela (18–24) entra cursando
 * com dias proporcionais à idade.
 */
// --- Vagas e mercado de trabalho (v0.10.0, Fase 2) ---

export const PROFESSION_TIERS: Record<ProfessionId, number> = {
  ajudante: 0,
  operador: 1,
  pedreiro: 1,
  tecnico: 2,
  especialista: 3,
};

/** Nível da profissão: ajudante 0 < operador/pedreiro 1 < técnico 2 < especialista 3. Pedreiro formal atende aos postos de operador. */
export const professionTier = (profession: ProfessionId) => PROFESSION_TIERS[profession];

/** A profissão atende à exigência mínima do posto? (nível igual ou acima serve). */
export const meetsProfessionRequirement = (profession: ProfessionId, required: ProfessionId) =>
  professionTier(profession) >= professionTier(required);

export interface HireCandidate {
  id: string;
  profession: ProfessionId;
  ambition: number;
}

/**
 * Escolha determinística de contratação: entre quem atende à exigência,
 * prefere o menor nível que serve (preserva técnico/especialista para os
 * postos mais exigentes); desempate por ambição (maior primeiro) e id.
 * Ninguém desqualificado é escolhido; sem candidato, retorna null.
 */
export function pickHire(
  candidates: readonly HireCandidate[],
  required: ProfessionId,
): HireCandidate | null {
  let best: HireCandidate | null = null;
  for (const candidate of candidates) {
    if (!meetsProfessionRequirement(candidate.profession, required)) continue;
    if (!best) { best = candidate; continue; }
    const tierDiff = professionTier(candidate.profession) - professionTier(best.profession);
    if (tierDiff < 0
      || (tierDiff === 0 && candidate.ambition > best.ambition)
      || (tierDiff === 0 && candidate.ambition === best.ambition && candidate.id < best.id)) {
      best = candidate;
    }
  }
  return best;
}

/** Salário/hora ao contratar (ou mudar de fábrica): base por ambição × multiplicador da profissão. */
export function hiringWageFor(ambition: number, profession: ProfessionId): number {
  return Math.max(1, Math.round((11 + Math.round(ambition * 5)) * wageMultiplierForProfession(profession)));
}

// --- Relacionamentos entre casas (v0.11.0, Fase 2) ---

export const RELATIONSHIP_MIN_AGE = 18;
/** Ciclo da rolagem de namoro: cada par elegível tem seu dia a cada 365 dias. */
export const DATING_ROLL_DAYS = 365;
/** Ciclo da rolagem de separação: um dia de risco a cada 3650 dias por casal. */
export const SEPARATION_ROLL_DAYS = 3650;

export interface DatingPerson {
  id: string;
  sex: "F" | "M";
  ageYears: number;
  alive: boolean;
  partnerId?: string;
  parentIds: readonly string[];
  homeId: string;
}

/** Chave estável do casal (ordem dos ids não importa). */
export function coupleKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}

/**
 * Parentes não namoram: pai/mãe com filho(a) e irmãos (inclusive meio-irmãos,
 * que compartilham um dos pais) estão fora.
 */
export function areRelatives(a: DatingPerson, b: DatingPerson): boolean {
  if (a.id === b.id) return true;
  if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
  return a.parentIds.some((parentId) => b.parentIds.includes(parentId));
}

/**
 * Podem formar casal? Ambos vivos, adultos (18+), solteiros, sexos diferentes
 * (regra F+M desta fase, a mesma dos nascimentos) e sem parentesco. Casas
 * diferentes são permitidas — é o namoro entre casas desta fatia.
 */
export function canFormCouple(a: DatingPerson, b: DatingPerson): boolean {
  if (!a.alive || !b.alive) return false;
  if (a.ageYears < RELATIONSHIP_MIN_AGE || b.ageYears < RELATIONSHIP_MIN_AGE) return false;
  if (a.partnerId || b.partnerId) return false;
  if (a.sex === b.sex) return false;
  return !areRelatives(a, b);
}

/**
 * Dia de namoro determinístico do par: exatamente um dia a cada 365 dias
 * (o passo 137 é coprimo com 365, então o resíduo varre o ciclo inteiro).
 * Mesmo par + mesmo dia = mesmo resultado, sempre.
 */
export function datingDueToday(idA: string, idB: string, day: number): boolean {
  return (hashString(coupleKey(idA, idB)) + day * 137) % DATING_ROLL_DAYS === 0;
}

/**
 * Dia de separação determinístico do casal: um dia a cada 3650 dias
 * (o passo 149 é coprimo com 3650 e diferente do passo do namoro, para o dia
 * de separação não cair sempre no dia de namoro do mesmo par).
 * Separação é rara por desenho desta fase.
 */
export function separationDueToday(idA: string, idB: string, day: number): boolean {
  return (hashString(coupleKey(idA, idB)) + day * 149) % SEPARATION_ROLL_DAYS === 0;
}

export interface DatingCandidate {
  id: string;
  sex: "F" | "M";
  ageYears: number;
  alive: boolean;
  partnerId?: string;
  parentIds: readonly string[];
  homeId: string;
}

/**
 * Candidato a namoro para hoje: entre os solteiros elegíveis (canFormCouple),
 * o primeiro (ordem da lista, que o chamador mantém determinística) cujo dia
 * de namoro com esta pessoa cai hoje. Null = ninguém novo hoje.
 */
export function pickDatingPartner(
  person: DatingCandidate,
  singles: readonly DatingCandidate[],
  day: number,
): DatingCandidate | null {
  for (const candidate of singles) {
    if (candidate.id === person.id) continue;
    if (!canFormCouple(person, candidate)) continue;
    if (datingDueToday(person.id, candidate.id, day)) return candidate;
  }
  return null;
}

export function presumedHigherEd(
  id: string,
  ageYears: number,
  educationLevel: EducationLevelName,
): { track: HigherTrack; days: number } {
  if (educationLevel !== "concluido" || ageYears < HIGHER_ED_MIN_AGE) {
    return { track: "nenhum", days: 0 };
  }
  const track = higherTrackForId(id);
  if (ageYears > HIGHER_ED_MAX_AGE) {
    const roll = hashString(`${id}:higher-done`) % 4;
    if (roll === 0) return { track: "faculdade", days: FACULDADE_COMPLETION_DAYS };
    if (roll === 1) return { track: "tecnico", days: TECNICO_COMPLETION_DAYS };
    return { track: "nenhum", days: 0 };
  }
  const days = Math.min((ageYears - HIGHER_ED_MIN_AGE) * 365, higherCompletionDays(track));
  return { track, days };
}

// --- Kit de roupas combinável (v0.12.0, RF-29) ---

/** Estilos de roupa desta fase; escolar/trabalho vêm da rotina da pessoa. */
export type OutfitStyle = "basico" | "trabalho" | "social" | "esportivo" | "escolar" | "festa";

/** Qualidade da peça: dura mais e custa mais conforme a qualidade. */
export type OutfitQuality = "simples" | "boa" | "fina";

export const OUTFIT_STYLE_LABELS: Record<OutfitStyle, string> = {
  basico: "básica",
  trabalho: "de trabalho",
  social: "social",
  esportivo: "esportiva",
  escolar: "escolar",
  festa: "de festa",
};

/** Tamanhos das paletas de cor do cliente (índices de top/bottom/shoes). */
export const OUTFIT_TOP_COLORS = 8;
export const OUTFIT_BOTTOM_COLORS = 8;
export const OUTFIT_SHOE_COLORS = 6;

/** Peça de cima do kit (Fase E): cada tipo é uma malha própria. */
export type TopKind = "camiseta" | "camisa" | "vestido" | "uniforme" | "moletom";
/** Peça de baixo do kit. */
export type BottomKind = "calca" | "shorts" | "saia" | "jeans";
/** Sapato do kit: volume no pé, não caixa dentro da perna. */
export type ShoeKind = "tenis" | "sapato" | "bota" | "sandália";
/** Casaco do kit: camada extra, maior que a camisa. */
export type CoatKind = "nenhum" | "jaqueta" | "casaco" | "colete";
/** Chapéu do kit como peça (o acessório 1/2 antigo vira peça aqui). */
export type HatKind = "nenhum" | "bone" | "chapeu" | "touca";
/** Estampa do kit. */
export type OutfitPattern = "liso" | "listras" | "xadrez" | "bolinhas";

export const OUTFIT_TOP_KINDS: TopKind[] = ["camiseta", "camisa", "vestido", "uniforme", "moletom"];
export const OUTFIT_BOTTOM_KINDS: BottomKind[] = ["calca", "shorts", "saia", "jeans"];
export const OUTFIT_SHOE_KINDS: ShoeKind[] = ["tenis", "sapato", "bota", "sandália"];
export const OUTFIT_COAT_KINDS: CoatKind[] = ["nenhum", "jaqueta", "casaco", "colete"];
export const OUTFIT_HAT_KINDS: HatKind[] = ["nenhum", "bone", "chapeu", "touca"];
export const OUTFIT_PATTERNS: OutfitPattern[] = ["liso", "listras", "xadrez", "bolinhas"];

export interface Outfit {
  /** Índice 0–7 na paleta de parte de cima do cliente. */
  top: number;
  /** Índice 0–7 na paleta de parte de baixo do cliente. */
  bottom: number;
  /** Índice 0–5 na paleta de sapato do cliente. */
  shoes: number;
  style: OutfitStyle;
  quality: OutfitQuality;
  /** Dias de uso do conjunto atual (desgaste diário). */
  wearDays: number;
  /** Quantas vezes a pessoa já trocou de conjunto (0 = o primeiro). */
  generation: number;
  /** Kit da Fase E: peças, casaco, chapéu e estampa do conjunto. */
  topKind: TopKind;
  bottomKind: BottomKind;
  shoeKind: ShoeKind;
  coat: CoatKind;
  hat: HatKind;
  pattern: OutfitPattern;
}

export interface OutfitContext {
  ageYears: number;
  hasJob: boolean;
}

/**
 * Conjunto determinístico por pessoa + geração: mesma pessoa (mesmo id) e
 * mesma geração sempre geram a mesma combinação de peças/cores/estilo/
 * qualidade, em qualquer mundo e carregamento. O estilo segue a rotina:
 * 6–17 anos usa escolar; quem trabalha usa trabalho; o resto varia por id.
 */
export function outfitForId(id: string, generation: number, context: OutfitContext): Outfit {
  const seed = `${id}:outfit:${generation}`;
  const h = hashString(seed);
  let style: OutfitStyle;
  if (context.ageYears >= SCHOOL_MIN_AGE && context.ageYears <= SCHOOL_MAX_AGE) {
    style = "escolar";
  } else if (context.hasJob && context.ageYears >= WORK_MIN_AGE && context.ageYears < RETIREMENT_AGE) {
    style = "trabalho";
  } else {
    const styles: OutfitStyle[] = ["basico", "social", "esportivo", "festa"];
    style = styles[(h >>> 12) % styles.length];
  }
  const qualityRoll = (h >>> 16) % 10;
  const quality: OutfitQuality = qualityRoll < 5 ? "simples" : qualityRoll < 9 ? "boa" : "fina";
  // Kit da Fase E: peça de cima/baixo/sapato por estilo (trabalho usa
  // uniforme, escolar usa camiseta+calça, festa pode usar vestido/saia),
  // casaco em ~1/3 dos conjuntos, chapéu em ~1/4, estampa em ~1/2.
  const topKind: TopKind = style === "trabalho" ? "uniforme"
    : style === "festa" && (h >>> 18) % 3 === 0 ? "vestido"
    : style === "esportivo" ? "moletom"
    : (h >>> 18) % 3 === 0 ? "camisa" : "camiseta";
  const bottomKind: BottomKind = topKind === "vestido" ? "saia"
    : style === "esportivo" ? "shorts"
    : (h >>> 20) % 4 === 0 ? "jeans" : "calca";
  const shoeKind: ShoeKind = style === "esportivo" || style === "escolar" ? "tenis"
    : style === "social" || style === "festa" ? "sapato"
    : (h >>> 22) % 5 === 0 ? "bota" : (h >>> 22) % 5 === 1 ? "sandália" : "tenis";
  const coat: CoatKind = (h >>> 24) % 3 === 0
    ? (["jaqueta", "casaco", "colete"] as const)[(h >>> 26) % 3] : "nenhum";
  const hat: HatKind = (h >>> 28) % 4 === 0
    ? (["bone", "chapeu", "touca"] as const)[(h >>> 29) % 3] : "nenhum";
  const pattern: OutfitPattern = (h >>> 30) % 2 === 0 ? "liso"
    : OUTFIT_PATTERNS[1 + ((h >>> 31) % 3)];
  return {
    top: h % OUTFIT_TOP_COLORS,
    bottom: (h >>> 3) % OUTFIT_BOTTOM_COLORS,
    shoes: (h >>> 6) % OUTFIT_SHOE_COLORS,
    style,
    quality,
    wearDays: 0,
    generation,
    topKind,
    bottomKind,
    shoeKind,
    coat,
    hat,
    pattern,
  };
}

/** Durabilidade em dias de uso por qualidade: simples 1 ano, boa 2, fina 3. */
export function outfitDurabilityDays(quality: OutfitQuality): number {
  switch (quality) {
    case "fina": return 1095;
    case "boa": return 730;
    default: return 365;
  }
}

/** O conjunto já gastou (precisa de reposição)? */
export const outfitNeedsReplacement = (outfit: Outfit) =>
  outfit.wearDays >= outfitDurabilityDays(outfit.quality);

/** Custo de um conjunto novo: base por qualidade, com prêmio social/festa. */
export function outfitCost(outfit: Outfit): number {
  const base = outfit.quality === "fina" ? 120 : outfit.quality === "boa" ? 60 : 30;
  return outfit.style === "social" || outfit.style === "festa" ? Math.round(base * 1.5) : base;
}

/** Desgaste presumido na migração de saves antigos (0–364 dias, por id). */
export function presumedOutfitWearDays(id: string): number {
  return hashString(`${id}:outfit-wear`) % 365;
}

/**
 * Normaliza o conjunto guardado no save (correção pós-revisão da Fase F):
 * saves criados antes do kit da Fase E guardam só `top/bottom/shoes` +
 * `style/quality/wearDays/generation` — sem `topKind/bottomKind/shoeKind/
 * coat/hat/pattern` — e o HUD lia esses campos como `undefined`. Os
 * campos que faltam são derivados do id + geração (o mesmo conjunto que
 * `outfitForId` geraria); os campos presentes no save são preservados
 * (cor, estilo, qualidade e desgaste não mudam na migração).
 */
export function normalizeOutfit(
  raw: unknown,
  id: string,
  context: OutfitContext,
): Outfit {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Partial<Outfit>;
  const generation = typeof saved.generation === "number" && saved.generation >= 0
    ? Math.floor(saved.generation) : 0;
  const derived = outfitForId(id, generation, context);
  return {
    ...derived,
    ...saved,
    top: typeof saved.top === "number" ? saved.top : derived.top,
    bottom: typeof saved.bottom === "number" ? saved.bottom : derived.bottom,
    shoes: typeof saved.shoes === "number" ? saved.shoes : derived.shoes,
    style: saved.style ?? derived.style,
    quality: saved.quality ?? derived.quality,
    wearDays: typeof saved.wearDays === "number" && saved.wearDays >= 0
      ? Math.floor(saved.wearDays) : presumedOutfitWearDays(id),
    generation,
    topKind: saved.topKind ?? derived.topKind,
    bottomKind: saved.bottomKind ?? derived.bottomKind,
    shoeKind: saved.shoeKind ?? derived.shoeKind,
    coat: saved.coat ?? derived.coat,
    hat: saved.hat ?? derived.hat,
    pattern: saved.pattern ?? derived.pattern,
  };
}

// --- Desempenho, promoção e negociação salarial (v0.19.0, Fase 1 restante) ---

/** A cada quantos dias o empregado passa por revisão de desempenho. */
export const PERFORMANCE_REVIEW_DAYS = 90;

export type PerformanceBand = "excelente" | "bom" | "regular" | "ruim" | "critico";

export const PERFORMANCE_BAND_LABELS: Record<PerformanceBand, string> = {
  excelente: "excelente",
  bom: "bom",
  regular: "regular",
  ruim: "ruim",
  critico: "crítico",
};

export interface PerformanceInput {
  diligence: number;
  health: number;
  /** Dias trabalhados desde a última revisão. */
  workedDays: number;
  /** Dias de falta ("matou o trabalho") desde a última revisão. */
  skippedDays: number;
}

/**
 * Nota de desempenho 0–100 da revisão: diligência (até 45 pts) + saúde
 * (até 30 pts) + presença (até 25 pts). Sem dias registrados no período,
 * a presença conta como neutra (0,6) — ninguém é punido por falta de dado.
 */
export function performanceScoreFor(input: PerformanceInput): number {
  const total = input.workedDays + input.skippedDays;
  const attendance = total > 0 ? input.workedDays / total : 0.6;
  const score = input.diligence * 45 + input.health * 0.3 + attendance * 25;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export const performanceBandFor = (score: number): PerformanceBand =>
  score >= 80 ? "excelente"
  : score >= 65 ? "bom"
  : score >= 45 ? "regular"
  : score >= 25 ? "ruim"
  : "critico";

/**
 * Desempenho presumido na migração/contratação inicial: mesma base da nota,
 * com presença neutra e uma variação determinística de ±10 pelo id.
 */
export function presumedPerformanceForId(id: string, diligence: number, health: number): number {
  const variation = (hashString(`${id}:performance`) % 21) - 10;
  const base = performanceScoreFor({ diligence, health, workedDays: 0, skippedDays: 0 });
  return Math.max(0, Math.min(100, base + variation));
}

export type PerformanceReviewKind =
  | "promocao" | "aumento-negociado" | "mantido"
  | "advertencia" | "rebaixamento-salarial" | "demissao";

export interface PerformanceReviewOutcome {
  kind: PerformanceReviewKind;
  /** Multiplicador aplicado ao salário atual (1 = sem mudança; 0 na demissão). */
  wageFactor: number;
  /** Advertências consecutivas depois desta revisão. */
  nextWarnings: number;
  fired: boolean;
}

/**
 * Resultado puro de uma revisão:
 * - nota ≥ 80: promoção (+10% de salário, advertências zeradas);
 * - nota 65–79 com ambição ≥ 0,55: negociação salarial aceita (+5%);
 * - nota ≥ 45 (sem negociação): mantido, advertências zeradas;
 * - nota < 45: advertência; a 2ª seguida rebaixa o salário (−10%) e a 3ª
 *   seguida demite (o posto volta ao mercado diário).
 */
export function performanceReviewFor(
  score: number,
  ambition: number,
  consecutiveWarnings: number,
): PerformanceReviewOutcome {
  if (score >= 80) return { kind: "promocao", wageFactor: 1.1, nextWarnings: 0, fired: false };
  if (score >= 65) {
    return ambition >= 0.55
      ? { kind: "aumento-negociado", wageFactor: 1.05, nextWarnings: 0, fired: false }
      : { kind: "mantido", wageFactor: 1, nextWarnings: 0, fired: false };
  }
  if (score >= 45) return { kind: "mantido", wageFactor: 1, nextWarnings: 0, fired: false };
  const nextWarnings = Math.max(0, consecutiveWarnings) + 1;
  if (nextWarnings >= 3) return { kind: "demissao", wageFactor: 0, nextWarnings, fired: true };
  if (nextWarnings === 2) return { kind: "rebaixamento-salarial", wageFactor: 0.9, nextWarnings, fired: false };
  return { kind: "advertencia", wageFactor: 1, nextWarnings, fired: false };
}

// --- Candidatura espontânea, prova e turno (v0.20.0, Fase 1 restante) ---

/** Turnos de trabalho: manhã é o turno clássico (8h–17h) dos que já trabalham. */
export type ShiftId = "manha" | "tarde" | "noite";

export const SHIFT_LABELS: Record<ShiftId, string> = {
  manha: "manhã (8h–17h)",
  tarde: "tarde (11h–19h)",
  noite: "noite (19h–3h)",
};

export const SHIFT_WINDOWS: Record<ShiftId, { start: number; end: number }> = {
  manha: { start: 8, end: 17 },
  tarde: { start: 11, end: 19 },
  // A noite atravessa a meia-noite: 19h–3h.
  noite: { start: 19, end: 3 },
};

/** Prêmio salarial do turno sobre o salário de contratação (manhã = base). */
export const SHIFT_WAGE_PREMIUM: Record<ShiftId, number> = {
  manha: 1,
  tarde: 1.1,
  noite: 1.25,
};

/**
 * Turno determinístico por pessoa + fábrica: ~60% manhã, ~30% tarde,
 * ~10% noite. Mesma pessoa na mesma fábrica sempre cai no mesmo turno.
 */
export function shiftForId(id: string, factoryId: string): ShiftId {
  const roll = hashString(`${id}:shift:${factoryId}`) % 10;
  if (roll < 6) return "manha";
  if (roll < 9) return "tarde";
  return "noite";
}

export const isShiftId = (value: unknown): value is ShiftId =>
  value === "manha" || value === "tarde" || value === "noite";

/** A hora cai dentro da janela do turno? (noite atravessa a meia-noite) */
export function isShiftWorkTime(shift: ShiftId, hour: number): boolean {
  const { start, end } = SHIFT_WINDOWS[shift];
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

/** Horas decorridas desde o início do turno (0–23, com virada de meia-noite). */
export function hoursIntoShift(shift: ShiftId, hour: number): number {
  const start = SHIFT_WINDOWS[shift].start;
  return ((hour - start) % 24 + 24) % 24;
}

/** Salário de contratação já com o prêmio do turno. */
export function wageForShift(baseWage: number, shift: ShiftId): number {
  return Math.max(1, Math.round(baseWage * SHIFT_WAGE_PREMIUM[shift]));
}

/** Ciclo da candidatura espontânea: cada pessoa se candidata ~1 dia a cada 3. */
export const APPLICATION_ROLL_DAYS = 3;
/** Dias de espera após reprovar na prova antes de poder se candidatar de novo. */
export const EXAM_COOLDOWN_DAYS = 30;

/**
 * Dia de candidatura determinístico: exatamente um dia a cada 3 dias por
 * pessoa (o passo 97 é coprimo com 3, então o resíduo varre o ciclo).
 * Desempregado procura vaga sozinho — sem o observador precisar clicar.
 */
export function applicationDueToday(id: string, day: number): boolean {
  return (hashString(id) + day * 97) % APPLICATION_ROLL_DAYS === 0;
}

/** Nota mínima da prova por exigência do posto. */
export function examThresholdFor(required: ProfessionId): number {
  switch (required) {
    case "especialista": return 70;
    case "tecnico": return 60;
    case "operador": return 50;
    default: return 35;
  }
}

export interface ExamInput {
  id: string;
  factoryId: string;
  /** Dia absoluto da candidatura (a rolagem muda a cada nova tentativa). */
  day: number;
  diligence: number;
  profession: ProfessionId;
  requiredProfession: ProfessionId;
}

/**
 * Nota da prova simplificada (0–100): diligência (até 50 pts) + vantagem da
 * profissão sobre a exigência (±10 por nível) + rolagem do dia (0–14) +
 * base 20. Determinística para a mesma tentativa (pessoa+fábrica+dia);
 * reprovar e tentar de novo após o cooldown rola um dia novo.
 */
export function examScoreFor(input: ExamInput): number {
  const roll = hashString(`${input.id}:exam:${input.factoryId}:${input.day}`) % 15;
  const tierBonus = (professionTier(input.profession) - professionTier(input.requiredProfession)) * 10;
  const score = input.diligence * 50 + tierBonus + roll + 20;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export const examPassed = (score: number, required: ProfessionId) =>
  score >= examThresholdFor(required);

/** Passou na prova com limiar ajustado (v0.63.0: reputação da fábrica). */
export const examPassedAt = (score: number, threshold: number) => score >= threshold;

// --- Proporções por idade e perfil de animação (Fase E, §8.2) ---

/** Faixa etária do boneco: altura e proporções próprias, não só scale.y. */
export type AgeGroup = "crianca" | "adolescente" | "adulto" | "idoso";

export function ageGroupForAge(ageYears: number): AgeGroup {
  if (ageYears < 13) return "crianca";
  if (ageYears < 18) return "adolescente";
  if (ageYears < 65) return "adulto";
  return "idoso";
}

export interface BodyProportions {
  /** Altura total em metros. */
  height: number;
  /** Raio da cabeça em metros. */
  headRadius: number;
  /** Altura do quadril (pivô das pernas) em metros. */
  hipHeight: number;
  /** Altura do ombro (pivô dos braços) em metros. */
  shoulderHeight: number;
  /** Meia-largura do tronco em metros (por porte). */
  torsoHalfWidth: number;
  /** Altura do tronco em metros. */
  torsoHeight: number;
  /** Profundidade do tronco em metros. */
  torsoDepth: number;
  /** Comprimento da perna (quadril→tornozelo) em metros. */
  legLength: number;
  /** Comprimento do braço (ombro→pulso) em metros. */
  armLength: number;
  /** Raio da perna / do braço em metros. */
  legRadius: number;
  armRadius: number;
}

/**
 * Proporções por idade e porte, em metros reais (escala única 1u = 1 m).
 * Criança tem cabeça proporcionalmente maior e pernas mais curtas; idoso
 * é um pouco mais baixo e curvado (ombro 3 cm mais baixo); adolescente
 * fica entre criança e adulto. O porte alarga/estreita o tronco em ±15%.
 */
export function proportionsForAge(ageYears: number, build: BuildId = "medio"): BodyProportions {
  const group = ageGroupForAge(ageYears);
  const base: Record<AgeGroup, Omit<BodyProportions, "torsoHalfWidth">> = {
    crianca: { height: 1.15, headRadius: 0.115, hipHeight: 0.55, shoulderHeight: 0.98, torsoHeight: 0.38, torsoDepth: 0.16, legLength: 0.5, armLength: 0.42, legRadius: 0.055, armRadius: 0.045 },
    adolescente: { height: 1.55, headRadius: 0.115, hipHeight: 0.78, shoulderHeight: 1.32, torsoHeight: 0.48, torsoDepth: 0.19, legLength: 0.72, armLength: 0.58, legRadius: 0.065, armRadius: 0.05 },
    adulto: { height: 1.72, headRadius: 0.12, hipHeight: 0.88, shoulderHeight: 1.47, torsoHeight: 0.52, torsoDepth: 0.21, legLength: 0.82, armLength: 0.64, legRadius: 0.075, armRadius: 0.055 },
    idoso: { height: 1.64, headRadius: 0.12, hipHeight: 0.84, shoulderHeight: 1.38, torsoHeight: 0.5, torsoDepth: 0.21, legLength: 0.78, armLength: 0.62, legRadius: 0.07, armRadius: 0.05 },
  };
  const picked = base[group];
  const widthFactor = build === "magro" ? 0.85 : build === "forte" ? 1.15 : 1;
  return { ...picked, torsoHalfWidth: 0.16 * widthFactor };
}

/** Gesto de trabalho por profissão (Fase E): o que os braços fazem. */
export type WorkGesture = "martelar" | "assar" | "ensinar" | "cuidar" | "vender" | "colher" | "operar" | "geral";

export function workGestureForProfession(profession: ProfessionId): WorkGesture {
  switch (profession) {
    case "pedreiro": return "martelar";
    case "tecnico": return "operar";
    case "especialista": return "ensinar";
    default: return "geral";
  }
}

/** Modo de animação do boneco (Fase E, §8.2.5). */
export type AnimationMode = "parado" | "andar" | "carregar" | "trabalhar" | "cansado";

export interface AnimationProfile {
  /** Passos por segundo ao andar. */
  stepFrequency: number;
  /** Amplitude do balanço de braços/pernas (radianos). */
  swing: number;
  /** Braços à frente (carregar) em radianos. */
  armForward: number;
  /** Ombros caídos / tronco curvado (cansado) em radianos. */
  droop: number;
  /** Gesto de trabalho, quando o modo é trabalhar. */
  gesture: WorkGesture;
}

/**
 * Perfil de animação por idade, estado e energia: criança anda com passo
 * curto e rápido; carregar é mais lento com os braços à frente; cansado
 * (energia < 30) cai os ombros e encurta o passo; trabalhar usa o gesto
 * da profissão. Sem "boneco rígido deslizando": parado ainda respira.
 */
export function animationProfileFor(
  ageYears: number,
  mode: AnimationMode,
  energy: number,
  profession: ProfessionId = "ajudante",
): AnimationProfile {
  const group = ageGroupForAge(ageYears);
  const child = group === "crianca";
  const tired = energy < 30 || mode === "cansado";
  const base: AnimationProfile = {
    stepFrequency: child ? 2.6 : group === "idoso" ? 1.4 : 1.9,
    swing: child ? 0.55 : group === "idoso" ? 0.45 : 0.72,
    armForward: 0,
    droop: 0,
    gesture: workGestureForProfession(profession),
  };
  if (mode === "carregar") {
    return { ...base, stepFrequency: base.stepFrequency * 0.75, swing: base.swing * 0.5, armForward: 1.05 };
  }
  if (mode === "trabalhar") return { ...base, stepFrequency: 0, swing: 0 };
  if (tired) {
    return { ...base, stepFrequency: base.stepFrequency * 0.8, swing: base.swing * 0.6, droop: 0.16 };
  }
  return base;
}

/**
 * Assinatura visual de uma pessoa (Fase E, teste de identidade): tudo o
 * que distingue um morador de outro à distância — proporções, pele,
 * cabelo/corte, porte, peças, cores, estampa, casaco e chapéu. Duas
 * pessoas com a mesma assinatura são indistinguíveis sem ler o nome.
 */
export function visualSignatureFor(
  appearance: Appearance,
  outfit: Outfit,
  ageYears: number,
): string {
  const proportions = proportionsForAge(ageYears, appearance.build);
  return [
    ageGroupForAge(ageYears),
    proportions.height.toFixed(2),
    appearance.build,
    appearance.skinTone,
    appearance.hairColor,
    appearance.haircut,
    appearance.accessory,
    outfit.topKind,
    outfit.top,
    outfit.bottomKind,
    outfit.bottom,
    outfit.shoeKind,
    outfit.shoes,
    outfit.coat,
    outfit.hat,
    outfit.pattern,
    outfit.style,
  ].join("|");
}

/**
 * Assinatura da silhueta (Fase K, §6.2): o que se lê no nível bairro,
 * sem nome — porte/altura, cor e corte do cabelo, cor dominante da
 * roupa de cima e de baixo e chapéu. É o subconjunto da assinatura
 * visual completa que o corpo simplificado desenha; o teste da Fase K
 * exige 20 assinaturas distintas para os 20 moradores do kit.
 */
export function silhouetteSignatureFor(
  appearance: Appearance,
  outfit: Outfit,
  ageYears: number,
): string {
  const proportions = proportionsForAge(ageYears, appearance.build);
  return [
    ageGroupForAge(ageYears),
    proportions.height.toFixed(2),
    appearance.build,
    appearance.hairColor,
    appearance.haircut,
    outfit.top,
    outfit.bottom,
    outfit.hat,
  ].join("|");
}
