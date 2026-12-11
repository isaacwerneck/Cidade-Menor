export const cityLayout = {
  width: 52,
  depth: 38,
  plaza: { x: 0, z: 10 },
  /** Escola (v0.7.0): prédio simples ao norte, entre as fábricas e a rua principal. */
  school: { id: "escola", name: "Escola", x: 0, z: -14.5, color: 0x5dade2 },
  /** Faculdade e Curso Técnico (v0.9.0): prédio mais alto a leste da escola, mesma fileira norte. */
  college: { id: "faculdade", name: "Faculdade e Curso Técnico", x: 12.5, z: -14.5, color: 0x8e44ad },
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
  /**
   * Lotes de casas novas (Fase 3, v0.24.0): fileira sul livre, na ordem em
   * que a cidade constrói quando todas as casas existentes enchem. Antes da
   * construção o lote é só terreno vazio no cliente; o footprint já entra no
   * pathfinding desde o início para a rota não mudar quando a casa aparece.
   */
  futureHouseLots: [
    { id: "casa-7", x: -18, z: 16.5 }, { id: "casa-8", x: -9, z: 16.5 },
    { id: "casa-9", x: 9, z: 16.5 }, { id: "casa-10", x: 18, z: 16.5 },
  ],
  /**
   * Prédios residenciais com andares (Fase 3, v0.28.0): construídos pela
   * cidade depois que todos os lotes de casas acabam e enchem. Cada andar
   * abriga um domicílio (até 5 moradores); o footprint já entra no
   * pathfinding desde o início, como nos lotes futuros.
   */
  apartmentBuildings: [
    { id: "predio-1", name: "Prédio Girassol", x: 23.5, z: -1, floors: 4, unitsPerFloor: 2 },
  ],
  /**
   * Vilas / conjuntos residenciais (Fase 3, v0.29.0): projeto planejado de
   * casinhas menores ao redor de um pátio comum, com portão na entrada.
   * Construído como um único projeto depois dos prédios, quando tudo mais
   * enche. Cada casinha abriga um domicílio pequeno (até 3 moradores);
   * o footprint já entra no pathfinding desde o início, como nos lotes.
   */
  villages: [
    {
      id: "vila-1", name: "Vila das Acácias", x: 22.5, z: 8,
      units: [
        { id: "vila-1a", x: 21, z: 6.8 },
        { id: "vila-1b", x: 24, z: 6.8 },
        { id: "vila-1c", x: 22.5, z: 9.6 },
      ],
    },
    {
      // Segunda vila (Fase 3, v0.33.0): nordeste livre do mapa, longe da
      // Faculdade e da fábrica de Componentes; construída depois da vila-1.
      id: "vila-2", name: "Vila dos Girassóis", x: 21, z: -12.5,
      units: [
        { id: "vila-2a", x: 19.5, z: -13.7 },
        { id: "vila-2b", x: 22.5, z: -13.7 },
        { id: "vila-2c", x: 21, z: -10.9 },
      ],
    },
    {
      // Terceira vila (Fase 3, v0.36.0): sudeste livre do mapa, ao lado da
      // casa-6 e do lote da casa-10 sem encostar em nenhum dos dois;
      // construída depois da vila-2, na mesma ordem do layout.
      id: "vila-3", name: "Vila das Hortênsias", x: 22.5, z: 15.5,
      units: [
        { id: "vila-3a", x: 21, z: 14.3 },
        { id: "vila-3b", x: 24, z: 14.3 },
        { id: "vila-3c", x: 22.5, z: 17.1 },
      ],
    },
  ],
  /**
   * Condomínios (Fase 3, v0.30.0): projeto planejado de unidades menores ao
   * redor de um pátio comum, com portaria e muro. Construído como um único
   * projeto depois da vila, quando tudo mais enche. Cada unidade abriga um
   * domicílio médio (até 4 moradores) e paga taxa mensal de condomínio;
   * o footprint já entra no pathfinding desde o início, como nos lotes.
   * O conjunto fica no noroeste livre do mapa, entre a escola e a borda —
   * longe da quadra do sudoeste e da Mina.
   */
  condominiums: [
    {
      id: "cond-1", name: "Condomínio dos Ipês", x: -22, z: -13,
      units: [
        { id: "cond-1a", x: -24, z: -14.5 },
        { id: "cond-1b", x: -20, z: -14.5 },
        { id: "cond-1c", x: -24, z: -11.5 },
        { id: "cond-1d", x: -20, z: -11.5 },
      ],
    },
    {
      // Segundo condomínio (Fase 3, v0.33.0): oeste livre do mapa, entre a
      // Mina e a quadra do sudoeste, longe dos dois; construído depois do
      // cond-1, com o mesmo pátio, muro e portaria do primeiro.
      id: "cond-2", name: "Condomínio das Palmeiras", x: -21.5, z: -2.5,
      units: [
        { id: "cond-2a", x: -23.5, z: -4 },
        { id: "cond-2b", x: -19.5, z: -4 },
        { id: "cond-2c", x: -23.5, z: -1 },
        { id: "cond-2d", x: -19.5, z: -1 },
      ],
    },
    {
      // Terceiro condomínio (Fase 3, v0.36.0): faixa norte livre do mapa,
      // entre a Mina e a Escola, longe das duas; construído depois do
      // cond-2, com o mesmo pátio, muro e portaria dos anteriores.
      id: "cond-3", name: "Condomínio dos Jacarandás", x: -9, z: -15.5,
      units: [
        { id: "cond-3a", x: -11, z: -17 },
        { id: "cond-3b", x: -7, z: -17 },
        { id: "cond-3c", x: -11, z: -14 },
        { id: "cond-3d", x: -7, z: -14 },
      ],
    },
  ],
} as const;

