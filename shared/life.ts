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
