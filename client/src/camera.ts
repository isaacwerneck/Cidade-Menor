/**
 * Câmera do observador (Fase I do PLANO-HUD §4.2/§5, v1.7.0).
 *
 * Zoom contínuo ancorado no cursor (roda, pinça, botões e teclas) com
 * suavização e inércia curta, pan por arrasto/WASD/setas com inércia,
 * voo suave com easing para foco/busca/cartão/evento/"ver cidade",
 * giro em passos de 45° (Q/E) mantendo a leitura de mapa e limites
 * dinâmicos: mínimo ~3,5 m de meia-altura, máximo o que enquadra a
 * cidade crescida + margem na tela atual (nada de 260 m fixos).
 *
 * O módulo é matemática pura (sem DOM e sem Three): o main.ts lê
 * target/viewSize/azimuth a cada frame e posiciona a câmera
 * ortográfica. A geometria é a da câmera inclinada clássica — offset
 * horizontal de √(30²+30²) m e altura de 34 m sobre o alvo, girando em
 * torno dele pelo azimute (45° = o ângulo original, câmera a sudeste
 * olhando para noroeste). Com isso, tela↔chão é exato em qualquer
 * orientação: o ponto sob o cursor fica sob o cursor no zoom, e o
 * arrasto "segura" o chão sem escorregar.
 *
 * "Reduzir movimento" (opções da Fase H) desliga inércia e easing:
 * zoom, pan, voo e giro viram instantâneos.
 */
import {
  clampViewSize, zoomLevelForViewSize, MIN_VIEW_SIZE,
  type ZoomLevel, type ZoomLevelId,
} from "../../shared/terrain";

export interface GroundPoint { x: number; z: number }
export interface CityBounds { minX: number; maxX: number; minZ: number; maxZ: number }

/** Distância horizontal câmera→alvo e altura, em metros (offset original). */
export const CAMERA_HORIZONTAL_M = Math.hypot(30, 30);
export const CAMERA_HEIGHT_M = 34;
const CAMERA_LENGTH_M = Math.hypot(CAMERA_HORIZONTAL_M, CAMERA_HEIGHT_M);
/** Azimute original: câmera a sudeste (offset +x/+z), como sempre foi. */
export const DEFAULT_AZIMUTH_DEG = 45;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
const smoothstep01 = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;

/** Vetores do chão para um azimute: `toward` aponta do alvo para a
 *  câmera (horizontal), `right` é a direita da tela projetada no chão. */
export function groundBasis(azimuthDeg: number): { toward: GroundPoint; right: GroundPoint } {
  const rad = (azimuthDeg * Math.PI) / 180;
  const toward = { x: Math.sin(rad), z: Math.cos(rad) };
  const right = { x: toward.z, z: -toward.x };
  return { toward, right };
}

/** Ponto do chão sob um ponto da tela (NDC: -1..1, y para cima). */
export function screenToGround(
  ndcX: number, ndcY: number,
  target: GroundPoint, viewSize: number, aspect: number, azimuthDeg: number,
): GroundPoint {
  const { toward, right } = groundBasis(azimuthDeg);
  const sx = ndcX * viewSize * aspect;
  // A inclinação comprime o eixo vertical da tela no chão por H/L:
  // desfazer pede multiplicar por L/H (≈1,6) — sem isso o arrasto
  // vertical escorrega (era o defeito do pan antigo).
  const gamma = -ndcY * viewSize * (CAMERA_LENGTH_M / CAMERA_HEIGHT_M);
  return {
    x: target.x + sx * right.x + gamma * toward.x,
    z: target.z + sx * right.z + gamma * toward.z,
  };
}

/** Inverso de screenToGround: onde um ponto do chão cai na tela (NDC). */
export function groundToScreen(
  point: GroundPoint,
  target: GroundPoint, viewSize: number, aspect: number, azimuthDeg: number,
): { ndcX: number; ndcY: number } {
  const { toward, right } = groundBasis(azimuthDeg);
  const vx = point.x - target.x;
  const vz = point.z - target.z;
  const sx = vx * right.x + vz * right.z;
  const gamma = vx * toward.x + vz * toward.z;
  return {
    ndcX: sx / (viewSize * aspect),
    ndcY: (-gamma * (CAMERA_HEIGHT_M / CAMERA_LENGTH_M)) / viewSize,
  };
}

/** viewSize que enquadra os limites urbanos (+ margem) na tela e no
 *  azimute atuais — é o máximo do zoom e o destino de "ver cidade". */