/** Tamanho fixo de uma casinha de vila (cliente e footprint usam o mesmo). */
export const VILLAGE_UNIT_SIZE = { width: 1.7, depth: 1.6, height: 1.35 } as const;

/** Tamanho fixo de uma unidade de condomínio (cliente e footprint usam o mesmo). */
export const CONDOMINIUM_UNIT_SIZE = { width: 1.9, depth: 1.8, height: 1.5 } as const;

/** Todas as casinhas de todas as vilas, na ordem do layout. */
export function villageUnits() {
  return cityLayout.villages.flatMap((village) => village.units.map((unit) => ({ ...unit, villageId: village.id })));
}

/** A vila de uma casinha pelo id da unidade (undefined fora de vila). */
export function villageForUnitId(id: string) {
  return cityLayout.villages.find((village) => village.units.some((unit) => unit.id === id));
}

/** Todas as unidades de todos os condomínios, na ordem do layout. */
export function condominiumUnits() {
  return cityLayout.condominiums.flatMap((condominium) => condominium.units.map((unit) => ({ ...unit, condominiumId: condominium.id })));
}

/** O condomínio de uma unidade pelo id (undefined fora de condomínio). */
export function condominiumForUnitId(id: string) {
  return cityLayout.condominiums.find((condominium) => condominium.units.some((unit) => unit.id === id));
}

/** Todas as posições de casa possíveis: as existentes + os lotes futuros + os prédios + as vilas + os condomínios. */
export function allHouseLots() {
  return [...cityLayout.houses, ...cityLayout.futureHouseLots, ...cityLayout.apartmentBuildings, ...villageUnits(), ...condominiumUnits()];
}

/** Posição (porta/footprint) de uma casa pelo id, construída ou lote futuro. */
export function houseLotById(id: string) {
  return allHouseLots().find((lot) => lot.id === id);
}

export type FactoryLayout = (typeof cityLayout.factories)[number];
export type HouseLayout = (typeof cityLayout.houses)[number];
export type ApartmentBuildingLayout = (typeof cityLayout.apartmentBuildings)[number];
export type VillageLayout = (typeof cityLayout.villages)[number];
export type CondominiumLayout = (typeof cityLayout.condominiums)[number];

