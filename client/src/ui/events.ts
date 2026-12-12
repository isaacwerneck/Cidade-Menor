/**
 * Eventos clicáveis e filtráveis (Fase H do PLANO-HUD, §3.2/§8, v1.6.0).
 *
 * O mundo guarda eventos como texto (`WorldState.events`, cap 30, mais
 * recentes primeiro) — sem tipo nem lugar estruturados. Este módulo
 * classifica cada mensagem por tipo/gravidade com regras sobre o texto
 * real que a simulação emite e resolve o destino do clique procurando
 * no texto o nome de uma pessoa, de uma empresa ou de uma casa do
 * mundo atual. Sem nome reconhecido, o clique vai para a praça (centro
 * da cidade) — nunca inventa um lugar. Cor nunca é a única informação:
 * cada evento tem ícone de forma + rótulo do tipo (§6.3).
 */
import type { WorldEvent, WorldState } from "../../../shared/types";
import { cityLayout, houseLotById } from "../../../shared/layout";
import type { WorldIndex } from "./worldIndex";

export type EventKind =
  | "nascimento" | "morte" | "obra" | "escassez" | "trabalho"
  | "moradia" | "economia" | "estudo" | "cidade";

export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  nascimento: "Nascimento",
  morte: "Morte",
  obra: "Obra",
  escassez: "Escassez",
  trabalho: "Trabalho",
  moradia: "Moradia",
  economia: "Economia",
  estudo: "Estudo",
  cidade: "Cidade",
};

/** Ícone de forma por tipo (não é emoji: é glifo geométrico + rótulo). */
export const EVENT_KIND_ICONS: Record<EventKind, string> = {
  nascimento: "✚",
  morte: "✝",
  obra: "▲",
  escassez: "◆",
  trabalho: "■",
  moradia: "⌂",
  economia: "●",
  estudo: "▣",
  cidade: "◎",
};

export type EventSeverity = "alerta" | "bom" | "info";

// Regras sobre os formatos REAIS de log da simulação (grep em
// server/src + shared, revisão pós-Fase L): venda/compra de material
// ("Usina vendeu 2 energia para a cidade…", "Oficina comprou 2 energia
// de Usina…"), entrega de carregador ("Otavio entregou 5 comida na
// Mercado.") e causa de escassez ("Padaria sem comida — a Fazenda tem
// 2, mas ninguém transportou", shared/economy.ts shortageCauseFor)
// precisam cair em economia/escassez, não em "cidade". Moradia vem
// antes de economia para "vendeu a casa" não virar venda de material.
const KIND_RULES: Array<[EventKind, RegExp]> = [
  ["nascimento", /^(Nasceu|Nasceu mais um)/],
  ["morte", /morreu aos/],
  ["escassez", /(falta|escassez|sem estoque|prateleira vazia|parada por falta|parada — falta|sem (comida|energia|pão|farinha|madeira|pedra|roupa) —|ninguém transportou|ninguém trouxe|sem pão para vender|voltou a produzir|desistiu da fila)/i],
  ["obra", /(obra|reforma|entregue|pronta para morar|etapa .* concluída|sala nova)/i],
  ["estudo", /(estudos|ensino médio|faculdade|turma se formou|matriculou)/i],
  ["trabalho", /(prova|contratado|demitido|promoção|advertência|salário|posto na|perdeu o posto|pedreiro\(a\) formal|aposentou|negociou aumento|matou o trabalho)/i],
  ["moradia", /(aluguel|condomínio|casa própria|financiamento|herdou a casa|comprou (a casa|o prédio)|vendeu (a casa|o prédio)|perdeu a casa|mudou para a casa|se mudou para a casa|voltou a ser alugada|parcela da casa|quitou o financiamento)/i],
  ["economia", /(reputação|preço|importou|importadas|importação|repasse|subsídio|vendeu \d|comprou \d|entregou \d|comprou roupa nova|arrecadou|imposto|fundo municipal|export|barco (partiu|voltou))/i],
];

export function classifyEvent(message: string): EventKind {
  for (const [kind, pattern] of KIND_RULES) {
    if (pattern.test(message)) return kind;
  }
  return "cidade";
}

const ALERT_PATTERN = /(morreu|obra parada|não pagou|perdeu a casa|demitido|não passou|advertência|falta|escassez|rebaixado|separaram|prateleira vazia|ninguém transportou|parada — falta)/i;
const GOOD_PATTERN = /(nasceu|entregue|pronta|contratado|promoção|formou|concluiu|quitou|herdou|aumento|retomada|fundada|marco da cidade)/i;

export function severityForEvent(message: string): EventSeverity {
  if (ALERT_PATTERN.test(message)) return "alerta";
  if (GOOD_PATTERN.test(message)) return "bom";
  return "info";
}

/** Destino do clique num evento: pessoa, empresa, casa ou lugar. */
export type EventTarget =
  | { type: "resident"; id: string }
  | { type: "factory"; id: string }
  | { type: "house"; id: string }
  | { type: "place"; kind: "praca" | "escola"; x: number; z: number; label: string };