export function fitViewSize(
  bounds: CityBounds, aspect: number, azimuthDeg: number, marginM = 10,
): number {
  const { toward, right } = groundBasis(azimuthDeg);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  let halfRight = 0;
  let halfToward = 0;
  for (const x of [bounds.minX, bounds.maxX]) {
    for (const z of [bounds.minZ, bounds.maxZ]) {
      const vx = x - cx;
      const vz = z - cz;
      halfRight = Math.max(halfRight, Math.abs(vx * right.x + vz * right.z));
      halfToward = Math.max(halfToward, Math.abs(vx * toward.x + vz * toward.z));
    }
  }
  const needed = Math.max(
    halfRight / Math.max(0.2, aspect),
    halfToward * (CAMERA_HEIGHT_M / CAMERA_LENGTH_M),
  );
  return clampViewSize(needed + marginM);
}

/** Nível de leitura com histerese: o rótulo só troca depois de cruzar a
 *  fronteira por ~8%, para não piscar quando o zoom para bem em cima dela. */
export function readingLevelFor(viewSize: number, previousId?: ZoomLevelId): ZoomLevel {
  const level = zoomLevelForViewSize(viewSize);
  if (!previousId || previousId === level.id) return level;
  const previous = zoomLevelForViewSize(
    previousId === "cidade" ? 100 : previousId === "bairro" ? 40 : previousId === "rua" ? 18 : 6,
  );
  const boundary = level.minViewSize > previous.minViewSize
    ? level.minViewSize
    : previous.minViewSize;
  if (Math.abs(viewSize - boundary) < boundary * 0.08) return previous;
  return level;
}

/** Fade ponto↔corpo: 1 = só corpos (bairro e perto), 0 = só pontos
 *  (cidade). A faixa 52–68 m atravessa a fronteira dos 60 m com os dois
 *  em cena, opacidades cruzadas — sem "pop" nem corte seco. */
export function bodyFadeFor(viewSize: number): number {
  return 1 - smoothstep01((viewSize - 52) / 16);
}

/** Fade do detalhe decorativo em volta do limite da qualidade: cheio
 *  até 85% do limite, zero a 120% dele. */
export function detailFadeFor(viewSize: number, detailLimit: number, showDetail: boolean): number {
  if (!showDetail) return 0;
  return 1 - smoothstep01((viewSize - detailLimit * 0.85) / (detailLimit * 0.35));
}

/** Barra de escala: maior distância "redonda" que cabe em ~110 px. */
export function scaleBarFor(viewSize: number, canvasHeightPx: number): { meters: number; widthPx: number } {
  const metersPerPx = (2 * viewSize) / Math.max(1, canvasHeightPx);
  const candidates = [1, 2, 5, 10, 20, 50, 100, 200];
  let meters = candidates[0];
  for (const candidate of candidates) {
    if (candidate / metersPerPx <= 110) meters = candidate;
  }
  return { meters, widthPx: Math.round(meters / metersPerPx) };
}

interface Flight {
  fromTarget: GroundPoint;
  toTarget: GroundPoint;
  fromViewSize: number;
  toViewSize: number;
  fromAzimuth: number;
  toAzimuth: number;
  startMs: number;
  durationMs: number;
}

export interface CameraSnapshot {
  target: GroundPoint;
  viewSize: number;
  goalViewSize: number;
  azimuthDeg: number;
  level: ZoomLevelId;
  flying: boolean;
  maxViewSize: number;
  bounds: CityBounds;
}

export class MapCamera {
  target: GroundPoint = { x: 0, z: 0 };
  viewSize: number;
  azimuthDeg = DEFAULT_AZIMUTH_DEG;
  bounds: CityBounds = { minX: -170, maxX: 170, minZ: -155, maxZ: 155 };
  /** Núcleo urbano (sem sítios de recurso): base do teto de zoom e de
   *  "ver cidade inteira" — o máximo enquadra a cidade crescida + margem. */
  frameBounds: CityBounds = { minX: -170, maxX: 170, minZ: -155, maxZ: 155 };
  reduceMotion = false;

  private goalViewSize: number;
  private goalAzimuthDeg = DEFAULT_AZIMUTH_DEG;
  private anchor: { ndcX: number; ndcY: number; world: GroundPoint } | undefined;
  private panVelocity: GroundPoint = { x: 0, z: 0 };
  private glideTarget: GroundPoint | undefined;
  private lastFollowPoint: GroundPoint | undefined;
  private followVelocity: GroundPoint = { x: 0, z: 0 };
  private flight: Flight | undefined;
  private aspect = 1.6;
  private levelId: ZoomLevelId | undefined;

  constructor(initialViewSize: number) {
    this.viewSize = clampViewSize(initialViewSize);
    this.goalViewSize = this.viewSize;
  }

