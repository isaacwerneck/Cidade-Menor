/**
 * Busca com sugestões e filtros de destaque (Fase H do PLANO-HUD,
 * §4.4, v1.6.0).
 *
 * A busca encontra pessoa, família (casa), empresa, rua e lugar —
 * tudo derivado do mundo/layout atuais, sem campo novo. Enter voa até
 * o primeiro resultado. Busca vazia mostra quem precisa de atenção e
 * os lugares focáveis. Os filtros viram destaque no mapa (marcador +
 * contador, um por vez): a lista de quem se encaixa sai daqui, o
 * marcador 3D é desenhado pelo main.
 */
import type { Resident, WorldState } from "../../../shared/types";
import { cityLayout, houseLotById, streets } from "../../../shared/layout";
import { focusPlaces } from "../../../shared/mapLayers";
import { canWork, PROFESSION_LABELS } from "../../../shared/life";
import type { WorldIndex } from "./worldIndex";
import { escapeHtml } from "./events";

export type SearchResult =
  | { type: "resident"; id: string; label: string; sub: string }
  | { type: "family"; homeId: string; label: string; sub: string }
  | { type: "factory"; id: string; label: string; sub: string }
  | { type: "street"; id: string; label: string; sub: string; x: number; z: number }
  | { type: "place"; kind: string; label: string; sub: string; x: number; z: number };

const TYPE_LABELS: Record<SearchResult["type"], string> = {
  resident: "Pessoa",
  family: "Família",
  factory: "Empresa",
  street: "Rua",
  place: "Lugar",
};

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function houseLabel(homeId: string): string {
  if (homeId.startsWith("predio-")) return `Prédio ${homeId.replace("predio-", "")}`;
  if (homeId.startsWith("vila-")) return `Casinha vila ${homeId.replace("vila-", "")}`;
  if (homeId.startsWith("cond-")) return `Unidade condomínio ${homeId.replace("cond-", "")}`;
  return `Casa ${homeId.replace("casa-", "")}`;
}

/** Quem precisa de atenção: felicidade ou saúde abaixo de 40 (o mesmo
 *  critério do filtro da Fase F), do pior para o melhor. */
export function attentionResidents(index: WorldIndex): Resident[] {
  return index.aliveResidents
    .filter((resident) => resident.happiness < 40 || resident.health < 40)
    .sort((a, b) => Math.min(a.happiness, a.health) - Math.min(b.happiness, b.health));
}

export function attentionReason(resident: Resident): string {
  const reasons: string[] = [];
  if (resident.happiness < 40) reasons.push(`felicidade ${resident.happiness}`);
  if (resident.health < 40) reasons.push(`saúde ${Math.round(resident.health)}`);
  // needs.hunger é saciedade: baixa = com fome (correção da Fase J).
  if (resident.needs.hunger < 30) reasons.push("com fome");
  if (resident.needs.energy < 25) reasons.push("exaurido(a)");
  return reasons.join(" · ") || resident.thought;
}

function allEntries(world: WorldState, index: WorldIndex): SearchResult[] {
  const entries: SearchResult[] = [];
  for (const resident of index.aliveResidents) {
    const job = resident.jobFactoryId
      ? index.factoryById.get(resident.jobFactoryId)?.name ?? resident.jobFactoryId
      : canWork(resident.ageYears) ? "desempregado(a)" : "sem trabalho";
    entries.push({
      type: "resident",
      id: resident.id,
      label: resident.name,
      sub: `${resident.ageYears} anos · ${PROFESSION_LABELS[resident.profession]} · ${job} · ${houseLabel(resident.homeId)}`,
    });
  }
  for (const [homeId, household] of index.residentsByHomeId) {
    if (!houseLotById(homeId)) continue;
    const names = household.map((resident) => resident.name).join(", ");
    entries.push({
      type: "family",
      homeId,
      label: `Família da ${houseLabel(homeId).toLowerCase()}`,
      sub: names,
    });
  }
  for (const factory of world.factories) {
    const staff = index.staffByFactoryId.get(factory.id)?.length ?? 0;
    entries.push({
      type: "factory",
      id: factory.id,
      label: factory.name,
      sub: `${staff} funcionário(s) · ${factory.status}`,
    });
  }
  for (const street of streets) {
    entries.push({
      type: "street",
      id: street.id,
      label: street.name,
      sub: street.axis === "x" ? "rua leste–oeste" : "rua norte–sul",
      x: street.axis === "x" ? 0 : street.at,
      z: street.axis === "x" ? street.at : 0,
    });
  }
  for (const place of focusPlaces()) {
    entries.push({
      type: "place",
      kind: place.kind,
      label: place.label,
      sub: "lugar",
      x: place.x,
      z: place.z,
    });
  }
  entries.push({
    type: "place", kind: "praca", label: "Praça Central", sub: "lugar",
    x: cityLayout.plaza.x, z: cityLayout.plaza.z,
  });
  return entries;
}

