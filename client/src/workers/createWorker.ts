import * as THREE from "three";
import { createLabel, setLabelEnabled } from "../ui/label";
import {
  animationProfileFor, appearanceForId, proportionsForAge,
  type AnimationMode, type HaircutId, type Outfit, type ProfessionId,
  type WorkGesture,
} from "../../../shared/life";
import {
  CLOTHING_OFFSET_M, sharedGeometry,
  type LodLevel,
} from "./parts";

export interface WorkerVisual {
  group: THREE.Group;
  happinessBar: THREE.Mesh;
  setHappiness: (value: number) => void;
  /** Grisalho aos 60+ (v0.8.0): recolore o cabelo sem recriar o visual. */
  setSenior: (senior: boolean) => void;
  /** Roupa atual (v0.12.0): recolore cima/baixo/sapato sem recriar o visual. */
  setOutfit: (top: number, bottom: number, shoes: number) => void;
  /** Kit completo da Fase E: peças, casaco, chapéu e estampa. */
  setOutfitFull: (outfit: Outfit) => void;
  /** Modo de animação (andar, carregar, trabalhar, cansado). O gesto
   *  pode vir do local de trabalho (assar na padaria, vender no
   *  mercado...), não só da profissão (Fase K, §6.2). */
  setAnimationState: (mode: AnimationMode, options?: {
    tired?: boolean; profession?: ProfessionId; gesture?: WorkGesture;
  }) => void;
  /** Carga visível nas mãos (Fase K): caixa, feixe de madeira ou saco
   *  conforme o item carregado; undefined esconde. */
  setCarrying: (item?: string) => void;
  /** Nível de detalhe por distância (Fase E, §8.4). */
  setLod: (lod: LodLevel) => void;
  /** Fade cruzado ponto↔corpo dos níveis de leitura (Fase I, §5):
   *  1 = corpo cheio, 0 = invisível (o ponto agregado assume). */
  setFade: (opacity: number) => void;
  /** Nome flutuante só perto/selecionado (Fase I, §5). */
  setNameVisible: (visible: boolean) => void;
  /** dt e velocidade visual (m/s) mandam no balanço: passo proporcional
   *  à velocidade, criança correndo quando vai rápido (Fase K). */
  animate: (time: number, moving: boolean, dtSeconds?: number, speedMps?: number) => void;
}

/** Índices de paleta do conjunto de roupas (v0.12.0), como em shared/life.ts. */
export interface WorkerOutfit {
  top: number;
  bottom: number;
  shoes: number;
}

export const TOP_COLORS = [0xef5350, 0x42a5f5, 0x66bb6a, 0xffca28, 0xab47bc, 0xff7043, 0x26a69a, 0xec407a];
export const BOTTOM_COLORS = [0x37474f, 0x5d4037, 0x283593, 0x6d4c41, 0x455a64, 0x880e4f, 0x33691e, 0xbf360c];
export const SHOE_COLORS = [0x212121, 0xffffff, 0x8d6e63, 0xc62828, 0x1565c0, 0xef6c00];

/** Aparência opcional (v0.8.0): derivada de `appearanceForId` em shared/life.ts. */
export interface WorkerAppearance {
  skinTone: number;
  hairColor: number;
  accessory: number;
  heightScale: number;
  haircut: HaircutId;
  build: "magro" | "medio" | "forte";
}

export const SKIN_TONES = [0xffd7b3, 0xf1c27d, 0xe0ac69, 0x8d5524, 0x5c3836];
export const HAIR_COLORS = [0x2b2b2b, 0x6b4423, 0xb5522d, 0xd9b380, 0x8a8d93, 0x37474f];
export const GRAY_HAIR = 0xbdbdbd;

export interface WorkerOptions {
  ageYears?: number;
  profession?: ProfessionId;
}

/**
 * Corpo em UMA malha (Fase L do PLANO-HUD §7.2, v2.0.0).
 *
 * Antes cada pessoa era ~32 malhas (tronco, camisa, costura, bainha,
 * estampa, casaco, cabeça, olhos, cabelo, chapéu, braços em 4 peças,
 * pernas em 5) — na praça com 17 pessoas fora, só os corpos passavam
 * de 800 draw calls com o passe de sombra. Agora as mesmas peças, com
 * a mesma geometria e as mesmas cores da Fase K, são fundidas numa
 * SkinnedMesh com cor por vértice: os ossos ficam exatamente nos
 * pivôs antigos (quadril, pescoço, ombro→cotovelo, quadril→joelho) e
 * a animação gira os ossos como girava os grupos. Corpo completo = 1
 * draw call (+1 de sombra), silhueta do bairro = 1, extras que ligam/
 * desligam (casaco, chapéu, estampa) = 1 quando visíveis, carga = 1.
 *
 * Recolorir (troca de roupa, grisalho) escreve nos vértices do papel
 * da peça (cima/baixo/sapato/cabelo/casaco), sem recriar o visual.
 * Peças de pele escondidas sob a roupa (tronco sob a camisa, braço
 * sob a manga, perna sob a calça) não são desenhadas: estavam 100%
 * ocluídas — a folga da roupa continua a mesma (auditoria da Fase E).
 */
type ColorRole =
  | "skin" | "top" | "bottom" | "shoes" | "hair" | "coat"
  | "topSeam" | "topHem" | "topStripe" | "silTorso" | "fixed";

interface BodyPart {
  geometry: THREE.BufferGeometry;
  /** Matriz da peça no referencial do boneco, em repouso. */
  matrix: THREE.Matrix4;
  bone: number;
  role: ColorRole;
  fixedColor?: number;
}

interface ColorRange {
  role: ColorRole;
  start: number;
  count: number;
  fixedColor?: number;
}

const BONE = {
  root: 0, hips: 1, neck: 2,
  shoulderL: 3, elbowL: 4, shoulderR: 5, elbowR: 6,
  hipL: 7, kneeL: 8, hipR: 9, kneeR: 10,
} as const;

function partMatrix(x: number, y: number, z: number, rotationY = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotationY, 0)),
    new THREE.Vector3(1, 1, 1),
  );
}

