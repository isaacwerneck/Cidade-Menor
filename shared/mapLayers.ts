/** Camadas de mapa do observador (RF-32, v0.41.0).
 *  Regras puras das camadas de uso do solo, transporte e preço da terra, mais
 *  o alvo de foco de cada prédio — tudo derivado do layout/terreno, sem campo
 *  no save. O cliente (createCity.ts) só desenha os retângulos no chão; o
 *  HUD (main.ts) lista os lugares focáveis e a legenda. */

import { busStopPositions, playgroundRect, sportsCourtRect } from "./cityDetail";
import { RENOVATION_THRESHOLD, type HouseRecord } from "./housing";
import {
  allHouseLots, cityLayout, emptyLots, houseLotById, streets,
  STREET_HALF_CORRIDOR_M, STREET_WIDTH_M,
} from "./layout";

export type LandUseKind = "residencial" | "industrial" | "institucional" | "lazer" | "transporte";

export const LAND_USE_LABELS: Record<LandUseKind, string> = {
  residencial: "Residencial",
  industrial: "Industrial",
  institucional: "Institucional",
  lazer: "Lazer",
  transporte: "Transporte",
};

/** Cores das zonas (também no texto da legenda — a cor nunca é a única
 *  informação: cada zona tem nome e tipo escritos no HUD). */
export const LAND_USE_COLORS: Record<LandUseKind, number> = {
  residencial: 0x66bb6a,
  industrial: 0xff9800,
  institucional: 0x42a5f5,
  lazer: 0xab47bc,
  transporte: 0x90a4ae,
};

