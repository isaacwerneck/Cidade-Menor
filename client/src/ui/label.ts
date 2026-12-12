import * as THREE from "three";

/**
 * Rótulos novos da Fase K (PLANO-HUD §6.2/§7.2.6): nome só de prédio e
 * do selecionado por padrão, sprite menor, teste de profundidade ligado
 * (não atravessa prédio), escala compensando o zoom (tamanho de leitura
 * constante na tela) e orçamento de visíveis.
 *
 * Textura compartilhada/atlas paginado: páginas de canvas 2048×1024
 * com células de 512×96 (4 colunas × 10 linhas inteiras = 40 células
 * por página); cada texto ocupa uma célula para sempre (mesmo texto
 * reusa a célula) e o sprite usa uma cópia da textura da página com
 * offset/repeat da sua célula. Quando uma página enche, nasce outra —
 * célula viva NUNCA é reusada (a versão anterior calculava
 * 1024/96 = 10,666 linhas, índice fracionário, e após ~41 textos um
 * sprite antigo passava a mostrar o texto novo; revisão pós-Fase L).
 * O texto dinâmico do interior tem canvas próprio, fora do atlas.
 */

export type LabelKind =
  | "predio" | "lugar" | "obra" | "fila" | "pessoa" | "alerta" | "interior";

/** Prioridade no orçamento: selecionado/alerta primeiro, fila por último. */
const LABEL_PRIORITY: Record<LabelKind, number> = {
  pessoa: 0,
  alerta: 1,
  predio: 2,
  lugar: 3,
  obra: 4,
  fila: 5,
  interior: 6,
};

/** Teto de rótulos visíveis ao mesmo tempo (prédios + selecionado +
 *  alertas cabem; rua/fila só entram se sobrar orçamento). */
export const MAX_VISIBLE_LABELS = 18;

/** Altura do rótulo na tela, em fração da meia-altura da vista: com a
 *  compensação de zoom, o nome lê do mesmo tamanho no bairro e na rua. */
const LABEL_SCREEN_FRACTION = 0.052;

export interface LabelEntry {
  sprite: THREE.Sprite;
  kind: LabelKind;
  /** Escala relativa pedida na criação (prédio 0,82, pessoa 0,48...). */
  scale: number;
  /** Largura/altura da pílula desenhada no atlas. */
  aspect: number;
  /** Ligado/desligado por quem manda (pessoa: só selecionado/seguido). */
  enabled: boolean;
}

const registry = new Set<LabelEntry>();

/**
 * Altura mundial do rótulo para a vista atual: proporcional ao
 * `viewSize` (leitura constante), com piso/teto para não sumir na vista
 * de pessoa nem virar outdoor na vista de cidade.
 */
export function labelHeightForView(viewSize: number, scale: number): number {
  const compensated = viewSize * LABEL_SCREEN_FRACTION * (scale / 0.82);
  return Math.max(0.34 * (scale / 0.82), Math.min(3.4 * (scale / 0.82), compensated));
}

/** Um rótulo entra na vista atual? Regras por nível de leitura (§5):
 *  prédio/lugar sempre; obra até o bairro; fila só rua/pessoa; pessoa
 *  só quando habilitada (selecionado/seguido). */
export function labelEligibleForView(kind: LabelKind, viewSize: number, enabled: boolean): boolean {
  if (!enabled) return false;
  switch (kind) {
    case "fila": return viewSize <= 26;
    case "obra": return viewSize <= 62;
    case "interior": return true;
    default: return true;
  }
}

/**
 * Seleção do orçamento (pura, testável): ordena por prioridade e corta
 * no teto. Devolve os índices visíveis.
 */
export function selectVisibleLabels(
  entries: ReadonlyArray<{ kind: LabelKind; enabled: boolean }>,
  viewSize: number,
  maxVisible: number = MAX_VISIBLE_LABELS,
): Set<number> {
  const eligible = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => labelEligibleForView(entry.kind, viewSize, entry.enabled))
    .sort((a, b) => LABEL_PRIORITY[a.entry.kind] - LABEL_PRIORITY[b.entry.kind] || a.index - b.index);
  return new Set(eligible.slice(0, Math.max(0, maxVisible)).map(({ index }) => index));
}

// --- Atlas compartilhado paginado ---------------------------------------

export const ATLAS_WIDTH = 2048;
export const ATLAS_HEIGHT = 1024;
export const CELL_WIDTH = 512;
export const CELL_HEIGHT = 96;
/** Colunas/linhas INTEIRAS por página: 4 × 10 = 40 células/página. */
export const ATLAS_COLS = Math.floor(ATLAS_WIDTH / CELL_WIDTH);
export const ATLAS_ROWS = Math.floor(ATLAS_HEIGHT / CELL_HEIGHT);
export const ATLAS_CELLS_PER_PAGE = ATLAS_COLS * ATLAS_ROWS;

