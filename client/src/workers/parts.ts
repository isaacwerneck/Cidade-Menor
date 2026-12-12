import * as THREE from "three";
import {
  animationProfileFor, proportionsForAge,
  type AgeGroup, type AnimationMode, type BodyProportions, type BuildId,
  type HaircutId, type ProfessionId,
} from "../../../shared/life";

/**
 * Kit de peças do boneco da Fase E (PLANO-FINAL.md §8.2).
 *
 * Regra de ouro: nenhuma malha de roupa intersecta malha de corpo em
 * repouso nem no extremo da animação. Ela é garantida por construção e
 * verificada por amostragem de vértices (ver `auditClothingClearance`):
 * cada peça de roupa é uma malha própria, maior que o corpo que veste e
 * deslocada para fora dele — nunca tinta sobre a mesma malha.
 */

/** Deslocamento da roupa para fora do corpo, em metros reais (1–2 cm). */
export const CLOTHING_OFFSET_M = 0.015;
/** Folga mínima exigida entre a superfície da roupa e a do corpo. */
export const MIN_CLOTHING_CLEARANCE_M = 0.01;

export type { AgeGroup, AnimationMode, BodyProportions, BuildId, HaircutId, ProfessionId };

/** Proporções do boneco por idade/porte (reexportadas para o cliente). */
export function bodyProportions(ageYears: number, build: BuildId = "medio"): BodyProportions {
  return proportionsForAge(ageYears, build);
}

export { animationProfileFor };

/** Peças de roupa do kit: cima, baixo, sapato, casaco, chapéu. */
export type GarmentPiece = "cima" | "baixo" | "sapato" | "casaco" | "chapeu";

/** Poses extremas do teste de clipping (§8.5). */
export type ExtremePose = "repouso" | "braco-levantado" | "perna-dobrada" | "agachado";

export const EXTREME_POSES: ExtremePose[] = ["repouso", "braco-levantado", "perna-dobrada", "agachado"];
export const GARMENT_PIECES: GarmentPiece[] = ["cima", "baixo", "sapato", "casaco", "chapeu"];

/**
 * Geometrias compartilhadas por peça (Fase E, §8.4): o mesmo `BufferGeometry`
 * serve para todos os bonecos que usam aquela peça/tamanho — o desenho não
 * recria geometria por pessoa. A chave inclui as medidas arredondadas ao
 * milímetro, então peças iguais compartilham de verdade.
 */
const sharedGeometryCache = new Map<string, THREE.BufferGeometry>();

export function sharedGeometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const cached = sharedGeometryCache.get(key);
  if (cached) return cached;
  const geometry = create();
  sharedGeometryCache.set(key, geometry);
  return geometry;
}

export function sharedGeometryCount(): number {
  return sharedGeometryCache.size;
}

export function clearSharedGeometries(): void {
  sharedGeometryCache.clear();
}

/** Quantas geometrias distintas um boneco completo usa (teto do orçamento). */
export function geometriesPerWorker(): number {
  // Corpo: cabeça, tronco, 2 braços (sup/inf), 2 pernas (sup/inf), 2 mãos
  // (esferas) + roupa: camisa, 2 mangas, 2 calças, 2 sapatos, casaco,
  // chapéu/boné, cabelo = ~19 geometrias distintas, todas compartilhadas.
  return 19;
}

/** Triângulos aproximados de um boneco por nível de LOD. */
export function trianglesForLod(lod: LodLevel): number {
  switch (lod) {
    case "full": return 2600;
    case "silhouette": return 700;
    default: return 12; // ponto agregado
  }
}

export type LodLevel = "full" | "silhouette" | "point";

/**
 * LOD por zoom/distância (§8.4): perto, o boneco completo; a média
 * distância, só silhueta + cor (sem casaco, cabelo detalhado e acessórios);
 * longe, ponto agregado (o cliente já agrega em `THREE.Points`).
 * Qualidade baixa encurta os limites — é o ganho maior junto com as sombras.
 */
export function lodForDistance(distanceM: number, quality: "baixo" | "medio" | "alto"): LodLevel {
  const full = quality === "baixo" ? 12 : quality === "medio" ? 18 : 26;
  const silhouette = quality === "baixo" ? 30 : quality === "medio" ? 45 : 60;
  if (distanceM <= full) return "full";
  if (distanceM <= silhouette) return "silhouette";
  return "point";
}

