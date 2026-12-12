import type { Facing, Lot, ResourceSite, StarterKit, Street } from "./types";

/**
 * Grade de ruas do modelo final (Fase A, v0.66.0; PLANO-FINAL.md §5).
 *
 * A cidade vive em metros (escala única: 1u = 1 m). Núcleo de 400 × 300 m,
 * quarteirões de 60 × 40 m, ruas de 7 m com calçada de 2 m de cada lado
 * (corredor de 11 m), praça central de 40 × 30 m. Lote é dado, não código
 * fixo: cada lote tem rua, número, posição, tamanho e uso — a casa, a
 * porta e o endereço derivam dele. Nada aqui é pré-montado além do kit
 * inicial (§3 do plano): 7 casas, 6 edifícios de serviço/comércio, praça
 * e 3 sítios de recurso fora do núcleo. Lotes vazios são terreno baldio
 * reservado para o crescimento (Fase D), não buraco no mapa.
 */

/** Tamanho do núcleo em metros. */
export const CITY_WIDTH_M = 400;
export const CITY_DEPTH_M = 300;
/** Largura da pista em metros (duas faixas de pedestre + circulação). */
export const STREET_WIDTH_M = 7;
/** Largura da calçada de cada lado da rua, em metros. */
export const SIDEWALK_WIDTH_M = 2;
/** Meio corredor da rua (pista + calçadas), em metros. */
export const STREET_HALF_CORRIDOR_M = STREET_WIDTH_M / 2 + SIDEWALK_WIDTH_M;
/** Pegada de uma casa térrea do kit: ~8 × 10 m com quintal no lote. */
export const HOUSE_FOOTPRINT = { w: 8, d: 10 } as const;

/** Ruas da grade, com nome: 6 norte–sul e 6 leste–oeste. `at` é a linha
 *  central; o corredor (pista + calçadas) tem 11 m ao redor dela. */
export const streets: Street[] = [
  { id: "rua-palmeiras", name: "Rua das Palmeiras", axis: "z", at: -168, from: -150, to: 150 },
  { id: "rua-ipes", name: "Rua dos Ipês", axis: "z", at: -97, from: -150, to: 150 },
  { id: "rua-matriz", name: "Rua da Matriz", axis: "z", at: -26, from: -150, to: 150 },
  { id: "rua-comercio", name: "Rua do Comércio", axis: "z", at: 26, from: -150, to: 150 },
  { id: "rua-acacias", name: "Rua das Acácias", axis: "z", at: 97, from: -150, to: 150 },
  { id: "rua-jacarandas", name: "Rua dos Jacarandás", axis: "z", at: 168, from: -150, to: 150 },
  { id: "rua-norte", name: "Rua do Norte", axis: "x", at: -123, from: -200, to: 200 },
  { id: "rua-flores", name: "Rua das Flores", axis: "x", at: -72, from: -200, to: 200 },
  { id: "rua-praca-norte", name: "Rua da Praça Norte", axis: "x", at: -21, from: -200, to: 200 },
  { id: "rua-praca-sul", name: "Rua da Praça Sul", axis: "x", at: 21, from: -200, to: 200 },
  { id: "rua-sul", name: "Rua do Sul", axis: "x", at: 72, from: -200, to: 200 },
  { id: "rua-hortensias", name: "Rua das Hortênsias", axis: "x", at: 123, from: -200, to: 200 },
];

/** A rua de um lote pelo id. */
export function streetById(id: string): Street | undefined {
  return streets.find((street) => street.id === id);
}

/**
 * Lotes da grade. x/z é o centro do lote; w/d são largura (x) e
 * profundidade (z) em metros; `facing` é o lado que dá para a rua
 * (é onde fica a porta). Lotes residenciais do kit têm 14 × 20 m
 * (casa de 8 × 10 m + quintal); os de serviço/comércio variam por
 * edifício; os vazios são reserva para o crescimento (Fase D).
 *
 * `lots` é estado global de módulo (limitação conhecida, relatório da
 * Fase D): `openNewBlock` empilha lotes novos e a obra renomeia o lote
 * vazio. Sem reset, um segundo `createWorld` no mesmo processo herda
 * os lotes consumidos do mundo anterior — a varredura de 5 seeds
 * esgotava a grade na 3ª seed e o reset do servidor também. `resetLots`
 * restaura a grade do kit; `createWorld` a chama (com rebuild da grade
 * de navegação), então todo mundo novo nasce com os 6 lotes vazios.
 */
