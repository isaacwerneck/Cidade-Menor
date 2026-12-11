import * as THREE from "three";
import { cityLayout, type FactoryLayout, type HouseLayout } from "../../../shared/layout";
import type { ProceduralWorld, ResourceKind } from "../../../shared/procedural";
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

  const building = box(4.1, 2.3, 3.1, factory.color);
  building.userData.factory = factory;
  group.add(building);
  group.add(box(4.45, 0.32, 3.45, 0x34495e, 0, 2.45, 0));
  group.add(box(0.65, 2.9, 0.65, 0xbdc3c7, -1.5, 3.55, -0.9));
  const doorZ = factory.z < 0 ? 1.58 : -1.58;
  group.add(box(1.15, 1.6, 0.12, 0x2c3e50, 0, 0.8, doorZ));
  for (const x of [-1.5, 1.5]) group.add(box(0.85, 0.7, 0.1, 0xbfefff, x, 1.6, doorZ));
  const label = createLabel(factory.name, .82);
  label.position.set(0, 3.55, 0);
  group.add(label);
  return group;
}

function createHouse(house: HouseLayout, index = 0) {
  const group = new THREE.Group();
  group.position.set(house.x, 0, house.z);
  const width = 2.05 + (index % 3) * 0.5;
  const depth = 1.9 + (index % 2) * 0.5;
  const height = 1.55 + (index % 4) * 0.25;
  const wallColors = [0xf5e6ca, 0xdfe8f5, 0xf2d5c4, 0xdce8d0, 0xf5e0e6, 0xe8ddc8];
  const roofColors = [0xc0392b, 0x7d4a2d, 0x455a64, 0x8e44ad, 0x2e7d6b, 0xb9770e];
  group.add(box(width, height, depth, wallColors[index % wallColors.length]));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.78, 0.95, 4), material(roofColors[index % roofColors.length]));
  roof.position.y = height + 0.48;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);
  group.add(box(0.45, 0.85, 0.08, 0x6d4c41, 0, 0.43, -depth / 2 - 0.03));
  return group;
}

function createResource(kind: ResourceKind, radius: number) {
  const group = new THREE.Group();
  if (kind === "wood") {
    group.add(box(0.22, 0.8, 0.22, 0x795548, 0, 0.4, 0));
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.7, 8), material(0x2e7d32));
    leaves.position.y = 1.55; leaves.castShadow = true; group.add(leaves);
  } else if (kind === "water") {
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.08, 24), material(0x4fc3f7));
    pond.position.y = 0.05; pond.receiveShadow = true; group.add(pond);
  } else if (kind === "fertile") {
    group.add(box(radius * 1.7, 0.08, radius * 1.3, 0x9ccc65, 0, 0.05, 0));
  } else {
    const colors = { stone: 0x90a4ae, ore: 0xb87333, coal: 0x263238 } as const;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.72), material(colors[kind]));
    rock.position.y = radius * 0.45; rock.castShadow = true; group.add(rock);
  }
  return group;
}

export function createCity(procedural?: ProceduralWorld) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd8ef);
  scene.fog = new THREE.Fog(0x9fd8ef, 60, 120);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5d8a4a, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);

  scene.add(box(cityLayout.width, 0.25, cityLayout.depth, 0x77b255, 0, -0.13, 0));
  scene.add(box(cityLayout.width, 0.06, 2.3, 0x3d454d, 0, 0.03, 0));
  scene.add(box(2.3, 0.06, cityLayout.depth, 0x3d454d, 0, 0.035, 0));
  for (let x = -24; x <= 24; x += 2.4) scene.add(box(0.9, 0.08, 0.14, 0xffffff, x, 0.08, 0));
  for (let z = -17; z <= 17; z += 2.4) scene.add(box(0.14, 0.08, 0.9, 0xffffff, 0, 0.085, z));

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
  cityLayout.houses.forEach((house, index) => scene.add(createHouse(house, index)));


  if (procedural) {
    for (const lot of procedural.emptyLots) {
      const marker = box(lot.width, 0.045, lot.depth, 0xcbbf9f, lot.x, 0.025, lot.z);
      marker.castShadow = false;
      scene.add(marker);
    }
    for (const node of procedural.resources) {
      const resource = createResource(node.kind, node.radius);
      resource.position.set(node.x, 0, node.z);
      scene.add(resource);
    }
  }
  return scene;
}
