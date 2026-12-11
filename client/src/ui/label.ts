import * as THREE from "three";

export function createLabel(text: string, scale = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(18, 25, 34, 0.82)";
  context.beginPath();
  context.roundRect(36, 22, 440, 84, 24);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = "700 44px Inter, system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 256, 66);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(3.4 * scale, .85 * scale, 1);
  // Camada "nomes" das opções visuais (RF-32, v0.17.0).
  sprite.userData.viewLayer = "nomes";
  return sprite;
}