const INITIAL_LOTS: Lot[] = [
  // --- Casas do kit (7, uma por família) ---
  { id: "casa-1", street: "rua-praca-norte", number: 50, x: -39, z: -36.5, w: 14, d: 20, use: "residencial", facing: "S" },
  { id: "casa-2", street: "rua-praca-norte", number: 70, x: -11, z: -36.5, w: 14, d: 20, use: "residencial", facing: "S" },
  { id: "casa-3", street: "rua-praca-norte", number: 110, x: 67, z: -36.5, w: 14, d: 20, use: "residencial", facing: "S" },
  { id: "casa-4", street: "rua-praca-sul", number: 60, x: -39, z: 36.5, w: 14, d: 20, use: "residencial", facing: "N" },
  { id: "casa-5", street: "rua-praca-sul", number: 80, x: -19, z: 36.5, w: 14, d: 20, use: "residencial", facing: "N" },
  { id: "casa-6", street: "rua-praca-sul", number: 100, x: 71, z: 36.5, w: 14, d: 20, use: "residencial", facing: "N" },
  { id: "casa-7", street: "rua-praca-norte", number: 10, x: -84, z: -36.5, w: 14, d: 20, use: "residencial", facing: "S" },
  // --- Edifícios do kit (serviço/comércio) ---
  { id: "usina", street: "rua-palmeiras", number: 40, x: -152.5, z: -53, w: 20, d: 14, use: "serviço", facing: "W", name: "Usina de energia" },
  { id: "padaria", street: "rua-praca-norte", number: 90, x: 46, z: -36.5, w: 16, d: 20, use: "comercial", facing: "S", name: "Padaria" },
  { id: "mercado", street: "rua-praca-sul", number: 80, x: 48, z: 36.5, w: 20, d: 20, use: "comercial", facing: "N", name: "Mercado" },
  { id: "escola", street: "rua-praca-norte", number: 30, x: -61, z: -36.5, w: 18, d: 20, use: "serviço", facing: "S", name: "Escola" },
  { id: "posto", street: "rua-praca-sul", number: 40, x: -62, z: 36.5, w: 16, d: 20, use: "serviço", facing: "N", name: "Posto de Saúde" },
  { id: "oficina", street: "rua-acacias", number: 50, x: 110.5, z: -36.5, w: 16, d: 20, use: "comercial", facing: "W", name: "Oficina" },
  // --- Praça central (40 × 30 m) ---
  { id: "praca", street: "rua-praca-norte", number: 1, x: 0, z: 0, w: 40, d: 30, use: "praça", facing: "S", name: "Praça Central" },
  // --- Lotes vazios (reserva para o crescimento, Fase D) ---
  { id: "lote-vazio-1", street: "rua-ipes", number: 30, x: -109, z: -36.5, w: 14, d: 20, use: "vazio", facing: "E" },
  { id: "lote-vazio-2", street: "rua-palmeiras", number: 30, x: -155, z: -35.5, w: 14, d: 20, use: "vazio", facing: "W" },
  { id: "lote-vazio-3", street: "rua-acacias", number: 70, x: 109, z: 36.5, w: 14, d: 20, use: "vazio", facing: "W" },
  { id: "lote-vazio-4", street: "rua-jacarandas", number: 70, x: 155, z: 36.5, w: 14, d: 20, use: "vazio", facing: "E" },
  { id: "lote-vazio-5", street: "rua-flores", number: 50, x: -39, z: -87.5, w: 14, d: 20, use: "vazio", facing: "S" },
  { id: "lote-vazio-6", street: "rua-sul", number: 80, x: 45, z: 87.5, w: 14, d: 20, use: "vazio", facing: "N" },
];

/** Grade viva de lotes (cópia do kit — nunca o `INITIAL_LOTS` em si). */
export const lots: Lot[] = INITIAL_LOTS.map((lot) => ({ ...lot }));

