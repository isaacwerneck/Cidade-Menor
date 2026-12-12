import * as THREE from "three";
import { createLabel } from "../ui/label";
import {
  animationProfileFor, appearanceForId, proportionsForAge,
  type AnimationMode, type HaircutId, type Outfit, type ProfessionId,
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
  /** Modo de animação (andar, carregar, trabalhar, cansado). */
  setAnimationState: (mode: AnimationMode, options?: { tired?: boolean; profession?: ProfessionId }) => void;
  /** Nível de detalhe por distância (Fase E, §8.4). */
  setLod: (lod: LodLevel) => void;
  animate: (time: number, moving: boolean) => void;
}

/** Índices de paleta do conjunto de roupas (v0.12.0), como em shared/life.ts. */
export interface WorkerOutfit {
  top: number;
  bottom: number;
  shoes: number;
}

const TOP_COLORS = [0xef5350, 0x42a5f5, 0x66bb6a, 0xffca28, 0xab47bc, 0xff7043, 0x26a69a, 0xec407a];
const BOTTOM_COLORS = [0x37474f, 0x5d4037, 0x283593, 0x6d4c41, 0x455a64, 0x880e4f, 0x33691e, 0xbf360c];
const SHOE_COLORS = [0x212121, 0xffffff, 0x8d6e63, 0xc62828, 0x1565c0, 0xef6c00];

/** Aparência opcional (v0.8.0): derivada de `appearanceForId` em shared/life.ts. */
export interface WorkerAppearance {
  skinTone: number;
  hairColor: number;
  accessory: number;
  heightScale: number;
  haircut: HaircutId;
  build: "magro" | "medio" | "forte";
}

const SKIN_TONES = [0xffd7b3, 0xf1c27d, 0xe0ac69, 0x8d5524, 0x5c3836];
const HAIR_COLORS = [0x2b2b2b, 0x6b4423, 0xb5522d, 0xd9b380, 0x8a8d93, 0x37474f];
const GRAY_HAIR = 0xbdbdbd;

export interface WorkerOptions {
  ageYears?: number;
  profession?: ProfessionId;
}

