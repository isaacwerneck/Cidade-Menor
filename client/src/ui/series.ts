/**
 * Séries acumuladas no cliente (Fase H do PLANO-HUD, §3.2, v1.6.0).
 *
 * A simulação não guarda histórico de felicidade — inventar 30 dias
 * seria mentir. O cliente acumula um ponto por dia simulado a partir
 * das sincronizações (média de felicidade dos vivos naquele dia; o
 * ponto do dia corrente é atualizado a cada sincronização, então vale
 * o último valor visto do dia) e persiste em localStorage por seed.
 * Dias anteriores à primeira abertura da tela não existem na série: o
 * gráfico mostra só os dias observados e o cartão diz quantos são.
 * Nunca entra no save.
 */

export interface DayPoint {
  day: number;
  happiness: number;
  population: number;
}

const STORAGE_KEY = "cidade-menor:hud-series:v1";
const MAX_POINTS = 30;

interface StoredSeries {
  seed: number;
  points: DayPoint[];
}

export class ClientSeries {
  private seed: number | undefined;
  private points: DayPoint[] = [];

  /** Registra/atualiza o ponto do dia corrente. Chamado a cada sync. */
  record(seed: number, day: number, happiness: number, population: number): void {
    if (this.seed !== seed) {
      this.seed = seed;
      this.points = this.load(seed);
    }
    const last = this.points[this.points.length - 1];
    if (last && last.day === day) {
      // Dia corrente só em memória: persistir a cada sync custava um
      // pico de HUD (localStorage síncrono). Ao recarregar no mesmo
      // dia, o ponto de hoje é recriado na primeira sincronização.
      last.happiness = happiness;
      last.population = population;
      return;
    }
    if (!last || day > last.day) {
      this.points.push({ day, happiness, population });
      if (this.points.length > MAX_POINTS) {
        this.points = this.points.slice(-MAX_POINTS);
      }
    } else {
      // Dia andou para trás (mundo reiniciado com a mesma seed): recomeça.
      this.points = [{ day, happiness, population }];
    }
    // Persiste na virada do dia (o dia anterior fechou) — 1×/dia.
    this.save();
  }

  /** Pontos observados (até 30 dias), do mais antigo ao corrente. */
  happinessSeries(): readonly DayPoint[] {
    return this.points;
  }

  /** Tendência da felicidade: hoje contra o dia observado anterior. */
  happinessTrend(): { delta: number; sinceDay: number } | undefined {
    if (this.points.length < 2) return undefined;
    const current = this.points[this.points.length - 1];
    const previous = this.points[this.points.length - 2];
    return { delta: current.happiness - previous.happiness, sinceDay: previous.day };
  }

  clear(): void {
    this.points = [];
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // localStorage indisponível: a série vale só nesta sessão.
    }
  }

  private load(seed: number): DayPoint[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const stored = JSON.parse(raw) as StoredSeries;
      if (stored.seed !== seed || !Array.isArray(stored.points)) return [];
      return stored.points
        .filter((point) => typeof point?.day === "number"
          && typeof point?.happiness === "number"
          && typeof point?.population === "number")
        .slice(-MAX_POINTS);
    } catch {
      return [];
    }
  }

  private save(): void {
    if (this.seed === undefined) return;
    try {
      const stored: StoredSeries = { seed: this.seed, points: this.points };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // localStorage indisponível: a série vale só nesta sessão.
    }
  }
}

/**
 * Domínio vertical do sparkline: nunca menor que 20% da magnitude dos
 * valores (nem 1 unidade), centrado no meio da série — sem isso uma
 * variação de felicidade 60→62 ocupava o gráfico inteiro e parecia
 * montanha (revisão pós-Fase L). Pura, testável.
 */
export function sparklineDomain(values: readonly number[]): { min: number; max: number } {
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const minSpan = Math.max(1, 0.2 * Math.max(Math.abs(rawMin), Math.abs(rawMax)));
  const span = Math.max(rawMax - rawMin, minSpan);
  const mid = (rawMin + rawMax) / 2;
  return { min: mid - span / 2, max: mid + span / 2 };
}

const formatSparkValue = (value: number) =>
  Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");

/** Mini-gráfico SVG (sparkline) com eixo de base e rótulo min–max da
 *  série real, para a variação não parecer maior do que é. */
export function sparklineSvg(values: readonly number[], width = 120, height = 28): string {
  if (values.length < 2) return "";
  const { min, max } = sparklineDomain(values);
  const span = max - min;
  const stepX = width / (values.length - 1);
  const points = values.map((value, index) => {
    const x = (index * stepX).toFixed(1);
    const y = (height - 3 - ((value - min) / span) * (height - 6)).toFixed(1);
    return `${x},${y}`;
  }).join(" ");
  const lastX = width.toFixed(1);
  const lastY = (height - 3 - ((values[values.length - 1] - min) / span) * (height - 6)).toFixed(1);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  return `<span class="spark-wrap"><svg class="sparkline" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><line x1="0" y1="${height - 2}" x2="${width}" y2="${height - 2}" stroke="currentColor" stroke-opacity="0.35" stroke-width="1"/><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${lastX}" cy="${lastY}" r="2.6" fill="currentColor"/></svg><span class="spark-range">${formatSparkValue(rawMin)}–${formatSparkValue(rawMax)}</span></span>`;
}

/** Seta de tendência com o delta, ou "" sem base de comparação. */
export function trendArrow(delta: number | undefined): string {
  if (delta === undefined || !Number.isFinite(delta)) return "";
  if (delta > 0) return `▲ ${delta}`;
  if (delta < 0) return `▼ ${Math.abs(delta)}`;
  return "▬ 0";
}