/** Revisão da grade: sobe a cada mutação (quarteirão novo, renomeio de
 *  obra) e zera no reset — `createWorld` só reconstrói a grade de
 *  navegação quando há algo a desfazer (sem isso, cada mundo novo
 *  pagava um rebuild de ~480 mil células à toa). */
let lotsRevision = 0;

/** A grade saiu do kit inicial (há mutação a desfazer no próximo mundo)? */
export function lotsAreDirty(): boolean {
  return lotsRevision !== 0;
}

/**
 * Restaura a grade de lotes do kit inicial (correção pós-revisão da
 * Fase F): descarta lotes novos abertos e desfaz renomeios de obra.
 * Preserva a referência do array (quem importa `lots` continua vendo
 * a grade atual). Quem chama também deve reconstruir a grade de
 * navegação (`rebuildNavigationGrid`).
 */
export function resetLots(): void {
  lots.length = 0;
  for (const lot of INITIAL_LOTS) lots.push({ ...lot });
  lotsRevision = 0;
}

/** Sítios de recurso fora do núcleo (5–10 min a pé do centro): a fazenda
 *  planta/colhe comida, a mata dá madeira e a pedreira dá pedra. Ficam nas
 *  faixas entre as ruas externas e a borda da cidade, sem cruzar nenhuma rua. */
export const resourceSites: ResourceSite[] = [
  { id: "fazenda", kind: "fazenda", name: "Fazenda", x: 140, z: 139, w: 40, d: 18 },
  { id: "mata", kind: "mata", name: "Mata", x: -140, z: -139, w: 40, d: 18 },
  { id: "pedreira", kind: "pedreira", name: "Pedreira", x: 140, z: -139, w: 40, d: 18 },
];

/** Kit inicial do modelo final (§3 do PLANO-FINAL.md): 20 pessoas em
 *  7 famílias, 7 casas e estes 10 edifícios/sítios — nada além disso no dia 1.
 *  Zero faculdade, hospital e prefeitura. */
export const STARTER_KIT: StarterKit = {
  people: 20,
  families: 7,
  houses: 7,
  buildings: ["usina", "padaria", "mercado", "escola", "posto", "oficina", "fazenda", "mata", "pedreira", "praca"],
};

/** Os 10 edifícios/sítios do kit (lotes + sítios de recurso). */
export function starterKitBuildings(): Array<Lot | ResourceSite> {
  return STARTER_KIT.buildings.map((id) => lotById(id) ?? siteById(id)!);
}

/** Lote pelo id (undefined fora da grade). */
export function lotById(id: string): Lot | undefined {
  return lots.find((lot) => lot.id === id);
}

/** Sítio de recurso pelo id (undefined fora dos sítios). */
export function siteById(id: string): ResourceSite | undefined {
  return resourceSites.find((site) => site.id === id);
}

/** Lotes vazios reservados para o crescimento (Fase D). */
export function emptyLots(): Lot[] {
  return lots.filter((lot) => lot.use === "vazio");
}

// --- Expansão da grade (Fase D, PLANO-FINAL §7.3) ---

/**
 * Abrir um quarteirão novo (Fase D): quando os lotes vazios reservados
 * acabam, a cidade cresce ocupando as faixas livres entre as ruas que JÁ
 * existem — banda norte externa (z = −87,5, de frente para a Rua das
 * Flores), banda norte interna (−36,5, Praça Norte), banda sul interna
 * (36,5, Praça Sul) e banda sul externa (87,5, Rua do Sul). A rua e a
 * calçada existem ANTES da primeira casa da banda — nunca depois: só
 * entram lotes que dão de frente para uma rua existente, com a porta na
 * calçada dela. Os lotes novos têm 14 × 20 m como os do kit e passam a
 * existir no `lots` (o mesmo array que o pathfinding, o cliente e os
 * testes leem) — quem chama precisa reconstruir a grade de navegação
 * (`rebuildNavigationGrid` em shared/navigation.ts) depois de abrir.
 * Dentro do núcleo de 400 × 300 m cabem no máximo as 4 bandas; quando
 * nenhuma banda tem vaga, a cidade está cheia no mapa atual (crescer
 * para fora do núcleo é tema futuro, não desta fase).
 */
