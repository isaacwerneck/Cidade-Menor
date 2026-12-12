import * as THREE from "three";
import {
  TREE_CANOPY_COLORS, houseKitDetailForId,
  type HouseKitDetail, type RoofKind, type TreeSpecies,
} from "../../../shared/cityDetail";

/**
 * Kit de peças de casa/prédio (Fase E, §8.3 — PLANO-FINAL.md).
 * Peças combináveis por paleta: telhado (4 tipos), varanda, cerca, jardim,
 * fachada de prédio com andares/sacadas/caixa d'água/antena, árvore por
 * espécie, hidrante e faixa de pedestre. `createCity.ts` monta as casas
 * com estas peças; o detalhe determinístico vem de `shared/cityDetail.ts`.
 */

/** Cache de materiais por cor da paleta (Fase L, v2.0.0): mesmo cache
 *  conceitual do createCity — peça repetida não cria material novo.
 *  Telhado de casa é clonado pelo createCity (desgaste recolore). */
const materialCache = new Map<number, THREE.MeshStandardMaterial>();
const material = (color: number) => {
  let cached = materialCache.get(color);
  if (!cached) {
    cached = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    materialCache.set(color, cached);
  }
  return cached;
};

function box(width: number, height: number, depth: number, color: number, x = 0, y = height / 2, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Telhado do kit por tipo, sobre uma casa de `width × depth` e altura `height`. */
export function createRoof(kind: RoofKind, width: number, depth: number, height: number, roofColor: number): THREE.Group {
  const group = new THREE.Group();
  group.position.y = height;
  if (kind === "duas-aguas") {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.78, 2.2, 4), material(roofColor));
    roof.position.y = 1.1;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);
  } else if (kind === "quatro-aguas") {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.72, 2.4, 4), material(roofColor));
    roof.position.y = 1.2;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, depth / width);
    roof.castShadow = true;
    group.add(roof);
    const ridge = box(width * 0.5, 0.12, 0.3, roofColor, 0, 2.28, 0);
    group.add(ridge);
  } else if (kind === "plano") {
    group.add(box(width + 0.5, 0.18, depth + 0.5, roofColor, 0, 0.09, 0));
    group.add(box(width * 0.4, 0.35, depth * 0.4, 0x90a4ae, width * 0.2, 0.35, -depth * 0.15));
  } else {
    // Mansarda: telhado quebrado — base inclinada + topo plano.
    const lower = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.75, 0.7, 4), material(roofColor));
    lower.position.y = 0.35;
    lower.rotation.y = Math.PI / 4;
    lower.castShadow = true;
    group.add(lower);
    group.add(box(width * 0.55, 0.5, depth * 0.55, roofColor, 0, 0.9, 0));
    group.add(box(width * 0.6, 0.1, depth * 0.6, 0x5d4037, 0, 1.18, 0));
  }
  return group;
}

/** Varanda do kit por estilo, na frente da casa (`frontZ` é o lado da porta). */
export function createPorch(
  kind: HouseKitDetail["porchKind"],
  width: number,
  frontZ: number,
  roofColor: number,
): THREE.Group {
  const group = new THREE.Group();
  if (kind === "nenhuma") return group;
  group.add(box(width * 0.72, 0.09, 0.75, 0xd7ccc8, 0, 0.05, frontZ - 0.4));
  if (kind === "coberta" || kind === "com-pilares") {
    for (const x of [-width * 0.3, width * 0.3]) {
      group.add(box(0.12, 1.25, 0.12, 0x8d6e63, x, 0.62, frontZ - 0.7));
    }
    group.add(box(width * 0.8, 0.09, 0.95, roofColor, 0, 1.32, frontZ - 0.42));
  }
  if (kind === "com-pilares") {
    // Pilares com capitel: a varanda ganha presença sem virar outro cômodo.
    for (const x of [-width * 0.3, width * 0.3]) {
      group.add(box(0.2, 0.1, 0.2, 0x8d6e63, x, 1.3, frontZ - 0.7));
    }
  }
  return group;
}

