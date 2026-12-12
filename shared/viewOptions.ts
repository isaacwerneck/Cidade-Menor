/** Opções visuais do observador (RF-32, v0.17.0).
 *  Preferência da tela, não do mundo: vive no cliente (localStorage) e nunca
 *  entra no save — trocar qualidade/camada não muda a simulação. As regras
 *  ficam aqui (puras) para poderem ser testadas sem navegador. */

export type GraphicsQuality = "baixo" | "medio" | "alto";

/** Tema de luz da cena (RF-32, v0.48.0): "dia" é a luz atual, "dourado" é o
 *  entardecer quente, "noite" é a lua fria com janelas acesas e "automatico"
 *  segue o relógio simulado (noite 19h–6h, dourado 6–8h/17–19h, dia no resto). */
export type ViewTheme = "dia" | "dourado" | "noite" | "automatico";
export type ResolvedTheme = "dia" | "dourado" | "noite";

export interface ThemePalette {
  /** Cor do céu/fundo e da neblina em dia limpo. */
  sky: number;
  /** Cor da luz do sol (ou da lua, à noite). */
  sunColor: number;
  /** Intensidade da luz do sol/lua. */
  sunIntensity: number;
  /** Cores do hemisfério (céu/chão) e sua intensidade. */
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
}

export const THEME_LABELS: Record<ViewTheme, string> = {
  dia: "Dia",
  dourado: "Dourado (entardecer)",
  noite: "Noite",
  automatico: "Automático (segue o relógio)",
};

const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  // O "dia" repete os valores atuais da cena (fundo 0x9fd8ef, sol 3,
  // hemisfério 2,4): trocar o tema para dia não muda nada do que já existe.
  dia: { sky: 0x9fd8ef, sunColor: 0xffffff, sunIntensity: 3.2, hemiSky: 0xffffff, hemiGround: 0x5d8a4a, hemiIntensity: 1.85 },
  dourado: { sky: 0xf2b06e, sunColor: 0xffb45e, sunIntensity: 2.7, hemiSky: 0xffe0b3, hemiGround: 0x8a6a4a, hemiIntensity: 1.5 },
  noite: { sky: 0x101c33, sunColor: 0xaec6ff, sunIntensity: 0.8, hemiSky: 0x2a3a5f, hemiGround: 0x1a2416, hemiIntensity: 0.7 },
};

/** Paleta de um tema resolvido — nunca lança, tema inválido cai no dia. */
export function themePaletteFor(theme: ResolvedTheme): ThemePalette {
  return THEME_PALETTES[theme] ?? THEME_PALETTES.dia;
}

/** Tema que o relógio simulado pede para uma hora (0–24, fracionada).
 *  Hora inválida conta como meio-dia. Limites inclusivos embaixo: 6h e 17h
 *  já são dourado, 19h já é noite, 8h já é dia. */
export function themeForHour(hour: number): ResolvedTheme {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  if (h >= 19 || h < 6) return "noite";
  if (h < 8 || (h >= 17 && h < 19)) return "dourado";
  return "dia";
}

/** Resolve a escolha do observador para a hora atual: tema fixo passa
 *  direto; "automatico" segue o relógio; valor inválido cai no dia. */
export function resolveTheme(theme: ViewTheme, hour: number): ResolvedTheme {
  if (theme === "automatico") return themeForHour(hour);
  if (theme === "dia" || theme === "dourado" || theme === "noite") return theme;
  return "dia";
}

/** Janela de transição de tema (RF-32, v0.51.0): minutos simulados ao redor
 *  de cada limite do relógio (6/8/17/19h) em que a luz desliza de um tema
 *  para o outro em vez de trocar de repente — 60 min simulados são 60 s
 *  reais em 1× e 10 s em 6×, tempo de ver o entardecer chegar. A janela é
 *  centrada no limite: 30 min antes e 30 depois. */
export const THEME_TRANSITION_MINUTES = 60;

export interface ThemeBlend {
  /** Tema de onde a luz vem. */
  from: ResolvedTheme;
  /** Tema para onde a luz vai. */
  to: ResolvedTheme;
  /** Progresso da travessia, 0 (ainda no `from`) a 1 (já no `to`). */
  t: number;
}

/** Limites do relógio em que o tema automático muda, com o tema de antes e
 *  o de depois: 6h noite→dourado, 8h dourado→dia, 17h dia→dourado e 19h
 *  dourado→noite. */
const THEME_BOUNDARIES: { hour: number; from: ResolvedTheme; to: ResolvedTheme }[] = [
  { hour: 6, from: "noite", to: "dourado" },
  { hour: 8, from: "dourado", to: "dia" },
  { hour: 17, from: "dia", to: "dourado" },
  { hour: 19, from: "dourado", to: "noite" },
];

/** Em que ponto da travessia a luz está para uma hora (0–24, fracionada).
 *  Fora da janela, `from` e `to` são o tema vigente e `t` é 0; dentro, `t`
 *  cresce linearmente de 0 a 1 ao longo da janela. Hora inválida conta como
 *  meio-dia, como em `themeForHour`. */