  setAspect(aspect: number) {
    if (Number.isFinite(aspect) && aspect > 0) this.aspect = aspect;
  }

  /** Máximo do zoom agora: enquadra a cidade crescida + margem. */
  get maxViewSize(): number {
    return Math.max(70, fitViewSize(this.frameBounds, this.aspect, this.azimuthDeg) * 1.15);
  }

  get level(): ZoomLevel {
    this.levelId = readingLevelFor(this.viewSize, this.levelId).id;
    return readingLevelFor(this.viewSize, this.levelId);
  }

  get flying(): boolean {
    return this.flight !== undefined;
  }

  snapshot(): CameraSnapshot {
    return {
      target: { ...this.target },
      viewSize: this.viewSize,
      goalViewSize: this.goalViewSize,
      azimuthDeg: this.azimuthDeg,
      level: this.level.id,
      flying: this.flying,
      maxViewSize: this.maxViewSize,
      bounds: { ...this.bounds },
    };
  }

  private clampTarget(point: GroundPoint): GroundPoint {
    const margin = 30;
    return {
      x: clamp(point.x, this.bounds.minX - margin, this.bounds.maxX + margin),
      z: clamp(point.z, this.bounds.minZ - margin, this.bounds.maxZ + margin),
    };
  }

  /** Cancela voo/inércia/deslize (entrada manual nova assume a câmera). */
  interrupt() {
    this.flight = undefined;
    this.glideTarget = undefined;
    this.panVelocity = { x: 0, z: 0 };
  }

