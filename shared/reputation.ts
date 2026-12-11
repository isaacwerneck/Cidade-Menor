/**
 * Reputação da fábrica (Fase 4, RF-33) — regras puras e determinísticas.
 *
 * A marca da fábrica nasce do desempenho da equipe: todo dia 1º a
 * reputação (0–100, padrão 50) anda conforme a média de desempenho de
 * quem trabalha nela. A reputação influencia a contratação de dois
 * jeitos: fábrica bem vista afrouxa a prova em 5 pontos (e a mal vista
 * aperta em 5) e, na mudança de carreira, quem troca de fábrica prefere
 * a de maior reputação dentro do mesmo nível de exigência.
 */

/** Reputação de uma fábrica nova ou de save antigo sem o campo. */
export const REPUTATION_DEFAULT = 50;
/** Faixas de reputação: ruim <30, regular 30–49, boa 50–69, excelente ≥70. */
export const REPUTATION_EXCELLENT_MIN = 70;
export const REPUTATION_BAD_MAX = 30;
/** Ajuste do limiar da prova pela reputação (±5 pontos). */
export const REPUTATION_EXAM_BONUS = 5;

export type ReputationLabel = "ruim" | "regular" | "boa" | "excelente";

/** Faixa da reputação (limites inclusivos nas bordas de cima). */
export function reputationLabelFor(reputation: number): ReputationLabel {
  if (!Number.isFinite(reputation)) return "regular";
  if (reputation >= REPUTATION_EXCELLENT_MIN) return "excelente";
  if (reputation >= REPUTATION_DEFAULT) return "boa";
  if (reputation >= REPUTATION_BAD_MAX) return "regular";
  return "ruim";
}

/**
 * Variação mensal da reputação pelo desempenho médio da equipe (0–100):
 * 80+ sobe 3, 70+ sobe 1, 55+ fica, 45+ cai 1, abaixo de 45 cai 3.
 * Sem equipe não há o que avaliar: a reputação não muda.
 */
export function reputationDeltaFor(avgPerformance: number | null): number {
  if (avgPerformance === null || !Number.isFinite(avgPerformance)) return 0;
  if (avgPerformance >= 80) return 3;
  if (avgPerformance >= 70) return 1;
  if (avgPerformance >= 55) return 0;
  if (avgPerformance >= 45) return -1;
  return -3;
}

/** Reputação após aplicar o delta mensal, presa a [0, 100]. */
export function reputationAfter(current: number, delta: number): number {
  const base = Number.isFinite(current) ? current : REPUTATION_DEFAULT;
  const step = Number.isFinite(delta) ? delta : 0;
  return Math.max(0, Math.min(100, Math.round(base + step)));
}

/**
 * Limiar da prova ajustado pela reputação: fábrica excelente (≥70)
 * afrouxa 5 pontos, fábrica ruim (<30) aperta 5; no meio, o limiar base.
 * Preso a [0, 100] para nunca pedir nota impossível nem automática.
 */
export function examThresholdWithReputation(baseThreshold: number, reputation: number): number {
  const base = Number.isFinite(baseThreshold) ? baseThreshold : 50;
  const rep = Number.isFinite(reputation) ? reputation : REPUTATION_DEFAULT;
  const adjustment = rep >= REPUTATION_EXCELLENT_MIN
    ? -REPUTATION_EXAM_BONUS
    : rep < REPUTATION_BAD_MAX
      ? REPUTATION_EXAM_BONUS
      : 0;
  return Math.max(0, Math.min(100, base + adjustment));
}

/** Reputação guardada no save: número finito em [0, 100], senão o padrão 50. */
export function normalizeReputation(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return REPUTATION_DEFAULT;
  return Math.max(0, Math.min(100, Math.round(value)));
}
