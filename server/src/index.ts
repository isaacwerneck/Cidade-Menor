import { createServer } from "node:http";
import { createWorld, loadWorld, saveWorld, tickWorld } from "./simulation/world";
import {
  createReferenceWorld, isReferencePopulation, type ReferencePopulation,
} from "./simulation/referenceScenes";
import type { TickTelemetry, WorldState } from "../../shared/types";
import { lots, lotsAreDirty } from "../../shared/layout";

const port = 2567;
let world = loadWorld();

// Telemetria de tick (Fase G do PLANO-HUD, §7.3.3, v1.5.0): janela móvel
// dos últimos ticks medidos em memória. Vai anexada à resposta de
// /api/world como campo opcional — nunca entra no save (saveWorld grava
// `world` puro) e não muda nenhuma regra da simulação.
const TICK_WINDOW = 240;
const tickSamplesMs: number[] = [];

function recordTick(durationMs: number) {
  tickSamplesMs.push(durationMs);
  if (tickSamplesMs.length > TICK_WINDOW) tickSamplesMs.shift();
}

function tickTelemetry(): TickTelemetry {
  if (tickSamplesMs.length === 0) return { lastMs: 0, avgMs: 0, p95Ms: 0, samples: 0 };
  const sorted = [...tickSamplesMs].sort((a, b) => a - b);
  const avg = tickSamplesMs.reduce((sum, value) => sum + value, 0) / tickSamplesMs.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return {
    lastMs: tickSamplesMs[tickSamplesMs.length - 1],
    avgMs: avg,
    p95Ms: p95,
    samples: tickSamplesMs.length,
  };
}

/**
 * Mundo + campos de transporte (telemetria, avançar-dia e, quando a
 * grade saiu do kit, os lotes atuais para o cliente desenhar/clicar
 * obra e prédio novo — Fase J). O objeto do save não é tocado.
 */
function worldPayload(): WorldState {
  return {
    ...world,
    telemetry: tickTelemetry(),
    advancingDay: advanceTargetDay !== undefined,
    ...(lotsAreDirty() ? { layoutLots: lots.map((lot) => ({ ...lot })) } : {}),
  };
}

/**
 * Cache do payload serializado + ETag (Fase L do PLANO-HUD §7.2.3,
 * v2.0.0). Medição que justifica: com 500 pessoas o JSON tem ~800 KB,
 * serializar custa ~9 ms e parsear ~4 ms; com o mundo pausado, o
 * polling de 250 ms pagava isso 4×/s para receber o mesmo mundo.
 * A assinatura cobre tudo que muda a resposta sem tick novo (pausa,
 * velocidade, avançar-dia, grade de lotes, reset); tick novo =
 * assinatura nova. Com o mundo rodando, cada poll já traz tick novo e
 * o cache só evita serializar duas vezes o mesmo estado (controle +
 * poll) — delta/cadências separadas não se justificaram na medição
 * (sync típico de 5–7 ms + parse ~4 ms a cada 250 ms, bem abaixo do
 * orçamento de 50 ms/frame; ver RELATORIO-HUD, Fase L).
 */
let worldGeneration = 0;
let cachedPayload: { signature: string; json: string; etag: string } | undefined;
function worldPayloadJson(): { json: string; etag: string } {
  const signature = [
    worldGeneration, world.tick, world.paused ? 1 : 0, world.speed,
    advanceTargetDay !== undefined ? 1 : 0,
    lotsAreDirty() ? lots.length : 0,
  ].join("|");
  if (cachedPayload?.signature === signature) return cachedPayload;
  const json = JSON.stringify(worldPayload());
  cachedPayload = { signature, json, etag: `"cidade-${signature}"` };
  return cachedPayload;
}

// "Avançar 1 dia" (Fase H do PLANO-HUD, §4.1, v1.6.0): controlador de
// tempo do observador, não regra nova — roda a simulação em 6× (a
// velocidade máxima existente) até a meia-noite seguinte e pausa
// EXATAMENTE nela: o laço de ticks limita os passos do intervalo aos
// que faltam para virar o dia (cada tick avança 0,25 min simulado), sem
// passar da meia-noite. Ao chegar, pausa e restaura a velocidade que o
// observador tinha. Pausar/trocar velocidade/reiniciar cancela o avanço.
let advanceTargetDay: number | undefined;
let speedBeforeAdvance: WorldState["speed"] = 1;
const MINUTES_PER_TICK = 0.25;

function cancelAdvance() {
  advanceTargetDay = undefined;
}