export interface AtlasCell {
  page: number;
  index: number;
  col: number;
  row: number;
  /** true só na primeira vez que o texto ganha célula (precisa desenhar). */
  created: boolean;
}

/**
 * Alocador puro de células do atlas (testável sem DOM): cada texto
 * único ganha a próxima célula livre; página cheia abre página nova.
 * Nenhuma célula é reusada, então nenhum sprite vivo muda de texto.
 */
export class LabelAtlasAllocator {
  private readonly cellByText = new Map<string, AtlasCell>();
  private nextIndex = 0;

  allocate(text: string): AtlasCell {
    const existing = this.cellByText.get(text);
    if (existing) return { ...existing, created: false };
    const index = this.nextIndex;
    this.nextIndex += 1;
    const withinPage = index % ATLAS_CELLS_PER_PAGE;
    const cell: AtlasCell = {
      page: Math.floor(index / ATLAS_CELLS_PER_PAGE),
      index,
      col: withinPage % ATLAS_COLS,
      row: Math.floor(withinPage / ATLAS_COLS),
      created: true,
    };
    this.cellByText.set(text, cell);
    return { ...cell };
  }

  get size(): number {
    return this.cellByText.size;
  }

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.nextIndex / ATLAS_CELLS_PER_PAGE));
  }
}

interface AtlasPage {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
}

const allocator = new LabelAtlasAllocator();
const pages: AtlasPage[] = [];
const pillWidthByText = new Map<string, number>();

function ensurePage(pageIndex: number): AtlasPage {
  while (pages.length <= pageIndex) {
    const canvas = document.createElement("canvas");
    canvas.width = ATLAS_WIDTH;
    canvas.height = ATLAS_HEIGHT;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    pages.push({ canvas, texture });
  }
  return pages[pageIndex];
}

/** Desenha o texto na célula (pílula cinza neutra do tema do HUD) e
 *  devolve a largura da pílula desenhada. */
function drawCell(
  context: CanvasRenderingContext2D, text: string, x: number, y: number,
): number {
  context.clearRect(x, y, CELL_WIDTH, CELL_HEIGHT);
  context.font = "700 44px Inter, system-ui, sans-serif";
  const textWidth = context.measureText(text).width;
  if (textWidth > CELL_WIDTH - 72) {
    const shrunk = Math.max(26, Math.floor(44 * (CELL_WIDTH - 72) / textWidth));
    context.font = `700 ${shrunk}px Inter, system-ui, sans-serif`;
  }
  const measured = context.measureText(text).width;
  const pillWidth = Math.min(CELL_WIDTH - 16, Math.ceil(measured) + 56);
  const pillX = x + (CELL_WIDTH - pillWidth) / 2;
  // Pílula cinza neutra (tema do HUD), borda clara fina: lê sobre
  // grama, asfalto e telhado nos três temas de luz.
  context.fillStyle = "rgba(38, 42, 46, 0.88)";
  context.beginPath();
  context.roundRect(pillX, y + 14, pillWidth, CELL_HEIGHT - 28, 20);
  context.fill();
  context.strokeStyle = "rgba(255, 255, 255, 0.35)";
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = "#f5f5f5";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, x + CELL_WIDTH / 2, y + CELL_HEIGHT / 2 + 2);
  return pillWidth;
}

// Texto dinâmico (título do interior com dinheiro): canvas próprio de
// uma célula, redesenhado a cada chamada, sem poluir o atlas de nomes
// nem disputar célula com sprite vivo.
let dynamicCanvas: HTMLCanvasElement | undefined;
let dynamicTexture: THREE.CanvasTexture | undefined;
function dynamicTextureForText(text: string): { texture: THREE.Texture; aspect: number } {
  if (!dynamicCanvas || !dynamicTexture) {
    dynamicCanvas = document.createElement("canvas");
    dynamicCanvas.width = CELL_WIDTH;
    dynamicCanvas.height = CELL_HEIGHT;
    dynamicTexture = new THREE.CanvasTexture(dynamicCanvas);
    dynamicTexture.colorSpace = THREE.SRGBColorSpace;
    dynamicTexture.anisotropy = 4;
  }
  const context = dynamicCanvas.getContext("2d")!;
  const pillWidth = drawCell(context, text, 0, 0);
  dynamicTexture.needsUpdate = true;
  const cropped = dynamicTexture.clone();
  cropped.needsUpdate = true;
  cropped.repeat.set(pillWidth / CELL_WIDTH, 1);
  cropped.offset.set((CELL_WIDTH - pillWidth) / 2 / CELL_WIDTH, 0);
  return { texture: cropped, aspect: pillWidth / CELL_HEIGHT };
}