export interface LandUseZone {
  id: string;
  kind: LandUseKind;
  label: string;
  /** Centro do retângulo, em unidades do mapa. */
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Uma zona por área da cidade, derivada do layout: cada lote de trabalho
 *  vira zona industrial (usina, padaria, mercado, oficina, fazenda, mata,
 *  pedreira) ou institucional (escola, posto de saúde); cada casa vira zona
 *  residencial no próprio lote; praça, parquinho e quadra são lazer; cada
 *  rua da grade é transporte. */
export function landUseZones(): LandUseZone[] {
  const zones: LandUseZone[] = [];
  for (const factory of cityLayout.factories) {
    const institutional = factory.id === "escola" || factory.id === "posto";
    zones.push({
      id: `uso-${factory.id}`, kind: institutional ? "institucional" : "industrial", label: factory.name,
      x: factory.x, z: factory.z, width: 12, depth: 10,
    });
  }
  for (const house of cityLayout.houses) {
    zones.push({
      id: `uso-${house.id}`, kind: "residencial", label: `Casa ${house.id.replace("casa-", "")}`,
      x: house.x, z: house.z, width: 14, depth: 20,
    });
  }
  zones.push({
    id: "uso-escola", kind: "institucional", label: "Escola",
    x: cityLayout.school.x, z: cityLayout.school.z, width: 18, depth: 20,
  });
  zones.push({
    id: "uso-praca", kind: "lazer", label: "Praça",
    x: cityLayout.plaza.x, z: cityLayout.plaza.z, width: cityLayout.plaza.w, depth: cityLayout.plaza.d,
  });
  const playground = playgroundRect();
  zones.push({
    id: "uso-parquinho", kind: "lazer", label: "Parquinho",
    x: playground.x, z: playground.z, width: playground.width, depth: playground.depth,
  });
  const court = sportsCourtRect();
  zones.push({
    id: "uso-quadra", kind: "lazer", label: "Quadra",
    x: court.x, z: court.z, width: court.width, depth: court.depth,
  });
  for (const street of streets) {
    zones.push({
      id: `uso-${street.id}`, kind: "transporte", label: street.name,
      x: street.axis === "x" ? 0 : street.at,
      z: street.axis === "x" ? street.at : 0,
      width: street.axis === "x" ? cityLayout.width : STREET_WIDTH_M,
      depth: street.axis === "x" ? STREET_WIDTH_M : cityLayout.depth,
    });
  }
  return zones;
}

/** Faixa de preço da terra de um lote, pelo multiplicador de custo de obra
 *  do terreno (o mesmo que decide o valor de mercado da casa): terreno
 *  barato (<0,95) é plano e fácil de construir; caro (>1,10) é íngreme ou
 *  sujeito a alagar. O preço é relativo ao lote, não um valor em reais. */
export type LandPriceBand = "barato" | "medio" | "caro";

export const LAND_PRICE_LABELS: Record<LandPriceBand, string> = {
  barato: "Barato",
  medio: "Médio",
  caro: "Caro",
};

export const LAND_PRICE_COLORS: Record<LandPriceBand, number> = {
  barato: 0x66bb6a,
  medio: 0xffca28,
  caro: 0xef5350,
};

export function landPriceBandFor(buildCostMultiplier: number): LandPriceBand {
  const multiplier = Number.isFinite(buildCostMultiplier) ? buildCostMultiplier : 1;
  if (multiplier < 0.95) return "barato";
  if (multiplier <= 1.1) return "medio";
  return "caro";
}

export interface LandPriceTile {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  multiplier: number;
  band: LandPriceBand;
}

/** Um azulejo de preço por lote construível da cidade — as 7 casas do kit
 *  e os lotes vazios reservados — com o multiplicador de obra do terreno
 *  naquele ponto. O chamador passa como ler o multiplicador (o cliente usa
 *  a grade de terreno em cache por seed; o terreno é amostrado em unidades
 *  macro — ver createCity.ts). */
export function landPriceTiles(
  multiplierAt: (x: number, z: number) => number,
): LandPriceTile[] {
  const tiles: LandPriceTile[] = [];
  const add = (id: string, x: number, z: number, width: number, depth: number) => {
    const multiplier = multiplierAt(x, z);
    tiles.push({ id, x, z, width, depth, multiplier, band: landPriceBandFor(multiplier) });
  };
  for (const lot of allHouseLots()) add(lot.id, lot.x, lot.z, lot.w, lot.d);
  for (const lot of emptyLots()) add(lot.id, lot.x, lot.z, lot.w, lot.d);
  return tiles;
}

/** Lugares que o observador pode focar (RF-32, v0.41.0): a câmera vai ao
 *  centro do lugar com a vista fechada no tamanho do prédio — em metros:
 *  casa 12 m, fábrica 15 m, praça 25 m (40×30 m). */
export type FocusPlaceKind =
  | "fabrica" | "casa" | "escola" | "posto" | "praca" | "recurso";

export const FOCUS_VIEW_SIZE: Record<FocusPlaceKind, number> = {
  fabrica: 15,
  casa: 12,
  escola: 15,
  posto: 12,
  praca: 25,
  recurso: 20,
};

export interface FocusPlace {
  kind: FocusPlaceKind;
  label: string;
  x: number;
  z: number;
}

export interface FocusTarget {
  x: number;
  z: number;
  viewSize: number;
}

export function focusTargetForPlace(place: { kind: FocusPlaceKind; x: number; z: number }): FocusTarget {
  return { x: place.x, z: place.z, viewSize: FOCUS_VIEW_SIZE[place.kind] ?? 8 };
}

/** A lista de lugares focáveis do HUD, na mesma ordem do layout: locais
 *  de trabalho do kit (escola e posto com tipo próprio, sítios de recurso
 *  como "recurso") e a praça. */
export function focusPlaces(): FocusPlace[] {
  const places: FocusPlace[] = [];
  for (const factory of cityLayout.factories) {
    const kind: FocusPlaceKind = factory.id === "escola"
      ? "escola"
      : factory.id === "posto"
        ? "posto"
        : ["fazenda", "mata", "pedreira"].includes(factory.id)
          ? "recurso"
          : "fabrica";
    places.push({ kind, label: factory.name, x: factory.x, z: factory.z });
  }
  places.push({ kind: "praca", label: "Praça", x: cityLayout.plaza.x, z: cityLayout.plaza.z });
  return places;
}

/** Posições da camada de transporte (RF-32, v0.41.0): as ruas da grade em
 *  faixa e os pontos de ônibus — o cliente desenha a faixa sobre cada rua
 *  e um disco em cada ponto, sem tocar em prédio. */
export interface TransportLayer {
  roads: { id: string; label: string; x: number; z: number; width: number; depth: number }[];
  busStops: { x: number; z: number }[];
}

export function transportLayer(): TransportLayer {
  return {
    roads: streets.map((street) => ({
      id: street.id,
      label: street.name,
      x: street.axis === "x" ? 0 : street.at,
      z: street.axis === "x" ? street.at : 0,
      width: street.axis === "x" ? cityLayout.width : STREET_HALF_CORRIDOR_M * 2,
      depth: street.axis === "x" ? STREET_HALF_CORRIDOR_M * 2 : cityLayout.depth,
    })),
    busStops: busStopPositions().map((stop) => ({ x: stop.x, z: stop.z })),
  };
}

/** Camadas de obras e alertas (RF-32, v0.42.0): o que está acontecendo com
 *  cada moradia, derivado só do HouseRecord — sem campo novo no save. Obra é
 *  construção ou reforma em andamento; alerta é casa pedindo reforma ou
 *  dinheiro em atraso. Uma casa mostra no máximo um marcador de obra e um
 *  de alerta (o pior, pela severidade), para o mapa não virar confete. */

/** Camadas da Fase F (plano §9.3): escassez e demanda de moradia.
 *  Escassez marca a fábrica parada (onde falta o material, desde quando);
 *  demanda de moradia marca a casa da família que espera (onde falta a
 *  casa nova). As duas derivam do estado do mundo, sem campo novo no save. */

export type ShortageMarkerKind = "escassez";
export type HousingDemandMarkerKind = "demanda-moradia";

export const SHORTAGE_MARKER_COLOR = 0xef5350;
export const HOUSING_DEMAND_MARKER_COLOR = 0xab47bc;

export interface ShortageMarker {
  factoryId: string;
  item: string;
  label: string;
  sinceDay: number;
  cause: string;
  x: number;
  z: number;
}

export interface HousingDemandMarker {
  key: string;
  label: string;
  detail: string;
  sinceDay: number;
  x: number;
  z: number;
}

/** Marcadores de escassez: um por escassez ativa, na posição da fábrica
 *  parada. Fábrica sem lote no layout não ganha marcador — nunca quebra o
 *  mapa por registro órfão. */
export function shortageMarkersFor(
  shortages: ReadonlyArray<{ item: string; factoryId: string; factoryName: string; sinceDay: number; cause: string }>,
): ShortageMarker[] {
  const markers: ShortageMarker[] = [];
  for (const shortage of shortages) {
    const factory = cityLayout.factories.find((entry) => entry.id === shortage.factoryId);
    if (!factory) continue;
    markers.push({
      factoryId: shortage.factoryId,
      item: shortage.item,
      label: `${shortage.factoryName} — falta ${shortage.item}`,
      sinceDay: shortage.sinceDay,
      cause: shortage.cause,
      x: factory.x,
      z: factory.z,
    });
  }
  return markers;
}

/** Marcadores de demanda de moradia: um por demanda aguardando ou em obra,
 *  na casa da família que espera. Demanda sem casa no layout não ganha
 *  marcador. */
export function housingDemandMarkersFor(
  demands: ReadonlyArray<{ kind: string; key: string; label: string; detail: string; sinceDay: number; status: string; familyHomeId?: string }>,
): HousingDemandMarker[] {
  const markers: HousingDemandMarker[] = [];
  for (const demand of demands) {
    if (demand.kind !== "moradia" || demand.status === "atendida") continue;
    if (!demand.familyHomeId) continue;
    const lot = houseLotById(demand.familyHomeId);
    if (!lot) continue;
    markers.push({
      key: demand.key,
      label: demand.label,
      detail: demand.detail,
      sinceDay: demand.sinceDay,
      x: lot.x,
      z: lot.z,
    });
  }
  return markers;
}

export type WorkKind = "construcao" | "reforma";
export type AlertKind = "precisa-reforma" | "aluguel-atrasado" | "condominio-atrasado" | "financiamento-atrasado";

export const WORK_LABELS: Record<WorkKind, string> = {
  construcao: "Obra em andamento",
  reforma: "Reforma em andamento",
};

export const WORK_COLORS: Record<WorkKind, number> = {
  construcao: 0x42a5f5,
  reforma: 0xffa726,
};

export const ALERT_LABELS: Record<AlertKind, string> = {
  "precisa-reforma": "Precisando de reforma",
  "aluguel-atrasado": "Aluguel em atraso",
  "condominio-atrasado": "Taxa de condomínio em atraso",
  "financiamento-atrasado": "Parcela do financiamento em atraso",
};

/** Cor do marcador de alerta: laranja é aviso de conservação, vermelho é
 *  dinheiro em atraso — a cor nunca é a única informação: o HUD escreve o
 *  motivo e a camada de obras/alertas tem legenda. */
export const ALERT_COLORS: Record<AlertKind, number> = {
  "precisa-reforma": 0xfb8c00,
  "aluguel-atrasado": 0xef5350,
  "condominio-atrasado": 0xef5350,
  "financiamento-atrasado": 0xef5350,
};

/** Severidade do alerta (o pior manda no marcador): financiamento em atraso
 *  pode cancelar a compra da casa, aluguel e condomínio acumulam dívida, e
 *  a reforma pedida é só conservação. */
export const ALERT_SEVERITY: Record<AlertKind, number> = {
  "precisa-reforma": 1,
  "condominio-atrasado": 2,
  "aluguel-atrasado": 3,
  "financiamento-atrasado": 4,
};

type HouseAlertState = Pick<HouseRecord,
  | "condition" | "rentArrears" | "condoArrears" | "financingArrears"
  | "constructionStartedDay" | "constructionProgress"
  | "renovationStartedDay" | "renovationProgress">;

/** Obra em andamento na casa: construção (canteiro) tem precedência sobre
 *  reforma — uma casa em obra não reforma ao mesmo tempo. */
export function workForHouse(house: HouseAlertState): WorkKind | null {
  if (house.constructionStartedDay > 0 && house.constructionProgress < 100) return "construcao";
  if (house.renovationStartedDay > 0 && house.renovationProgress < 100) return "reforma";
  return null;
}

/** Todos os alertas da casa (sem a obra, que tem camada própria). Casa em
 *  reforma não pede reforma: a obra já está cuidando dela. */
export function alertsForHouse(house: HouseAlertState): AlertKind[] {
  const alerts: AlertKind[] = [];
  if (workForHouse(house) !== "reforma" && house.condition <= RENOVATION_THRESHOLD) alerts.push("precisa-reforma");
  if (house.rentArrears > 0) alerts.push("aluguel-atrasado");
  if (house.condoArrears > 0) alerts.push("condominio-atrasado");
  if (house.financingArrears > 0) alerts.push("financiamento-atrasado");
  return alerts;
}

/** O pior alerta da casa, ou null quando não há nada a sinalizar. */
export function worstAlertForHouse(house: HouseAlertState): AlertKind | null {
  const alerts = alertsForHouse(house);
  if (alerts.length === 0) return null;
  return alerts.reduce((worst, alert) => (ALERT_SEVERITY[alert] > ALERT_SEVERITY[worst] ? alert : worst));
}

export interface HouseMarker {
  houseId: string;
  /** Camada do marcador: "obras" ou "alertas". */
  layer: "obras" | "alertas";
  kind: WorkKind | AlertKind;
  label: string;
  color: number;
  x: number;
  z: number;
}

/** Marcadores de obras e alertas de todas as moradias, na posição do lote
 *  (casa, prédio, casinha de vila ou unidade de condomínio). Casa sem lote
 *  no layout não ganha marcador — nunca quebra o mapa por registro órfão. */
export function houseMarkersFor(houses: ReadonlyArray<HouseAlertState & { id: string }>): HouseMarker[] {
  const markers: HouseMarker[] = [];
  for (const house of houses) {
    const lot = houseLotById(house.id);
    if (!lot) continue;
    const work = workForHouse(house);
    if (work) {
      markers.push({ houseId: house.id, layer: "obras", kind: work, label: WORK_LABELS[work], color: WORK_COLORS[work], x: lot.x, z: lot.z });
    }
    const alert = worstAlertForHouse(house);
    if (alert) {
      markers.push({ houseId: house.id, layer: "alertas", kind: alert, label: ALERT_LABELS[alert], color: ALERT_COLORS[alert], x: lot.x, z: lot.z });
    }
  }
  return markers;
}

export interface AlertSummary {
  /** Casas com obra em andamento (construção ou reforma). */
  works: number;
  /** Casas com pelo menos um alerta. */
  alerts: number;
  /** Quantas casas têm cada tipo de alerta (uma casa pode contar em mais de um). */
  byKind: Record<AlertKind, number>;
}

/** Resumo das obras e alertas para o HUD: totais e contagem por tipo. */
export function alertSummaryFor(houses: ReadonlyArray<HouseAlertState & { id: string }>): AlertSummary {
  const byKind: Record<AlertKind, number> = {
    "precisa-reforma": 0, "aluguel-atrasado": 0, "condominio-atrasado": 0, "financiamento-atrasado": 0,
  };
  let works = 0;
  let alerts = 0;
  for (const house of houses) {
    if (workForHouse(house)) works += 1;
    const alertsOfHouse = alertsForHouse(house);
    if (alertsOfHouse.length > 0) alerts += 1;
    for (const alert of alertsOfHouse) byKind[alert] += 1;
  }
  return { works, alerts, byKind };
}
