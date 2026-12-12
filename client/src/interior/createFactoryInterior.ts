import * as THREE from "three";
import type { FactoryLayout } from "../../../shared/layout";
import type { Factory } from "../../../shared/types";
import { createLabel } from "../ui/label";

const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 });

function box(width: number, height: number, depth: number, color: number, x: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createFactoryInterior(layout: FactoryLayout, factory?: Factory) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x20262e);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x34495e, 2.6));
  const light = new THREE.DirectionalLight(0xffffff, 2.4);
  light.position.set(8, 14, 8);
  light.castShadow = true;
  scene.add(light);

  scene.add(box(17, 0.25, 11.5, 0x7f8c8d, 0, 0));
  scene.add(box(17, 3.6, 0.3, layout.color, 0, -5.75));
  scene.add(box(0.3, 3.6, 11.5, 0x95a5a6, -8.5, 0));
  scene.add(box(0.3, 3.6, 11.5, 0x95a5a6, 8.5, 0));

  const title = createLabel(factory ? `${factory.name} · R$ ${Math.round(factory.money)}` : layout.name, 1.05, "interior", true);
  title.position.set(0, 4.35, -4.8);
  scene.add(title);

  const machines = factory?.machines ?? [{ name: "Máquina 1", progress: 0 }, { name: "Máquina 2", progress: 0 }];
  machines.forEach((machine, index) => {
    const x = -5 + index * 3.4;
    scene.add(box(2.35, 1.8, 1.8, 0x546e7a, x, -2.9));
    scene.add(box(1.8, 0.28, 1.25, 0x26c6da, x, -1.72));
    const progressBackground = box(1.9, .16, .08, 0x263238, x, -1.88);
    progressBackground.position.y = 2.08;
    scene.add(progressBackground);
    const progress = box(Math.max(.04, 1.84 * machine.progress), .11, .1, 0x69f0ae, x - .92 + (1.84 * machine.progress) / 2, -1.86);
    progress.position.y = 2.1;
    scene.add(progress);
    const label = createLabel(machine.name, .5, "interior");
    label.position.set(x, 2.72, -2.9);
    scene.add(label);
  });

  const stock = factory ? Object.values(factory.inventory).reduce((sum, amount) => sum + amount, 0) : 0;
  const crates = Math.min(18, Math.ceil(stock / 3));
  for (let index = 0; index < crates; index++) {
    const x = 5.1 + (index % 3) * 1.05;
    const z = 2.2 + Math.floor(index / 3) * 1.02;
    scene.add(box(.92, .92, .92, index % 2 ? 0xd4a017 : 0xb7791f, x, z));
  }
  scene.add(box(7.5, 0.35, 0.9, 0x2c3e50, -1.7, 0.9));
  const door = box(1.5, 2.45, 0.18, 0x16a085, 0, 5.65);
  door.name = "exit-door";
  door.userData.exitDoor = true;
  scene.add(door);
  const doorLabel = createLabel("Sair", .55, "interior");
  doorLabel.position.set(0, 3.05, 5.35);
  scene.add(doorLabel);
  return scene;
}
