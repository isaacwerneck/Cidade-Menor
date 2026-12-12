// Barco de comércio visível (Fase 7, RF-27/RF-32; v0.49.0).
// Regras puras e determinísticas: nada aqui toca o mundo nem o relógio.
// O barco de comércio da v0.44.0 existia só como registro (partida e
// chegada em dias); aqui ele ganha posição no mar, derivada do estado do
// comércio e do dia flutuante (dia + minuto/1440):
//   - viagem em trânsito: navega do píer principal ao píer do povoado;
//   - dia seguinte à chegada: volta vazia ao píer principal;
//   - resto do tempo: atracado no píer principal, no ângulo do píer.
// A rota é uma Bézier quadrática com o ponto de controle empurrado para o
// sul, para o barco contornar a costa em vez de cortar a ilha em linha
// reta. A posição é só visual — a simulação continua decidindo partida,
// chegada, carga e tarifa em `shared/trade.ts` e `advanceTrade`.

import { settlementBoatAnchor } from "./secondCity";
import type { TradeState } from "./trade";

export type BoatLeg = "moored" | "outbound" | "returning";

export interface BoatPosition {
  x: number;
  /** Altura no mar (y=-0,15 do píer, com balanço leve pelo dia). */
  y: number;
  z: number;
  /** Rumo do barco (rotation.y do modelo, cuja proa aponta para +z). */
  angle: number;
  leg: BoatLeg;
  /** Progresso 0–1 ao longo da perna (0 e 1 atracado). */
  progress: number;
}

/** Âncora do píer principal (ver comentário em boatRouteFor): a nordeste
 *  do mapa, fora da grade de 400×300 m e a oeste/norte do povoado — a rota
 *  até o povoado sai em rumo leste-sul sem cruzar a cidade. */
export const MAIN_PIER_ANCHOR = { x: 220, z: -100, angle: Math.PI / 5 };

/** Dias que o barco leva para voltar vazio ao píer principal. */
export const BOAT_RETURN_DAYS = 1;
/** Ângulo do barco atracado no píer principal (o mesmo do píer, v0.25.0). */
export const BOAT_MOORED_ANGLE = Math.PI / 5;

export interface BoatRoute {
  from: { x: number; z: number };
  control: { x: number; z: number };
  to: { x: number; z: number };
}

/**
 * Rota do barco: do barco ancorado no fim do píer principal ao barco
 * ancorado na ponta do píer do povoado, com o controle empurrado 12u para
 * o sul — a curva afasta o barco da costa leste da ilha principal e da
 * areia da Ilha da Gaivota, sem encostar em nenhuma das duas.
 */
export function boatRoute(): BoatRoute {
  // Píer principal adiado para depois da 1.4.0 (§13): sem píer na cidade,
  // o barco atracaria a nordeste do mapa, fora da grade de 400×300 m.
  // A âncora só importa quando o comércio existir; até lá, o barco não é criado.
  const from = { x: MAIN_PIER_ANCHOR.x, z: MAIN_PIER_ANCHOR.z };
  const to = settlementBoatAnchor();
  const midX = (from.x + to.x) / 2;
  const midZ = (from.z + to.z) / 2;
  return { from, control: { x: midX, z: midZ + 12 }, to };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** Ponto da Bézier quadrática da rota em t (0 = píer principal). */
export function boatPointOnRoute(t: number): { x: number; z: number } {
  const route = boatRoute();
  const clamped = clamp01(t);
  const a = (1 - clamped) * (1 - clamped);
  const b = 2 * (1 - clamped) * clamped;
  const c = clamped * clamped;
  return {
    x: a * route.from.x + b * route.control.x + c * route.to.x,
    z: a * route.from.z + b * route.control.z + c * route.to.z,
  };
}

/** Rumo (rotation.y) ao longo da rota em t, pela tangente da Bézier. */
export function boatHeadingOnRoute(t: number): number {
  const route = boatRoute();
  const clamped = clamp01(t);
  const dx = 2 * (1 - clamped) * (route.control.x - route.from.x)
    + 2 * clamped * (route.to.x - route.control.x);
  const dz = 2 * (1 - clamped) * (route.control.z - route.from.z)
    + 2 * clamped * (route.to.z - route.control.z);
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return 0;
  return Math.atan2(dx, dz);
}

/** Dia flutuante (dia + minuto/1440) a partir do dia e do minuto do dia. */
export function floatDayFor(day: number, minuteOfDay: number): number {
  if (!Number.isFinite(day) || !Number.isFinite(minuteOfDay)) return 1;
  return Math.floor(day) + Math.max(0, Math.min(1439, Math.floor(minuteOfDay))) / 1440;
}

/**
 * Posição do barco num dia flutuante, dado o estado do comércio:
 * - sem comércio ou sem viagem e sem chegada registrada: atracado;
 * - viagem em trânsito: ida, do píer principal ao povoado, com o progresso
 *   da viagem (0 na partida, 1 na chegada);
 * - até 1 dia depois da chegada: volta, do povoado ao píer principal;
 * - depois disso: atracado de novo, esperando a próxima partida semanal.
 * O balanço (y) é um seno leve pelo dia flutuante — 4 balanços por dia.
 */
export function boatPositionFor(dayFloat: number, trade?: TradeState): BoatPosition {
  const route = boatRoute();
  const bobY = -0.15 + 0.03 * Math.sin(dayFloat * Math.PI * 8);
  const moored: BoatPosition = {
    x: route.from.x, y: bobY, z: route.from.z, angle: BOAT_MOORED_ANGLE, leg: "moored", progress: 0,
  };
  if (!trade || !Number.isFinite(dayFloat)) return moored;
  const shipment = trade.inTransit;
  if (shipment) {
    const span = shipment.arrivalDay - shipment.departedDay;
    const progress = span > 0 ? clamp01((dayFloat - shipment.departedDay) / span) : 1;
    const point = boatPointOnRoute(progress);
    return {
      x: point.x, y: bobY, z: point.z,
      angle: boatHeadingOnRoute(progress), leg: "outbound", progress,
    };
  }
  const lastArrival = trade.lastArrivalDay;
  if (lastArrival !== undefined && Number.isFinite(lastArrival)
    && dayFloat >= lastArrival && dayFloat < lastArrival + BOAT_RETURN_DAYS) {
    const progress = clamp01((dayFloat - lastArrival) / BOAT_RETURN_DAYS);
    // A volta é a mesma curva ao contrário: 0 = povoado, 1 = píer principal.
    const point = boatPointOnRoute(1 - progress);
    return {
      x: point.x, y: bobY, z: point.z,
      angle: boatHeadingOnRoute(1 - progress) + Math.PI, leg: "returning", progress,
    };
  }
  return moored;
}

/** Rótulo da perna do barco para o HUD. */
export const BOAT_LEG_LABELS: Record<BoatLeg, string> = {
  moored: "atracado no píer",
  outbound: "a caminho da segunda cidade",
  returning: "voltando ao píer",
};
