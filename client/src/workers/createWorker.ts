import * as THREE from "three";
import { createLabel } from "../ui/label";

export interface WorkerVisual {
  group: THREE.Group;
  happinessBar: THREE.Mesh;
  setHappiness: (value: number) => void;
  /** Grisalho aos 60+ (v0.8.0): recolore o cabelo sem recriar o visual. */
  setSenior: (senior: boolean) => void;
  /** Roupa atual (v0.12.0): recolore cima/baixo/sapato sem recriar o visual. */
  setOutfit: (top: number, bottom: number, shoes: number) => void;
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
}

const SKIN_TONES = [0xffd7b3, 0xf1c27d, 0xe0ac69, 0x8d5524, 0x5c3836];
const HAIR_COLORS = [0x2b2b2b, 0x6b4423, 0xb5522d, 0xd9b380, 0x8a8d93, 0x37474f];
const GRAY_HAIR = 0xbdbdbd;

function limb(material: THREE.MeshStandardMaterial, radius: number, length: number) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, length, 4, 8),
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
): WorkerVisual {
  const worker = new THREE.Group();
  // Materiais do conjunto (v0.12.0): cima/baixo/sapato recolocáveis via setOutfit.
  const topMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? TOP_COLORS[outfit.top % TOP_COLORS.length] : color,
  });
  const bottomMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? BOTTOM_COLORS[outfit.bottom % BOTTOM_COLORS.length] : 0x37474f,
  });
  const shoeMaterial = new THREE.MeshStandardMaterial({
    color: outfit ? SHOE_COLORS[outfit.shoes % SHOE_COLORS.length] : 0x212121,
  });
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.5, 4, 10),
    topMaterial,
  );
  body.position.y = 0.72;
  body.castShadow = true;
  worker.add(body);

  const skinColor = appearance ? SKIN_TONES[appearance.skinTone % SKIN_TONES.length] : 0xffd7b3;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 12),
    new THREE.MeshStandardMaterial({ color: skinColor }),
  );
  head.position.y = 1.34;
  head.castShadow = true;
  worker.add(head);

  // Cabelo/acessório determinísticos (v0.8.0): mesma pessoa, mesma aparência.
  const hairMaterial = new THREE.MeshStandardMaterial({
    color: appearance ? HAIR_COLORS[appearance.hairColor % HAIR_COLORS.length] : HAIR_COLORS[0],
  });
  const baseHairColor = hairMaterial.color.getHex();
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.265, 16, 12), hairMaterial);
  hair.scale.set(1, 0.62, 1);
  hair.position.y = 1.44;
  hair.castShadow = true;
  worker.add(hair);
  if (appearance?.accessory === 1) {
    // Boné: cúpula achatada na cor do cabelo + aba frontal.
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 8), hairMaterial);
    cap.scale.set(1, 0.45, 1);
    cap.position.y = 1.5;
    worker.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.22), hairMaterial);
    brim.position.set(0, 1.47, 0.3);
    worker.add(brim);
  } else if (appearance?.accessory === 2) {
    // Chapéu: copa cilíndrica com aba.
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.22, 12), hairMaterial);
    crown.position.y = 1.62;
    crown.castShadow = true;
    worker.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.035, 16), hairMaterial);
    brim.position.y = 1.52;
    worker.add(brim);
  } else if (appearance?.accessory === 3) {
    // Óculos: faixa escura fina na frente do rosto.
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.07, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x263238 }),
    );
    glasses.position.set(0, 1.36, 0.24);
    worker.add(glasses);
  }
  if (appearance) worker.scale.y = appearance.heightScale;

  const leftArm = limb(topMaterial, .075, .34);
  leftArm.position.set(-.31, .98, 0);
  worker.add(leftArm);
  const rightArm = limb(topMaterial, .075, .34);
  rightArm.position.set(.31, .98, 0);
  worker.add(rightArm);

  const leftLeg = limb(bottomMaterial, .09, .34);
  leftLeg.position.set(-.13, .48, 0);
  worker.add(leftLeg);
  const rightLeg = limb(bottomMaterial, .09, .34);
  rightLeg.position.set(.13, .48, 0);
  worker.add(rightLeg);
  // Sapatos (v0.12.0): caixinha no pé de cada perna, acompanhando o balanço.
  for (const leg of [leftLeg, rightLeg]) {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.3), shoeMaterial);
    shoe.position.set(0, -0.42, 0.05);
    shoe.castShadow = true;
    leg.add(shoe);
  }

  if (name) {
    const label = createLabel(name, .48);
    label.position.y = 2.12;
    worker.add(label);
  }

  const barBackground = new THREE.Mesh(
    new THREE.PlaneGeometry(.82, .11),
    new THREE.MeshBasicMaterial({ color: 0x263238, transparent: true, opacity: .82, depthTest: false }),
  );
  barBackground.position.y = 1.78;
  barBackground.rotation.y = Math.PI / 4;
  worker.add(barBackground);

  const happinessBar = new THREE.Mesh(
    new THREE.PlaneGeometry(.76, .07),
    new THREE.MeshBasicMaterial({ color: 0x69f0ae, depthTest: false }),
  );
  happinessBar.position.set(0, 1.78, .01);
  happinessBar.rotation.y = Math.PI / 4;
  worker.add(happinessBar);

  let phase = Math.random() * Math.PI * 2;
  let swing = 0;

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
    setHappiness(value: number) {
      const ratio = Math.max(0, Math.min(1, value / 100));
      happinessBar.scale.x = Math.max(.01, ratio);
      happinessBar.position.x = -(1 - ratio) * .38;
      (happinessBar.material as THREE.MeshBasicMaterial).color.set(
        ratio > .62 ? 0x69f0ae : ratio > .38 ? 0xffd54f : 0xff5252,
      );
    },
    animate(time: number, moving: boolean) {
      swing += ((moving ? 1 : 0) - swing) * .12;
      phase += moving ? .16 : .015;
      const amount = Math.sin(phase) * .72 * swing;
      leftArm.rotation.x = amount;
      rightArm.rotation.x = -amount;
      leftLeg.rotation.x = -amount;
      rightLeg.rotation.x = amount;
      body.position.y = .72 + Math.abs(Math.sin(phase)) * .045 * swing;
      head.position.y = 1.34 + Math.abs(Math.sin(phase)) * .035 * swing;
      worker.rotation.z = Math.sin(phase) * .035 * swing;
      void time;
    },
  };
}