const NEW_BLOCK_BANDS: Array<{ z: number; facing: Facing; street: string }> = [
  { z: -87.5, facing: "S", street: "rua-flores" },
  { z: -36.5, facing: "S", street: "rua-praca-norte" },
  { z: 36.5, facing: "N", street: "rua-praca-sul" },
  { z: 87.5, facing: "N", street: "rua-sul" },
];

/** Centros-x candidatos numa banda (passo de 23 m, como a grade do kit). */
const NEW_BLOCK_X_CENTERS = [
  -183, -160, -137, -114, -91, -68, -45, -22, 1, 24, 47, 70, 93, 116, 139, 162, 185,
];

/** Um lote 14 × 20 m neste centro caberia sem cruzar rua nem outro lote? */
function newBlockSlotFree(x: number, z: number): boolean {
  const candidate = { x, z, w: 14, d: 20 };
  // Longe do corredor das ruas norte–sul (pista + calçada = 11 m; o lote
  // precisa de 7 m de meia-largura + 5,5 m de meio-corredor).
  for (const street of streets) {
    if (street.axis === "z" && Math.abs(x - street.at) < STREET_HALF_CORRIDOR_M + 7) return false;
  }
  // Sem sobrepor lote ou sítio de recurso existente.
  for (const other of [...lots, ...resourceSites]) {
    if (rectsOverlap(candidate, other)) return false;
  }
  return true;
}

/** Vagas livres por banda (para o teste e o HUD): quantos lotes cabem. */
export function freeBlockSlots(): Array<{ z: number; count: number }> {
  return NEW_BLOCK_BANDS.map((band) => ({
    z: band.z,
    count: NEW_BLOCK_X_CENTERS.filter((x) => newBlockSlotFree(x, band.z)).length,
  }));
}

/**
 * Abre o próximo quarteirão: até `maxLots` lotes vazios novos na banda
 * com mais vagas livres (desempate: banda mais ao norte). Retorna os lotes
 * criados (vazios, sem casa) — a primeira casa deles só vem por projeto
 * da Fase D. Sem vaga em nenhuma banda, retorna [] (cidade cheia).
 */
export function openNewBlock(maxLots = 6): Lot[] {
  const bands = NEW_BLOCK_BANDS
    .map((band) => ({
      band,
      slots: NEW_BLOCK_X_CENTERS.filter((x) => newBlockSlotFree(x, band.z)),
    }))
    .sort((a, b) => b.slots.length - a.slots.length || a.band.z - b.band.z);
  const best = bands[0];
  if (!best || best.slots.length === 0) return [];
  const created: Lot[] = [];
  const startIndex = lots.filter((lot) => lot.id.startsWith("lote-novo-")).length + 1;
  for (const x of best.slots.slice(0, maxLots)) {
    const lot: Lot = {
      id: `lote-novo-${startIndex + created.length}`,
      street: best.band.street,
      number: Math.round(100 + x),
      x,
      z: best.band.z,
      w: 14,
      d: 20,
      use: "vazio",
      facing: best.band.facing,
    };
    lots.push(lot);
    created.push(lot);
  }
  if (created.length > 0) lotsRevision += 1;
  return created;
}

/**
 * Próximo lote vazio livre para um projeto (Fase D): o primeiro lote
 * reservado sem obra; sem ele, abre-se um quarteirão novo e usa-se o
 * primeiro lote dele; sem vaga nem quarteirão, undefined (cidade cheia).
 * `claimedLotIds` são os lotes já reservados por obras em andamento.
 */
export function nextEmptyLotForProject(claimedLotIds: ReadonlySet<string>): Lot | undefined {
  const free = emptyLots().find((lot) => !claimedLotIds.has(lot.id));
  if (free) return free;
  const opened = openNewBlock();
  return opened.find((lot) => !claimedLotIds.has(lot.id));
}

/** Renomeia um lote para o id da construção que vai ocupá-lo (Fase D):
 *  o lote vazio "lote-vazio-1" vira "casa-8" (ou "hospital") quando a obra
 *  é encomendada — assim `houseLotById`/`lotById` continuam resolvendo a
 *  casa e o prédio pelo próprio id, como no kit. */
export function renameLotForConstruction(lotId: string, newId: string, name?: string): Lot | undefined {
  const lot = lotById(lotId);
  if (!lot) return undefined;
  lot.id = newId;
  if (name !== undefined) lot.name = name;
  lotsRevision += 1;
  return lot;
}