/** Peça achatada (sem índice) em cache: a mesma cápsula/caixa serve a
 *  todos os bonecos daquele tamanho — montar 500 corpos não pode
 *  re-achatar a mesma geometria 500 vezes. */
const flatPartCache = new WeakMap<THREE.BufferGeometry, {
  position: Float32Array; normal: Float32Array; uv: Float32Array; count: number;
}>();
function flatPart(geometry: THREE.BufferGeometry) {
  let cached = flatPartCache.get(geometry);
  if (cached) return cached;
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = flat.getAttribute("position").count;
  const uv = new Float32Array(count * 2);
  const partUv = flat.getAttribute("uv");
  if (partUv) uv.set(partUv.array as Float32Array);
  cached = {
    position: new Float32Array(flat.getAttribute("position").array as Float32Array),
    normal: new Float32Array(flat.getAttribute("normal").array as Float32Array),
    uv, count,
  };
  flatPartCache.set(geometry, cached);
  return cached;
}

/** Funde as peças numa geometria com cor por vértice e pele de 1 osso. */
function buildSkinnedGeometry(
  parts: BodyPart[],
  colorForRole: (role: ColorRole, fixedColor?: number) => THREE.Color,
): { geometry: THREE.BufferGeometry; ranges: ColorRange[] } {
  let vertexCount = 0;
  const flats = parts.map((part) => {
    const elements = part.matrix.elements;
    const translationOnly = elements[0] === 1 && elements[5] === 1 && elements[10] === 1
      && elements[1] === 0 && elements[2] === 0 && elements[4] === 0
      && elements[6] === 0 && elements[8] === 0 && elements[9] === 0;
    if (translationOnly) {
      // Peça do corpo: só deslocamento — copia do cache e soma o offset.
      const flat = flatPart(part.geometry);
      const position = new Float32Array(flat.position);
      for (let i = 0; i < flat.count; i += 1) {
        position[i * 3] += elements[12];
        position[i * 3 + 1] += elements[13];
        position[i * 3 + 2] += elements[14];
      }
      vertexCount += flat.count;
      return { position, normal: flat.normal, uv: flat.uv, count: flat.count };
    }
    const cloned = part.geometry.clone();
    cloned.applyMatrix4(part.matrix);
    const flat = cloned.index ? cloned.toNonIndexed() : cloned;
    const count = flat.getAttribute("position").count;
    const uv = new Float32Array(count * 2);
    const partUv = flat.getAttribute("uv");
    if (partUv) uv.set(partUv.array as Float32Array);
    vertexCount += count;
    return {
      position: flat.getAttribute("position").array as Float32Array,
      normal: flat.getAttribute("normal").array as Float32Array,
      uv, count,
    };
  });
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const color = new Float32Array(vertexCount * 3);
  const skinIndex = new Uint16Array(vertexCount * 4);
  const skinWeight = new Float32Array(vertexCount * 4);
  const ranges: ColorRange[] = [];
  let offset = 0;
  parts.forEach((part, index) => {
    const flat = flats[index];
    const count = flat.count;
    position.set(flat.position, offset * 3);
    normal.set(flat.normal, offset * 3);
    uv.set(flat.uv, offset * 2);
    const partColor = colorForRole(part.role, part.fixedColor);
    for (let i = 0; i < count; i += 1) {
      color[(offset + i) * 3] = partColor.r;
      color[(offset + i) * 3 + 1] = partColor.g;
      color[(offset + i) * 3 + 2] = partColor.b;
      skinIndex[(offset + i) * 4] = part.bone;
      skinWeight[(offset + i) * 4] = 1;
    }
    ranges.push({ role: part.role, start: offset, count, fixedColor: part.fixedColor });
    offset += count;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  geometry.computeBoundingSphere();
  return { geometry, ranges };
}

/** Carga fundida numa malha só, com cor por vértice (sem pele). */
function buildCarryMesh(parts: Array<{
  geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; color: number;
}>): THREE.Mesh {
  const { geometry } = buildSkinnedGeometry(
    parts.map((part) => ({ ...part, bone: BONE.root, role: "fixed" as ColorRole, fixedColor: part.color })),
    (_role, fixedColor) => new THREE.Color(fixedColor ?? 0xffffff),
  );
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
  );
  mesh.castShadow = true;
  return mesh;
}

const bodyTemplateCache = new Map<string, {
  geometry: THREE.BufferGeometry; ranges: ColorRange[];
}>();

export function createWorker(
  color = 0xffcc80,
  name = "",
  appearance?: WorkerAppearance,
  outfit?: WorkerOutfit,
  options?: WorkerOptions,
): WorkerVisual {
  const ageYears = options?.ageYears ?? 30;
  const profession: ProfessionId = options?.profession ?? "ajudante";
  const build = appearance?.build ?? "medio";
  const props = proportionsForAge(ageYears, build);
  const haircut: HaircutId = appearance?.haircut ?? "curto";
  const fullOutfit: Outfit | undefined = outfit && "topKind" in outfit
    ? (outfit as unknown as Outfit)
    : undefined;

  const worker = new THREE.Group();
  const fullGroup = new THREE.Group();
  worker.add(fullGroup);
  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.visible = false;
  worker.add(silhouetteGroup);

  // Cores por papel (recoloríveis sem recriar o visual).
  const skinColor = appearance ? SKIN_TONES[appearance.skinTone % SKIN_TONES.length] : 0xffd7b3;
  const baseHairColor = appearance
    ? HAIR_COLORS[appearance.hairColor % HAIR_COLORS.length] : HAIR_COLORS[0];
  let coatVisible = fullOutfit !== undefined && fullOutfit.coat !== "nenhum";
  let stripeWanted = fullOutfit?.pattern !== undefined && fullOutfit.pattern !== "liso";
  const hatKind = fullOutfit?.hat ?? "nenhum";
  let hatVisible = hatKind !== "nenhum";
  const roleColors: Record<Exclude<ColorRole, "fixed">, THREE.Color> = {
    skin: new THREE.Color(skinColor),
    top: new THREE.Color(outfit ? TOP_COLORS[outfit.top % TOP_COLORS.length] : color),
    bottom: new THREE.Color(outfit ? BOTTOM_COLORS[outfit.bottom % BOTTOM_COLORS.length] : 0x37474f),
    shoes: new THREE.Color(outfit ? SHOE_COLORS[outfit.shoes % SHOE_COLORS.length] : 0x212121),
    hair: new THREE.Color(baseHairColor),
    coat: new THREE.Color(0x5d4037),
    topSeam: new THREE.Color(),
    topHem: new THREE.Color(),
    topStripe: new THREE.Color(),
    silTorso: new THREE.Color(),
  };
  const refreshDerivedColors = () => {
    // Costura/bainha/estampa eram véus translúcidos sobre a camisa;
    // viram a cor resultante sobre a peça (mesma leitura, sem alfa).
    roleColors.topSeam.copy(roleColors.top).multiplyScalar(0.82);
    roleColors.topHem.copy(roleColors.top).multiplyScalar(0.88);
    roleColors.topStripe.copy(roleColors.top).lerp(new THREE.Color(0xffffff), 0.35);
    roleColors.silTorso.copy(coatVisible ? roleColors.coat : roleColors.top);
  };
  refreshDerivedColors();
  const colorForRole = (role: ColorRole, fixedColor?: number) =>
    role === "fixed" ? new THREE.Color(fixedColor ?? 0xffffff) : roleColors[role];

  // --- Ossos nos pivôs antigos ---
  const armLength = props.armLength;
  const upperLen = armLength * 0.55;
  const foreLen = armLength * 0.45;
  const legLength = props.legLength;
  const thighLen = legLength * 0.52;
  const shinLen = legLength * 0.48;
  const shoulderX = props.torsoHalfWidth + props.armRadius + 0.005;
  const hipX = props.torsoHalfWidth * 0.72;

  const bones: THREE.Bone[] = [];
  const makeBone = (x: number, y: number, z: number, parent?: THREE.Bone) => {
    const bone = new THREE.Bone();
    bone.position.set(x, y, z);
    if (parent) parent.add(bone);
    else worker.add(bone);
    bones.push(bone);
    return bone;
  };
  const rootBone = makeBone(0, 0, 0);
  const hipsBone = makeBone(0, props.hipHeight, 0);
  const neckBone = makeBone(0, props.shoulderHeight, 0);
  const shoulderLBone = makeBone(-shoulderX, props.shoulderHeight, 0);
  const elbowLBone = makeBone(0, -(upperLen + props.armRadius), 0, shoulderLBone);
  const shoulderRBone = makeBone(shoulderX, props.shoulderHeight, 0);
  const elbowRBone = makeBone(0, -(upperLen + props.armRadius), 0, shoulderRBone);
  const hipLBone = makeBone(-hipX, props.hipHeight, 0);
  const kneeLBone = makeBone(0, -(thighLen + props.legRadius), 0, hipLBone);
  const hipRBone = makeBone(hipX, props.hipHeight, 0);
  const kneeRBone = makeBone(0, -(thighLen + props.legRadius), 0, hipRBone);
  void rootBone; void elbowLBone; void elbowRBone; void kneeLBone; void kneeRBone;
  worker.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const silhouetteMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const extrasMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const fadeMaterials: Array<{
    material: THREE.Material; opacity: number; transparent: boolean;
  }> = [bodyMaterial, silhouetteMaterial, extrasMaterial]
    .map((material) => ({ material, opacity: 1, transparent: false }));

  const skinnedMesh = (
    parts: BodyPart[], material: THREE.Material, cacheKey: string,
  ): { mesh: THREE.SkinnedMesh; ranges: ColorRange[] } => {
    // Geometria-modelo compartilhada (Fase L): bonecos com as mesmas
    // proporções, cabelo e cores dividem a mesma geometria fundida.
    // Recolorir faz copy-on-write (clone só de quem mudou de roupa).
    let template = bodyTemplateCache.get(cacheKey);
    if (!template) {
      template = buildSkinnedGeometry(parts, colorForRole);
      template.geometry.userData.sharedTemplate = true;
      if (bodyTemplateCache.size > 256) bodyTemplateCache.clear();
      bodyTemplateCache.set(cacheKey, template);
    }
    const { geometry, ranges } = template;
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // A esfera de repouso ganha folga para o balanço dos membros não
    // cortar a pessoa na borda da tela.
    mesh.bind(skeleton);
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.6;
    return { mesh, ranges };
  };

  // --- Peças do corpo completo (mesma geometria da Fase K) ---
  const shirtHeight = fullOutfit?.topKind === "vestido"
    ? props.torsoHeight + props.legLength * 0.45
    : props.torsoHeight;
  const headCenterY = props.shoulderHeight + props.headRadius * 1.28;
  const fullParts: BodyPart[] = [
    { // Camisa (roupa, 1,5 cm para fora do tronco)
      geometry: sharedGeometry(`shirt-${props.torsoHalfWidth.toFixed(3)}-${shirtHeight.toFixed(3)}`,
        () => new THREE.BoxGeometry(
          props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.055,
          shirtHeight + CLOTHING_OFFSET_M,
          props.torsoDepth + 2 * CLOTHING_OFFSET_M + 0.045,
        )),
      matrix: partMatrix(0, props.hipHeight + shirtHeight / 2 + CLOTHING_OFFSET_M / 2, 0),
      bone: BONE.hips, role: "top",
    },
    { // Costura da camisa
      geometry: new THREE.BoxGeometry(props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.004, 0.02, 0.012),
      matrix: partMatrix(0, props.hipHeight + 0.03,
        (props.torsoDepth + 2 * CLOTHING_OFFSET_M) / 2 + 0.002),
      bone: BONE.hips, role: "topSeam",
    },
    { // Bainha da camisa
      geometry: new THREE.BoxGeometry(
        props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.004, 0.025,
        props.torsoDepth + 2 * CLOTHING_OFFSET_M + 0.004),
      matrix: partMatrix(0, props.hipHeight + 0.012, 0),
      bone: BONE.hips, role: "topHem",
    },
    { // Cabeça
      geometry: sharedGeometry(`head-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius * 1.32, 12, 9)),
      matrix: partMatrix(0, headCenterY, 0),
      bone: BONE.neck, role: "skin",
    },
  ];
  for (const side of [-1, 1]) {
    fullParts.push({ // Olho
      geometry: sharedGeometry("eye", () => new THREE.SphereGeometry(0.016, 8, 6)),
      matrix: partMatrix(side * props.headRadius * 0.48,
        headCenterY + 0.01, props.headRadius * 1.24),
      bone: BONE.neck, role: "fixed", fixedColor: 0x263238,
    });
  }
  if (haircut !== "careca") {
    fullParts.push({ // Cabelo-capacete (raio +2 cm sobre o crânio)
      geometry: sharedGeometry(`hair-${haircut}-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius * 1.32 + 0.02, 12, 9, 0, Math.PI * 2, 0, 1.95)),
      matrix: partMatrix(0, headCenterY + 0.005, 0),
      bone: BONE.neck, role: "hair",
    });
    if (haircut === "longo") {
      fullParts.push({
        geometry: sharedGeometry(`hair-back-${props.headRadius.toFixed(3)}`,
          () => new THREE.CapsuleGeometry(props.headRadius * 0.55, props.headRadius * 1.1, 4, 8)),
        matrix: partMatrix(0, headCenterY - props.headRadius * 0.9, -props.headRadius * 0.75),
        bone: BONE.neck, role: "hair",
      });
    } else if (haircut === "coque") {
      fullParts.push({
        geometry: sharedGeometry(`hair-bun-${props.headRadius.toFixed(3)}`,
          () => new THREE.SphereGeometry(props.headRadius * 0.55, 10, 8)),
        matrix: partMatrix(0, headCenterY + props.headRadius * 1.15, -props.headRadius * 0.55),
        bone: BONE.neck, role: "hair",
      });
    }
  }
  if (appearance?.accessory === 3) {
    fullParts.push({ // Óculos
      geometry: new THREE.BoxGeometry(props.headRadius * 1.5, 0.05, 0.02),
      matrix: partMatrix(0, headCenterY + 0.01, props.headRadius * 1.26),
      bone: BONE.neck, role: "fixed", fixedColor: 0x263238,
    });
  }
  // Braços: manga (cima) no ombro, antebraço+mão (pele) no cotovelo.
  // Pernas: calça (baixo) no quadril/joelho, sapato no joelho.
  const capsulePart = (
    radius: number, length: number, key: string,
    pivotX: number, pivotY: number, bone: number, role: ColorRole,
  ): BodyPart => ({
    geometry: sharedGeometry(key, () => new THREE.CapsuleGeometry(radius, length, 3, 7)),
    matrix: partMatrix(pivotX, pivotY - (length / 2 + radius), 0),
    bone, role,
  });
  for (const side of [-1, 1] as const) {
    const shoulderBone = side < 0 ? BONE.shoulderL : BONE.shoulderR;
    const elbowBone = side < 0 ? BONE.elbowL : BONE.elbowR;
    const hipBone = side < 0 ? BONE.hipL : BONE.hipR;
    const kneeBone = side < 0 ? BONE.kneeL : BONE.kneeR;
    fullParts.push(capsulePart(
      props.armRadius + CLOTHING_OFFSET_M + 0.014, upperLen + 0.02,
      `sleeve-${props.armRadius.toFixed(3)}-${upperLen.toFixed(3)}`,
      side * shoulderX, props.shoulderHeight + 0.005, shoulderBone, "top"));
    fullParts.push(capsulePart(
      props.armRadius * 0.92, foreLen,
      `forearm-${props.armRadius.toFixed(3)}-${foreLen.toFixed(3)}`,
      side * shoulderX, props.shoulderHeight - (upperLen + props.armRadius),
      elbowBone, "skin"));
    fullParts.push({ // Mão
      geometry: sharedGeometry(`hand-${props.armRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.armRadius * 1.05, 8, 6)),
      matrix: partMatrix(side * shoulderX,
        props.shoulderHeight - (upperLen + props.armRadius) - (foreLen + props.armRadius), 0),
      bone: elbowBone, role: "skin",
    });
    fullParts.push(capsulePart(
      props.legRadius + CLOTHING_OFFSET_M + 0.014, thighLen + 0.02,
      `pants-thigh-${props.legRadius.toFixed(3)}-${thighLen.toFixed(3)}`,
      side * hipX, props.hipHeight + 0.005, hipBone, "bottom"));
    fullParts.push(capsulePart(
      props.legRadius + CLOTHING_OFFSET_M + 0.014, shinLen + 0.02,
      `pants-shin-${props.legRadius.toFixed(3)}-${shinLen.toFixed(3)}`,
      side * hipX, props.hipHeight - (thighLen + props.legRadius) + 0.005,
      kneeBone, "bottom"));
    fullParts.push({ // Sapato
      geometry: sharedGeometry(`shoe-${props.legRadius.toFixed(3)}`,
        () => new THREE.BoxGeometry(props.legRadius * 2 + 0.04, 0.09, props.legRadius * 2 + 0.16)),
      matrix: partMatrix(side * hipX,
        props.hipHeight - (thighLen + props.legRadius) - (shinLen + props.legRadius) - 0.04,
        0.04),
      bone: kneeBone, role: "shoes",
    });
  }
  const propsKey = [
    props.torsoHalfWidth, props.torsoHeight, props.torsoDepth, props.headRadius,
    props.hipHeight, props.shoulderHeight, props.armRadius, props.legRadius,
    props.armLength, props.legLength,
  ].map((value) => value.toFixed(3)).join(",");
  const hex = (role: Exclude<ColorRole, "fixed">) => roleColors[role].getHexString();
  const full = skinnedMesh(fullParts, bodyMaterial,
    `full|${propsKey}|${haircut}|${appearance?.accessory === 3 ? 1 : 0}|${shirtHeight.toFixed(3)}`
    + `|${hex("skin")},${hex("top")},${hex("bottom")},${hex("shoes")},${hex("hair")}`);
  fullGroup.add(full.mesh);

  // --- Extras que ligam/desligam: casaco, chapéu, estampa ---
  const extrasParts = (): BodyPart[] => {
    const parts: BodyPart[] = [];
    if (stripeWanted) {
      for (const stripeY of [0.2, 0.32]) {
        parts.push({
          geometry: new THREE.BoxGeometry(
            props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.006, 0.03, 0.012),
          matrix: partMatrix(0,
            props.hipHeight + props.torsoHeight * 0.55 + stripeY * 0.3,
            (props.torsoDepth + 2 * CLOTHING_OFFSET_M) / 2 + 0.003),
          bone: BONE.hips, role: "topStripe",
        });
      }
    }
    if (coatVisible) {
      parts.push({
        geometry: sharedGeometry(`coat-${props.torsoHalfWidth.toFixed(3)}-${props.torsoHeight.toFixed(3)}`,
          () => new THREE.BoxGeometry(
            props.torsoHalfWidth * 2 + 4 * CLOTHING_OFFSET_M,
            props.torsoHeight + 2 * CLOTHING_OFFSET_M,
            props.torsoDepth + 4 * CLOTHING_OFFSET_M,
          )),
        matrix: partMatrix(0, props.hipHeight + props.torsoHeight / 2, 0),
        bone: BONE.hips, role: "coat",
      });
    }
    if (hatVisible) {
      const hatTopY = headCenterY + props.headRadius + 0.03;
      if (hatKind === "bone") {
        parts.push({
          geometry: sharedGeometry(`cap-${props.headRadius.toFixed(3)}`,
            () => new THREE.SphereGeometry(props.headRadius + 0.025, 12, 7, 0, Math.PI * 2, 0, 1.2)),
          matrix: partMatrix(0, headCenterY + 0.01, 0),
          bone: BONE.neck, role: "top",
        }, {
          geometry: new THREE.BoxGeometry(props.headRadius * 1.6, 0.03, props.headRadius * 0.9),
          matrix: partMatrix(0, hatTopY - 0.06, props.headRadius * 1.05),
          bone: BONE.neck, role: "top",
        });
      } else if (hatKind === "chapeu") {
        parts.push({
          geometry: new THREE.CylinderGeometry(
            props.headRadius * 0.85, props.headRadius * 0.95, props.headRadius * 1.1, 12),
          matrix: partMatrix(0, hatTopY + props.headRadius * 0.4, 0),
          bone: BONE.neck, role: "top",
        }, {
          geometry: new THREE.CylinderGeometry(props.headRadius * 1.7, props.headRadius * 1.7, 0.03, 16),
          matrix: partMatrix(0, hatTopY - 0.01, 0),
          bone: BONE.neck, role: "top",
        });
      } else if (hatKind === "touca") {
        parts.push({
          geometry: sharedGeometry(`touca-${props.headRadius.toFixed(3)}`,
            () => new THREE.SphereGeometry(props.headRadius + 0.03, 12, 7, 0, Math.PI * 2, 0, 1.6)),
          matrix: partMatrix(0, headCenterY + 0.01, 0),
          bone: BONE.neck, role: "top",
        });
      }
    }
    return parts;
  };
  let extras: { mesh: THREE.SkinnedMesh; ranges: ColorRange[] } | undefined;
  const rebuildExtras = () => {
    if (extras) {
      fullGroup.remove(extras.mesh);
      if (!extras.mesh.geometry.userData.sharedTemplate) extras.mesh.geometry.dispose();
      extras = undefined;
    }
    const parts = extrasParts();
    if (parts.length === 0) return;
    extras = skinnedMesh(parts, extrasMaterial,
      `extras|${propsKey}|${stripeWanted ? 1 : 0}|${coatVisible ? 1 : 0}`
      + `|${hatVisible ? hatKind : "-"}|${hex("top")},${hex("coat")}`);
    fullGroup.add(extras.mesh);
  };
  rebuildExtras();

  // --- Silhueta do bairro (Fase K, §6.2): blocos de cor dominantes ---
  const silParts: BodyPart[] = [
    {
      geometry: sharedGeometry(`sil-torso-${props.torsoHalfWidth.toFixed(3)}-${props.torsoHeight.toFixed(3)}`,
        () => new THREE.BoxGeometry(
          props.torsoHalfWidth * 2 + 0.17, props.torsoHeight + 0.06, props.torsoDepth + 0.1)),
      matrix: partMatrix(0, props.hipHeight + props.torsoHeight / 2, 0),
      bone: BONE.hips, role: "silTorso",
    },
    {
      geometry: sharedGeometry(`sil-head-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius * 1.38, 10, 8)),
      matrix: partMatrix(0, props.shoulderHeight + props.headRadius * 0.9, 0),
      bone: BONE.root, role: "skin",
    },
  ];
  if (haircut !== "careca" || hatKind !== "nenhum") {
    silParts.push({
      geometry: sharedGeometry(`sil-hair-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius * 1.46, 10, 7, 0, Math.PI * 2, 0, 1.9)),
      matrix: partMatrix(0, props.shoulderHeight + props.headRadius * 0.95, 0),
      bone: BONE.root, role: hatKind !== "nenhum" ? "top" : "hair",
    });
    if (haircut === "longo" && hatKind === "nenhum") {
      silParts.push({
        geometry: sharedGeometry(`sil-hair-back-${props.headRadius.toFixed(3)}`,
          () => new THREE.CapsuleGeometry(props.headRadius * 0.6, props.headRadius * 1.2, 4, 8)),
        matrix: partMatrix(0, props.shoulderHeight - props.headRadius * 0.2, -props.headRadius * 0.8),
        bone: BONE.root, role: "hair",
      });
    }
  }
  for (const side of [-1, 1] as const) {
    silParts.push(capsulePart(
      props.armRadius + 0.03, armLength * 0.92,
      `sil-arm-${props.armRadius.toFixed(3)}-${armLength.toFixed(3)}`,
      side * (props.torsoHalfWidth + props.armRadius + 0.03), props.shoulderHeight,
      side < 0 ? BONE.shoulderL : BONE.shoulderR, "top"));
    silParts.push(capsulePart(
      props.legRadius + 0.028, legLength * 0.94,
      `sil-leg-${props.legRadius.toFixed(3)}-${legLength.toFixed(3)}`,
      side * hipX, props.hipHeight,
      side < 0 ? BONE.hipL : BONE.hipR, "bottom"));
  }
  const silhouette = skinnedMesh(silParts, silhouetteMaterial,
    `sil|${propsKey}|${haircut}|${hatKind}`
    + `|${hex("skin")},${hex("top")},${hex("bottom")},${hex("hair")},${hex("silTorso")}`);
  silhouetteGroup.add(silhouette.mesh);

  // Recolorir escreve nos vértices de cada papel, nas três malhas.
  const recolor = () => {
    refreshDerivedColors();
    for (const entry of [full, silhouette, ...(extras ? [extras] : [])]) {
      const { ranges } = entry;
      // Copy-on-write: geometria-modelo compartilhada não pode ser
      // recolorida no lugar (mudaria todos os bonecos iguais).
      if (entry.mesh.geometry.userData.sharedTemplate) {
        entry.mesh.geometry = entry.mesh.geometry.clone();
        entry.mesh.geometry.userData.sharedTemplate = false;
      }
      const colorAttr = entry.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      for (const range of ranges) {
        const partColor = colorForRole(range.role, range.fixedColor);
        for (let i = 0; i < range.count; i += 1) {
          colorAttr.setXYZ(range.start + i, partColor.r, partColor.g, partColor.b);
        }
      }
      colorAttr.needsUpdate = true;
    }
  };

  // --- Carga visível nas mãos (Fase K, §6.2), 1 malha por tipo ---
  const carryGroup = new THREE.Group();
  carryGroup.position.set(0, props.hipHeight + props.torsoHeight * 0.42, props.torsoDepth / 2 + 0.24);
  carryGroup.visible = false;
  worker.add(carryGroup);
  // Carga nasce sob demanda: quem nunca carrega não paga a montagem.
  let crateMesh: THREE.Mesh | undefined;
  let woodMesh: THREE.Mesh | undefined;
  let sackMesh: THREE.Mesh | undefined;
  const ensureCarryMeshes = () => {
    if (crateMesh) return;
    crateMesh = buildCarryMesh([
    { geometry: new THREE.BoxGeometry(0.52, 0.4, 0.4), matrix: partMatrix(0, 0, 0), color: 0xa1887f },
    ...[-0.14, 0.14].map((y) => ({
      geometry: new THREE.BoxGeometry(0.54, 0.07, 0.42),
      matrix: partMatrix(0, y, 0), color: 0x6d4c41,
    })),
  ]);
  carryGroup.add(crateMesh);
  woodMesh = buildCarryMesh(
    ([[-0.13, -0.08], [0.13, -0.08], [0, 0.12]] as const).flatMap(([lx, ly]) => [
      {
        geometry: new THREE.CylinderGeometry(0.09, 0.09, 0.72, 8),
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(lx, ly, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
          new THREE.Vector3(1, 1, 1)),
        color: 0x8d6e63,
      },
      {
        geometry: new THREE.CylinderGeometry(0.085, 0.085, 0.02, 8),
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(lx + 0.37, ly, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
          new THREE.Vector3(1, 1, 1)),
        color: 0xd7b98a,
      },
    ]),
  );
  woodMesh.visible = false;
  carryGroup.add(woodMesh);
  sackMesh = buildCarryMesh([
    {
      geometry: new THREE.SphereGeometry(0.27, 10, 8),
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, 0), new THREE.Quaternion(),
        new THREE.Vector3(1, 0.85, 0.8)),
      color: 0xd7c7a5,
    },
    {
      geometry: new THREE.ConeGeometry(0.1, 0.16, 8),
      matrix: partMatrix(0, 0.28, 0), color: 0xb8a888,
    },
  ]);
  sackMesh.visible = false;
  carryGroup.add(sackMesh);
    for (const mesh of [crateMesh, woodMesh, sackMesh]) {
      const entry = {
        material: mesh.material as THREE.Material, opacity: 1, transparent: false,
      };
      fadeMaterials.push(entry);
      if (fadeOpacity < 1) {
        entry.material.transparent = true;
        entry.material.opacity = fadeOpacity;
      }
    }
  };

  let nameLabel: THREE.Sprite | undefined;
  if (name) {
    nameLabel = createLabel(name, 0.48, "pessoa");
    nameLabel.position.y = props.height + 0.32;
    worker.add(nameLabel);
  }

  const barBackground = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x263238, transparent: true, opacity: 0.82, depthTest: false }),
  );
  barBackground.position.y = props.height + 0.02;
  barBackground.rotation.y = Math.PI / 4;
  barBackground.visible = false;
  worker.add(barBackground);

  const happinessBar = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.07),
    new THREE.MeshBasicMaterial({ color: 0x69f0ae, depthTest: false }),
  );
  happinessBar.position.set(0, props.height + 0.02, 0.01);
  happinessBar.rotation.y = Math.PI / 4;
  happinessBar.visible = false;
  worker.add(happinessBar);

  let phase = Math.random() * Math.PI * 2;
  let swing = 0;
  let mode: AnimationMode = "parado";
  let tired = false;
  let currentProfession: ProfessionId = profession;
  let currentGesture: WorkGesture | undefined;
  let carryingItem: string | undefined;
  let lod: LodLevel = "full";
  let fadeOpacity = 1;
  // Guardas de mudança: o cliente chama setSenior/setOutfit/
  // setOutfitFull a cada sincronização (4 Hz) — recolorir vértices e
  // reenviar buffer para a GPU sem mudança seria o novo gargalo.
  let lastSenior: boolean | undefined;
  let lastOutfitKey = "";
  let lastOutfitFullKey = "";

  return {
    group: worker,
    happinessBar,
    setSenior(senior: boolean) {
      if (senior === lastSenior) return;
      lastSenior = senior;
      roleColors.hair.set(senior ? GRAY_HAIR : baseHairColor);
      recolor();
    },
    setOutfit(top: number, bottom: number, shoes: number) {
      const key = `${top},${bottom},${shoes}`;
      if (key === lastOutfitKey) return;
      lastOutfitKey = key;
      roleColors.top.set(TOP_COLORS[top % TOP_COLORS.length]);
      roleColors.bottom.set(BOTTOM_COLORS[bottom % BOTTOM_COLORS.length]);
      roleColors.shoes.set(SHOE_COLORS[shoes % SHOE_COLORS.length]);
      recolor();
    },
    setOutfitFull(outfitFull: Outfit) {
      const fullKey = [
        outfitFull.top, outfitFull.bottom, outfitFull.shoes,
        outfitFull.coat, outfitFull.pattern, outfitFull.hat,
      ].join(",");
      if (fullKey === lastOutfitFullKey) return;
      lastOutfitFullKey = fullKey;
      const nextCoat = outfitFull.coat !== "nenhum";
      const nextStripe = outfitFull.pattern !== "liso";
      const nextHat = outfitFull.hat !== "nenhum";
      roleColors.coat.setHex(
        outfitFull.coat === "jaqueta" ? 0x5d4037
          : outfitFull.coat === "casaco" ? 0x37474f : 0x6d4c41);
      const extrasChanged = nextCoat !== coatVisible
        || nextStripe !== stripeWanted || nextHat !== hatVisible;
      coatVisible = nextCoat;
      stripeWanted = nextStripe;
      hatVisible = nextHat;
      this.setOutfit(outfitFull.top, outfitFull.bottom, outfitFull.shoes);
      if (extrasChanged) rebuildExtras();
      // Chapéu do kit: o tipo é fixo por pessoa (determinístico), como
      // antes — só a visibilidade muda quando o conjunto muda de geração.
    },
    setAnimationState(nextMode: AnimationMode, opts?: {
      tired?: boolean; profession?: ProfessionId; gesture?: WorkGesture;
    }) {
      mode = nextMode;
      tired = opts?.tired ?? false;
      if (opts?.profession) currentProfession = opts.profession;
      currentGesture = opts?.gesture;
    },
    setCarrying(item?: string) {
      if (item === carryingItem) return;
      carryingItem = item;
      carryGroup.visible = item !== undefined;
      if (!carryGroup.visible) return;
      ensureCarryMeshes();
      woodMesh!.visible = item === "madeira" || item === "wood";
      sackMesh!.visible = item === "comida" || item === "pao" || item === "food" || item === "bread";
      crateMesh!.visible = !woodMesh!.visible && !sackMesh!.visible;
    },
    setFade(opacity: number) {
      const clamped = Math.max(0, Math.min(1, opacity));
      if (Math.abs(clamped - fadeOpacity) < 0.01 && (clamped === 1) === (fadeOpacity === 1)) return;
      fadeOpacity = clamped;
      for (const entry of fadeMaterials) {
        if (clamped >= 1) {
          entry.material.opacity = entry.opacity;
          if (entry.material.transparent !== entry.transparent) {
            entry.material.transparent = entry.transparent;
            entry.material.needsUpdate = true;
          }
        } else {
          if (!entry.material.transparent) {
            entry.material.transparent = true;
            entry.material.needsUpdate = true;
          }
          entry.material.opacity = entry.opacity * clamped;
        }
      }
    },
    setNameVisible(visible: boolean) {
      // Orçamento de rótulos da Fase K: habilita no registro; quem
      // decide a visibilidade final é updateLabels (main.ts).
      if (nameLabel) setLabelEnabled(nameLabel, visible);
      barBackground.visible = visible && lod === "full";
      happinessBar.visible = visible && lod === "full";
    },
    setLod(nextLod: LodLevel) {
      lod = nextLod;
      // Fase K: bairro = silhueta de cores dominantes; rua/pessoa =
      // corpo completo; longe = ponto agregado do cliente (Points).
      fullGroup.visible = lod === "full";
      silhouetteGroup.visible = lod === "silhouette";
      if (lod !== "full") {
        barBackground.visible = false;
        happinessBar.visible = false;
      }
      worker.visible = lod !== "point";
    },
    setHappiness(value: number) {
      const ratio = Math.max(0, Math.min(1, value / 100));
      happinessBar.scale.x = Math.max(0.01, ratio);
      happinessBar.position.x = -(1 - ratio) * 0.38;
      (happinessBar.material as THREE.MeshBasicMaterial).color.set(
        ratio > 0.62 ? 0x69f0ae : ratio > 0.38 ? 0xffd54f : 0xff5252,
      );
    },
    animate(time: number, moving: boolean, dtSeconds = 1 / 60, speedMps = 0) {
      const effectiveMode: AnimationMode = mode === "parado" && moving ? "andar" : mode;
      const profile = animationProfileFor(ageYears, effectiveMode, tired ? 20 : 80, currentProfession);
      const dt = Math.max(0, Math.min(0.1, dtSeconds));
      // Velocidade visual manda no passo (Fase K): balanço e cadência
      // proporcionais a m/s na tela; criança rápida corre (tronco
      // inclinado, braços dobrados, salto maior). Sem velocidade medida
      // (interior), cai no perfil por idade.
      const speedFactor = speedMps > 0.05
        ? Math.max(0.35, Math.min(2.4, speedMps / 14))
        : 1;
      const running = ageYears < 13 && moving && speedFactor > 1.25;
      const working = effectiveMode === "trabalhar";
      swing += ((moving || working ? 1 : 0) - swing) * Math.min(1, dt * 7 + 0.04);
      if (moving) {
        phase += dt * Math.PI * profile.stepFrequency * speedFactor * (running ? 1.35 : 1);
      } else if (working) {
        phase += dt * 5.2;
      } else {
        phase += dt * 0.9;
      }
      const amplitude = profile.swing * swing * (0.55 + 0.45 * Math.min(1.6, speedFactor));
      const amount = Math.sin(phase) * amplitude;
      const walkAmount = effectiveMode === "andar" || effectiveMode === "carregar" || moving ? amount : 0;
      // Andar: braços e pernas em oposição, com balanço vertical do quadril.
      // Os ossos são os pivôs antigos; a silhueta usa os mesmos ossos de
      // ombro/quadril (membro único), então acompanha o mesmo passo.
      shoulderLBone.rotation.x = walkAmount - profile.armForward * swing;
      shoulderRBone.rotation.x = -walkAmount - profile.armForward * swing;
      hipLBone.rotation.x = -walkAmount * (running ? 1.25 : 1);
      hipRBone.rotation.x = walkAmount * (running ? 1.25 : 1);
      kneeLBone.rotation.x = Math.max(0, Math.sin(phase + Math.PI / 2)) * (running ? 1.15 : 0.7) * swing;
      kneeRBone.rotation.x = Math.max(0, Math.sin(phase - Math.PI / 2)) * (running ? 1.15 : 0.7) * swing;
      if (effectiveMode === "carregar" || carryingItem !== undefined) {
        // Braços à frente segurando a carga visível; passo mais curto.
        shoulderLBone.rotation.x = -0.68 + walkAmount * 0.18;
        shoulderRBone.rotation.x = -0.68 - walkAmount * 0.18;
        elbowLBone.rotation.x = -0.95;
        elbowRBone.rotation.x = -0.95;
        carryGroup.position.y = props.hipHeight + props.torsoHeight * 0.42
          + Math.abs(Math.sin(phase)) * 0.03 * swing;
        carryGroup.rotation.x = Math.sin(phase) * 0.05 * swing;
      } else if (working) {
        // Gesto do ofício (Fase K): o local de trabalho manda quando
        // informado (assar, vender, ensinar, cuidar, colher), senão a
        // profissão (martelar, operar).
        const gesture = currentGesture ?? profile.gesture;
        const beat = Math.sin(phase * 1.6);
        const beat2 = Math.sin(phase * 1.6 + Math.PI);
        if (gesture === "martelar") {
          shoulderRBone.rotation.x = -0.95 + beat * 0.55;
          elbowRBone.rotation.x = -0.55 - beat * 0.45;
          shoulderLBone.rotation.x = -0.35 + beat2 * 0.08;
          elbowLBone.rotation.x = -0.4;
        } else if (gesture === "assar") {
          shoulderLBone.rotation.x = -0.75 + beat * 0.28;
          shoulderRBone.rotation.x = -0.75 + beat * 0.28;
          elbowLBone.rotation.x = -0.35 - beat * 0.2;
          elbowRBone.rotation.x = -0.35 - beat * 0.2;
        } else if (gesture === "ensinar") {
          shoulderRBone.rotation.x = -1.25 + beat * 0.16;
          elbowRBone.rotation.x = -0.12;
          shoulderLBone.rotation.x = 0.15 + beat2 * 0.06;
          elbowLBone.rotation.x = -0.5;
        } else if (gesture === "cuidar") {
          shoulderLBone.rotation.x = -0.55 + beat * 0.14;
          shoulderRBone.rotation.x = -0.55 + beat2 * 0.14;
          elbowLBone.rotation.x = -0.75;
          elbowRBone.rotation.x = -0.75;
        } else if (gesture === "vender") {
          shoulderRBone.rotation.x = -0.85 + beat * 0.3;
          elbowRBone.rotation.x = -0.45 - beat * 0.25;
          shoulderLBone.rotation.x = -0.3;
          elbowLBone.rotation.x = -0.65;
        } else if (gesture === "colher") {
          shoulderLBone.rotation.x = -0.95 + beat * 0.4;
          shoulderRBone.rotation.x = -0.95 + beat2 * 0.4;
          elbowLBone.rotation.x = -0.25;
          elbowRBone.rotation.x = -0.25;
        } else if (gesture === "operar") {
          shoulderLBone.rotation.x = -0.72 + beat * 0.1;
          shoulderRBone.rotation.x = -0.72 + beat2 * 0.1;
          elbowLBone.rotation.x = -0.7;
          elbowRBone.rotation.x = -0.7;
        } else {
          shoulderLBone.rotation.x = -0.5 + beat * 0.22;
          shoulderRBone.rotation.x = -0.5 + beat2 * 0.22;
          elbowLBone.rotation.x = -0.55;
          elbowRBone.rotation.x = -0.55;
        }
      } else if (running) {
        elbowLBone.rotation.x = -1.05;
        elbowRBone.rotation.x = -1.05;
      } else {
        elbowLBone.rotation.x = -0.15 * swing - (tired ? 0.04 : 0);
        elbowRBone.rotation.x = -0.15 * swing - (tired ? 0.04 : 0);
      }
      // Postura: cansado = ombros caídos e cabeça baixa; correndo =
      // tronco inclinado; trabalhando = leve inclinação para a tarefa;
      // parado = respiração e olhar em volta de vez em quando.
      const lean = profile.droop * 0.55
        + (running ? 0.22 : 0)
        + (working ? 0.1 + Math.sin(phase * 1.6) * 0.03 : 0);
      hipsBone.rotation.x = lean;
      neckBone.rotation.x = profile.droop * 0.75 - (running ? 0.1 : 0);
      neckBone.rotation.y = !moving && !working
        ? Math.sin(time * 0.00035 + phase) * 0.32
        : 0;
      const breathe = moving ? 0 : Math.sin(time * 0.0012) * 0.008;
      const bounce = Math.abs(Math.sin(phase)) * (running ? 0.085 : 0.045) * swing;
      hipsBone.position.y = props.hipHeight + bounce + breathe;
      neckBone.position.y = props.shoulderHeight + bounce * 0.8;
      worker.rotation.z = Math.sin(phase) * 0.035 * swing;
    },
  };
}

// Reexportações úteis ao cliente (LOD e orçamento, Fase E §8.4).
export { lodForDistance, trianglesForLod } from "./parts";
export type { LodLevel };
export { appearanceForId };