  /**
   * Zoom ancorado: `factor` > 1 aproxima. O ponto do chão sob
   * (ndcX, ndcY) fica sob o mesmo ponto da tela durante toda a
   * suavização — a correção é reaplicada a cada frame em update().
   */
  zoomBy(factor: number, ndcX = 0, ndcY = 0) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.flight = undefined;
    this.glideTarget = undefined;
    const world = screenToGround(ndcX, ndcY, this.target, this.viewSize, this.aspect, this.azimuthDeg);
    this.anchor = { ndcX, ndcY, world };
    this.goalViewSize = clampViewSize(this.goalViewSize / factor, this.maxViewSize);
    if (this.reduceMotion) this.snapZoom();
  }

  /** Zoom até um viewSize exato, ancorado (pinça e testes). */
  zoomTo(viewSize: number, ndcX = 0, ndcY = 0) {
    const goal = clampViewSize(viewSize, this.maxViewSize);
    if (goal > 0) this.zoomBy(this.goalViewSize / goal, ndcX, ndcY);
  }

  private snapZoom() {
    this.viewSize = this.goalViewSize;
    if (this.anchor) {
      const now = screenToGround(
        this.anchor.ndcX, this.anchor.ndcY,
        this.target, this.viewSize, this.aspect, this.azimuthDeg,
      );
      this.target = this.clampTarget({
        x: this.target.x + (this.anchor.world.x - now.x),
        z: this.target.z + (this.anchor.world.z - now.z),
      });
      this.anchor = undefined;
    }
  }

  /** Pan direto (arrasto/WASD): move o alvo em metros do chão. */
  panBy(dx: number, dy: number) {
    this.flight = undefined;
    this.glideTarget = undefined;
    this.anchor = undefined;
    this.goalViewSize = this.viewSize;
    this.target = this.clampTarget({ x: this.target.x + dx, z: this.target.z + dy });
  }

  /** Velocidade de pan para a inércia ao soltar o arrasto (m/s do alvo). */
  setPanVelocity(vx: number, vz: number) {
    if (this.reduceMotion) return;
    const speed = Math.hypot(vx, vz);
    const maxSpeed = Math.max(20, this.viewSize * 2.2);
    const scale = speed > maxSpeed ? maxSpeed / speed : 1;
    this.panVelocity = { x: vx * scale, z: vz * scale };
  }

  /** Deslize suave até um ponto mantendo o zoom (arrasto no minimapa). */
  glideTo(x: number, z: number) {
    this.flight = undefined;
    this.anchor = undefined;
    this.panVelocity = { x: 0, z: 0 };
    this.glideTarget = this.clampTarget({ x, z });
    if (this.reduceMotion) {
      this.target = this.glideTarget;
      this.glideTarget = undefined;
    }
  }

  /** Voo suave com easing até alvo/zoom (busca, cartão, evento, foco). */
  flyTo(x: number, z: number, viewSize?: number, nowMs = performance.now()) {
    const toTarget = this.clampTarget({ x, z });
    const toViewSize = clampViewSize(viewSize ?? this.goalViewSize, this.maxViewSize);
    this.anchor = undefined;
    this.glideTarget = undefined;
    this.panVelocity = { x: 0, z: 0 };
    if (this.reduceMotion) {
      this.target = toTarget;
      this.viewSize = toViewSize;
      this.goalViewSize = toViewSize;
      this.flight = undefined;
      return;
    }
    const distance = Math.hypot(toTarget.x - this.target.x, toTarget.z - this.target.z);
    const zoomRatio = Math.abs(Math.log(toViewSize / this.viewSize));
    const durationMs = clamp(550 + distance * 2.2 + zoomRatio * 420, 550, 1700);
    this.flight = {
      fromTarget: { ...this.target },
      toTarget,
      fromViewSize: this.viewSize,
      toViewSize,
      fromAzimuth: this.azimuthDeg,
      toAzimuth: this.goalAzimuthDeg,
      startMs: nowMs,
      durationMs,
    };
    this.goalViewSize = toViewSize;
  }

  /** "Ver cidade inteira": enquadra o núcleo urbano atual (cresce com
   *  ela). `frameBounds` pode ser menor que os limites de navegação
   *  (que incluem os sítios de recurso fora do núcleo). */
  flyToCity(frameBounds: CityBounds = this.frameBounds, nowMs = performance.now()) {
    const cx = (frameBounds.minX + frameBounds.maxX) / 2;
    const cz = (frameBounds.minZ + frameBounds.maxZ) / 2;
    this.flyTo(cx, cz, fitViewSize(frameBounds, this.aspect, this.azimuthDeg), nowMs);
  }

  /** Giro em passos de 45° (Q/E): transição suave, leitura de mapa mantida. */
  rotateBy(steps: number) {
    this.goalAzimuthDeg += steps * 45;
    if (this.reduceMotion) this.azimuthDeg = this.goalAzimuthDeg;
  }

  /** Posição instantânea (estado inicial por URL, testes, interior). */
  setView(x: number, z: number, viewSize: number, azimuthDeg?: number) {
    this.interrupt();
    this.anchor = undefined;
    this.target = this.clampTarget({ x, z });
    this.viewSize = clampViewSize(viewSize, this.maxViewSize);
    this.goalViewSize = this.viewSize;
    if (azimuthDeg !== undefined) {
      this.azimuthDeg = azimuthDeg;
      this.goalAzimuthDeg = azimuthDeg;
    }
  }

  /**
   * Avança a câmera um frame. Retorna true se algo mudou (o main só
   * reaplica a vista/rótulos quando muda). `followPoint`, quando dado,
   * é o ponto que a câmera acompanha com zona morta e suavização —
   * quem chama decide o ponto (pessoa ou porta do prédio).
   */
  update(dtSeconds: number, nowMs: number, followPoint?: GroundPoint): boolean {
    const dt = clamp(dtSeconds, 0, 0.25);
    let changed = false;

    if (this.flight) {
      const flight = this.flight;
      const t = clamp((nowMs - flight.startMs) / flight.durationMs, 0, 1);
      const eased = easeInOutCubic(t);
      this.target = {
        x: flight.fromTarget.x + (flight.toTarget.x - flight.fromTarget.x) * eased,
        z: flight.fromTarget.z + (flight.toTarget.z - flight.fromTarget.z) * eased,
      };
      // Zoom em espaço logarítmico: a velocidade percebida é constante.
      this.viewSize = Math.exp(
        Math.log(flight.fromViewSize)
        + (Math.log(flight.toViewSize) - Math.log(flight.fromViewSize)) * eased,
      );
      this.azimuthDeg = flight.fromAzimuth
        + (flight.toAzimuth - flight.fromAzimuth) * eased;
      if (t >= 1) this.flight = undefined;
      changed = true;
    } else {
      // Zoom suavizado em direção ao objetivo, ancorado no cursor.
      if (Math.abs(Math.log(this.goalViewSize / this.viewSize)) > 0.0004) {
        const tau = this.reduceMotion ? 0 : 0.09;
        const alpha = tau === 0 ? 1 : 1 - Math.exp(-dt / tau);
        const logSize = Math.log(this.viewSize)
          + (Math.log(this.goalViewSize) - Math.log(this.viewSize)) * alpha;
        this.viewSize = clampViewSize(Math.exp(logSize), this.maxViewSize);
        if (this.anchor) {
          const now = screenToGround(
            this.anchor.ndcX, this.anchor.ndcY,
            this.target, this.viewSize, this.aspect, this.azimuthDeg,
          );
          this.target = this.clampTarget({
            x: this.target.x + (this.anchor.world.x - now.x),
            z: this.target.z + (this.anchor.world.z - now.z),
          });
        }
        changed = true;
      } else if (this.anchor) {
        this.viewSize = this.goalViewSize;
        this.anchor = undefined;
        changed = true;
      }

      // Inércia do pan: decai exponencialmente (curta, ~0,35 s).
      const speed = Math.hypot(this.panVelocity.x, this.panVelocity.z);
      if (speed > 0.05 && !followPoint) {
        this.target = this.clampTarget({
          x: this.target.x + this.panVelocity.x * dt,
          z: this.target.z + this.panVelocity.z * dt,
        });
        const decay = Math.exp(-dt / 0.16);
        this.panVelocity = { x: this.panVelocity.x * decay, z: this.panVelocity.z * decay };
        changed = true;
      } else if (speed > 0) {
        this.panVelocity = { x: 0, z: 0 };
      }

      // Deslize do minimapa.
      if (this.glideTarget && !followPoint) {
        const alpha = 1 - Math.exp(-dt / 0.12);
        const dx = this.glideTarget.x - this.target.x;
        const dz = this.glideTarget.z - this.target.z;
        if (Math.hypot(dx, dz) < 0.05) {
          this.target = this.glideTarget;
          this.glideTarget = undefined;
        } else {
          this.target = this.clampTarget({
            x: this.target.x + dx * alpha,
            z: this.target.z + dz * alpha,
          });
        }
        changed = true;
      }
    }

    // Giro suavizado (fora do voo, que já interpola o azimute).
    if (!this.flight && Math.abs(this.goalAzimuthDeg - this.azimuthDeg) > 0.01) {
      const alpha = this.reduceMotion ? 1 : 1 - Math.exp(-dt / 0.14);
      this.azimuthDeg += (this.goalAzimuthDeg - this.azimuthDeg) * alpha;
      if (Math.abs(this.goalAzimuthDeg - this.azimuthDeg) <= 0.01) {
        this.azimuthDeg = this.goalAzimuthDeg;
      }
      changed = true;
    }

    // Seguir com zona morta: dentro dela a câmera não mexe (sem tremer
    // junto); fora, acompanha amortecida até a borda da zona. Como a
    // 1× a pessoa anda ~80 m por segundo real (1 min simulado/s), um
    // perseguidor amortecido puro atrasaria ~25 m: a câmera estima a
    // velocidade dela e mira um ponto adiantado (feedforward), então o
    // alvo fica sobre a pessoa sem tremer junto.
    if (!followPoint) {
      this.lastFollowPoint = undefined;
      this.followVelocity = { x: 0, z: 0 };
    }
    if (followPoint && !this.flight) {
      if (this.lastFollowPoint && dt > 0) {
        const instantX = (followPoint.x - this.lastFollowPoint.x) / dt;
        const instantZ = (followPoint.z - this.lastFollowPoint.z) / dt;
        if (Math.hypot(instantX, instantZ) < 220) {
          const alpha = 1 - Math.exp(-dt / 0.15);
          this.followVelocity = {
            x: this.followVelocity.x + (instantX - this.followVelocity.x) * alpha,
            z: this.followVelocity.z + (instantZ - this.followVelocity.z) * alpha,
          };
        }
      }
      this.lastFollowPoint = { ...followPoint };
      const lead = {
        x: followPoint.x + this.followVelocity.x * 0.3,
        z: followPoint.z + this.followVelocity.z * 0.3,
      };
      const deadRadius = Math.max(1.2, this.viewSize * 0.16);
      const dx = lead.x - this.target.x;
      const dz = lead.z - this.target.z;
      const distance = Math.hypot(dx, dz);
      if (distance > deadRadius) {
        const excess = distance - deadRadius;
        const alpha = this.reduceMotion ? 1 : 1 - Math.exp(-dt / 0.3);
        const step = Math.min(excess, excess * alpha + dt * 2);
        this.target = this.clampTarget({
          x: this.target.x + (dx / distance) * step,
          z: this.target.z + (dz / distance) * step,
        });
        changed = true;
      }
    }

    // Limites sempre respeitados, mesmo se a cidade encolher o máximo.
    const clampedSize = clampViewSize(this.viewSize, this.maxViewSize);
    if (clampedSize !== this.viewSize) {
      this.viewSize = clampedSize;
      this.goalViewSize = clampViewSize(this.goalViewSize, this.maxViewSize);
      changed = true;
    }
    if (this.viewSize < MIN_VIEW_SIZE) this.viewSize = MIN_VIEW_SIZE;
    return changed;
  }
}