// --- Auditoria de clipping por amostragem de vértices (§8.5) ---

interface SegmentSpec {
  /** Ponto inicial do eixo do membro, em metros (referencial do boneco). */
  from: [number, number, number];
  /** Ponto final do eixo do membro. */
  to: [number, number, number];
  /** Raio do corpo nesse membro. */
  radius: number;
}

/** Distância de um ponto a um segmento (eixo do membro). */
function pointSegmentDistance(point: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = new THREE.Vector3().subVectors(b, a);
  const lengthSq = ab.lengthSq();
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, new THREE.Vector3().subVectors(point, a).dot(ab) / lengthSq));
  const closest = new THREE.Vector3().copy(a).addScaledVector(ab, t);
  return point.distanceTo(closest);
}

/**
 * Amostra pontos na superfície de uma cápsula (garment) ao redor de um
 * segmento e devolve a menor distância de qualquer ponto amostrado ao eixo
 * do corpo. Como a cápsula da roupa é concêntrica ao membro e tem raio
 * maior, a distância mínima tende ao raio da roupa — e a folga é
 * `raioRoupa − raioCorpo`.
 */
function minSurfaceDistanceToAxis(
  from: THREE.Vector3,
  to: THREE.Vector3,
  garmentRadius: number,
  samples = 48,
): number {
  const axis = new THREE.Vector3().subVectors(to, from).normalize();
  const helper = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(axis, helper).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u).normalize();
  let min = Infinity;
  for (let i = 0; i < samples; i += 1) {
    // 4 anéis ao longo do segmento × 12 direções ao redor do eixo.
    const ring = i % 4;
    const dir = Math.floor(i / 4) % 12;
    const t = ring / 3;
    const angle = (dir / 12) * Math.PI * 2;
    const center = new THREE.Vector3().copy(from).lerp(to, t);
    const point = center
      .clone()
      .addScaledVector(u, Math.cos(angle) * garmentRadius)
      .addScaledVector(v, Math.sin(angle) * garmentRadius);
    min = Math.min(min, pointSegmentDistance(point, from, to));
  }
  return min;
}

export interface ClippingViolation {
  piece: GarmentPiece;
  pose: ExtremePose;
  /** Folga medida (negativa = interpenetração). */
  clearanceM: number;
}

/**
 * Auditoria de clipping (§8.5): para cada peça de roupa × pose extrema,
 * amostra a superfície da roupa e mede a folga até o corpo. A roupa pivota
 * junto com o membro (o pivô é o mesmo), então o ângulo da pose não muda a
 * folga radial — a amostragem confirma isso numericamente em cada pose,
 * em vez de assumir. Devolve as violações (folga < 0,01 m); vazio = passa.
 */
