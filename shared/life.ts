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
  return {
    top: h % OUTFIT_TOP_COLORS,
    bottom: (h >>> 3) % OUTFIT_BOTTOM_COLORS,
    shoes: (h >>> 6) % OUTFIT_SHOE_COLORS,
    style,
    quality,
    wearDays: 0,
    generation,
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
