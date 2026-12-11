export const cityLayout = {
  width: 30,
  depth: 22,
  plaza: { x: 0, z: 7.2 },
  factories: [
    { id: "mina", name: "Mina", x: -10, z: -5.5, color: 0x8d6e63 },
    { id: "fundicao", name: "Fundição", x: -3.4, z: -5.5, color: 0xe67e22 },
    { id: "energia", name: "Energia", x: 3.4, z: -5.5, color: 0xf1c40f },
    { id: "componentes", name: "Componentes", x: 10, z: -5.5, color: 0x3498db },
    { id: "montadora", name: "Montadora", x: -6.8, z: 4.2, color: 0x9b59b6 },
    { id: "sua-fabrica", name: "Oficina de móveis", x: 6.8, z: 4.2, color: 0x2ecc71 },
  ],
  houses: [
    { id: "casa-1", x: -12, z: 8 }, { id: "casa-2", x: -9, z: 8 },
    { id: "casa-3", x: -6, z: 8 }, { id: "casa-4", x: 6, z: 8.6 },
    { id: "casa-5", x: 9, z: 8.6 }, { id: "casa-6", x: 12, z: 8 },
  ],
} as const;

export type FactoryLayout = (typeof cityLayout.factories)[number];
export type HouseLayout = (typeof cityLayout.houses)[number];

export const factoryDoor = (factory: FactoryLayout) => ({ x: factory.x, z: factory.z + (factory.z < 0 ? 2.35 : -2.35) });
export const houseDoor = (house: HouseLayout) => ({ x: house.x, z: house.z - 1.25 });
export const machineSlot = (index: number) => ({ x: -5 + index * 3.4, z: -1.25 });
