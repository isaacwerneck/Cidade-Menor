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
