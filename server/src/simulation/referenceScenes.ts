import type { WorldState } from "../../../shared/types";
import { createWorld } from "./world";

/**
 * Cenas de referência fixas (Fase G do PLANO-HUD, §7.1/§8, v1.5.0).
 *
 * Três tamanhos — cidade inicial (20 pessoas), média (~200) e grande
 * (~500) — gerados sempre da mesma seed, para medir frame, tick, draw
 * calls e tamanho do JSON nas mesmas condições em todas as fases.
 *
 * Como usar:
 * - Servidor: `GET /api/reference-world?people=20|200|500` devolve a cena
 *   (cacheada, somente leitura — nunca salva, nunca mexe no mundo real).
 * - Cliente: abrir `http://127.0.0.1:5173/?scene=200&perf=1` observa a
 *   cena em modo de medição (controles de tempo não postam no servidor).
 * - Linha de comando: `npm run measure:baseline` mede tick + JSON das
 *   três cenas sem navegador.
 *
 * A cena de 20 é exatamente a cidade inicial do kit. As de 200/500
 * expandem o kit clonando moradores de forma determinística (mesma seed,
 * mesmos ids/posições a cada geração): cada clone herda papel, casa e
 * emprego de um morador do kit e nasce parado numa grade regular sobre o
 * núcleo urbano, fora de casa, para o custo de desenho/separação ser o
 * de uma cidade cheia de gente visível. É cena de MEDIÇÃO, não de
 * simulação realista — 500 pessoas em 7 casas não é uma cidade que o
 * jogo produziria; é o teto de carga que o PLANO-HUD manda medir.
 */

export const REFERENCE_SEED = 20261211;
export const REFERENCE_POPULATIONS = [20, 200, 500] as const;
export type ReferencePopulation = (typeof REFERENCE_POPULATIONS)[number];

export function isReferencePopulation(value: number): value is ReferencePopulation {
  return (REFERENCE_POPULATIONS as readonly number[]).includes(value);
}

export function createReferenceWorld(
  population: ReferencePopulation,
  seed: number = REFERENCE_SEED,
): WorldState {
  const world = createWorld(seed);
  if (population <= world.residents.length) return world;

  const kit = [...world.residents];
  let cloneIndex = 0;
  while (world.residents.length < population) {
    const source = kit[cloneIndex % kit.length];
    const generation = Math.floor(cloneIndex / kit.length) + 2;
    const clone = structuredClone(source);
    clone.id = `ref-${world.residents.length + 1}`;
    clone.name = `${source.name} ${generation}`;
    // Grade regular sobre a praça e as ruas do centro (a vista inicial
    // do cliente): 20 colunas espaçadas de 3 m a partir de (-28,5, -24),
    // para a multidão estar no quadro quando o frame é medido.
    // Determinística — mesma cena em toda medição.
    clone.position = {
      x: -28.5 + (cloneIndex % 20) * 3,
      z: -24 + Math.floor(cloneIndex / 20) * 3,
    };
    clone.location = "city";
    clone.state = "idle";
    clone.alive = true;
    clone.insideId = undefined;
    clone.destination = undefined;
    clone.path = [];
    clone.partnerId = undefined;
    clone.parentIds = [];
    clone.carrying = undefined;
    clone.haulTargetId = undefined;
    world.residents.push(clone);
    cloneIndex += 1;
  }
  return world;
}
