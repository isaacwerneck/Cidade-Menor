// História da cidade (Fase F, PLANO-FINAL §9.4): marcos com data — a
// cidade conta a própria história sem depender da linha do tempo curta
// (`WorldState.events`, cap 30, os mais recentes primeiro). Cada marco é
// registrado uma só vez, no dia em que acontece, e fica no save para
// sempre: primeira casa entregue, primeira turma formada, primeira
// escassez, primeiro professor de cada matéria e marcos de população.
// Regras puras — o servidor registra nos pontos em que o fato acontece
// (entrega de obra, formatura, escassez, quadro da faculdade, virada de
// dia) e o HUD lê a mesma lista que os testes.

/** Tipo de marco. `primeiro-professor` existe uma vez por matéria (a
 *  matéria vai em `detail`); `populacao` uma vez por limiar (o limiar vai
 *  em `detail`). */
export type MilestoneKind =
  | "fundacao"
  | "primeira-casa"
  | "primeira-turma"
  | "primeira-escassez"
  | "primeiro-professor"
  | "populacao";

export interface CityMilestone {
  /** Dia absoluto em que o marco aconteceu. */
  day: number;
  kind: MilestoneKind;
  /** Frase legível para o HUD ("Primeira casa entregue — casa 8"). */
  label: string;
  /** Detalhe que desambigua marcos repetíveis (matéria, limiar). */
  detail?: string;
}

/** Marcos de população: a cidade comemora ao cruzar cada um destes
 *  totais de moradores vivos. */
export const POPULATION_MILESTONES = [25, 50, 100, 200, 500];

/** Chave de dedup de um marco: tipo + detalhe (matéria ou limiar). */
export function milestoneKey(milestone: Pick<CityMilestone, "kind" | "detail">): string {
  return milestone.detail ? `${milestone.kind}:${milestone.detail}` : milestone.kind;
}

/**
 * Registra o marco se ainda não existir um igual (mesmo tipo + detalhe).
 * Devolve true quando registrou (o chamador pode logar o evento) e false
 * quando já existia — nunca duplica a história.
 */
export function recordMilestone(
  milestones: CityMilestone[],
  day: number,
  kind: MilestoneKind,
  label: string,
  detail?: string,
): boolean {
  const key = milestoneKey({ kind, detail });
  if (milestones.some((entry) => milestoneKey(entry) === key)) return false;
  milestones.push({ day, kind, label, detail });
  milestones.sort((a, b) => a.day - b.day);
  return true;
}

/** Limiares de população já cruzados por um total de vivos (para o
 *  registro na virada de dia — só registra o que ainda não está na lista). */
export function populationMilestonesCrossed(alive: number): number[] {
  return POPULATION_MILESTONES.filter((threshold) => alive >= threshold);
}

/** Aceita qualquer coisa guardada sem confiar: só entram marcos com dia
 *  e rótulo válidos; o resto é descartado sem rejeitar o save. */
export function normalizeMilestones(raw: unknown): CityMilestone[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const milestones: CityMilestone[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<CityMilestone>;
    if (typeof candidate.day !== "number" || candidate.day < 1) continue;
    if (typeof candidate.kind !== "string" || typeof candidate.label !== "string") continue;
    if (candidate.label.length === 0 || candidate.label.length > 200) continue;
    const milestone: CityMilestone = {
      day: Math.floor(candidate.day),
      kind: candidate.kind as MilestoneKind,
      label: candidate.label,
      detail: typeof candidate.detail === "string" ? candidate.detail : undefined,
    };
    const key = milestoneKey(milestone);
    if (seen.has(key)) continue;
    seen.add(key);
    milestones.push(milestone);
  }
  milestones.sort((a, b) => a.day - b.day);
  return milestones;
}