/** Lotes de casas do kit (uma por família). */
export function houseLots(): Lot[] {
  return lots.filter((lot) => lot.use === "residencial");
}

/** Todas as posições de casa possíveis: as 7 do kit. */
export function allHouseLots() {
  return houseLots();
}

/** Posição (porta/footprint) de uma casa pelo id. */
export function houseLotById(id: string) {
  return lotById(id);
}

/** A rua de um lote (a rua da frente, onde fica a porta). */
export function streetForLot(lot: Lot): Street | undefined {
  return streetById(lot.street);
}

/** Ponto (x, z) está dentro do corredor de alguma rua (pista + calçadas)? */
export function isOnStreet(x: number, z: number): boolean {
  return streets.some((street) => {
    if (street.axis === "x") {
      return Math.abs(z - street.at) <= STREET_HALF_CORRIDOR_M && x >= street.from && x <= street.to;
    }
    return Math.abs(x - street.at) <= STREET_HALF_CORRIDOR_M && z >= street.from && z <= street.to;
  });
}

/** Ponto (x, z) está na calçada (corredor da rua fora da pista)? */
export function isOnSidewalk(x: number, z: number): boolean {
  return streets.some((street) => {
    if (street.axis === "x") {
      const offset = Math.abs(z - street.at);
      return offset > STREET_WIDTH_M / 2 && offset <= STREET_HALF_CORRIDOR_M && x >= street.from && x <= street.to;
    }
    const offset = Math.abs(x - street.at);
    return offset > STREET_WIDTH_M / 2 && offset <= STREET_HALF_CORRIDOR_M && z >= street.from && z <= street.to;
  });
}

/** Dois retângulos (centro + tamanhos) se sobrepõem? */
export function rectsOverlap(
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number },
): boolean {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.z - b.z) * 2 < a.d + b.d;
}

/** Nenhum lote se sobrepõe a outro lote nem a sítio de recurso. */
export function lotsOverlap(): Array<[string, string]> {
  const rects: Array<{ id: string; x: number; z: number; w: number; d: number }> = [
    ...lots,
    ...resourceSites,
  ];
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      if (rectsOverlap(rects[i], rects[j])) pairs.push([rects[i].id, rects[j].id]);
    }
  }
  return pairs;
}

/**
 * Layout compatível com o resto do código: medidas em metros, praça
 * central, escola e os 9 locais de trabalho do kit (usina, padaria,
 * mercado, escola, posto, oficina, fazenda, mata, pedreira). Sem
 * faculdade, hospital, prefeitura, vilas ou condomínios no dia 1.
 */
export const cityLayout = {
  width: CITY_WIDTH_M,
  depth: CITY_DEPTH_M,
  plaza: { x: 0, z: 0, w: 40, d: 30 },
  /** Escola (kit inicial): 1 sala, 1 turma, 08:00–12:00. */
  school: { id: "escola", name: "Escola", x: -61, z: -36.5, color: 0x5dade2 },
  factories: [
    { id: "usina", name: "Usina de energia", x: -152.5, z: -53, color: 0xf1c40f },
    { id: "padaria", name: "Padaria", x: 46, z: -36.5, color: 0xe67e22 },
    { id: "mercado", name: "Mercado", x: 48, z: 36.5, color: 0x2ecc71 },
    { id: "escola", name: "Escola", x: -61, z: -36.5, color: 0x5dade2 },
    { id: "posto", name: "Posto de Saúde", x: -62, z: 36.5, color: 0xe74c3c },
    { id: "oficina", name: "Oficina", x: 110.5, z: -36.5, color: 0x8d6e63 },
    { id: "fazenda", name: "Fazenda", x: 140, z: 139, color: 0x7cb342 },
    { id: "mata", name: "Mata", x: -140, z: -139, color: 0x2e7d32 },
    { id: "pedreira", name: "Pedreira", x: 140, z: -139, color: 0x95a5a6 },
  ],
  houses: [
    { id: "casa-1", x: -39, z: -36.5 }, { id: "casa-2", x: -11, z: -36.5 },
    { id: "casa-3", x: 67, z: -36.5 }, { id: "casa-4", x: -39, z: 36.5 },
    { id: "casa-5", x: -19, z: 36.5 }, { id: "casa-6", x: 71, z: 36.5 },
    { id: "casa-7", x: -84, z: -36.5 },
  ],
} as const;

