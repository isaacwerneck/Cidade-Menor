/**
 * Camadas agrupadas com legenda visual (Fase H do PLANO-HUD, §4.3,
 * v1.6.0): Leitura / Análise / Alertas, sob demanda (botão ou tecla
 * C). Ligar uma camada mostra a legenda dela no canto do mapa enquanto
 * estiver ativa — a legenda deixou de ser frase enterrada no painel.
 * O botão de camadas ganha contador de alertas ativos.
 */
import type { ViewOptions } from "../../../shared/viewOptions";
import {
  ALERT_LABELS, LAND_PRICE_LABELS, LAND_USE_LABELS, WORK_LABELS, alertSummaryFor,
} from "../../../shared/mapLayers";
import type { WorldState } from "../../../shared/types";
import { escapeHtml } from "./events";

export type LayerKey =
  | "showNames" | "showResources" | "showDetail"
  | "showLandUse" | "showLandPrice" | "showTransport"
  | "showWorks" | "showAlerts" | "showShortage" | "showHousingDemand";

export interface LayerDef {
  key: LayerKey;
  label: string;
  group: "Leitura" | "Análise" | "Alertas";
  /** Legenda visual: amostras cor+forma+nome mostradas no canto do mapa. */
  legend: Array<{ color: string; shape: "square" | "diamond" | "cone" | "dot"; label: string }>;
}

export const LAYER_DEFS: LayerDef[] = [
  {
    key: "showNames", label: "Nomes", group: "Leitura",
    legend: [{ color: "#f4f5f6", shape: "dot", label: "placa de prédio/lugar" }],
  },
  {
    key: "showResources", label: "Recursos", group: "Leitura",
    legend: [{ color: "#a8d8a8", shape: "dot", label: "ponto de recurso e lote vazio" }],
  },
  {
    key: "showDetail", label: "Detalhe", group: "Leitura",
    legend: [{ color: "#c8ccd0", shape: "dot", label: "postes, bancos, jardins e árvores" }],
  },
  {
    key: "showLandUse", label: "Uso do solo", group: "Análise",
    legend: [
      { color: "#66bb6a", shape: "square", label: LAND_USE_LABELS.residencial },
      { color: "#ff9800", shape: "square", label: LAND_USE_LABELS.industrial },
      { color: "#42a5f5", shape: "square", label: LAND_USE_LABELS.institucional },
      { color: "#ab47bc", shape: "square", label: LAND_USE_LABELS.lazer },
      { color: "#90a4ae", shape: "square", label: LAND_USE_LABELS.transporte },
    ],
  },
  {
    key: "showLandPrice", label: "Preço da terra", group: "Análise",
    legend: [
      { color: "#66bb6a", shape: "square", label: LAND_PRICE_LABELS.barato },
      { color: "#ffca28", shape: "square", label: LAND_PRICE_LABELS.medio },
      { color: "#ef5350", shape: "square", label: LAND_PRICE_LABELS.caro },
    ],
  },
  {
    key: "showTransport", label: "Transporte", group: "Análise",
    legend: [
      { color: "#90a4ae", shape: "square", label: "ruas principais" },
      { color: "#f4f5f6", shape: "dot", label: "ponto de ônibus" },
    ],
  },
  {
    key: "showWorks", label: "Obras", group: "Alertas",
    legend: [
      { color: "#42a5f5", shape: "cone", label: WORK_LABELS.construcao },
      { color: "#ffa726", shape: "cone", label: WORK_LABELS.reforma },
    ],
  },
  {
    key: "showAlerts", label: "Alertas de moradia", group: "Alertas",
    legend: [
      { color: "#fb8c00", shape: "diamond", label: ALERT_LABELS["precisa-reforma"] },
      { color: "#ef5350", shape: "diamond", label: "atraso de aluguel, condomínio ou financiamento" },
    ],
  },
  {
    key: "showShortage", label: "Escassez", group: "Alertas",
    legend: [
      { color: "#ef5350", shape: "diamond", label: "fábrica parada por falta de material" },
    ],
  },
  {
    key: "showHousingDemand", label: "Demanda de moradia", group: "Alertas",
    legend: [
      { color: "#ab47bc", shape: "cone", label: "família aguardando casa nova" },
    ],
  },
];

/** Quantos alertas existem agora (para o contador no botão Camadas):
 *  casas com alerta + escassezes ativas + famílias aguardando casa. */
export function activeAlertCount(world: WorldState): number {
  const houseAlerts = alertSummaryFor(world.houses ?? []).alerts;
  const shortages = world.economy?.shortages.length ?? 0;
  const waiting = (world.growth?.demands ?? [])
    .filter((demand) => demand.kind === "moradia" && demand.status !== "atendida").length;
  return houseAlerts + shortages + waiting;
}

export function layersPanelHtml(options: ViewOptions, world: WorldState | undefined): string {
  const groups: Array<LayerDef["group"]> = ["Leitura", "Análise", "Alertas"];
  const alertCount = world ? activeAlertCount(world) : 0;
  return `<div class="inspector-head"><h2>Camadas</h2>
      <button type="button" class="panel-close" data-close-panel aria-label="Fechar camadas">✕ fechar</button>
      <span class="muted">${alertCount ? `${alertCount} alerta(s) ativo(s) na cidade` : "nenhum alerta ativo"}</span></div>
    ${groups.map((group) => `
      <h4 class="card-subtitle">${group}</h4>
      <div class="layer-list">${LAYER_DEFS.filter((def) => def.group === group).map((def) => `
        <label class="layer-row">
          <input type="checkbox" data-layer="${def.key}" ${options[def.key] ? "checked" : ""} />
          <span>${escapeHtml(def.label)}</span>
        </label>`).join("")}</div>`).join("")}
    <p class="empty-note">A legenda de cada camada ligada aparece no canto do mapa.</p>`;
}

/** Legenda visual no canto do mapa: só camadas de análise/alerta ligadas
 *  (leitura é o padrão da cena e não precisa de legenda permanente). */
export function legendHtml(options: ViewOptions): string {
  const active = LAYER_DEFS.filter(
    (def) => def.group !== "Leitura" && options[def.key],
  );
  if (active.length === 0) return "";
  return active.map((def) => `
    <div class="legend-group"><strong>${escapeHtml(def.label)}</strong>
      ${def.legend.map((item) => `
        <span class="legend-item"><span class="legend-swatch legend-${item.shape}"
          style="background:${item.color}"></span>${escapeHtml(item.label)}</span>`).join("")}
    </div>`).join("");
}
