/**
 * Minimapa (Fase I do PLANO-HUD §3.1/§4.2, v1.7.0): a cidade em
 * miniatura na base-esquerda, com o retângulo da vista atual, pessoas
 * como pontos e indicador de norte que gira com o azimute da câmera.
 * Clicar voa até o ponto; arrastar desliza a câmera acompanhando.
 * Atualiza com a cidade crescida (limites urbanos dinâmicos do main).
 * No celular é compacto (CSS) e não rouba a tela.
 */
import { lots, resourceSites, streets } from "../../../shared/layout";
import type { WorldState } from "../../../shared/types";
import {
  CAMERA_HEIGHT_M, CAMERA_HORIZONTAL_M, screenToGround,
  type CityBounds, type GroundPoint,
} from "../camera";

export interface MinimapView {
  target: GroundPoint;
  viewSize: number;
  aspect: number;
  azimuthDeg: number;
  bounds: CityBounds;
  followedId?: string;
}

const LOT_COLORS: Record<string, string> = {
  residencial: "#c9b18c",
  comercial: "#d99a5b",
  "serviço": "#8fb4c9",
  "praça": "#7fae6d",
  vazio: "rgba(255,255,255,0.10)",
};

export class Minimap {
  private canvas: HTMLCanvasElement;
  private north: HTMLElement;
  private onFly: (x: number, z: number) => void;
  private onGlide: (x: number, z: number) => void;
  private view: MinimapView | undefined;
  private world: WorldState | undefined;
  private dragging = false;
  private lastDrawAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    north: HTMLElement,
    handlers: { onFly: (x: number, z: number) => void; onGlide: (x: number, z: number) => void },
  ) {
    this.canvas = canvas;
    this.north = north;
    this.onFly = handlers.onFly;
    this.onGlide = handlers.onGlide;
    canvas.addEventListener("pointerdown", (event) => {
      this.dragging = true;
      canvas.setPointerCapture(event.pointerId);
      const point = this.eventToWorld(event);
      if (point) this.onFly(point.x, point.z);
      event.preventDefault();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      const point = this.eventToWorld(event);
      if (point) this.onGlide(point.x, point.z);
    });
    const stop = () => { this.dragging = false; };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
  }

  private eventToWorld(event: PointerEvent): GroundPoint | undefined {
    if (!this.view) return undefined;
    const rect = this.canvas.getBoundingClientRect();
    const u = (event.clientX - rect.left) / Math.max(1, rect.width);
    const v = (event.clientY - rect.top) / Math.max(1, rect.height);
    const { bounds } = this.view;
    return {
      x: bounds.minX + u * (bounds.maxX - bounds.minX),
      z: bounds.minZ + v * (bounds.maxZ - bounds.minZ),
    };
  }

  /** Desenha no máximo ~12×/s (ou na hora com force): barato e vivo. */
  draw(view: MinimapView, world: WorldState | undefined, force = false) {
    this.view = view;
    this.world = world;
    const now = performance.now();
    if (!force && now - this.lastDrawAt < 80) return;
    this.lastDrawAt = now;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssWidth = this.canvas.clientWidth || 168;
    const cssHeight = this.canvas.clientHeight || 126;
    if (this.canvas.width !== Math.round(cssWidth * dpr)
      || this.canvas.height !== Math.round(cssHeight * dpr)) {
      this.canvas.width = Math.round(cssWidth * dpr);
      this.canvas.height = Math.round(cssHeight * dpr);
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { bounds } = view;
    const sx = (x: number) => ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * cssWidth;
    const sz = (z: number) => ((z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * cssHeight;
    const scaleX = cssWidth / (bounds.maxX - bounds.minX);
    const scaleZ = cssHeight / (bounds.maxZ - bounds.minZ);

    // Chão: verde-cinza neutro combinando com o tema do HUD.
    ctx.fillStyle = "#77806f";
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Ruas da grade.
    ctx.strokeStyle = "rgba(240,240,238,0.55)";
    ctx.lineWidth = Math.max(1, 7 * Math.min(scaleX, scaleZ));
    ctx.beginPath();
    for (const street of streets) {
      if (street.axis === "z") {
        ctx.moveTo(sx(street.at), sz(street.from));
        ctx.lineTo(sx(street.at), sz(street.to));
      } else {
        ctx.moveTo(sx(street.from), sz(street.at));
        ctx.lineTo(sx(street.to), sz(street.at));
      }
    }
    ctx.stroke();

    // Sítios de recurso e lotes (a cidade crescida entra pelos limites
    // e pelas casas novas que o mundo registra sobre os lotes).
    ctx.fillStyle = "#5d7a4e";
    for (const site of resourceSites) {
      ctx.fillRect(sx(site.x - site.w / 2), sz(site.z - site.d / 2), site.w * scaleX, site.d * scaleZ);
    }
    for (const lot of lots) {
      ctx.fillStyle = LOT_COLORS[lot.use] ?? "#bbb";
      ctx.fillRect(
        sx(lot.x - lot.w / 2), sz(lot.z - lot.d / 2),
        Math.max(1.5, lot.w * scaleX), Math.max(1.5, lot.d * scaleZ),
      );
    }

    // Pessoas vivas fora de prédio: pontos; a seguida, destacada.
    if (world) {
      for (const resident of world.residents) {
        if (!resident.alive) continue;
        if (!(resident.location === "city" || resident.location === "plaza")) continue;
        const followed = resident.id === view.followedId;
        ctx.fillStyle = followed ? "#ffffff" : "rgba(255,233,168,0.95)";
        ctx.beginPath();
        ctx.arc(sx(resident.position.x), sz(resident.position.z), followed ? 3 : 1.6, 0, Math.PI * 2);
        ctx.fill();
        if (followed) {
          ctx.strokeStyle = "#2b2f33";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    // Retângulo da vista atual: os quatro cantos do chão projetados —
    // gira junto quando a câmera gira (Q/E).
    const corners = [
      screenToGround(-1, 1, view.target, view.viewSize, view.aspect, view.azimuthDeg),
      screenToGround(1, 1, view.target, view.viewSize, view.aspect, view.azimuthDeg),
      screenToGround(1, -1, view.target, view.viewSize, view.aspect, view.azimuthDeg),
      screenToGround(-1, -1, view.target, view.viewSize, view.aspect, view.azimuthDeg),
    ];
    ctx.beginPath();
    corners.forEach((corner, index) => {
      if (index === 0) ctx.moveTo(sx(corner.x), sz(corner.z));
      else ctx.lineTo(sx(corner.x), sz(corner.z));
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Norte da tela: para onde o norte (-z) aponta na vista atual.
    // Azimute 45° (original): norte fica para cima-esquerda.
    const azimuthRad = (view.azimuthDeg * Math.PI) / 180;
    const tilt = CAMERA_HEIGHT_M / Math.hypot(CAMERA_HORIZONTAL_M, CAMERA_HEIGHT_M);
    const northDeg = (Math.atan2(Math.sin(azimuthRad), Math.cos(azimuthRad) * tilt) * 180) / Math.PI;
    this.north.style.transform = `rotate(${northDeg}deg)`;
    this.canvas.setAttribute(
      "aria-label",
      `Minimapa da cidade — vista no nível atual, norte a ${Math.round(((northDeg % 360) + 360) % 360)} graus da tela. Clique ou arraste para mover a câmera.`,
    );
  }
}