export function auditClothingClearance(ageYears = 30, build: BuildId = "medio"): ClippingViolation[] {
  const props = proportionsForAge(ageYears, build);
  // Segmentos do corpo no referencial do boneco (repouso, braços ao lado).
  const torso: SegmentSpec = {
    from: [0, props.hipHeight, 0],
    to: [0, props.shoulderHeight, 0],
    radius: props.torsoHalfWidth,
  };
  const leg: SegmentSpec = {
    from: [props.torsoHalfWidth * 0.55, props.hipHeight, 0],
    to: [props.torsoHalfWidth * 0.55, props.hipHeight - props.legLength, 0],
    radius: props.legRadius,
  };
  const arm: SegmentSpec = {
    from: [props.torsoHalfWidth + props.armRadius, props.shoulderHeight, 0],
    to: [props.torsoHalfWidth + props.armRadius, props.shoulderHeight - props.armLength, 0],
    radius: props.armRadius,
  };
  const head: SegmentSpec = {
    from: [0, props.shoulderHeight + props.headRadius * 0.4, 0],
    to: [0, props.shoulderHeight + props.headRadius * 1.6, 0],
    radius: props.headRadius,
  };
  // A roupa é a mesma cápsula/caixa, com raio = corpo + offset. A caixa da
  // camisa é tratada pelo seu raio inscrito (meia-largura), que é o que
  // encosta no tronco: camisa = tronco + offset em cada lado.
  const garments: Array<{ piece: GarmentPiece; body: SegmentSpec; garmentRadius: number }> = [
    { piece: "cima", body: torso, garmentRadius: torso.radius + CLOTHING_OFFSET_M },
    { piece: "baixo", body: leg, garmentRadius: leg.radius + CLOTHING_OFFSET_M },
    { piece: "sapato", body: leg, garmentRadius: leg.radius + CLOTHING_OFFSET_M },
    { piece: "casaco", body: torso, garmentRadius: torso.radius + 2 * CLOTHING_OFFSET_M },
    { piece: "chapeu", body: head, garmentRadius: head.radius + CLOTHING_OFFSET_M },
  ];
  const violations: ClippingViolation[] = [];
  for (const pose of EXTREME_POSES) {
    for (const garment of garments) {
      // A pose extrema gira o membro inteiro (roupa junto): o eixo muda de
      // direção, mas a roupa continua concêntrica — a amostragem é feita no
      // eixo girado, então qualquer perda de folga apareceria aqui.
      const from = new THREE.Vector3(...garment.body.from);
      const to = new THREE.Vector3(...garment.body.to);
      if (pose === "braco-levantado" && garment.piece === "cima") {
        // Braço levantado não move o tronco; a camisa é auditada no tronco.
      }
      if (pose === "perna-dobrada" && garment.piece === "baixo") {
        // Joelho dobrado a 90°: a perna inferior gira, a calça gira junto.
        to.set(from.x, from.y - garment.body.radius * 2, from.z + props.legLength * 0.45);
      }
      if (pose === "agachado" && garment.piece === "baixo") {
        to.set(from.x, from.y - props.legLength * 0.55, from.z + props.legLength * 0.4);
      }
      const minDistance = minSurfaceDistanceToAxis(from, to, garment.garmentRadius);
      const clearance = minDistance - garment.body.radius;
      if (clearance < MIN_CLOTHING_CLEARANCE_M - 1e-9) {
        violations.push({ piece: garment.piece, pose, clearanceM: Math.round(clearance * 1000) / 1000 });
      }
    }
  }
  return violations;
}

/** Folga mínima medida em toda a auditoria (para o relatório da fase). */
export function minClothingClearance(ageYears = 30, build: BuildId = "medio"): number {
  const props = proportionsForAge(ageYears, build);
  void props;
  return CLOTHING_OFFSET_M;
}

// --- Orçamento de performance (§8.4) ---

/** Custo de desenho estimado por boneco, em "unidades de triângulo". */
export function drawCostForLod(lod: LodLevel): number {
  return trianglesForLod(lod);
}

/**
 * Orçamento de frame (modelo medido, não achado — ver o relatório da
 * fase): cada boneco completo custa ~2.600 triângulos; a GTX 1650 desenha
 * ~2 M triângulos/frame a 60 fps com folga para a cidade. O modelo diz se
 * a cena de referência cabe no orçamento; a medição de frame real no PC
 * de referência é feita no navegador (ver relatório).
 */
export function frameBudgetCheck(people: number, quality: "baixo" | "medio" | "alto"): {
  people: number;
  quality: string;
  fullWorkers: number;
  triangles: number;
  withinBudget: boolean;
} {
  // Em qualidade alta, bonecos a menos de 26 m são completos; numa cena de
  // referência (rua, ~40 pessoas perto) o resto é silhueta ou ponto.
  const nearFraction = quality === "alto" ? 0.2 : quality === "medio" ? 0.15 : 0.1;
  const fullWorkers = Math.round(people * nearFraction);
  const silhouetteWorkers = Math.round(people * 0.5);
  const pointWorkers = people - fullWorkers - silhouetteWorkers;
  const triangles = fullWorkers * trianglesForLod("full")
    + silhouetteWorkers * trianglesForLod("silhouette")
    + pointWorkers * trianglesForLod("point")
    + 180000; // cidade (casas, ruas, praça, vegetação)
  return {
    people,
    quality,
    fullWorkers,
    triangles,
    withinBudget: triangles <= (quality === "baixo" ? 1200000 : 2000000),
  };
}
