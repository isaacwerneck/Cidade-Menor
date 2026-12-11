import * as THREE from "three";
import { cityLayout, type FactoryLayout, type HouseLayout } from "../../../shared/layout";
import { createLabel } from "../ui/label";

const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });

function box(width: number, height: number, depth: number, color: number, x = 0, y = height / 2, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createFactory(factory: FactoryLayout) {
  const group = new THREE.Group();
  group.position.set(factory.x, 0, factory.z);
  group.name = factory.id;
  group.userData.factory = factory;

  const building = box(4.6, 2.5, 3.5, factory.color);
  building.userData.factory = factory;
  group.add(building);
  group.add(box(5, 0.35, 3.9, 0x34495e, 0, 2.65, 0));
  group.add(box(0.65, 2.9, 0.65, 0xbdc3c7, -1.5, 3.55, -0.9));
  const doorZ = factory.z < 0 ? 1.78 : -1.78;
  group.add(box(1.15, 1.6, 0.12, 0x2c3e50, 0, 0.8, doorZ));
  for (const x of [-1.5, 1.5]) group.add(box(0.85, 0.7, 0.1, 0xbfefff, x, 1.6, doorZ));
  const label = createLabel(factory.name, .82);
  label.position.set(0, 3.55, 0);
  group.add(label);
  return group;
}

function createHouse(house: HouseLayout) {
  const group = new THREE.Group();
  group.position.set(house.x, 0, house.z);
  group.add(box(1.9, 1.4, 1.7, 0xf5e6ca));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.95, 4), material(0xc0392b));
  roof.position.y = 1.88;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);
  group.add(box(0.45, 0.85, 0.08, 0x6d4c41, 0, 0.43, -0.88));
  return group;
}

export function createCity() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd8ef);
  scene.fog = new THREE.Fog(0x9fd8ef, 38, 76);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5d8a4a, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);

  scene.add(box(cityLayout.width, 0.25, cityLayout.depth, 0x77b255, 0, -0.13, 0));
  scene.add(box(cityLayout.width, 0.06, 2.3, 0x3d454d, 0, 0.03, 0));
  scene.add(box(2.3, 0.06, cityLayout.depth, 0x3d454d, 0, 0.035, 0));
  for (let x = -13; x <= 13; x += 2) scene.add(box(0.9, 0.08, 0.14, 0xffffff, x, 0.08, 0));
  for (let z = -9; z <= 9; z += 2) scene.add(box(0.14, 0.08, 0.9, 0xffffff, 0, 0.085, z));

  // Praça onde moradores relaxam e socializam.
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, .12, 36), material(0xd7c7a5));
  plaza.position.set(cityLayout.plaza.x, .06, cityLayout.plaza.z);
  plaza.receiveShadow = true;
  scene.add(plaza);
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(.72, .85, .55, 24), material(0x4fc3f7));
  fountain.position.set(cityLayout.plaza.x, .34, cityLayout.plaza.z);
  fountain.castShadow = true;
  scene.add(fountain);
  const plazaLabel = createLabel("Praça", .62);
  plazaLabel.position.set(cityLayout.plaza.x, 1.55, cityLayout.plaza.z);
  scene.add(plazaLabel);

  for (const factory of cityLayout.factories) scene.add(createFactory(factory));
  for (const house of cityLayout.houses) scene.add(createHouse(house));

  const annex = new THREE.Group();
  annex.position.set(11.2, 0, 4.2);
  annex.add(box(2.6, 1.8, 3.2, 0x27ae60));
  annex.add(box(2.9, .28, 3.5, 0x34495e, 0, 1.94, 0));
  const annexLabel = createLabel("Anexo", .62);
  annexLabel.position.y = 2.65;
  annex.add(annexLabel);
  annex.visible = false;
  annex.name = "factory-annex";
  scene.add(annex);

  for (let i = 0; i < 20; i++) {
    const x = -14 + (i * 1.48) % 28;
    const z = i % 2 === 0 ? -9.4 : 9.8;
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.add(box(0.22, 0.8, 0.22, 0x795548, 0, 0.4, 0));
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.7, 8), material(0x2e7d32));
    leaves.position.y = 1.55;
    leaves.castShadow = true;
    tree.add(leaves);
    scene.add(tree);
  }
  return scene;
}
