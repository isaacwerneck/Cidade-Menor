/**
 * Linha de base das cenas de referência (Fase G do PLANO-HUD, §7.1).
 *
 * Uso: `npm run measure:baseline`
 *
 * Para cada cena (20/200/500 pessoas, seed fixa — ver
 * server/src/simulation/referenceScenes.ts): tamanho do JSON de
 * sincronização e tempo de tick (média/p95) depois de aquecimento.
 * Frame/draw calls são medidos no cliente com `?scene=N&perf=1`
 * (painel F2) — este script cobre o lado do servidor, sem navegador.
 * Não lê nem escreve o save.
 */
import { tickWorld } from "../server/src/simulation/world";
import {
  createReferenceWorld, REFERENCE_POPULATIONS, REFERENCE_SEED,
} from "../server/src/simulation/referenceScenes";

const WARMUP_TICKS = 20;
const MEASURED_TICKS = 200;

console.log(`Cenas de referência — seed ${REFERENCE_SEED}, aquecimento ${WARMUP_TICKS} ticks, medição ${MEASURED_TICKS} ticks`);
console.log("pessoas | JSON (bytes) | tick média (ms) | tick p95 (ms) | tick máx (ms)");
for (const population of REFERENCE_POPULATIONS) {
  const world = createReferenceWorld(population);
  const jsonBytes = Buffer.byteLength(JSON.stringify(world), "utf8");
  world.paused = false;
  for (let index = 0; index < WARMUP_TICKS; index += 1) tickWorld(world);
  const times: number[] = [];
  for (let index = 0; index < MEASURED_TICKS; index += 1) {
    const startedAt = performance.now();
    tickWorld(world);
    times.push(performance.now() - startedAt);
  }
  const sorted = [...times].sort((a, b) => a - b);
  const avg = times.reduce((sum, value) => sum + value, 0) / times.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  const max = sorted[sorted.length - 1];
  console.log(
    `${population} | ${jsonBytes} | ${avg.toFixed(3)} | ${p95.toFixed(3)} | ${max.toFixed(3)}`,
  );
}
