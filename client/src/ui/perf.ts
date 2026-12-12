import type { TickTelemetry } from "../../../shared/types";
import { setTextIfChanged } from "./shell";

/**
 * Painel de performance do desenvolvedor (Fase G do PLANO-HUD, §7.1,
 * v1.5.0). Atalho F2 ou `?perf=1` na URL.
 *
 * Mostra: fps, tempo de frame (média/p95), draw calls, triângulos,
 * tempo do tick do servidor (telemetria de /api/world), tamanho do JSON
 * de sincronização, tempo de render do painel/dashboard e o maior custo de HUD
 * (syncWorld) observado — o orçamento da fase é nenhum frame de HUD
 * acima de 50 ms na cidade inicial.
 *
 * O painel em si é incremental (nós fixos, texto só quando muda,
 * atualização a 2 Hz) para não virar ele mesmo o gargalo que mede.
 * `window.__cidadePerf` expõe `snapshot()` para medição automatizada
 * (Chromium headless) sem depender de ler a tela.
 */

export interface PerfSnapshot {
  fps: number;
  frameAvgMs: number;
  frameP95Ms: number;
  frameMaxMs: number;
  drawCalls: number;
  triangles: number;
  tickLastMs: number | null;
  tickAvgMs: number | null;
  tickP95Ms: number | null;
  worldJsonBytes: number;
  renderDetailsLastMs: number;
  renderDetailsMaxMs: number;
  hudSyncLastMs: number;
  hudSyncMaxMs: number;
  framesMeasured: number;
}

const FRAME_WINDOW = 240;
const UPDATE_INTERVAL_MS = 500;

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))];
}

export class PerfPanel {
  private readonly root: HTMLElement;
  private readonly values = new Map<string, HTMLElement>();
  private frameTimesMs: number[] = [];
  private lastFrameAt = 0;
  private drawCalls = 0;
  private triangles = 0;
  private telemetry: TickTelemetry | undefined;
  private worldJsonBytes = 0;
  private renderDetailsSamples = 0;
  private hudSyncSamples = 0;
  private renderDetailsLastMs = 0;
  private renderDetailsMaxMs = 0;
  private hudSyncLastMs = 0;
  private hudSyncMaxMs = 0;
  private lastDomUpdateAt = 0;
  visible: boolean;

  constructor(startVisible: boolean) {
    this.visible = startVisible;
    this.root = document.createElement("section");
    this.root.id = "perf-panel";
    this.root.className = "panel";
    this.root.setAttribute("aria-label", "Performance (F2)");
    const title = document.createElement("strong");
    title.textContent = "Performance · F2";
    this.root.appendChild(title);
    const rows: Array<[string, string]> = [
      ["fps", "fps"],
      ["frame", "frame média / p95"],
      ["draw", "draw calls / triângulos"],
      ["tick", "tick servidor último / média / p95"],
      ["json", "JSON /api/world"],
      ["details", "painel/dashboard último / máx"],
      ["hud", "HUD sync último / máx (meta < 50 ms)"],
    ];
    for (const [key, label] of rows) {
      const row = document.createElement("div");
      row.className = "perf-row";
      const name = document.createElement("span");
      name.textContent = label;
      const value = document.createElement("span");
      value.className = "perf-value";
      value.textContent = "—";
      row.append(name, value);
      this.root.appendChild(row);
      this.values.set(key, value);
    }
    this.root.hidden = !this.visible;
    document.body.appendChild(this.root);
    (window as unknown as { __cidadePerf?: PerfPanel }).__cidadePerf = this;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.root.hidden = !this.visible;
    this.lastDomUpdateAt = 0;
  }

  /** Chamado a cada frame de animate(), depois do render. */
  recordFrame(now: number, drawCalls: number, triangles: number): void {
    if (this.lastFrameAt > 0) {
      this.frameTimesMs.push(now - this.lastFrameAt);
      if (this.frameTimesMs.length > FRAME_WINDOW) this.frameTimesMs.shift();
    }
    this.lastFrameAt = now;
    this.drawCalls = drawCalls;
    this.triangles = triangles;
    if (this.visible && now - this.lastDomUpdateAt >= UPDATE_INTERVAL_MS) {
      this.lastDomUpdateAt = now;
      this.updateDom();
    }
  }

  recordSync(jsonBytes: number, telemetry: TickTelemetry | undefined): void {
    this.worldJsonBytes = jsonBytes;
    if (telemetry) this.telemetry = telemetry;
  }

  // O máximo ignora o aquecimento (~2 s: criação da cena, bonecos e
  // grade de terreno) — o orçamento de 50 ms é de regime, não de boot.
  recordRenderDetails(durationMs: number): void {
    this.renderDetailsLastMs = durationMs;
    this.renderDetailsSamples += 1;
    if (this.renderDetailsSamples > 4) {
      this.renderDetailsMaxMs = Math.max(this.renderDetailsMaxMs, durationMs);
    }
  }

  recordHudSync(durationMs: number): void {
    this.hudSyncLastMs = durationMs;
    this.hudSyncSamples += 1;
    if (this.hudSyncSamples > 8) {
      this.hudSyncMaxMs = Math.max(this.hudSyncMaxMs, durationMs);
    }
  }

  snapshot(): PerfSnapshot {
    const sorted = [...this.frameTimesMs].sort((a, b) => a - b);
    const avg = this.frameTimesMs.length
      ? this.frameTimesMs.reduce((sum, value) => sum + value, 0) / this.frameTimesMs.length
      : 0;
    return {
      fps: avg > 0 ? 1000 / avg : 0,
      frameAvgMs: avg,
      frameP95Ms: percentile(sorted, 0.95),
      frameMaxMs: sorted.length ? sorted[sorted.length - 1] : 0,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      tickLastMs: this.telemetry?.lastMs ?? null,
      tickAvgMs: this.telemetry?.avgMs ?? null,
      tickP95Ms: this.telemetry?.p95Ms ?? null,
      worldJsonBytes: this.worldJsonBytes,
      renderDetailsLastMs: this.renderDetailsLastMs,
      renderDetailsMaxMs: this.renderDetailsMaxMs,
      hudSyncLastMs: this.hudSyncLastMs,
      hudSyncMaxMs: this.hudSyncMaxMs,
      framesMeasured: this.frameTimesMs.length,
    };
  }

  private updateDom(): void {
    const snap = this.snapshot();
    const ms = (value: number | null) => (value === null ? "—" : `${value.toFixed(2)} ms`);
    const set = (key: string, text: string) => {
      const node = this.values.get(key);
      if (node) setTextIfChanged(node, text);
    };
    set("fps", snap.fps ? snap.fps.toFixed(0) : "—");
    set("frame", `${ms(snap.frameAvgMs)} / ${ms(snap.frameP95Ms)}`);
    set("draw", `${snap.drawCalls} / ${snap.triangles.toLocaleString("pt-BR")}`);
    set("tick", `${ms(snap.tickLastMs)} / ${ms(snap.tickAvgMs)} / ${ms(snap.tickP95Ms)}`);
    set("json", snap.worldJsonBytes
      ? `${snap.worldJsonBytes.toLocaleString("pt-BR")} bytes`
      : "—");
    set("details", `${ms(snap.renderDetailsLastMs)} / ${ms(snap.renderDetailsMaxMs)}`);
    set("hud", `${ms(snap.hudSyncLastMs)} / ${ms(snap.hudSyncMaxMs)}`);
  }
}
