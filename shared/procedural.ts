import { cityLayout } from "./layout";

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
  let attempts = 0;
  while (resources.length < 42 && attempts < 500) {
    attempts += 1;
    const x = -24 + random() * 48;
    const z = -17 + random() * 34;
    // Mantém ruas centrais, praça e núcleo inicial livres.
    if (Math.abs(x) < 2 || Math.abs(z) < 2 || Math.hypot(x - cityLayout.plaza.x, z - cityLayout.plaza.z) < 4) continue;
    if (cityLayout.factories.some((f) => Math.abs(f.x - x) < 3.4 && Math.abs(f.z - z) < 3)) continue;
    if (cityLayout.houses.some((h) => Math.abs(h.x - x) < 2.4 && Math.abs(h.z - z) < 2.4)) continue;
    if (resources.some((node) => Math.hypot(node.x - x, node.z - z) < 1.15)) continue;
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
  const emptyLots = Array.from({ length: 18 }, (_, index) => ({
    id: `lot-${index + 1}`,
    x: -20 + (index % 6) * 8,
    z: index < 6 ? -14.5 : index < 12 ? 2.8 : 16,
    width: 3.4 + (index % 3) * 0.8,
    depth: 2.8 + (index % 2) * 0.7,
  }));
  return { seed, resources, emptyLots };
}