export function themeBlendForHour(hour: number): ThemeBlend {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const halfWindow = THEME_TRANSITION_MINUTES / 120; // metade da janela, em horas
  for (const boundary of THEME_BOUNDARIES) {
    // Distância circular até o limite: 5:45 está a 15 min de 6h, não a 23h45.
    let delta = h - boundary.hour;
    if (delta > 12) delta -= 24;
    if (delta < -12) delta += 24;
    if (Math.abs(delta) <= halfWindow) {
      return { from: boundary.from, to: boundary.to, t: (delta + halfWindow) / (2 * halfWindow) };
    }
  }
  const current = themeForHour(h);
  return { from: current, to: current, t: 0 };
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Mescla duas paletas canal a canal (céu, sol e hemisfério por RGB,
 *  intensidades linearmente): `t` 0 devolve `a`, 1 devolve `b`, 0,5 o meio
 *  exato. Fora de [0, 1], o progresso é travado no limite. */
export function blendPalettes(a: ThemePalette, b: ThemePalette, t: number): ThemePalette {
  const k = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  // Intensidade arredondada a 4 casas: 3 + (0,8 − 3) × 1 dá 0,7999… em
  // ponto flutuante e a paleta mesclada tem de ser idêntica à de destino.
  const blendIntensity = (from: number, to: number): number =>
    Math.round((from + (to - from) * k) * 10000) / 10000;
  const blendHex = (from: number, to: number): number =>
    (lerpChannel((from >> 16) & 0xff, (to >> 16) & 0xff, k) << 16) |
    (lerpChannel((from >> 8) & 0xff, (to >> 8) & 0xff, k) << 8) |
    lerpChannel(from & 0xff, to & 0xff, k);
  return {
    sky: blendHex(a.sky, b.sky),
    sunColor: blendHex(a.sunColor, b.sunColor),
    sunIntensity: blendIntensity(a.sunIntensity, b.sunIntensity),
    hemiSky: blendHex(a.hemiSky, b.hemiSky),
    hemiGround: blendHex(a.hemiGround, b.hemiGround),
    hemiIntensity: blendIntensity(a.hemiIntensity, b.hemiIntensity),
  };
}

/** Paleta que o relógio pede para uma hora, já com a transição gradual:
 *  no meio da janela entre dois temas, o meio exato das duas paletas. */
export function themePaletteForHour(hour: number): ThemePalette {
  const blend = themeBlendForHour(hour);
  if (blend.from === blend.to) return themePaletteFor(blend.from);
  return blendPalettes(themePaletteFor(blend.from), themePaletteFor(blend.to), blend.t);
}

/** Paleta da escolha do observador para a hora atual: tema fixo usa a
 *  paleta dele direto (a troca manual é imediata, por escolha de quem
 *  clicou); "automatico" desliza com o relógio; inválido cai no dia. */
export function resolveThemePalette(theme: ViewTheme, hour: number): ThemePalette {
  if (theme === "automatico") return themePaletteForHour(hour);
  if (theme === "dia" || theme === "dourado" || theme === "noite") return themePaletteFor(theme);
  return themePaletteFor("dia");
}

/** Tamanho da interface do HUD (Fase H, v1.6.0): escala de fonte/painéis. */
export type UiScale = "compacto" | "normal" | "grande";

export const UI_SCALE_LABELS: Record<UiScale, string> = {
  compacto: "Compacto",
  normal: "Normal",
  grande: "Grande",
};

export interface ViewOptions {
  quality: GraphicsQuality;
  /** Tamanho da interface (Fase H): compacto/normal/grande. */
  uiScale: UiScale;
  /** Reduzir movimento (Fase H): desliga transições do HUD. */
  reduceMotion: boolean;
  /** Tema de luz da cena (RF-32, v0.48.0). */
  theme: ViewTheme;
  /** Camada de nomes/placas (sprites de lugar). */
  showNames: boolean;
  /** Camada de pontos de recurso e lotes vazios. */
  showResources: boolean;
  /** Camada de detalhe decorativo (postes, bancos, jardins, árvores). */
  showDetail: boolean;
  /** Camada de uso do solo (zonas coloridas no chão). */
  showLandUse: boolean;
  /** Camada de transporte (ruas destacadas e pontos de ônibus). */
  showTransport: boolean;
  /** Camada de preço da terra (azulejo por lote, pela faixa de preço). */
  showLandPrice: boolean;
  /** Camada de obras (marcador sobre casa em construção ou reforma). */
  showWorks: boolean;
  /** Camada de alertas (marcador sobre casa pedindo reforma ou com atraso). */
  showAlerts: boolean;
  /** Camada de escassez (Fase F): marcador sobre a fábrica parada por
   *  falta de material, com o item e o dia em que a falta começou. */
  showShortage: boolean;
  /** Camada de demanda de moradia (Fase F): marcador sobre a casa da
   *  família que aguarda casa nova. */
  showHousingDemand: boolean;
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  quality: "medio",
  uiScale: "normal",
  reduceMotion: false,
  theme: "dia",
  showNames: true,
  showResources: true,
  showDetail: true,
  // As camadas de mapa nascem desligadas: o chão limpo é a leitura padrão e
  // o observador liga o que quer ver, sem poluir a vista de quem só observa.
  showLandUse: false,
  showTransport: false,
  showLandPrice: false,
  showWorks: false,
  showAlerts: false,
  showShortage: false,
  showHousingDemand: false,
};

export const GRAPHICS_QUALITY_LABELS: Record<GraphicsQuality, string> = {
  baixo: "Baixo",
  medio: "Médio",
  alto: "Alto",
};

/** Teto de pixel ratio por qualidade (o alto respeita o teto atual de 2). */
export function pixelRatioForQuality(quality: GraphicsQuality, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (quality === "baixo") return 1;
  if (quality === "medio") return Math.min(dpr, 1.5);
  return Math.min(dpr, 2);
}

/** Baixo desliga sombras (o ganho maior no PC de referência); médio/alto ligam. */
export function shadowsEnabledForQuality(quality: GraphicsQuality): boolean {
  return quality !== "baixo";
}

/** Densidade de vegetação do entorno por qualidade (RF-32, v0.32.0): fração
 *  dos pés espalhados que o cliente desenha — baixo mostra só 40% (o ganho
 *  de desenho no PC de referência), médio 70% e alto 100%. */
export function vegetationDensityForQuality(quality: GraphicsQuality): number {
  if (quality === "baixo") return 0.4;
  if (quality === "medio") return 0.7;
  return 1;
}

/** Distância de detalhe por qualidade (RF-32, v0.41.0): o tamanho máximo da
 *  vista (viewSize, em unidades do mapa) em que o detalhe decorativo ainda
 *  aparece — afastou além disso, o detalhe some (com fade cruzado, Fase I)
 *  e a leitura fica no conjunto da cidade. Alinhado aos níveis de leitura
 *  da §5: baixo some no fim de "pessoa" (10), médio segura a "rua" (20) e
 *  alto entra no "bairro" perto (32). Longe, não há por que desenhar
 *  poste e flor. */
export function detailDistanceForQuality(quality: GraphicsQuality): number {
  if (quality === "baixo") return 10;
  if (quality === "medio") return 20;
  return 32;
}

/** O detalhe aparece quando a camada está ligada e a vista está perto o
 *  bastante para a qualidade atual. Vista sem número válido conta como longe. */
export function detailVisibleForQuality(quality: GraphicsQuality, viewSize: number, showDetail: boolean): boolean {
  if (!showDetail) return false;
  if (!Number.isFinite(viewSize)) return false;
  return viewSize <= detailDistanceForQuality(quality);
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Aceita qualquer coisa vinda do localStorage sem confiar: campo inválido
 *  volta ao padrão, campo ausente também. Nunca lança. */
export function normalizeViewOptions(input: unknown): ViewOptions {
  const record = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const quality: GraphicsQuality =
    record.quality === "baixo" || record.quality === "medio" || record.quality === "alto"
      ? record.quality
      : DEFAULT_VIEW_OPTIONS.quality;
  const theme: ViewTheme =
    record.theme === "dia" || record.theme === "dourado" || record.theme === "noite" || record.theme === "automatico"
      ? record.theme
      : DEFAULT_VIEW_OPTIONS.theme;
  const uiScale: UiScale =
    record.uiScale === "compacto" || record.uiScale === "normal" || record.uiScale === "grande"
      ? record.uiScale
      : DEFAULT_VIEW_OPTIONS.uiScale;
  return {
    quality,
    uiScale,
    reduceMotion: asBoolean(record.reduceMotion, DEFAULT_VIEW_OPTIONS.reduceMotion),
    theme,
    showNames: asBoolean(record.showNames, DEFAULT_VIEW_OPTIONS.showNames),
    showResources: asBoolean(record.showResources, DEFAULT_VIEW_OPTIONS.showResources),
    showDetail: asBoolean(record.showDetail, DEFAULT_VIEW_OPTIONS.showDetail),
    showLandUse: asBoolean(record.showLandUse, DEFAULT_VIEW_OPTIONS.showLandUse),
    showTransport: asBoolean(record.showTransport, DEFAULT_VIEW_OPTIONS.showTransport),
    showLandPrice: asBoolean(record.showLandPrice, DEFAULT_VIEW_OPTIONS.showLandPrice),
    showWorks: asBoolean(record.showWorks, DEFAULT_VIEW_OPTIONS.showWorks),
    showAlerts: asBoolean(record.showAlerts, DEFAULT_VIEW_OPTIONS.showAlerts),
    showShortage: asBoolean(record.showShortage, DEFAULT_VIEW_OPTIONS.showShortage),
    showHousingDemand: asBoolean(record.showHousingDemand, DEFAULT_VIEW_OPTIONS.showHousingDemand),
  };
}