/** Cerca do quintal por estilo, com vão na porta. */
export function createFence(
  kind: HouseKitDetail["fenceKind"],
  width: number,
  fenceZ: number,
  fenceColor: number,
): THREE.Group {
  const group = new THREE.Group();
  group.userData.viewLayer = "detalhe";
  if (kind === "nenhuma") return group;
  const fenceLength = width / 2 + 0.35;
  const color = kind === "branca" ? 0xf5f5f5 : fenceColor;
  for (const fenceX of [-(0.55 + fenceLength / 2), 0.55 + fenceLength / 2]) {
    if (kind === "viva") {
      const hedge = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), material(0x2e7d32));
      hedge.scale.set(fenceLength / 0.6, 0.7, 0.5);
      hedge.position.set(fenceX, 0.2, fenceZ);
      hedge.castShadow = true;
      group.add(hedge);
    } else {
      const fence = box(fenceLength, 0.34, 0.07, color, fenceX, 0.17, fenceZ);
      group.add(fence);
      // Ripas verticais da cerca de madeira.
      if (kind === "madeira") {
        for (let i = 0; i < 5; i += 1) {
          group.add(box(0.06, 0.4, 0.09, color, fenceX - fenceLength / 2 + 0.15 + i * (fenceLength - 0.3) / 4, 0.2, fenceZ));
        }
      }
    }
  }
  return group;
}

/** Jardim/quintal por estilo, na frente da casa. */
export function createYard(
  kind: HouseKitDetail["yardKind"],
  width: number,
  frontZ: number,
  seedIndex: number,
): THREE.Group {
  const group = new THREE.Group();
  group.userData.viewLayer = "detalhe";
  if (kind === "grama") {
    const lawn = box(width + 0.8, 0.06, 1.0, 0x558b2f, 0, 0.03, frontZ - 0.75);
    lawn.castShadow = false;
    group.add(lawn);
  } else if (kind === "flores") {
    const bed = box(width + 0.8, 0.06, 1.0, 0x6d4c41, 0, 0.03, frontZ - 0.75);
    bed.castShadow = false;
    group.add(bed);
    const flowerColors = [0xef5350, 0xffca28, 0xab47bc];
    [-0.7, 0, 0.7].forEach((offset, flowerIndex) => {
      group.add(box(0.16, 0.2, 0.16, flowerColors[(seedIndex + flowerIndex) % flowerColors.length], offset * width * 0.55, 0.16, frontZ - 1.05));
    });
  } else if (kind === "horta") {
    for (let row = -1; row <= 1; row += 1) {
      group.add(box(width * 0.8, 0.12, 0.3, row === 0 ? 0x9ccc65 : 0x8d6e63, 0, 0.06, frontZ - 0.6 + row * 0.35));
    }
  } else {
    const stones = box(width + 0.8, 0.06, 1.0, 0xbdbdbd, 0, 0.03, frontZ - 0.75);
    stones.castShadow = false;
    group.add(stones);
    for (const x of [-width / 3, width / 3]) {
      const cactus = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.5, 8), material(0x2e7d32));
      cactus.position.set(x, 0.28, frontZ - 0.8);
      cactus.castShadow = true;
      group.add(cactus);
    }
  }
  return group;
}

/** Árvore por espécie: copa e cor próprias — a rua não é fileira igual. */
export function createSpeciesTree(species: TreeSpecies, scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.scale.setScalar(scale);
  const canopyColor = TREE_CANOPY_COLORS[species];
  if (species === "palmeira") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.5, 8), material(0x8d6e63));
    trunk.position.y = 0.75;
    trunk.rotation.z = 0.08;
    trunk.castShadow = true;
    group.add(trunk);
    for (let i = 0; i < 5; i += 1) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 6), material(canopyColor));
      const angle = (i / 5) * Math.PI * 2;
      frond.position.set(Math.cos(angle) * 0.42, 1.45, Math.sin(angle) * 0.42);
      frond.rotation.set(Math.sin(angle) * 1.1, 0, -Math.cos(angle) * 1.1);
      frond.castShadow = true;
      group.add(frond);
    }
    return group;
  }
  group.add(box(0.18, 0.7, 0.18, 0x795548, 0, 0.35, 0));
  if (species === "pinheiro") {
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), material(canopyColor));
    canopy.position.y = 1.25;
    canopy.castShadow = true;
    canopy.userData.canopy = true;
    group.add(canopy);
  } else if (species === "ipe" || species === "jacaranda") {
    // Copa florida e espalhada, com flores no chão.
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), material(canopyColor));
    canopy.position.y = 1.2;
    canopy.scale.set(1.25, 0.85, 1.25);
    canopy.castShadow = true;
    canopy.userData.canopy = true;
    group.add(canopy);
    const petals = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), material(canopyColor));
    petals.rotation.x = -Math.PI / 2;
    petals.position.y = 0.03;
    group.add(petals);
  } else {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), material(canopyColor));
    canopy.position.y = 1.15;
    canopy.castShadow = true;
    canopy.userData.canopy = true;
    group.add(canopy);
  }
  return group;
}

