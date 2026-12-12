import { buildingFootprints, cityLayout, emptyLots, isOnStreet } from "./layout";

export type ResourceKind = "wood" | "stone" | "water" | "fertile" | "ore" | "coal";

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  x: number;
  z: number;
  amount: number;
  radius: number;
}

export interface ProceduralWorld {
  seed: number;
  resources: ResourceNode[];
  emptyLots: { id: string; x: number; z: number; width: number; depth: number }[];
}

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function generateProceduralWorld(seed = 20261211): ProceduralWorld {
  const random = rng(seed);
  const kinds: ResourceKind[] = ["wood", "stone", "water", "fertile", "ore", "coal"];
  const resources: ResourceNode[] = [];
  const footprints = buildingFootprints();
  const insideFootprint = (x: number, z: number, margin: number) =>
    footprints.some((footprint) =>
      Math.abs(x - footprint.x) <= footprint.halfWidth + margin
      && Math.abs(z - footprint.z) <= footprint.halfDepth + margin);
  let attempts = 0;
  while (resources.length < 42 && attempts < 2000) {
    attempts += 1;
    const x = -195 + random() * 390;
    const z = -145 + random() * 290;
    // Mantém ruas, praça e prédios livres: recurso não nasce onde se anda
    // nem onde se constrói.
    if (isOnStreet(x, z)) continue;
    if (Math.hypot(x - cityLayout.plaza.x, z - cityLayout.plaza.z) < 4) continue;
    if (insideFootprint(x, z, 1.5)) continue;
    if (resources.some((node) => Math.hypot(node.x - x, node.z - z) < 8)) continue;
    const kind = kinds[Math.floor(random() * kinds.length)];
    resources.push({
      id: `resource-${resources.length + 1}`,
      kind,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      amount: Math.round(80 + random() * 420),
      radius: Number((0.45 + random() * 0.75).toFixed(2)),
    });
  }
  // Lotes vazios são os da grade de ruas (reserva para o crescimento, Fase D).
  const emptyLotPatches = emptyLots().map((lot) => ({
    id: lot.id,
    x: lot.x,
    z: lot.z,
    width: lot.w,
    depth: lot.d,
  }));
  return { seed, resources, emptyLots: emptyLotPatches };
}