export function targetForEvent(
  message: string,
  world: WorldState,
  index: WorldIndex,
): EventTarget {
  // Pessoa: primeira menção no texto (nome mais longo desempata —
  // evita casar prefixo de outro nome).
  let bestResident: { id: string; at: number; length: number } | undefined;
  for (const resident of world.residents) {
    const at = message.indexOf(resident.name);
    if (at < 0) continue;
    if (!bestResident || at < bestResident.at
      || (at === bestResident.at && resident.name.length > bestResident.length)) {
      bestResident = { id: resident.id, at, length: resident.name.length };
    }
  }
  if (bestResident) return { type: "resident", id: bestResident.id };
  // Empresa pela primeira menção ("Oficina parada — falta energia
  // (a Usina tem 4...)" é sobre a Oficina, não sobre a Usina).
  let bestFactory: { id: string; at: number } | undefined;
  for (const factory of world.factories) {
    if (!factory.name) continue;
    const at = message.indexOf(factory.name);
    if (at < 0) continue;
    if (!bestFactory || at < bestFactory.at) bestFactory = { id: factory.id, at };
  }
  if (bestFactory) return { type: "factory", id: bestFactory.id };
  // Casa pelo número ("casa 3", "prédio 2", "unidade 4").
  const houseMatch = /(?:casa|prédio|unidade|casinha)(?: vila)? (\d+)/i.exec(message);
  if (houseMatch) {
    const candidates = [
      `casa-${houseMatch[1]}`, `predio-${houseMatch[1]}`,
      `vila-${houseMatch[1]}`, `cond-${houseMatch[1]}`,
    ];
    const found = candidates.find((id) => index.houseById.has(id) && houseLotById(id));
    if (found) return { type: "house", id: found };
  }
  if (/escola/i.test(message)) {
    return {
      type: "place", kind: "escola",
      x: cityLayout.school.x, z: cityLayout.school.z, label: "Escola",
    };
  }
  return {
    type: "place", kind: "praca",
    x: cityLayout.plaza.x, z: cityLayout.plaza.z, label: "Praça Central",
  };
}

export interface ClassifiedEvent {
  event: WorldEvent;
  kind: EventKind;
  severity: EventSeverity;
  target: EventTarget;
}

export function classifyEvents(
  world: WorldState,
  index: WorldIndex,
  filter: EventKind | "todos",
  limit: number,
): ClassifiedEvent[] {
  const classified: ClassifiedEvent[] = [];
  for (const event of world.events) {
    const kind = classifyEvent(event.message);
    if (filter !== "todos" && kind !== filter) continue;
    classified.push({
      event,
      kind,
      severity: severityForEvent(event.message),
      target: targetForEvent(event.message, world, index),
    });
    if (classified.length >= limit) break;
  }
  return classified;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Atributos data-* do destino, lidos pela delegação de clique no main. */
export function targetDataAttributes(target: EventTarget): string {
  switch (target.type) {
    case "resident": return `data-goto-resident="${escapeHtml(target.id)}"`;
    case "factory": return `data-goto-factory="${escapeHtml(target.id)}"`;
    case "house": return `data-goto-house="${escapeHtml(target.id)}"`;
    case "place":
      return `data-goto-place="${target.kind}" data-x="${target.x}" data-z="${target.z}" data-label="${escapeHtml(target.label)}"`;
  }
}

export function eventListHtml(events: readonly ClassifiedEvent[]): string {
  if (events.length === 0) {
    return `<p class="empty-note">Nenhum evento deste tipo nos registros recentes.</p>`;
  }
  return `<ul class="event-list">${events.map(({ event, kind, severity, target }) => `
    <li>
      <button type="button" class="event-row severity-${severity}" ${targetDataAttributes(target)}
        title="Ir até o lugar do fato">
        <span class="event-icon" aria-hidden="true">${EVENT_KIND_ICONS[kind]}</span>
        <span class="event-body">
          <span class="event-meta">dia ${event.day} · ${escapeHtml(event.time)} · ${EVENT_KIND_LABELS[kind]}</span>
          <span class="event-message">${escapeHtml(event.message)}</span>
        </span>
      </button>
    </li>`).join("")}</ul>`;
}

export const EVENT_FILTERS: Array<{ id: EventKind | "todos"; label: string }> = [
  { id: "todos", label: "Todos" },
  { id: "nascimento", label: "Nascimentos" },
  { id: "morte", label: "Mortes" },
  { id: "obra", label: "Obras" },
  { id: "escassez", label: "Escassez" },
  { id: "trabalho", label: "Trabalho" },
  { id: "moradia", label: "Moradia" },
  { id: "economia", label: "Economia" },
  { id: "estudo", label: "Estudo" },
  { id: "cidade", label: "Cidade" },
];

export function eventFilterChipsHtml(active: EventKind | "todos"): string {
  return `<div class="chip-row" role="group" aria-label="Filtrar eventos por tipo">${EVENT_FILTERS.map(
    (filter) => `<button type="button" class="chip${filter.id === active ? " chip-active" : ""}"
      data-event-filter="${filter.id}" aria-pressed="${filter.id === active}">${filter.label}</button>`,
  ).join("")}</div>`;
}
