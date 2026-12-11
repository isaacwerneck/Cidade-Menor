/** Camadas de mapa do observador (RF-32, v0.41.0).
 *  Regras puras das camadas de uso do solo, transporte e preço da terra, mais
 *  o alvo de foco de cada prédio — tudo derivado do layout/terreno, sem campo
 *  no save. O cliente (createCity.ts) só desenha os retângulos no chão; o
 *  HUD (main.ts) lista os lugares focáveis e a legenda. */

import { busStopPositions, playgroundRect, sportsCourtRect } from "./cityDetail";
import { RENOVATION_THRESHOLD, type HouseRecord } from "./housing";
import { allHouseLots, cityLayout, condominiumUnits, houseLotById, villageUnits } from "./layout";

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

/** Uma zona por área da cidade, derivada do layout: fábrica vira zona
 *  industrial ao redor do prédio; a fileira de casas e cada conjunto viram
 *  zona residencial; escola+faculdade dividem a zona institucional; praça,
 *  parquinho e quadra são lazer; as duas ruas são transporte. */
export function landUseZones(): LandUseZone[] {
  const zones: LandUseZone[] = [];
  for (const factory of cityLayout.factories) {
    zones.push({
      id: `uso-${factory.id}`, kind: "industrial", label: factory.name,
      x: factory.x, z: factory.z, width: 7, depth: 6,
    });
  }
  // Fileira de casas e lotes futuros (z 9,5–18,5 cobre as casas em z=12 e os
  // lotes em z=16,5 sem encostar na praça nem na quadra).
  zones.push({
    id: "uso-casas", kind: "residencial", label: "Casas",
    x: 0, z: 14, width: 43, depth: 9,
  });
  for (const building of cityLayout.apartmentBuildings) {
    zones.push({
      id: `uso-${building.id}`, kind: "residencial", label: building.name,
      x: building.x, z: building.z, width: 6, depth: 6,
    });
  }
  for (const village of cityLayout.villages) {
    zones.push({
      id: `uso-${village.id}`, kind: "residencial", label: village.name,
      x: village.x, z: village.z, width: 9, depth: 8,
    });
  }
  for (const condominium of cityLayout.condominiums) {
    zones.push({
      id: `uso-${condominium.id}`, kind: "residencial", label: condominium.name,
      x: condominium.x, z: condominium.z, width: 10, depth: 8,
    });
  }
  zones.push({
    id: "uso-escola", kind: "institucional", label: "Escola e Faculdade",
    x: 6.5, z: -14.5, width: 21, depth: 5.5,
  });
  zones.push({
    id: "uso-praca", kind: "lazer", label: "Praça",
    x: cityLayout.plaza.x, z: cityLayout.plaza.z, width: 7, depth: 6,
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
  zones.push({
    id: "uso-rua-h", kind: "transporte", label: "Rua principal",
    x: 0, z: 0, width: cityLayout.width, depth: 2,
  });
  zones.push({
    id: "uso-rua-v", kind: "transporte", label: "Rua transversal",
    x: 0, z: 0, width: 2, depth: cityLayout.depth,
  });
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

/** Um azulejo de preço por lote construível da cidade — casa, prédio,
 *  casinha de vila e unidade de condomínio — com o multiplicador de obra do
 *  terreno naquele ponto. O chamador passa como ler o multiplicador (o
 *  cliente usa a grade de terreno em cache por seed). */
export function landPriceTiles(
  multiplierAt: (x: number, z: number) => number,
): LandPriceTile[] {
  const tiles: LandPriceTile[] = [];
  const add = (id: string, x: number, z: number, width: number, depth: number) => {
    const multiplier = multiplierAt(x, z);
    tiles.push({ id, x, z, width, depth, multiplier, band: landPriceBandFor(multiplier) });
  };
  for (const lot of allHouseLots()) add(lot.id, lot.x, lot.z, 2.6, 2.4);
  for (const building of cityLayout.apartmentBuildings) add(building.id, building.x, building.z, 4, 4);
  for (const unit of villageUnits()) add(unit.id, unit.x, unit.z, 2.4, 2.2);
  for (const unit of condominiumUnits()) add(unit.id, unit.x, unit.z, 2.4, 2.2);
  return tiles;
}

/** Lugares que o observador pode focar (RF-32, v0.41.0): a câmera vai ao
 *  centro do lugar com a vista fechada no tamanho do prédio — fábrica e
 *  prédio pedem vista 7, casa vista 5 (o menor prédio), praça vista 9. */
export type FocusPlaceKind =
  | "fabrica" | "casa" | "escola" | "faculdade" | "praca" | "predio" | "vila" | "condominio";

export const FOCUS_VIEW_SIZE: Record<FocusPlaceKind, number> = {
  fabrica: 7,
  casa: 5,
  escola: 8,
  faculdade: 8,
  praca: 9,
  predio: 7,
  vila: 8,
  condominio: 8,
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

/** A lista de lugares focáveis do HUD, na mesma ordem do layout: fábricas,
 *  escola, faculdade, praça, prédio, vilas e condomínios. */
export function focusPlaces(): FocusPlace[] {
  const places: FocusPlace[] = [];
  for (const factory of cityLayout.factories) {
    places.push({ kind: "fabrica", label: factory.name, x: factory.x, z: factory.z });
  }
  places.push({ kind: "escola", label: cityLayout.school.name, x: cityLayout.school.x, z: cityLayout.school.z });
  places.push({ kind: "faculdade", label: cityLayout.college.name, x: cityLayout.college.x, z: cityLayout.college.z });
  places.push({ kind: "praca", label: "Praça", x: cityLayout.plaza.x, z: cityLayout.plaza.z });
  for (const building of cityLayout.apartmentBuildings) {
    places.push({ kind: "predio", label: building.name, x: building.x, z: building.z });
  }
  for (const village of cityLayout.villages) {
    places.push({ kind: "vila", label: village.name, x: village.x, z: village.z });
  }
  for (const condominium of cityLayout.condominiums) {
    places.push({ kind: "condominio", label: condominium.name, x: condominium.x, z: condominium.z });
  }
  return places;
}

/** Posições da camada de transporte (RF-32, v0.41.0): as duas ruas em faixa
 *  e os pontos de ônibus — o cliente desenha a faixa sobre a rua e um disco
 *  em cada ponto, sem tocar em prédio. */
export interface TransportLayer {
  horizontalRoad: { x: number; z: number; width: number; depth: number };
  verticalRoad: { x: number; z: number; width: number; depth: number };
  busStops: { x: number; z: number }[];
}

export function transportLayer(): TransportLayer {
  return {
    horizontalRoad: { x: 0, z: 0, width: cityLayout.width, depth: 2 },
    verticalRoad: { x: 0, z: 0, width: 2, depth: cityLayout.depth },
    busStops: busStopPositions().map((stop) => ({ x: stop.x, z: stop.z })),
  };
}

/** Camadas de obras e alertas (RF-32, v0.42.0): o que está acontecendo com
 *  cada moradia, derivado só do HouseRecord — sem campo novo no save. Obra é
 *  construção ou reforma em andamento; alerta é casa pedindo reforma ou
 *  dinheiro em atraso. Uma casa mostra no máximo um marcador de obra e um
 *  de alerta (o pior, pela severidade), para o mapa não virar confete. */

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