export type FactoryLayout = (typeof cityLayout.factories)[number];
export type HouseLayout = (typeof cityLayout.houses)[number];

/** Tamanho construído de um lote: casa 8×10 m; praça só tem a fonte
 *  (6×6 m) no meio — o resto da praça é caminhável; demais lotes, o
 *  edifício ocupa o lote menos 2 m de recuo de cada lado. */
export function buildingSizeForLot(lot: Lot): { w: number; d: number } {
  if (lot.use === "residencial") return { w: HOUSE_FOOTPRINT.w, d: HOUSE_FOOTPRINT.d };
  if (lot.use === "praça") return { w: 6, d: 6 };
  return { w: Math.max(6, lot.w - 4), d: Math.max(6, lot.d - 4) };
}

/** Porta de um lote: centro do lado que dá para a rua, 1 m para fora
 *  do lote — no meio da calçada. */
export function doorForLot(lot: Lot): { x: number; z: number } {
  const facing: Facing = lot.facing;
  if (facing === "S") return { x: lot.x, z: lot.z + lot.d / 2 + 1 };
  if (facing === "N") return { x: lot.x, z: lot.z - lot.d / 2 - 1 };
  if (facing === "E") return { x: lot.x + lot.w / 2 + 1, z: lot.z };
  return { x: lot.x - lot.w / 2 - 1, z: lot.z };
}

/** Porta de uma fábrica/loja do kit pelo id. Sítios de recurso não são lotes:
 *  a porta fica 1 m fora da borda do sítio, do lado voltado para o centro da
 *  cidade — o trabalho acontece na borda, e a porta nunca pode cair dentro
 *  do sítio (o fallback antigo `{x, z+1}` deixava o trabalhador "dentro do
 *  prédio" ao sair do trabalho). */
export const factoryDoor = (factory: { id: string; x: number; z: number }) => {
  const lot = lotById(factory.id);
  if (lot) return doorForLot(lot);
  const site = siteById(factory.id);
  if (site) return { x: site.x, z: site.z + (site.z > 0 ? -site.d / 2 - 1 : site.d / 2 + 1) };
  return { x: factory.x, z: factory.z + 1 };
};
export const schoolDoor = () => doorForLot(lotById("escola")!);
/** Vaga no pátio da escola para cada estudante presente (visível no mapa):
 *  na calçada em frente à escola, em fileira. */
export const schoolYardSlot = (index: number) => ({
  x: cityLayout.school.x - 6 + (index % 5) * 3,
  z: schoolDoor().z,
});
export const houseDoor = (house: { id: string; x: number; z: number }) => {
  const lot = lotById(house.id);
  return lot ? doorForLot(lot) : { x: house.x, z: house.z - 2 };
};
/** Porta de qualquer moradia do kit (a casa é o lote). */
export const homeDoor = (lot: { id: string; x: number; z: number }) => houseDoor(lot);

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
  const footprints: BuildingFootprint[] = [];
  for (const lot of lots) {
    if (lot.use === "vazio") continue; // terreno baldio: caminhável até construir
    const size = buildingSizeForLot(lot);
    footprints.push({
      id: lot.id, x: lot.x, z: lot.z,
      halfWidth: size.w / 2, halfDepth: size.d / 2,
    });
  }
  // Sítios de recurso: a área inteira é obstáculo (o trabalho acontece na borda).
  for (const site of resourceSites) {
    footprints.push({
      id: site.id, x: site.x, z: site.z,
      halfWidth: site.w / 2, halfDepth: site.d / 2,
    });
  }
  return footprints;
}

/** Vaga de trabalho dentro de um local de trabalho: dentro da pegada do
 *  edifício, em fileira — o trabalhador "entra" pela porta e ocupa o posto. */
export const machineSlot = (factory: { x: number; z: number }, index: number) => ({
  x: factory.x + (index % 2 === 0 ? -2 : 2),
  z: factory.z + Math.floor(index / 2) * 3,
});

