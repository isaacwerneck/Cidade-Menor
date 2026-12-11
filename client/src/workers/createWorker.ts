import * as THREE from "three";
import { createLabel } from "../ui/label";

export interface WorkerVisual {
  group: THREE.Group;
  happinessBar: THREE.Mesh;
  setHappiness: (value: number) => void;
  animate: (time: number, moving: boolean) => void;
}

function limb(color: number, radius: number, length: number) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, length, 4, 8),
    new THREE.MeshStandardMaterial({ color }),
  );
  mesh.position.y = -(length / 2 + radius);
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

export function createWorker(color = 0xffcc80, name = ""): WorkerVisual {
  const worker = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.5, 4, 10),
    new THREE.MeshStandardMaterial({ color }),
  );
  body.position.y = 0.72;
  body.castShadow = true;
  worker.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffd7b3 }),
  );
  head.position.y = 1.34;
  head.castShadow = true;
  worker.add(head);

  const leftArm = limb(color, .075, .34);
  leftArm.position.set(-.31, .98, 0);
  worker.add(leftArm);
  const rightArm = limb(color, .075, .34);
  rightArm.position.set(.31, .98, 0);
  worker.add(rightArm);

  const leftLeg = limb(0x37474f, .09, .34);
  leftLeg.position.set(-.13, .48, 0);
  worker.add(leftLeg);
  const rightLeg = limb(0x37474f, .09, .34);
  rightLeg.position.set(.13, .48, 0);
  worker.add(rightLeg);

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