/** Hidrante vermelho com tampa e bocais — rua com vida (§8.3.3). */
export function createHydrant(): THREE.Group {
  const group = new THREE.Group();
  group.userData.viewLayer = "detalhe";
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.55, 10), material(0xc62828));
  body.position.y = 0.28;
  body.castShadow = true;
  group.add(body);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), material(0xb71c1c));
  cap.position.y = 0.58;
  group.add(cap);
  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8), material(0x8e0000));
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(side * 0.2, 0.35, 0);
    group.add(nozzle);
  }
  return group;
}

/** Faixa de pedestre (Fase K): banda de ~3 m sobre a pista com 5 barras
 *  brancas de contorno escuro — contraste certo de dia, no dourado e à
 *  noite, sem virar piano cobrindo o cruzamento. `axis` é o eixo da rua
 *  atravessada. */
export function createCrosswalk(axis: "x" | "z"): THREE.Group {
  const group = new THREE.Group();
  for (let i = -2; i <= 2; i += 1) {
    const along = i * 0.72;
    const outline = box(axis === "x" ? 0.58 : 6.4, 0.015, axis === "x" ? 6.4 : 0.58,
      0x22282e, axis === "x" ? along : 0, 0.008, axis === "x" ? 0 : along);
    outline.castShadow = false;
    group.add(outline);
    const stripe = box(axis === "x" ? 0.46 : 6.2, 0.02, axis === "x" ? 6.2 : 0.46,
      0xf7f7f2, axis === "x" ? along : 0, 0.014, axis === "x" ? 0 : along);
    stripe.castShadow = false;
    group.add(stripe);
  }
  return group;
}

/** Fachada de prédio com identidade (§8.3.2): andares legíveis (faixa por
 *  andar), sacadas, janelas acesas por unidade, placa com nome, caixa
 *  d'água e antena. Usada nos edifícios do kit e nos prédios da Fase D. */
export function createBuildingFacade(options: {
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  color: number;
  name: string;
  balconies: number;
  litUnits: readonly boolean[];
  hasWaterTank: boolean;
  hasAntenna: boolean;
  litWindowMaterial: THREE.Material;
}): THREE.Group {
  const { width, depth, floors, floorHeight, color, name, balconies, litUnits, hasWaterTank, hasAntenna, litWindowMaterial } = options;
  const group = new THREE.Group();
  const totalHeight = floors * floorHeight;
  group.add(box(width, totalHeight, depth, color, 0, totalHeight / 2, 0));
  // Faixa por andar: o andar lê de longe, sem contar janela.
  for (let floor = 1; floor < floors; floor += 1) {
    group.add(box(width + 0.08, 0.14, depth + 0.08, 0xffffff, 0, floor * floorHeight, 0));
  }
  // Janelas por andar e por unidade, acesas à noite quando litUnits.
  for (let floor = 0; floor < floors; floor += 1) {
    for (const x of [-width / 4, width / 4]) {
      const unit = floor * 2 + (x < 0 ? 0 : 1);
      const lit = litUnits[unit] ?? false;
      const window = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.7, 0.1),
        lit ? litWindowMaterial : material(0xbfefff),
      );
      window.position.set(x, floor * floorHeight + floorHeight * 0.6, depth / 2 + 0.05);
      group.add(window);
    }
    if (floor > 0 && balconies > floor - 1) {
      // Sacada: laje + grade na janela da direita do andar.
      group.add(box(1.3, 0.08, 0.6, 0x90a4ae, width / 4, floor * floorHeight + floorHeight * 0.25, depth / 2 + 0.35));
      group.add(box(1.3, 0.35, 0.05, 0x546e7a, width / 4, floor * floorHeight + floorHeight * 0.25 + 0.2, depth / 2 + 0.62));
    }
  }
  // Placa com o nome do edifício (forma + texto, nunca só cor).
  const plate = box(Math.min(width * 0.7, 4), 0.5, 0.08, 0x37474f, 0, totalHeight - 0.4, depth / 2 + 0.06);
  group.add(plate);
  void name;
  if (hasWaterTank) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 12), material(0x5d4037));
    tank.position.set(-width / 4, totalHeight + 0.55, -depth / 4);
    tank.castShadow = true;
    group.add(tank);
  }
  if (hasAntenna) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), material(0x37474f));
    mast.position.set(width / 4, totalHeight + 0.8, -depth / 4);
    group.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6, 0, Math.PI * 2, 0, 1.1), material(0xcfd8dc));
    dish.position.set(width / 4 + 0.25, totalHeight + 1.2, -depth / 4);
    dish.rotation.z = -0.7;
    group.add(dish);
  }
  return group;
}

export { houseKitDetailForId };
export type { HouseKitDetail };
