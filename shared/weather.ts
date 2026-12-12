/** Clima visual determinístico por dia (RF-31, v0.26.0).
 *  O tempo do dia sai só do dia absoluto + seed do mundo: mesmo save, mesmo
 *  clima em qualquer carregamento, sem campo novo no save. O cliente desenha
 *  chuva/neblina; as regras ficam aqui para poderem ser testadas. */

export type WeatherKind = "clear" | "cloudy" | "rain" | "fog";

export interface DayWeather {
  kind: WeatherKind;
  /** 0 (limpo) a 1 (forte). Chuva/neblina variam por dia. */
  intensity: number;
  label: string;
}

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: "limpo",
  cloudy: "nublado",
  rain: "chuva",
  fog: "neblina",
};

function hashDaySeed(day: number, seed: number): number {
  let h = (seed >>> 0) ^ Math.imul(day + 1, 0x9e3779b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Clima do dia: limpo ~55%, nublado ~20%, chuva ~15%, neblina ~10%. */
export function weatherForDay(day: number, seed: number): DayWeather {
  const h = hashDaySeed(Math.max(0, Math.floor(day)), seed);
  const roll = h % 100;
  const kind: WeatherKind = roll < 55 ? "clear" : roll < 75 ? "cloudy" : roll < 90 ? "rain" : "fog";
  const frac = ((h >>> 8) % 1000) / 1000;
  const intensity =
    kind === "clear" ? 0
    : kind === "cloudy" ? 0.3 + frac * 0.5
    : kind === "rain" ? 0.4 + frac * 0.6
    : 0.4 + frac * 0.6;
  return { kind, intensity, label: WEATHER_LABELS[kind] };
}

/** Multiplicador do far da neblina da cena (1 = sem efeito do clima).
 *  Neblina fecha a vista; chuva encurta um pouco; nublado quase nada. */
export function fogFactorFor(weather: DayWeather): number {
  switch (weather.kind) {
    case "fog": return 0.55 - weather.intensity * 0.35;
    case "rain": return 0.85 - weather.intensity * 0.25;
    case "cloudy": return 0.95 - weather.intensity * 0.1;
    default: return 1;
  }
}

/** Quantas gotas de chuva desenhar (0 quando não chove). */
export function rainDropCountFor(weather: DayWeather): number {
  if (weather.kind !== "rain") return 0;
  return Math.round(700 + weather.intensity * 1300);
}

/** Brilho dos lampiões e postes à noite por clima (v0.61.0, RF-31): o mau
 *  tempo apaga um pouco a luz — limpo brilha cheio (1), nublado quase
 *  cheio, chuva entre 0,5 e 0,75 e neblina entre 0,3 e 0,6, conforme a
 *  intensidade do dia. Sempre em (0, 1]; clima inválido brilha cheio. */
export function lampGlowFactorFor(weather: DayWeather): number {
  const intensity = typeof weather?.intensity === "number" && Number.isFinite(weather.intensity)
    ? Math.min(1, Math.max(0, weather.intensity)) : 0;
  switch (weather?.kind) {
    case "fog": return Math.min(1, Math.max(0.05, 0.6 - intensity * 0.3));
    case "rain": return Math.min(1, Math.max(0.05, 0.75 - intensity * 0.25));
    case "cloudy": return Math.min(1, Math.max(0.05, 0.95 - intensity * 0.1));
    default: return 1;
  }
}

// --- Fase K (PLANO-HUD §6.1): clima com presença visual ---
// Regras puras do que o cliente desenha: sombra de nuvem passando,
// poça/reflexo na rua quando chove e vento nas árvores. Leitura do
// clima, nunca escondendo informação: opacidades têm teto baixo.

/** Opacidade da sombra de nuvem que atravessa a cidade (0–0,34). */
export function cloudShadowOpacityFor(weather: DayWeather): number {
  switch (weather.kind) {
    case "rain": return 0.22 + weather.intensity * 0.12;
    case "cloudy": return 0.14 + weather.intensity * 0.14;
    case "fog": return 0.1 + weather.intensity * 0.08;
    default: return 0.07; // nuvem isolada em dia limpo, bem leve
  }
}

/** Opacidade das poças na rua (só com chuva; 0 nos outros climas). */
export function puddleOpacityFor(weather: DayWeather): number {
  if (weather.kind !== "rain") return 0;
  return 0.35 + weather.intensity * 0.4;
}

/** Amplitude do balanço das copas (radianos): brisa sempre, vento com
 *  chuva/nublado. Teto baixo para não virar desenho animado. */
export function windAmplitudeFor(weather: DayWeather): number {
  switch (weather.kind) {
    case "rain": return 0.035 + weather.intensity * 0.045;
    case "cloudy": return 0.02 + weather.intensity * 0.025;
    case "fog": return 0.008;
    default: return 0.014;
  }
}