/** Posição de uma pessoa dentro da própria casa (Fase B): dentro da pegada
 *  da casa (8×10 m), com um canto por membro da família — ninguém divide o
 *  mesmo ponto nem dentro de casa. */
export const homeInteriorSlot = (lot: Lot, memberIndex: number): { x: number; z: number } => {
  const offsets = [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]];
  const [dx, dz] = offsets[memberIndex % offsets.length];
  return { x: lot.x + dx, z: lot.z + dz };
};

/** Pegadas só dos prédios de lote (casas, comércio, serviço e a fonte da
 *  praça) — sem os sítios de recurso, que são área aberta de trabalho, não
 *  prédio. Fonte única do "dentro de prédio" da Fase B: quem está fora
 *  (location city/plaza) nunca cai aqui dentro; quem está dentro tem
 *  insideId igual ao do prédio. */
export function lotBuildingFootprints(): BuildingFootprint[] {
  return buildingFootprints().filter((footprint) => lotById(footprint.id) !== undefined);
}

/** Ponto (x, z) está dentro da pegada de algum prédio de lote? */
export function isInsideLotBuilding(x: number, z: number, margin = 0): boolean {
  return lotBuildingFootprints().some((footprint) =>
    Math.abs(x - footprint.x) <= footprint.halfWidth + margin
    && Math.abs(z - footprint.z) <= footprint.halfDepth + margin);
}

/** Ponto (x, z) está dentro de algum lote (qualquer uso, menos a praça)?
 *  O miolo do lote não é caminho: a Fase B proíbe atalho por dentro dele —
 *  só rua, calçada, praça e o vão da porta são caminháveis. */
export function isInsideLot(x: number, z: number): boolean {
  return lots.some((lot) => lot.use !== "praça"
    && Math.abs(x - lot.x) <= lot.w / 2 && Math.abs(z - lot.z) <= lot.d / 2);
}

/** Todas as portas da cidade (lotes + sítios de recurso): o vão de 1 m
 *  ao redor de cada porta é caminhável — é o que liga a rua ao edifício. */
export function allDoors(): Array<{ id: string; x: number; z: number }> {
  const doors: Array<{ id: string; x: number; z: number }> = [];
  for (const lot of lots) {
    if (lot.use === "vazio" || lot.use === "praça") continue;
    doors.push({ id: lot.id, ...doorForLot(lot) });
  }
  for (const site of resourceSites) {
    doors.push({ id: site.id, ...factoryDoor(site) });
  }
  return doors;
}

/** Fila de um edifício (Fase B): posições marcadas no chão da calçada em
 *  frente à porta, 0,9 m uma da outra (mais que os 0,7 m mínimos entre
 *  pessoas), slot 0 na frente, junto à porta. Mercado e padaria têm fila
 *  de clientes; a escola tem fila de alunos (os `schoolYardSlot` antigos,
 *  com 3 m entre vagas, viram a fila da escola). */
export function queueSlotsFor(buildingId: string): Array<{ x: number; z: number }> {
  if (buildingId === "mercado") {
    const door = doorForLot(lotById("mercado")!);
    return [1, 2, 3, 4].map((step) => ({ x: door.x + step * 0.9, z: door.z }));
  }
  if (buildingId === "padaria") {
    const door = doorForLot(lotById("padaria")!);
    return [1, 2, 3].map((step) => ({ x: door.x - step * 0.9, z: door.z }));
  }
  if (buildingId === "escola") {
    return [0, 1, 2, 3].map((index) => schoolYardSlot(index));
  }
  return [];
}

/** Caminhos internos da praça (Fase B): cruz de passeio de 2 m de largura
 *  ligando as quatro bordas — é por onde se anda dentro da praça; fora
 *  deles, a grama da praça também é caminhável, mas o caminho custa menos. */
export function plazaPaths(): Array<{ x: number; z: number; w: number; d: number }> {
  const { x, z, w, d } = cityLayout.plaza;
  return [
    { x, z, w, d: 2 },
    { x, z, w: 2, d },
  ];
}

/** Ponto (x, z) está sobre um caminho interno da praça? */
export function isOnPlazaPath(x: number, z: number): boolean {
  return plazaPaths().some((path) =>
    Math.abs(x - path.x) <= path.w / 2 && Math.abs(z - path.z) <= path.d / 2);
}