// Cenas de referência (Fase G, §7.1): geradas uma vez por tamanho e
// cacheadas; somente leitura — medir nunca altera o mundo real nem o save.
const referenceCache = new Map<ReferencePopulation, string>();
function referenceWorldJson(population: ReferencePopulation): string {
  let json = referenceCache.get(population);
  if (!json) {
    json = JSON.stringify(createReferenceWorld(population));
    referenceCache.set(population, json);
  }
  return json;
}

// Último tick gravado: o save periódico só grava com tick novo e a
// cada 80 ticks — pausado num múltiplo de 80, o laço antigo regravava
// o mesmo mundo 4×/s (revisão pós-Fase L).
let lastSavedTick = world.tick;

setInterval(() => {
  let steps = world.paused ? 0 : world.speed;
  if (advanceTargetDay !== undefined && !world.paused) {
    // Passos que faltam para a meia-noite: nunca passar dela.
    const minutesLeft = 24 * 60 - world.minuteOfDay;
    const ticksLeft = Math.max(1, Math.ceil(minutesLeft / MINUTES_PER_TICK));
    steps = Math.min(steps, ticksLeft);
  }
  for (let index = 0; index < steps; index += 1) {
    const startedAt = performance.now();
    tickWorld(world);
    recordTick(performance.now() - startedAt);
  }
  if (advanceTargetDay !== undefined && world.day >= advanceTargetDay) {
    // Chegou à meia-noite seguinte: pausa e devolve a velocidade anterior.
    cancelAdvance();
    world.paused = true;
    world.speed = speedBeforeAdvance;
    saveWorld(world);
    lastSavedTick = world.tick;
  }
  if (world.tick !== lastSavedTick && world.tick - lastSavedTick >= 80) {
    saveWorld(world);
    lastSavedTick = world.tick;
  }
}, 250);

const server = createServer((request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (request.method === "GET" && url.pathname === "/api/world") {
    const payload = worldPayloadJson();
    response.setHeader("ETag", payload.etag);
    if (request.headers["if-none-match"] === payload.etag) {
      response.statusCode = 304;
      response.end();
      return;
    }
    response.end(payload.json);
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/reference-world") {
    const people = Number(url.searchParams.get("people") ?? "20");
    if (!isReferencePopulation(people)) {
      response.statusCode = 400;
      response.end(JSON.stringify({ error: "people must be 20, 200 or 500" }));
      return;
    }
    const etag = `"cidade-ref-${people}"`;
    response.setHeader("ETag", etag);
    if (request.headers["if-none-match"] === etag) {
      response.statusCode = 304;
      response.end();
      return;
    }
    response.end(referenceWorldJson(people));
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/control") {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      try {
        const control = JSON.parse(body || "{}") as { action?: string; speed?: number; confirm?: boolean };
        if (control.action === "pause") { cancelAdvance(); world.paused = true; }
        if (control.action === "resume") { cancelAdvance(); world.paused = false; }
        if (control.action === "speed") { cancelAdvance(); world.speed = ([1, 2, 4, 6].includes(Number(control.speed)) ? Number(control.speed) : 1) as WorldState["speed"]; }
        if (control.action === "advance-day") {
          if (advanceTargetDay === undefined) speedBeforeAdvance = world.speed;
          advanceTargetDay = world.day + 1;
          world.speed = 6;
          world.paused = false;
        }
        // Reset (correção pós-revisão da Fase F): recriar o mundo apaga o
        // save — exige confirmação explícita (`{"action":"reset",
        // "confirm":true}`). Sem ela, rejeita com 400 e NÃO reseta.
        // Não há autenticação (servidor local, 127.0.0.1); a confirmação
        // existe para impedir reset acidental por um POST solto.
        if (control.action === "reset") {
          if (control.confirm !== true) {
            response.statusCode = 400;
            response.end(JSON.stringify({ error: "reset requires confirm: true" }));
            return;
          }
          cancelAdvance();
          world = createWorld();
          worldGeneration += 1;
          lastSavedTick = world.tick;
        }
        saveWorld(world);
        lastSavedTick = world.tick;
        const payload = worldPayloadJson();
        response.setHeader("ETag", payload.etag);
        response.end(payload.json);
      } catch {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: "invalid control" }));
      }
    });
    return;
  }
  response.statusCode = 404;
  response.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[server] mundo rodando em http://127.0.0.1:${port}`);
  console.log(`[server] dia ${world.day}, tick ${world.tick}`);
});