/** Desenha (ou reusa) a célula do texto no atlas paginado e devolve a
 *  textura recortada para ela. */
function textureForText(
  text: string, dynamic = false,
): { texture: THREE.Texture; aspect: number } {
  if (dynamic) return dynamicTextureForText(text);
  const cell = allocator.allocate(text);
  const page = ensurePage(cell.page);
  if (cell.created) {
    const context = page.canvas.getContext("2d")!;
    const pillWidth = drawCell(
      context, text, cell.col * CELL_WIDTH, cell.row * CELL_HEIGHT);
    pillWidthByText.set(text, pillWidth);
    page.texture.needsUpdate = true;
  }
  const pillWidth = pillWidthByText.get(text) ?? CELL_WIDTH - 16;
  const cropped = page.texture.clone();
  cropped.needsUpdate = true;
  const pillX = cell.col * CELL_WIDTH + (CELL_WIDTH - pillWidth) / 2;
  cropped.repeat.set(pillWidth / ATLAS_WIDTH, CELL_HEIGHT / ATLAS_HEIGHT);
  // UV do Three tem origem embaixo; a célula do canvas, em cima.
  cropped.offset.set(
    pillX / ATLAS_WIDTH,
    1 - ((cell.row + 1) * CELL_HEIGHT) / ATLAS_HEIGHT,
  );
  return { texture: cropped, aspect: pillWidth / CELL_HEIGHT };
}

/** Placa de fachada com o nome (Fase K): mesma pílula do atlas como
 *  textura de um plano na parede — identidade com texto de perto, sem
 *  depender do rótulo flutuante. */
export function signTextureForText(text: string): { texture: THREE.Texture; aspect: number } {
  return textureForText(text);
}

export function createLabel(
  text: string, scale = 1, kind: LabelKind = "predio", dynamic = false,
) {
  const { texture, aspect } = textureForText(text, dynamic);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    // Fase K: profundidade ligada — nome atrás de prédio some atrás do
    // prédio, como qualquer objeto da cena.
    depthTest: true,
    depthWrite: false,
  }));
  const height = labelHeightForView(18.5, scale);
  sprite.scale.set(height * aspect, height, 1);
  const entry: LabelEntry = {
    sprite,
    kind,
    scale,
    aspect,
    // Pessoa nasce desligada: só o selecionado/seguido ganha nome (J/K).
    enabled: kind !== "pessoa",
  };
  sprite.userData.labelEntry = entry;
  registry.add(entry);
  return sprite;
}

/** Liga/desliga um rótulo específico (nome do selecionado/seguido). */
export function setLabelEnabled(sprite: THREE.Sprite, enabled: boolean) {
  const entry = sprite.userData.labelEntry as LabelEntry | undefined;
  if (entry) entry.enabled = enabled;
}

/** Esquece os rótulos da cena antiga (recriação de cidade/seed), mas
 *  preserva os das pessoas: os bonecos persistem entre cenas. O atlas
 *  e as células por texto ficam: são compartilhados e reusáveis. */
export function resetLabelRegistry() {
  for (const entry of [...registry]) {
    if (entry.kind !== "pessoa") registry.delete(entry);
  }
}

/** Quantos rótulos estão registrados/visíveis (medição e relatório). */
export function labelStats(): { registered: number; visible: number; atlasCells: number } {
  let visible = 0;
  for (const entry of registry) if (entry.sprite.visible) visible += 1;
  return { registered: registry.size, visible, atlasCells: allocator.size };
}

/**
 * Atualiza visibilidade (orçamento + camada de nomes) e escala
 * (compensação de zoom) de todos os rótulos. Chamado 1× por frame pelo
 * cliente; são dezenas de rótulos, sem alocação no caminho quente além
 * da lista de elegíveis.
 */
export function updateLabels(viewSize: number, showNames: boolean) {
  // Poda rótulos órfãos (interior reconstruído, cena trocada).
  for (const entry of [...registry]) {
    if (!entry.sprite.parent) registry.delete(entry);
  }
  const entries = [...registry];
  // Interior não entra no orçamento da cidade (é outra cena).
  const cityEntries = entries.filter((entry) => entry.kind !== "interior");
  const visible = showNames
    ? selectVisibleLabels(cityEntries, viewSize)
    : new Set<number>();
  cityEntries.forEach((entry, index) => {
    entry.sprite.visible = visible.has(index);
    if (entry.sprite.visible) {
      const height = labelHeightForView(viewSize, entry.scale);
      entry.sprite.scale.set(height * entry.aspect, height, 1);
    }
  });
  for (const entry of entries) {
    if (entry.kind !== "interior") continue;
    entry.sprite.visible = showNames && entry.enabled;
  }
}