export const factoryDoor = (factory: FactoryLayout) => ({ x: factory.x, z: factory.z + (factory.z < 0 ? 2.05 : -2.05) });
export const schoolDoor = () => ({ x: cityLayout.school.x, z: cityLayout.school.z + 2.05 });
/** Vaga no pátio da escola para cada estudante presente (visível no mapa). */
export const schoolYardSlot = (index: number) => ({
  x: cityLayout.school.x - 2 + (index % 5) * 1.0,
  z: cityLayout.school.z + 3.1 + Math.floor(index / 5) * 0.8,
});
export const collegeDoor = () => ({ x: cityLayout.college.x, z: cityLayout.college.z + 2.05 });
/** Vaga no pátio da faculdade para cada estudante presente (visível no mapa). */
export const collegeYardSlot = (index: number) => ({
  x: cityLayout.college.x - 2 + (index % 5) * 1.0,
  z: cityLayout.college.z + 3.1 + Math.floor(index / 5) * 0.8,
});
export const houseDoor = (house: { x: number; z: number }) => ({ x: house.x, z: house.z - 1.55 });
/** Porta de qualquer moradia (v0.28.0): prédio tem footprint mais fundo, então a porta fica além dele. */
export const homeDoor = (lot: { x: number; z: number; floors?: number }) =>
  lot.floors && lot.floors > 1 ? { x: lot.x, z: lot.z - 2.6 } : houseDoor(lot);

/** Pegada (footprint) de um prédio no chão: centro + meios tamanhos. Fonte única
 *  para o pathfinding (shared/navigation.ts) não atravessar prédios; os tamanhos
 *  espelham as caixas desenhadas em client/src/city/createCity.ts. */
export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

export function buildingFootprints(): BuildingFootprint[] {
  return [
    ...cityLayout.factories.map((factory) => ({
      id: factory.id, x: factory.x, z: factory.z, halfWidth: 4.1 / 2, halfDepth: 3.1 / 2,
    })),
    { id: cityLayout.school.id, x: cityLayout.school.x, z: cityLayout.school.z, halfWidth: 5.2 / 2, halfDepth: 3.2 / 2 },
    { id: cityLayout.college.id, x: cityLayout.college.x, z: cityLayout.college.z, halfWidth: 5.6 / 2, halfDepth: 3.2 / 2 },
    ...cityLayout.houses.map((house, index) => ({
      id: house.id,
      x: house.x,
      z: house.z,
      halfWidth: (2.05 + (index % 3) * 0.5) / 2,
      halfDepth: (1.9 + (index % 2) * 0.5) / 2,
    })),
    // Lotes futuros (v0.24.0): footprint reservado desde já (mesma fórmula do
    // cliente com o índice continuando a fileira), para o caminho não mudar
    // quando a casa for construída.
    ...cityLayout.futureHouseLots.map((lot, lotIndex) => {
      const index = cityLayout.houses.length + lotIndex;
      return {
        id: lot.id,
        x: lot.x,
        z: lot.z,
        halfWidth: (2.05 + (index % 3) * 0.5) / 2,
        halfDepth: (1.9 + (index % 2) * 0.5) / 2,
      };
    }),
    // Prédios com andares (v0.28.0): footprint do bloco alto reservado desde já.
    ...cityLayout.apartmentBuildings.map((building) => ({
      id: building.id, x: building.x, z: building.z, halfWidth: 2.4, halfDepth: 1.9,
    })),
    // Vilas (v0.29.0): casinhas pequenas reservadas desde já, com o mesmo
    // tamanho fixo do cliente (VILLAGE_UNIT_SIZE).
    ...villageUnits().map((unit) => ({
      id: unit.id, x: unit.x, z: unit.z,
      halfWidth: VILLAGE_UNIT_SIZE.width / 2, halfDepth: VILLAGE_UNIT_SIZE.depth / 2,
    })),
    // Condomínios (v0.30.0): unidades reservadas desde já, com o mesmo
    // tamanho fixo do cliente (CONDOMINIUM_UNIT_SIZE).
    ...condominiumUnits().map((unit) => ({
      id: unit.id, x: unit.x, z: unit.z,
      halfWidth: CONDOMINIUM_UNIT_SIZE.width / 2, halfDepth: CONDOMINIUM_UNIT_SIZE.depth / 2,
    })),
    // Fonte da praça (cilindro raio 0,85 no cliente): ninguém anda por dentro dela.
    { id: "fonte-da-praca", x: cityLayout.plaza.x, z: cityLayout.plaza.z, halfWidth: 0.85, halfDepth: 0.85 },
  ];
}
export const machineSlot = (index: number) => ({ x: -5 + index * 3.4, z: -1.25 });
