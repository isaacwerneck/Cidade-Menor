// Calendário simulado puro (cliente e servidor compartilham).
// Ano fixo de 365 dias, sem anos bissextos: mantém a conta simples,
// determinística e migrável a partir do contador absoluto de dias.

export const DAYS_PER_YEAR = 365;
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

export type Season = "verão" | "outono" | "inverno" | "primavera";

export interface WorldDate {
  year: number;
  month: number; // 1–12
  dayOfMonth: number;
}

/** `absoluteDay` é o contador do mundo: dia 1 = 1º de janeiro do ano 1. */
export function dateFromAbsoluteDay(absoluteDay: number): WorldDate {
  const day = Math.max(1, Math.floor(absoluteDay));
  const year = Math.floor((day - 1) / DAYS_PER_YEAR) + 1;
  let rest = ((day - 1) % DAYS_PER_YEAR) + 1; // 1–365 dentro do ano
  let month = 1;
  while (rest > MONTH_DAYS[month - 1]) {
    rest -= MONTH_DAYS[month - 1];
    month += 1;
  }
  return { year, month, dayOfMonth: rest };
}

/** Hemisfério sul (Rio de Janeiro): verão dez–fev, inverno jun–ago. */
export function seasonForMonth(month: number): Season {
  if (month === 12 || month <= 2) return "verão";
  if (month <= 5) return "outono";
  if (month <= 8) return "inverno";
  return "primavera";
}