/** Segmento articulado: pivô no topo, malha pendurada para baixo. */
function segment(
  radius: number,
  length: number,
  material: THREE.Material,
  geometryKey: string,
): THREE.Group {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(
    sharedGeometry(geometryKey, () => new THREE.CapsuleGeometry(radius, length, 4, 8)),
    material,
  );
  mesh.position.y = -(length / 2 + radius);
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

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
  const detailGroup = new THREE.Group();
  worker.add(detailGroup);

  const skinColor = appearance ? SKIN_TONES[appearance.skinTone % SKIN_TONES.length] : 0xffd7b3;
  const skinMaterial = new THREE.MeshStandardMaterial({ color: skinColor });
  const topMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? TOP_COLORS[outfit.top % TOP_COLORS.length] : color,
  });
  const bottomMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? BOTTOM_COLORS[outfit.bottom % BOTTOM_COLORS.length] : 0x37474f,
  });
  const shoeMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? SHOE_COLORS[outfit.shoes % SHOE_COLORS.length] : 0x212121,
  });
  const coatMaterial = new THREE.MeshStandardMaterial({ color: 0x5d4037 });

  // --- Tronco (corpo) + camisa (roupa, 1,5 cm para fora) ---
  // A camisa é uma malha própria, maior que o tronco em cada lado; a
  // costura (faixa fina) e a bainha (faixa na base) são da camisa, não do corpo.
  const hips = new THREE.Group();
  hips.position.y = props.hipHeight;
  worker.add(hips);
  const torsoMesh = new THREE.Mesh(
    sharedGeometry(`torso-${props.torsoHalfWidth.toFixed(3)}-${props.torsoHeight.toFixed(3)}`,
      () => new THREE.BoxGeometry(props.torsoHalfWidth * 2, props.torsoHeight, props.torsoDepth)),
    skinMaterial,
  );
  torsoMesh.position.y = props.torsoHeight / 2;
  torsoMesh.castShadow = true;
  hips.add(torsoMesh);

  const shirtHeight = fullOutfit?.topKind === "vestido"
    ? props.torsoHeight + props.legLength * 0.45
    : props.torsoHeight;
  const shirt = new THREE.Mesh(
    sharedGeometry(`shirt-${props.torsoHalfWidth.toFixed(3)}-${shirtHeight.toFixed(3)}`,
      () => new THREE.BoxGeometry(
        props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M,
        shirtHeight + CLOTHING_OFFSET_M,
        props.torsoDepth + 2 * CLOTHING_OFFSET_M,
      )),
    topMaterial,
  );
  shirt.position.y = shirtHeight / 2 + CLOTHING_OFFSET_M / 2;
  shirt.castShadow = true;
  hips.add(shirt);
  // Costura e bainha da camisa (detalhe da peça, não do corpo).
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.004, 0.02, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }),
  );
  seam.position.set(0, 0.03, (props.torsoDepth + 2 * CLOTHING_OFFSET_M) / 2 + 0.002);
  hips.add(seam);
  const hem = new THREE.Mesh(
    new THREE.BoxGeometry(props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.004, 0.025, props.torsoDepth + 2 * CLOTHING_OFFSET_M + 0.004),
    new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.12 }),
  );
  hem.position.y = 0.012;
  hips.add(hem);
  // Estampa: faixa(s) da peça, visível só quando o conjunto tem estampa.
  const stripeGroup = new THREE.Group();
  for (const stripeY of [0.2, 0.32]) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(props.torsoHalfWidth * 2 + 2 * CLOTHING_OFFSET_M + 0.006, 0.03, 0.012),
      new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }),
    );
    stripe.position.set(0, props.torsoHeight * 0.55 + stripeY * 0.3, (props.torsoDepth + 2 * CLOTHING_OFFSET_M) / 2 + 0.003);
    stripeGroup.add(stripe);
  }
  stripeGroup.visible = fullOutfit?.pattern !== undefined && fullOutfit.pattern !== "liso";
  hips.add(stripeGroup);

  // Casaco: camada extra, maior que a camisa (offset dobrado).
  const coatGroup = new THREE.Group();
  const coat = new THREE.Mesh(
    sharedGeometry(`coat-${props.torsoHalfWidth.toFixed(3)}-${props.torsoHeight.toFixed(3)}`,
      () => new THREE.BoxGeometry(
        props.torsoHalfWidth * 2 + 4 * CLOTHING_OFFSET_M,
        props.torsoHeight + 2 * CLOTHING_OFFSET_M,
        props.torsoDepth + 4 * CLOTHING_OFFSET_M,
      )),
    coatMaterial,
  );
  coat.position.y = props.torsoHeight / 2;
  coat.castShadow = true;
  coatGroup.add(coat);
  coatGroup.visible = fullOutfit !== undefined && fullOutfit.coat !== "nenhum";
  hips.add(coatGroup);

  // --- Cabeça + cabelo-capacete + chapéu ---
  const neck = new THREE.Group();
  neck.position.y = props.shoulderHeight;
  worker.add(neck);
  const head = new THREE.Mesh(
    sharedGeometry(`head-${props.headRadius.toFixed(3)}`, () => new THREE.SphereGeometry(props.headRadius, 16, 12)),
    skinMaterial,
  );
  head.position.y = props.headRadius * 0.9;
  head.castShadow = true;
  neck.add(head);
  const headCenterY = props.headRadius * 0.9;

  const hairMaterial = new THREE.MeshStandardMaterial({
    color: appearance ? HAIR_COLORS[appearance.hairColor % HAIR_COLORS.length] : HAIR_COLORS[0],
  });
  const baseHairColor = hairMaterial.color.getHex();
  const hairGroup = new THREE.Group();
  neck.add(hairGroup);
  if (haircut !== "careca") {
    // Capacete: meia-esfera que veste o crânio por fora (raio +2 cm, centro
    // 5 mm acima do centro da cabeça) — a superfície nunca encosta na pele.
    const helmet = new THREE.Mesh(
      sharedGeometry(`hair-${haircut}-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius + 0.02, 16, 12, 0, Math.PI * 2, 0, 1.95)),
      hairMaterial,
    );
    helmet.position.y = headCenterY + 0.005;
    helmet.castShadow = true;
    hairGroup.add(helmet);
    if (haircut === "longo") {
      const back = new THREE.Mesh(
        sharedGeometry(`hair-back-${props.headRadius.toFixed(3)}`,
          () => new THREE.CapsuleGeometry(props.headRadius * 0.55, props.headRadius * 1.1, 4, 8)),
        hairMaterial,
      );
      back.position.set(0, headCenterY - props.headRadius * 0.9, -props.headRadius * 0.75);
      back.castShadow = true;
      hairGroup.add(back);
    } else if (haircut === "coque") {
      const bun = new THREE.Mesh(
        sharedGeometry(`hair-bun-${props.headRadius.toFixed(3)}`, () => new THREE.SphereGeometry(props.headRadius * 0.55, 10, 8)),
        hairMaterial,
      );
      bun.position.set(0, headCenterY + props.headRadius * 1.15, -props.headRadius * 0.55);
      bun.castShadow = true;
      hairGroup.add(bun);
    }
  }
  // Chapéu/boné/touca do kit: encaixe medido sobre o cabelo, nunca no
  // mesmo centro da cabeça.
  const hatGroup = new THREE.Group();
  neck.add(hatGroup);
  const hatKind = fullOutfit?.hat ?? "nenhum";
  const hatTopY = headCenterY + props.headRadius + 0.03;
  if (hatKind === "bone") {
    const dome = new THREE.Mesh(
      sharedGeometry(`cap-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius + 0.025, 16, 8, 0, Math.PI * 2, 0, 1.2)),
      topMaterial,
    );
    dome.position.y = headCenterY + 0.01;
    hatGroup.add(dome);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(props.headRadius * 1.6, 0.03, props.headRadius * 0.9), topMaterial);
    brim.position.set(0, hatTopY - 0.06, props.headRadius * 1.05);
    hatGroup.add(brim);
  } else if (hatKind === "chapeu") {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(props.headRadius * 0.85, props.headRadius * 0.95, props.headRadius * 1.1, 12), topMaterial);
    crown.position.y = hatTopY + props.headRadius * 0.4;
    crown.castShadow = true;
    hatGroup.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(props.headRadius * 1.7, props.headRadius * 1.7, 0.03, 16), topMaterial);
    brim.position.y = hatTopY - 0.01;
    hatGroup.add(brim);
  } else if (hatKind === "touca") {
    const cap = new THREE.Mesh(
      sharedGeometry(`touca-${props.headRadius.toFixed(3)}`,
        () => new THREE.SphereGeometry(props.headRadius + 0.03, 16, 8, 0, Math.PI * 2, 0, 1.6)),
      topMaterial,
    );
    cap.position.y = headCenterY + 0.01;
    hatGroup.add(cap);
  }
  hatGroup.visible = hatKind !== "nenhum";
  if (appearance?.accessory === 3) {
    // Óculos: armação fina na frente do rosto, fora da pele.
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(props.headRadius * 1.5, 0.05, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x263238 }),
    );
    glasses.position.set(0, headCenterY + 0.01, props.headRadius * 0.92);
    detailGroup.add(glasses);
  }

  // --- Braços articulados: ombro → cotovelo → pulso ---
  // O braço nasce FORA do tronco (ombro = meia-largura + raio + 5 mm), não
  // dentro dele; a manga cobre só o braço superior, com o mesmo offset.
  const armLength = props.armLength;
  const upperLen = armLength * 0.55;
  const foreLen = armLength * 0.45;
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (props.torsoHalfWidth + props.armRadius + 0.005), props.shoulderHeight, 0);
    worker.add(shoulder);
    const upper = segment(props.armRadius, upperLen, skinMaterial, `arm-${props.armRadius.toFixed(3)}-${upperLen.toFixed(3)}`);
    shoulder.add(upper);
    const sleeve = segment(
      props.armRadius + CLOTHING_OFFSET_M, upperLen + 0.02, topMaterial,
      `sleeve-${props.armRadius.toFixed(3)}-${upperLen.toFixed(3)}`,
    );
    sleeve.position.y = 0.005;
    shoulder.add(sleeve);
    const elbow = new THREE.Group();
    elbow.position.y = -(upperLen + props.armRadius);
    shoulder.add(elbow);
    const forearm = segment(props.armRadius * 0.92, foreLen, skinMaterial, `forearm-${props.armRadius.toFixed(3)}-${foreLen.toFixed(3)}`);
    elbow.add(forearm);
    const hand = new THREE.Mesh(
      sharedGeometry(`hand-${props.armRadius.toFixed(3)}`, () => new THREE.SphereGeometry(props.armRadius * 1.05, 8, 6)),
      skinMaterial,
    );
    hand.position.y = -(foreLen + props.armRadius);
    elbow.add(hand);
    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // --- Pernas articuladas: quadril → joelho → tornozelo + sapato ---
  // A calça é uma cápsula própria por segmento, 1,5 cm maior que a perna;
  // o sapato é um volume no pé, com o topo 5 mm abaixo do tornozelo.
  const legLength = props.legLength;
  const thighLen = legLength * 0.52;
  const shinLen = legLength * 0.48;
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * props.torsoHalfWidth * 0.55, props.hipHeight, 0);
    worker.add(hip);
    const thigh = segment(props.legRadius, thighLen, skinMaterial, `thigh-${props.legRadius.toFixed(3)}-${thighLen.toFixed(3)}`);
    hip.add(thigh);
    const thighPants = segment(
      props.legRadius + CLOTHING_OFFSET_M, thighLen + 0.02, bottomMaterial,
      `pants-thigh-${props.legRadius.toFixed(3)}-${thighLen.toFixed(3)}`,
    );
    thighPants.position.y = 0.005;
    hip.add(thighPants);
    const knee = new THREE.Group();
    knee.position.y = -(thighLen + props.legRadius);
    hip.add(knee);
    const shin = segment(props.legRadius * 0.92, shinLen, skinMaterial, `shin-${props.legRadius.toFixed(3)}-${shinLen.toFixed(3)}`);
    knee.add(shin);
    const shinPants = segment(
      props.legRadius + CLOTHING_OFFSET_M, shinLen + 0.02, bottomMaterial,
      `pants-shin-${props.legRadius.toFixed(3)}-${shinLen.toFixed(3)}`,
    );
    shinPants.position.y = 0.005;
    knee.add(shinPants);
    const shoe = new THREE.Mesh(
      sharedGeometry(`shoe-${props.legRadius.toFixed(3)}`,
        () => new THREE.BoxGeometry(props.legRadius * 2 + 0.04, 0.09, props.legRadius * 2 + 0.16)),
      shoeMaterial,
    );
    shoe.position.set(0, -(shinLen + props.legRadius) - 0.04, 0.04);
    shoe.castShadow = true;
    knee.add(shoe);
    return { hip, knee };
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  if (name) {
    const label = createLabel(name, 0.48);
    label.position.y = props.height + 0.32;
    worker.add(label);
  }

  const barBackground = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x263238, transparent: true, opacity: 0.82, depthTest: false }),
  );
  barBackground.position.y = props.height + 0.02;
  barBackground.rotation.y = Math.PI / 4;
  worker.add(barBackground);

  const happinessBar = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.07),
    new THREE.MeshBasicMaterial({ color: 0x69f0ae, depthTest: false }),
  );
  happinessBar.position.set(0, props.height + 0.02, 0.01);
  happinessBar.rotation.y = Math.PI / 4;
  worker.add(happinessBar);

  let phase = Math.random() * Math.PI * 2;
  let swing = 0;
  let mode: AnimationMode = "parado";
  let tired = false;
  let currentProfession: ProfessionId = profession;
  let lod: LodLevel = "full";

  return {
    group: worker,
    happinessBar,
    setSenior(senior: boolean) {
      hairMaterial.color.set(senior ? GRAY_HAIR : baseHairColor);
    },
    setOutfit(top: number, bottom: number, shoes: number) {
      topMaterial.color.set(TOP_COLORS[top % TOP_COLORS.length]);
      bottomMaterial.color.set(BOTTOM_COLORS[bottom % BOTTOM_COLORS.length]);
      shoeMaterial.color.set(SHOE_COLORS[shoes % SHOE_COLORS.length]);
    },
    setOutfitFull(outfitFull: Outfit) {
      this.setOutfit(outfitFull.top, outfitFull.bottom, outfitFull.shoes);
      coatGroup.visible = outfitFull.coat !== "nenhum";
      coatMaterial.color.setHex(outfitFull.coat === "jaqueta" ? 0x5d4037 : outfitFull.coat === "casaco" ? 0x37474f : 0x6d4c41);
      stripeGroup.visible = outfitFull.pattern !== "liso";
      // Chapéu do kit: o grupo já existe; a troca de tipo exige reconstruir
      // o chapéu — nesta fase o tipo é fixo por pessoa (determinístico),
      // então só a visibilidade muda quando o conjunto muda de geração.
      hatGroup.visible = outfitFull.hat !== "nenhum";
    },
    setAnimationState(nextMode: AnimationMode, opts?: { tired?: boolean; profession?: ProfessionId }) {
      mode = nextMode;
      tired = opts?.tired ?? false;
      if (opts?.profession) currentProfession = opts.profession;
    },
    setLod(nextLod: LodLevel) {
      lod = nextLod;
      // Silhueta: some o detalhe (óculos, estampa, costura) e o casaco vira
      // parte da silhueta; o ponto agregado é feito pelo cliente (Points).
      detailGroup.visible = lod === "full";
      stripeGroup.visible = lod === "full" && stripeGroup.visible;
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
    animate(time: number, moving: boolean) {
      const effectiveMode: AnimationMode = mode === "parado" && moving ? "andar" : mode;
      const profile = animationProfileFor(ageYears, effectiveMode, tired ? 20 : 80, currentProfession);
      swing += ((moving || effectiveMode === "trabalhar" ? 1 : 0) - swing) * 0.12;
      phase += moving ? 0.16 * (profile.stepFrequency / 1.9) : 0.015;
      const amount = Math.sin(phase) * profile.swing * swing;
      const walkAmount = effectiveMode === "andar" || moving ? amount : 0;
      // Andar: braços e pernas em oposição, com balanço vertical do quadril.
      leftArm.shoulder.rotation.x = walkAmount - profile.armForward * swing;
      rightArm.shoulder.rotation.x = -walkAmount - profile.armForward * swing;
      leftLeg.hip.rotation.x = -walkAmount;
      rightLeg.hip.rotation.x = walkAmount;
      leftLeg.knee.rotation.x = Math.max(0, Math.sin(phase + Math.PI / 2)) * 0.7 * swing;
      rightLeg.knee.rotation.x = Math.max(0, Math.sin(phase - Math.PI / 2)) * 0.7 * swing;
      if (effectiveMode === "carregar") {
        // Braços à frente, segurando a carga; passo mais curto e lento.
        leftArm.shoulder.rotation.x = -profile.armForward;
        rightArm.shoulder.rotation.x = -profile.armForward;
        leftArm.elbow.rotation.x = -0.5;
        rightArm.elbow.rotation.x = -0.5;
      } else if (effectiveMode === "trabalhar") {
        // Gesto por profissão: martelar (braço direito sobe e desce),
        // ensinar (braço direito aponta), operar (os dois à frente).
        const gesture = Math.sin(phase * 2.2) * 0.5;
        if (profile.gesture === "martelar") {
          rightArm.shoulder.rotation.x = -0.9 + gesture;
          rightArm.elbow.rotation.x = -0.6 - gesture * 0.5;
          leftArm.shoulder.rotation.x = -0.3;
        } else if (profile.gesture === "ensinar") {
          rightArm.shoulder.rotation.x = -1.2;
          rightArm.elbow.rotation.x = -0.1;
          leftArm.shoulder.rotation.x = 0.2;
        } else {
          leftArm.shoulder.rotation.x = -0.7;
          rightArm.shoulder.rotation.x = -0.7;
          leftArm.elbow.rotation.x = -0.7;
          rightArm.elbow.rotation.x = -0.7;
        }
      } else {
        leftArm.elbow.rotation.x = -0.15 * swing;
        rightArm.elbow.rotation.x = -0.15 * swing;
      }
      // Cansado: ombros caídos (tronco inclina para a frente) e respiração lenta.
      hips.rotation.x = profile.droop * 0.5;
      neck.rotation.x = profile.droop * 0.6;
      // Respiração quando parado: o tronco sobe e desce de leve.
      const breathe = moving ? 0 : Math.sin(time * 0.0012) * 0.008;
      hips.position.y = props.hipHeight + Math.abs(Math.sin(phase)) * 0.045 * swing + breathe;
      head.position.y = headCenterY + Math.abs(Math.sin(phase)) * 0.035 * swing;
      worker.rotation.z = Math.sin(phase) * 0.035 * swing;
    },
  };
}

// Reexportações úteis ao cliente (LOD e orçamento, Fase E §8.4).
export { lodForDistance, trianglesForLod } from "./parts";
export type { LodLevel };
export { appearanceForId };