/** Sugestões enquanto digita: prefixo primeiro, depois contém. */
export function searchEntries(
  world: WorldState,
  index: WorldIndex,
  query: string,
  limit = 8,
): SearchResult[] {
  const needle = normalize(query.trim());
  if (!needle) return [];
  const scored: Array<{ entry: SearchResult; score: number }> = [];
  for (const entry of allEntries(world, index)) {
    const label = normalize(entry.label);
    const sub = normalize(entry.sub);
    let score = -1;
    if (label.startsWith(needle)) score = 0;
    else if (label.includes(needle)) score = 1;
    else if (sub.includes(needle)) score = 2;
    if (score >= 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => a.score - b.score || a.entry.label.localeCompare(b.entry.label));
  // Sem duplicar lugar/empresa com o mesmo nome (escola aparece nos dois).
  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const { entry } of scored) {
    const key = `${entry.type}:${normalize(entry.label)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(entry);
    if (results.length >= limit) break;
  }
  return results;
}

export function searchResultDataAttributes(result: SearchResult): string {
  switch (result.type) {
    case "resident": return `data-goto-resident="${escapeHtml(result.id)}"`;
    case "family": return `data-goto-house="${escapeHtml(result.homeId)}"`;
    case "factory": return `data-goto-factory="${escapeHtml(result.id)}"`;
    case "street":
      return `data-goto-place="rua" data-x="${result.x}" data-z="${result.z}" data-label="${escapeHtml(result.label)}" data-street-id="${escapeHtml(result.id)}"`;
    case "place":
      return `data-goto-place="${escapeHtml(result.kind)}" data-x="${result.x}" data-z="${result.z}" data-label="${escapeHtml(result.label)}"`;
  }
}

export function searchResultsHtml(results: readonly SearchResult[]): string {
  if (results.length === 0) {
    return `<p class="empty-note">Nada encontrado com esse nome.</p>`;
  }
  return `<ul class="result-list">${results.map((result) => `
    <li><button type="button" class="result-row" ${searchResultDataAttributes(result)}>
      <span class="result-type">${TYPE_LABELS[result.type]}</span>
      <span class="result-body"><strong>${escapeHtml(result.label)}</strong>
      <span class="muted">${escapeHtml(result.sub)}</span></span>
    </button></li>`).join("")}</ul>`;
}

/** Busca vazia: quem precisa de atenção + lugares (§4.4). */
export function emptySearchHtml(world: WorldState, index: WorldIndex): string {
  const attention = attentionResidents(index).slice(0, 5);
  const attentionHtml = attention.length
    ? `<ul class="result-list">${attention.map((resident) => `
      <li><button type="button" class="result-row" data-goto-resident="${escapeHtml(resident.id)}">
        <span class="result-type result-type-alert">Atenção</span>
        <span class="result-body"><strong>${escapeHtml(resident.name)}</strong>
        <span class="muted">${escapeHtml(attentionReason(resident))}</span></span>
      </button></li>`).join("")}</ul>`
    : `<p class="empty-note">Ninguém precisando de atenção agora.</p>`;
  const places = focusPlaces();
  const placesHtml = `<div class="chip-row">${places.map((place) => `
    <button type="button" class="chip" data-goto-place="${place.kind}"
      data-x="${place.x}" data-z="${place.z}" data-label="${escapeHtml(place.label)}">${escapeHtml(place.label)}</button>`).join("")}</div>`;
  void world;
  return `<h3 class="panel-subtitle">Quem precisa de atenção</h3>${attentionHtml}
    <h3 class="panel-subtitle">Lugares</h3>${placesHtml}`;
}

/** Filtros de destaque no mapa (§4.4): um por vez, Esc limpa. */
export type MapFilter = "atencao" | "desempregados" | "carregando";

export const MAP_FILTERS: Array<{ id: MapFilter; label: string; color: number }> = [
  { id: "atencao", label: "Precisando de atenção", color: 0xf0a8a0 },
  { id: "desempregados", label: "Desempregados", color: 0xf2d492 },
  { id: "carregando", label: "Carregando material", color: 0xa8c8f0 },
];

export function filterResidents(index: WorldIndex, filter: MapFilter): Resident[] {
  switch (filter) {
    case "atencao": return attentionResidents(index);
    case "desempregados":
      return index.aliveResidents.filter(
        (resident) => canWork(resident.ageYears) && resident.jobFactoryId === "",
      );
    case "carregando":
      return index.aliveResidents.filter((resident) => resident.carrying !== undefined);
  }
}
