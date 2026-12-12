/**
 * Painel de opções (Fase H do PLANO-HUD, §4.5, v1.6.0): engrenagem ou
 * tecla O. Qualidade com descrição do efeito e fps medido ao lado,
 * tema de luz, tamanho da interface, reduzir movimento, atalhos
 * listados e "reiniciar mundo" no fim, separado, com confirmação
 * desenhada (nunca window.confirm). Preferências no localStorage,
 * nunca no save. O rodapé discreto guarda o que saiu da leitura
 * principal (§3.4): seed, ilha, vista, detalhe e o ritmo do tempo.
 */
import {
  GRAPHICS_QUALITY_LABELS, THEME_LABELS, UI_SCALE_LABELS,
  detailDistanceForQuality, type GraphicsQuality, type UiScale, type ViewOptions, type ViewTheme,
} from "../../../shared/viewOptions";
import { TERRAIN_KIND_LABELS, formatDistance } from "../../../shared/terrain";
import type { WorldState } from "../../../shared/types";
import { escapeHtml } from "./events";

const QUALITY_DESCRIPTIONS: Record<GraphicsQuality, string> = {
  baixo: "sem sombras, resolução 1×, menos vegetação e detalhe só de perto — o mais leve",
  medio: "sombras ligadas, resolução até 1,5×, vegetação média — equilíbrio (padrão)",
  alto: "sombras ligadas, resolução até 2×, vegetação cheia e detalhe de longe — o mais bonito",
};

export const SHORTCUTS: Array<[string, string]> = [
  ["Espaço", "pausar / continuar"],
  ["1 · 2 · 3 · 4", "velocidade 1× · 2× · 4× · 6×"],
  ["N", "avançar até a meia-noite e pausar"],
  ["B", "dashboard da cidade (D move a câmera — WASD)"],
  ["/", "buscar pessoa, família, empresa ou rua"],
  ["C", "camadas do mapa"],
  ["O", "opções"],
  ["WASD / setas", "mover a câmera (arrastar também move)"],
  ["Roda / pinça", "zoom ancorado no cursor / nos dedos"],
  ["Q / E", "girar a vista em passos de 45°"],
  ["Clique", "abrir o inspetor de pessoa, casa, empresa, obra ou lugar"],
  ["Duplo clique", "pessoa: seguir/trava a câmera · empresa: entrar · resto: voar até lá"],
  ["F", "seguir a pessoa selecionada"],
  ["Home / 0", "ver a cidade inteira"],
  ["P", "modo foto"],
  ["+ / −", "aproximar / afastar"],
  ["Esc", "fechar painel, limpar filtro ou sair da fábrica"],
  ["F2", "painel de performance (desenvolvedor)"],
];

export interface OptionsContext {
  fps: number;
  viewLabel: string;
  viewWidthMeters: number;
}

export function optionsPanelHtml(
  options: ViewOptions,
  world: WorldState | undefined,
  context: OptionsContext,
): string {
  const qualityButtons = (Object.keys(GRAPHICS_QUALITY_LABELS) as GraphicsQuality[]).map((quality) => `
    <button type="button" class="option-row${options.quality === quality ? " option-active" : ""}"
      data-quality="${quality}" aria-pressed="${options.quality === quality}">
      <span class="option-main"><strong>${GRAPHICS_QUALITY_LABELS[quality]}</strong>
      <span class="muted">${QUALITY_DESCRIPTIONS[quality]}</span></span>
      ${options.quality === quality
        ? `<span class="option-fps">${context.fps ? `${Math.round(context.fps)} fps medidos` : "medindo fps…"}</span>`
        : ""}
    </button>`).join("");
  const themeButtons = (Object.keys(THEME_LABELS) as ViewTheme[]).map((theme) => `
    <button type="button" class="chip${options.theme === theme ? " chip-active" : ""}"
      data-theme="${theme}" aria-pressed="${options.theme === theme}">${THEME_LABELS[theme]}</button>`).join("");
  const scaleButtons = (Object.keys(UI_SCALE_LABELS) as UiScale[]).map((scale) => `
    <button type="button" class="chip${options.uiScale === scale ? " chip-active" : ""}"
      data-ui-scale="${scale}" aria-pressed="${options.uiScale === scale}">${UI_SCALE_LABELS[scale]}</button>`).join("");
  const terrain = world?.terrain;
  return `<div class="inspector-head"><h2>Opções</h2>
      <button type="button" class="panel-close" data-close-panel aria-label="Fechar opções">✕ fechar</button>
      <span class="muted">preferências desta tela — nunca entram no save</span></div>
    <h4 class="card-subtitle">Qualidade gráfica</h4>
    <div class="option-list">${qualityButtons}</div>
    <h4 class="card-subtitle">Tema de luz</h4>
    <div class="chip-row">${themeButtons}</div>
    <h4 class="card-subtitle">Tamanho da interface</h4>
    <div class="chip-row">${scaleButtons}</div>
    <label class="layer-row option-toggle">
      <input type="checkbox" data-reduce-motion ${options.reduceMotion ? "checked" : ""} />
      <span>Reduzir movimento <span class="muted">(desliga transições do HUD, inércia e easing da câmera)</span></span>
    </label>
    <h4 class="card-subtitle">Atalhos de teclado</h4>
    <dl class="card-rows shortcut-list">${SHORTCUTS.map(([key, label]) => `
      <div class="card-row"><dt><kbd>${escapeHtml(key)}</kbd></dt><dd>${escapeHtml(label)}</dd></div>`).join("")}
    </dl>
    <div class="options-footer muted">
      ${world ? `seed ${world.seed} · ${world.procedural.resources.length} pontos de recurso` : ""}
      ${terrain ? `<br />ilha ${terrain.islandWidthKm}×${terrain.islandDepthKm} km · núcleo ${terrain.cityCoreWidthKm}×${terrain.cityCoreDepthKm} km em ${TERRAIN_KIND_LABELS[terrain.coreKind]} · mar ${terrain.seaPercent}% · ${terrain.buildablePercent}% construível` : ""}
      <br />vista ${escapeHtml(context.viewLabel)} · tela cobre ~${formatDistance(context.viewWidthMeters)} · detalhe até vista ${detailDistanceForQuality(options.quality)} (qualidade ${GRAPHICS_QUALITY_LABELS[options.quality]})
      <br />1× = 1 minuto simulado por segundo real · clique abre o inspetor · duplo clique: pessoa segue, empresa entra, resto voa até lá · arrastar/WASD move · Q/E gira 45°
    </div>
    <div class="danger-zone">
      <button type="button" class="danger-button" data-reset-open>Reiniciar mundo…</button>
      <span class="muted">apaga o save atual e cria uma cidade nova</span>
    </div>`;
}

/** Confirmação desenhada do reiniciar mundo (não é window.confirm). */
export function resetConfirmHtml(world: WorldState | undefined): string {
  const alive = world?.residents.filter((resident) => resident.alive).length;
  return `<div class="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="reset-title">
    <h2 id="reset-title">Reiniciar o mundo?</h2>
    <p>Isso apaga o save atual${world ? ` — dia ${world.day}, ${alive} pessoas, toda a história da cidade` : ""}
      e cria uma cidade nova do kit inicial. Não tem como desfazer.</p>
    <div class="modal-actions">
      <button type="button" class="chip" data-reset-cancel>Cancelar</button>
      <button type="button" class="danger-button" data-reset-confirm>Reiniciar mundo</button>
    </div>
  </div>`;
}
