export const cityLayout = {
  width: 52,
  depth: 38,
  plaza: { x: 0, z: 10 },
  factories: [
    { id: "mina", name: "Mina", x: -16, z: -8, color: 0x8d6e63 },
    { id: "fundicao", name: "Fundição", x: -5.5, z: -8, color: 0xe67e22 },
    { id: "energia", name: "Energia", x: 5.5, z: -8, color: 0xf1c40f },
    { id: "componentes", name: "Componentes", x: 16, z: -8, color: 0x3498db },
    { id: "montadora", name: "Montadora", x: -11, z: 6, color: 0x9b59b6 },
    { id: "sua-fabrica", name: "Oficina de móveis", x: 11, z: 6, color: 0x2ecc71 },
  ],
  houses: [
    { id: "casa-1", x: -19, z: 12 }, { id: "casa-2", x: -14, z: 12 },
    { id: "casa-3", x: -9, z: 12 }, { id: "casa-4", x: 9, z: 12 },
    { id: "casa-5", x: 14, z: 12 }, { id: "casa-6", x: 19, z: 12 },
  ],
} as const;

export type FactoryLayout = (typeof cityLayout.factories)[number];
export type HouseLayout = (typeof cityLayout.houses)[number];

export const factoryDoor = (factory: FactoryLayout) => ({ x: factory.x, z: factory.z + (factory.z < 0 ? 2.05 : -2.05) });
export const houseDoor = (house: HouseLayout) => ({ x: house.x, z: house.z - 1.55 });
export const machineSlot = (index: number) => ({ x: -5 + index * 3.4, z: -1.25 });
