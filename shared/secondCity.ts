// Segunda cidade (Fase 7, RF-26/RF-27; v0.43.0).
// Regras puras e determinísticas: nada aqui toca o mundo nem o relógio.
// A segunda cidade nasce na Ilha da Gaivota quando a cidade principal já
// tem gente e moradia suficientes — demanda, não desbloqueio: 1 ano de
// cidade, 18 moradores vivos e 30 dias seguidos com pelo menos 85% das
// vagas de moradia ocupadas (v0.65.0: antes era "nenhuma vaga", o que a
// construção absorvia antes do gatilho disparar). Depois de fundada,
// moradores podem migrar para lá de barco (rolagem rara por pessoa) e
// migrantes podem chegar de barco quando há vaga e trabalho na cidade
// principal. Comércio entre cidades fica para a próxima fatia.

import type { ItemId, Resident } from "./types";
import type { SecondaryIslandSummary } from "./terrain";
import { SECONDARY_ISLAND_CENTER_X, SECONDARY_ISLAND_CENTER_Z } from "./terrain";
import { dateFromAbsoluteDay, MONTH_DAYS } from "./calendar";

export type SecondCitySpecialization = "industrial" | "agricola" | "turistica" | "residencial";

export const SECOND_CITY_SPECIALIZATION_LABELS: Record<SecondCitySpecialization, string> = {
  industrial: "industrial",
  agricola: "agrícola",
  turistica: "turística",
  residencial: "residencial",
};

export interface SecondCity {
  id: "segunda-cidade";
  name: string;
  specialization: SecondCitySpecialization;
  /** Dia absoluto da fundação. */
  foundedDay: number;
  /** Moradores vivendo lá (fundadores + saídas − chegadas + nascimentos). */
  population: number;
  /** Nomes dos fundadores, na ordem da escolha. */
  founders: string[];
  /** Casas do povoado (começa com 1; cresce com a população, v0.45.0). */
  houses: number;
  /** Migrantes que chegaram de barco à cidade principal. */
  migrantsIn: number;
  /** Moradores que migraram da cidade principal para lá. */
  migrantsOut: number;
  /** Nascimentos no povoado desde a fundação (v0.45.0). */
  births: number;
  /** Dia em que o povoado ganhou um mercado (3 casas; v0.45.0). */
  marketDay?: number;
  /** Dia em que o povoado ganhou uma escolinha (6 casas; v0.45.0). */
  schoolDay?: number;
  /** Prefeito atual do povoado — primeiro fundador na fundação, depois
   *  rodízio entre os fundadores a cada mandato (v0.46.0). */
  mayorName: string;
  /** Dia em que o prefeito atual assumiu (v0.46.0). */
  mayorSinceDay: number;
  /** Tesouraria do povoado em R$ — imposto menos manutenção (v0.46.0). */
  treasury: number;
  /** Imposto total arrecadado pelo povoado desde a fundação (v0.46.0). */
  taxCollectedTotal: number;
  /** Eleições já realizadas no povoado (v0.46.0). */
  electionsHeld: number;
  /** Estoque de produtos regionais que o povoado tem para vender à cidade
   *  principal (minério, carvão e metal; v0.47.0). A importação do barco
   *  só sai até este estoque — o povoado não vende o que não produziu. */
  productionStock: Partial<Record<ItemId, number>>;
  /** Receita total das vendas do povoado à cidade principal (v0.47.0):
   *  vai para a tesouraria do povoado a cada chegada do barco. */
  salesRevenueTotal: number;
  /** Demanda acumulada do ciclo atual (v0.50.0): pontos por
   *  especialização, somados a cada chegada do barco a partir do que o
   *  povoado de fato comprou (unidades entregues × peso do item no
   *  catálogo de exportação). Zera a cada revisão anual. */
  tradeDemand: Partial<Record<SecondCitySpecialization, number>>;
  /** Dia em que a especialização atual passou a valer (v0.50.0):
   *  fundação na primeira vez, revisão anual nas mudanças. */
  specializationSinceDay: number;
  /** Quantas vezes a especialização já mudou desde a fundação (v0.50.0). */
  specializationChanges: number;
  /** Última decisão do conselho sobre a vocação (v0.52.0): dia da revisão,
   *  vencedor, votos por especialização, se o prefeito desempatou e quanto
   *  a transição custou (0 quando a vocação não mudou). Só existe depois
   *  da primeira revisão anual com demanda mínima no ciclo. */
  lastSpecializationVote?: {
    day: number;
    winner: SecondCitySpecialization;
    votes: Partial<Record<SecondCitySpecialization, number>>;
    mayorTiebreak: boolean;
    costPaid: number;
  };
  /** Total já gasto pela tesouraria do povoado em transições de vocação
   *  (v0.52.0): cada mudança aprovada pelo conselho custa
   *  `specializationTransitionCostFor` (v0.55.0: base R$ 200 + R$ 10 por
   *  morador + R$ 20 por casa) — sem esse gasto a vocação não muda,
   *  então a tesouraria passa a financiar a mudança de vocação. */
  specializationTransitionCostTotal: number;
  /** Transição de vocação em andamento (v0.54.0): a mudança aprovada pelo
   *  conselho não é instantânea — é uma obra cuja duração escala com o
   *  tamanho do povoado (v0.56.0: base 24 dias + 1 dia/5 moradores + 1
   *  dia/casa, teto 60). Durante a transição a
   *  vocação antiga continua valendo (produção semanal, prédio e viés de
   *  profissão do migrante); a nova só passa a valer no dia da entrega
   *  (startedDay + durationDays). Só existe entre a aprovação e a entrega. */
  specializationTransition?: {
    from: SecondCitySpecialization;
    to: SecondCitySpecialization;
    startedDay: number;
    durationDays: number;
  };
  /** Obra em andamento no povoado (v0.53.0): id da obra e o dia em que
   *  começou — uma obra por vez, paga pela tesouraria na largada. */
  currentWork?: {
    id: SettlementWorkId;
    startedDay: number;
  };
  /** Obras já concluídas no povoado, na ordem em que foram entregues
   *  (v0.53.0): o cliente desenha cada uma no pátio do povoado. */
  worksBuilt?: SettlementWorkId[];
  /** Total já gasto pela tesouraria do povoado em obras (v0.53.0). */
  worksSpentTotal?: number;
  /** Quantas obras o povoado já concluiu desde a fundação (v0.53.0). */
  worksBuiltTotal?: number;
  /** Serviços do povoado ativos neste mês (v0.57.0): ids do catálogo
   *  `SETTLEMENT_SERVICES` — a assinatura é mensal, paga pela tesouraria
   *  no dia 1º, e o serviço só continua se a tesouraria cobrir o custo
   *  do mês. O cliente acende os lampiões do povoado à noite quando a
   *  iluminação pública está ativa. */
  services?: SettlementServiceId[];
  /** Total já gasto pela tesouraria do povoado em serviços mensais (v0.57.0). */
  servicesSpentTotal?: number;
}

/** Dia mínimo de cidade para fundar a segunda (1 ano simulado). */
export const SECOND_CITY_MIN_DAY = 365;
/** Moradores vivos mínimos na cidade principal para fundar a segunda. */
export const SECOND_CITY_MIN_POPULATION = 18;
/** Fundadores levados na fundação (mínimo 2, máximo 4). */
export const SECOND_CITY_FOUNDERS_MIN = 2;
export const SECOND_CITY_FOUNDERS_MAX = 4;
/** Janela de idade dos fundadores/migrantes (adultos jovens). */
export const FOUNDER_MIN_AGE = 18;
export const FOUNDER_MAX_AGE = 40;
/** Rolagem de saída: 1 dia a cada 3650 por morador adulto vivo. */
export const MIGRATION_OUT_ROLL_DAYS = 3650;
/** Rolagem de chegada: 1 dia a cada 1825 (quando há vaga). */
export const MIGRATION_IN_ROLL_DAYS = 1825;
/** Moradores por casa do povoado da segunda cidade (v0.45.0). */
export const SECOND_CITY_HOUSE_CAPACITY = 4;
/** Teto de casas do povoado: 12 casas abrigam até 48 moradores (v0.45.0). */
export const SECOND_CITY_MAX_HOUSES = 12;
/** Rolagem de nascimento no povoado: ~2% da população por ano (v0.45.0). */
export const SECOND_CITY_BIRTH_ROLL_DAYS = 18250;
/** Casas para abrir um mercado no povoado (v0.45.0). */
export const SECOND_CITY_MARKET_HOUSES = 3;
/** Casas para abrir uma escolinha no povoado (v0.45.0). */
export const SECOND_CITY_SCHOOL_HOUSES = 6;
/** Mandato do prefeito do povoado: 4 anos simulados (v0.46.0). */
export const SECOND_CITY_MAYOR_TERM_DAYS = 1460;
/** Imposto mensal do povoado: R$ 15 por morador (v0.46.0). */
export const SECOND_CITY_TAX_PER_RESIDENT_PER_MONTH = 15;
/** Manutenção mensal do povoado: R$ 10 por casa (v0.46.0). */
export const SECOND_CITY_UPKEEP_PER_HOUSE_PER_MONTH = 10;
/** Teto de vereadores do conselho do povoado (v0.46.0). */
export const SECOND_CITY_COUNCIL_MAX = 5;

/**
 * Chave da segunda cidade (correção pós-revisão da Fase F, PLANO-FINAL
 * §2.2/§13): segunda cidade e comércio entre cidades ficam para depois
 * da 1.4.0 — no modelo final, `advanceDay` NÃO chama nenhum dos avanços
 * do povoado enquanto esta flag estiver desligada. O código continua
 * inteiro (funções exportadas, testadas diretamente); só o motor diário
 * não o aciona. A varredura de balanceamento liga a flag só na variante
 * B, que exercita o povoado de propósito. Para religar no jogo, trocar
 * para `true` aqui (fase própria, com decisão do Isaac).
 */
export let SECOND_CITY_ENABLED = false;

/** Liga/desliga a segunda cidade no motor diário (testes usam para a variante B). */
export function setSecondCityEnabled(value: boolean): void {
  SECOND_CITY_ENABLED = value;
}

// ---------------------------------------------------------------------------
// Especialização regional (v0.47.0, Fase 7, RF-27): a especialização deixa
// de ser só um rótulo de preço e passa a produzir. O povoado produz por
// semana os insumos que vende à cidade principal — a industrial produz
// mais (e o único metal), a agrícola produz minério e carvão em volume
// médio, a residencial produz pouco e a turística quase não produz (ela
// consome: é a que mais paga por aparelhos e veículos no comércio). A
// produção escala com o povoado (+1 lote a cada 10 moradores) e o estoque
// acumula até 3 semanas de produção — acima disso o povoado não estoca.
// ---------------------------------------------------------------------------

/** Produção semanal base do povoado (unidades), por especialização. */
export const REGIONAL_PRODUCTION_BASE: Record<SecondCitySpecialization, Partial<Record<ItemId, number>>> = {
  industrial: { ore: 14, coal: 12, metal: 8 },
  agricola: { ore: 10, coal: 8 },
  turistica: { ore: 4, coal: 4 },
  residencial: { ore: 6, coal: 6 },
};

/** Itens que o povoado produz (o comércio só importa o que está aqui). */
export const REGIONAL_PRODUCTION_ITEMS: ItemId[] = ["ore", "coal", "metal"];

/** Semanas de produção que o estoque do povoado acumula, no máximo. */
export const SETTLEMENT_STOCK_CAP_WEEKS = 3;

/** Lotes de produção por semana: 1 lote a cada 10 moradores do povoado. */
export function productionLotsFor(population: number): number {
  if (!Number.isFinite(population) || population <= 0) return 1;
  return 1 + Math.floor(Math.floor(population) / 10);
}

/** Produção semanal do povoado (unidades por item), por especialização e população. */
export function weeklyProductionFor(
  specialization: SecondCitySpecialization,
  population: number,
): Partial<Record<ItemId, number>> {
  const base = REGIONAL_PRODUCTION_BASE[specialization] ?? REGIONAL_PRODUCTION_BASE.residencial;
  const lots = productionLotsFor(population);
  const production: Partial<Record<ItemId, number>> = {};
  for (const item of REGIONAL_PRODUCTION_ITEMS) {
    const units = base[item];
    if (units) production[item] = units * lots;
  }
  return production;
}

/** Teto do estoque do povoado (unidades por item): 3 semanas de produção. */
export function settlementStockCapFor(
  specialization: SecondCitySpecialization,
  population: number,
): Partial<Record<ItemId, number>> {
  const weekly = weeklyProductionFor(specialization, population);
  const cap: Partial<Record<ItemId, number>> = {};
  for (const item of REGIONAL_PRODUCTION_ITEMS) {
    const units = weekly[item];
    if (units) cap[item] = units * SETTLEMENT_STOCK_CAP_WEEKS;
  }
  return cap;
}

/**
 * Repõe o estoque do povoado com uma semana de produção, respeitando o
 * teto de 3 semanas por item. Devolve um estoque novo (não muta o dado).
 */
export function replenishSettlementStock(
  stock: Partial<Record<ItemId, number>>,
  specialization: SecondCitySpecialization,
  population: number,
): Partial<Record<ItemId, number>> {
  const weekly = weeklyProductionFor(specialization, population);
  const cap = settlementStockCapFor(specialization, population);
  const next: Partial<Record<ItemId, number>> = {};
  for (const item of REGIONAL_PRODUCTION_ITEMS) {
    const current = Number.isFinite(stock[item]) && (stock[item] ?? 0) > 0 ? Math.floor(stock[item]!) : 0;
    const topped = current + (weekly[item] ?? 0);
    const limit = cap[item] ?? 0;
    if (topped > 0) next[item] = Math.min(topped, limit);
  }
  return next;
}

/** Total de unidades no estoque regional do povoado. */
export function settlementStockTotalFor(stock: Partial<Record<ItemId, number>> | undefined): number {
  if (!stock) return 0;
  return REGIONAL_PRODUCTION_ITEMS.reduce(
    (sum, item) => sum + (Number.isFinite(stock[item]) && (stock[item] ?? 0) > 0 ? Math.floor(stock[item]!) : 0),
    0,
  );
}

/** Rótulo do prédio de produção do povoado, por especialização. */
export const PRODUCTION_BUILDING_LABELS: Record<SecondCitySpecialization, string> = {
  industrial: "galpão",
  agricola: "celeiro",
  turistica: "pousada",
  residencial: "depósito",
};

/** Posição do prédio de produção do povoado, a oeste do pátio sul (v0.47.0):
 *  livre das casinhas (fileiras em z=11 e z=20), do mercado (0, 15.5), da
 *  escolinha (-24, 27) e da prefeitura (24, 27). */
export const SETTLEMENT_PRODUCTION_SPOT: readonly [number, number] = [-30, 27];

/**
 * Posições das casas do povoado na Ilha da Gaivota (v0.45.0): duas fileiras
 * de 6 casinhas ao redor do centro do povoado, [dx, dz] em unidades a partir
 * do centro da ilha — o cliente desenha só as `houses` primeiras.
 */
export const SETTLEMENT_HOUSE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-30, 11], [-18, 11], [-6, 11], [6, 11], [18, 11], [30, 11],
  [-30, 20], [-18, 20], [-6, 20], [6, 20], [18, 20], [30, 20],
];
/** Posição do mercado do povoado, entre as duas fileiras (v0.45.0). */
export const SETTLEMENT_MARKET_SPOT: readonly [number, number] = [0, 15.5];
/** Posição da escolinha do povoado, ao sul do pátio (v0.45.0). */
export const SETTLEMENT_SCHOOL_SPOT: readonly [number, number] = [-24, 27];
/** Posição da prefeitura do povoado, no canto sudeste do pátio (v0.46.0):
 *  livre das casinhas (fileiras em z=11 e z=20), do mercado (0, 15.5) e da
 *  escolinha (-24, 27). */
export const SETTLEMENT_TOWNHALL_SPOT: readonly [number, number] = [24, 27];

/**
 * Âncora do barco no povoado (v0.49.0, RF-27): ponta oeste do píer do
 * povoado, que o cliente desenha centrado em (centerX − 58, centerZ + 20)
 * com 10u de comprimento — a ponta fica em centerX − 63, já sobre o mar
 * (a elipse de areia da ilha começa em centerX − 60). É o destino da rota
 * do barco de comércio (`shared/boat.ts`).
 */
export function settlementBoatAnchor(): { x: number; z: number } {
  return { x: SECONDARY_ISLAND_CENTER_X - 62, z: SECONDARY_ISLAND_CENTER_Z + 20 };
}

function hashId(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

const SECOND_CITY_NAMES = [
  "Porto das Gaivotas",
  "Vila Maré Alta",
  "Porto do Farol",
  "Vila da Gaivota",
];

/** Nome da segunda cidade, determinístico pela seed do mundo. */
export function secondCityNameFor(seed: number): string {
  if (!Number.isFinite(seed)) return SECOND_CITY_NAMES[0];
  return SECOND_CITY_NAMES[hashId(`segunda-cidade:${Math.floor(seed)}`) % SECOND_CITY_NAMES.length];
}

/**
 * Especialização da segunda cidade pelo terreno da Ilha da Gaivota:
 * pico alto → turística; lago grande → agrícola; muito lote plano →
 * residencial; resto → industrial. Determinística pela seed.
 */
export function specializationForIsland(
  island: SecondaryIslandSummary,
  lakeKm2: number,
): SecondCitySpecialization {
  if (island.peakMeters >= 250) return "turistica";
  if (lakeKm2 >= 2) return "agricola";
  if (island.buildablePercent >= 60) return "residencial";
  return "industrial";
}

/** Há vaga em alguma casa construída? (ocupação viva abaixo da capacidade). */
export function hasHousingVacancy(
  residents: Array<Pick<Resident, "alive" | "homeId">>,
  houses: Array<{ id: string; capacity: number }>,
): boolean {
  const occupancy = new Map<string, number>();
  for (const resident of residents) {
    if (!resident.alive) continue;
    occupancy.set(resident.homeId, (occupancy.get(resident.homeId) ?? 0) + 1);
  }
  return houses.some((house) => (occupancy.get(house.id) ?? 0) < house.capacity);
}

/** Ocupação mínima das moradias para contar pressão de fundação (v0.65.0,
 *  Fase 7, RF-27): 85% das vagas ocupadas. Abaixo disso a cidade ainda
 *  tem fôlego — a pressão só conta quando as casas estão quase cheias. */
export const SECOND_CITY_OCCUPANCY_THRESHOLD = 0.85;
/** Dias seguidos com ocupação ≥85% para fundar a segunda cidade (v0.65.0):
 *  30 dias (um mês simulado de aperto). Um pico de um dia não funda nada;
 *  a pressão precisa se sustentar — e zera se a ocupação cair abaixo do
 *  limiar (nova casa pronta, morte ou saída de moradores). */
export const SECOND_CITY_PRESSURE_DAYS = 30;

/** Ocupação das moradias construídas: moradores vivos / vagas totais
 *  (0 sem capacidade — sem casa construída não há pressão nenhuma). */
export function housingOccupancyRatioFor(alivePopulation: number, totalCapacity: number): number {
  if (!Number.isFinite(alivePopulation) || !Number.isFinite(totalCapacity)) return 0;
  if (totalCapacity <= 0) return 0;
  return Math.max(0, Math.floor(alivePopulation)) / Math.floor(totalCapacity);
}

/** Condições de fundação (v0.65.0): 1 ano, 18 vivos, ocupação ≥85% das
 *  vagas sustentada por 30 dias seguidos, ainda sem segunda cidade. O
 *  gatilho antigo ("nenhuma vaga") nunca disparava no mundo padrão porque
 *  a construção abria lote no mesmo dia em que as casas enchiam; com 85%
 *  a fundação acontece antes do esgotamento total, mas continua exigindo
 *  gente de verdade, fundadores elegíveis (regra de `pickFounders`, fora
 *  daqui) e a travessia de barco — nada nasce do nada. */
export function secondCityDueToday(args: {
  day: number;
  alivePopulation: number;
  occupancyRatio: number;
  pressureDays: number;
  hasSecondCity: boolean;
}): boolean {
  if (args.hasSecondCity) return false;
  if (!Number.isFinite(args.day) || args.day < SECOND_CITY_MIN_DAY) return false;
  if (args.alivePopulation < SECOND_CITY_MIN_POPULATION) return false;
  if (!Number.isFinite(args.occupancyRatio) || args.occupancyRatio < SECOND_CITY_OCCUPANCY_THRESHOLD) return false;
  if (!Number.isFinite(args.pressureDays) || Math.floor(args.pressureDays) < SECOND_CITY_PRESSURE_DAYS) return false;
  return true;
}

/**
 * Fundadores: adultos vivos de 18–40 anos, solteiros primeiro, depois os
 * mais jovens, desempate por id. Retorna até FOUNDERS_MAX ids; menos que
 * FOUNDERS_MIN significa que a fundação não acontece neste dia.
 */
export function pickFounders(
  residents: Array<Pick<Resident, "id" | "alive" | "ageYears" | "partnerId">>,
  maxCount: number = SECOND_CITY_FOUNDERS_MAX,
): string[] {
  const eligible = residents
    .filter((resident) => resident.alive
      && resident.ageYears >= FOUNDER_MIN_AGE
      && resident.ageYears <= FOUNDER_MAX_AGE)
    .sort((a, b) => {
      const aPartner = a.partnerId ? 1 : 0;
      const bPartner = b.partnerId ? 1 : 0;
      if (aPartner !== bPartner) return aPartner - bPartner;
      if (a.ageYears !== b.ageYears) return a.ageYears - b.ageYears;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  return eligible.slice(0, Math.max(0, Math.floor(maxCount))).map((resident) => resident.id);
}

/** Rolagem determinística de saída: este morador migra hoje? */
export function migrationOutDueToday(residentId: string, day: number): boolean {
  if (!residentId || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${residentId}:migration-out`) + Math.floor(day) * 211) % MIGRATION_OUT_ROLL_DAYS === 0;
}

/** Rolagem determinística de chegada: um migrante chega de barco hoje? */
export function migrationInDueToday(seed: number, day: number): boolean {
  if (!Number.isFinite(seed) || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${Math.floor(seed)}:migration-in`) + Math.floor(day) * 229) % MIGRATION_IN_ROLL_DAYS === 0;
}

/** Idade do migrante que chega (20–35 anos), determinística por seed+dia. */
export function migrantAgeFor(seed: number, day: number): number {
  return 20 + (hashId(`${Math.floor(seed)}:migrant-age:${Math.floor(day)}`) % 16);
}

/**
 * Profissão do migrante que chega (v0.47.0: enviesada pela especialização
 * do povoado — a industrial forma mais técnicos, a turística traz mais
 * ajudantes de serviço e nunca técnico, a agrícola traz mais ajudantes;
 * a residencial mantém a distribuição original). Sem especialização, usa
 * a residencial — o comportamento antigo não muda.
 */
export function migrantProfessionFor(
  seed: number,
  day: number,
  specialization: SecondCitySpecialization = "residencial",
): "ajudante" | "operador" | "tecnico" {
  const roll = hashId(`${Math.floor(seed)}:migrant-profession:${Math.floor(day)}`) % 5;
  if (specialization === "industrial") {
    if (roll >= 3) return "tecnico";
    if (roll >= 1) return "operador";
    return "ajudante";
  }
  if (specialization === "agricola") {
    if (roll === 4) return "tecnico";
    if (roll === 3) return "operador";
    return "ajudante";
  }
  if (specialization === "turistica") {
    if (roll >= 3) return "operador";
    return "ajudante";
  }
  if (roll === 4) return "tecnico";
  if (roll >= 2) return "operador";
  return "ajudante";
}

/** Dinheiro que o migrante traz (R$ 100–399), determinístico por seed+dia. */
export function migrantMoneyFor(seed: number, day: number): number {
  return 100 + (hashId(`${Math.floor(seed)}:migrant-money:${Math.floor(day)}`) % 300);
}

/**
 * Casas que o povoado precisa para abrigar a população (v0.45.0): 1 casa
 * para cada 4 moradores, no mínimo 1 e no máximo 12 — acima de 48 moradores
 * o povoado não cresce mais sem outra solução de moradia.
 */
export function housesForPopulation(population: number): number {
  if (!Number.isFinite(population) || population <= 0) return 1;
  return Math.min(
    SECOND_CITY_MAX_HOUSES,
    Math.max(1, Math.ceil(Math.floor(population) / SECOND_CITY_HOUSE_CAPACITY)),
  );
}

/** O povoado já tem mercado? (a partir de 3 casas, v0.45.0). */
export function hasSettlementMarket(houses: number): boolean {
  return Number.isFinite(houses) && houses >= SECOND_CITY_MARKET_HOUSES;
}

/** O povoado já tem escolinha? (a partir de 6 casas, v0.45.0). */
export function hasSettlementSchool(houses: number): boolean {
  return Number.isFinite(houses) && houses >= SECOND_CITY_SCHOOL_HOUSES;
}

/**
 * Rolagem determinística de nascimento no povoado (v0.45.0): nasce 1 morador
 * quando o hash do dia cai dentro da população — ~2% da população por ano.
 * Passo 211 é coprimo com o ciclo de 18250 dias, então cada população tem
 * exatamente `population` acertos por ciclo. Sem moradia livre não nasce.
 * Na v0.57.0 o multiplicador de nascimentos dos serviços do povoado
 * (festa ×2, saúde ×1,5) amplia o limiar — com ×2, a mesma população tem
 * exatamente o dobro de acertos por ciclo.
 */
export function secondCityBirthDueToday(
  seed: number,
  day: number,
  population: number,
  birthMultiplier = 1,
): boolean {
  if (!Number.isFinite(seed) || !Number.isFinite(day) || day < 1) return false;
  if (!Number.isFinite(population) || population < 2) return false;
  if (population >= SECOND_CITY_MAX_HOUSES * SECOND_CITY_HOUSE_CAPACITY) return false;
  const multiplier = typeof birthMultiplier === "number" && Number.isFinite(birthMultiplier) && birthMultiplier > 0
    ? birthMultiplier : 1;
  const threshold = Math.min(
    SECOND_CITY_BIRTH_ROLL_DAYS,
    Math.floor(Math.floor(population) * multiplier),
  );
  return (hashId(`${Math.floor(seed)}:second-city-birth`) + Math.floor(day) * 211)
    % SECOND_CITY_BIRTH_ROLL_DAYS < threshold;
}

/** Rolagem determinística extra de chegada de migrante (v0.57.0): quando a
 *  festa do povoado ou a merenda da escolinha estão ativas, o barco traz
 *  migrante também no dia desta rolagem — passo 251 é coprimo com o ciclo
 *  de 1825 dias, então há exatamente 1 acerto por ciclo, em dia diferente
 *  da rolagem normal (passo 229) na imensa maioria das seeds. */
export function migrationInBoostDueToday(seed: number, day: number): boolean {
  if (!Number.isFinite(seed) || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${Math.floor(seed)}:migration-in-boost`) + Math.floor(day) * 251) % MIGRATION_IN_ROLL_DAYS === 0;
}

// ---------------------------------------------------------------------------
// Governo local (v0.46.0, Fase 7, RF-27): prefeito com mandato de 4 anos em
// rodízio entre os fundadores, imposto mensal por morador, manutenção mensal
// por casa e conselho de até 5 vereadores. O povoado se governa sozinho —
// sem interferência da cidade principal — e a tesouraria nunca fica
// negativa: a manutenção é paga até o limite do caixa.
// ---------------------------------------------------------------------------

/** Prefeito do mandato `termIndex` (0 = fundação): rodízio entre os fundadores. */
export function mayorForTerm(founders: string[], termIndex: number): string {
  if (!Array.isArray(founders) || founders.length === 0) return "";
  const index = Math.floor(termIndex);
  if (!Number.isFinite(index) || index < 0) return founders[0];
  return founders[index % founders.length];
}

/** Dia da próxima eleição: fundação + (eleições já feitas + 1) × mandato. */
export function nextElectionDay(foundedDay: number, electionsHeld: number): number {
  if (!Number.isFinite(foundedDay) || foundedDay < 1) return Number.POSITIVE_INFINITY;
  const held = Number.isFinite(electionsHeld) && electionsHeld >= 0 ? Math.floor(electionsHeld) : 0;
  return Math.floor(foundedDay) + (held + 1) * SECOND_CITY_MAYOR_TERM_DAYS;
}

/** É dia de eleição no povoado? (dia exato do fim do mandato). */
export function electionDueToday(foundedDay: number, electionsHeld: number, day: number): boolean {
  if (!Number.isFinite(day) || day < 1) return false;
  return Math.floor(day) === nextElectionDay(foundedDay, electionsHeld);
}

/** Imposto mensal do povoado: R$ 15 por morador vivo. */
export function monthlyTaxFor(population: number): number {
  if (!Number.isFinite(population) || population <= 0) return 0;
  return Math.floor(population) * SECOND_CITY_TAX_PER_RESIDENT_PER_MONTH;
}

/** Manutenção mensal do povoado: R$ 10 por casa construída. */
export function monthlyUpkeepFor(houses: number): number {
  if (!Number.isFinite(houses) || houses <= 0) return 0;
  return Math.floor(houses) * SECOND_CITY_UPKEEP_PER_HOUSE_PER_MONTH;
}

/** Vereadores do conselho: 1 a cada 10 moradores, até 5. */
export function councilSizeFor(population: number): number {
  if (!Number.isFinite(population) || population < 10) return 0;
  return Math.min(SECOND_CITY_COUNCIL_MAX, Math.floor(Math.floor(population) / 10));
}

// ---------------------------------------------------------------------------
// Especialização dinâmica (v0.50.0, Fase 7, RF-27): a especialização deixa
// de ser fixa pelo terreno da fundação e passa a acompanhar o que o povoado
// de fato compra da cidade principal. Cada chegada do barco soma demanda
// por especialização (unidades entregues × peso do item no catálogo de
// exportação — o mesmo multiplicador de preço, então o que o povoado paga
// mais caro pesa mais). Uma vez por ano, na revisão, o povoado muda de
// especialização quando outra lidera com folga: precisa de pelo menos um
// barco cheio de demanda no ciclo (24 pontos) e de superar a especialização
// atual em 10% — sem isso, a vocação não balança por uma viagem atípica.
// A produção semanal, o prédio do povoado e o viés de profissão do
// migrante passam a seguir a especialização vigente, não a da fundação.
// ---------------------------------------------------------------------------

/** Revisão da especialização: 1 vez por ano simulado. */
export const SPECIALIZATION_REVIEW_INTERVAL_DAYS = 365;
/** Demanda mínima no ciclo para a revisão poder mudar a especialização
 *  (um barco cheio de carga). */
export const SPECIALIZATION_MIN_DEMAND = 24;
/** Margem para a mudança: a líder precisa superar a atual em 10% — o
 *  bastante para o comércio misto do ano manter a vocação (metal e
 *  componentes juntos dão à agrícola só ~4% a mais que à industrial) e
 *  para um ano dominado por um só tipo de carga virar a vocação (metal
 *  puxa a agrícola, aparelhos puxam a turística, componentes puxam a
 *  industrial). */
export const SPECIALIZATION_CHANGE_MARGIN = 1.1;

/** Ordem fixa de desempate entre especializações empatadas em demanda. */
export const SPECIALIZATION_ORDER: readonly SecondCitySpecialization[] = [
  "industrial",
  "agricola",
  "turistica",
  "residencial",
];

/**
 * Peso de demanda de cada item por especialização: espelha o catálogo de
 * exportação (`shared/trade.ts`) — o item que uma especialização paga mais
 * caro conta mais para ela. Itens fora de qualquer catálogo não geram
 * demanda (o povoado não os compra).
 */
export const TRADE_DEMAND_WEIGHTS: Record<ItemId, Partial<Record<SecondCitySpecialization, number>>> = {
  ore: {},
  coal: {},
  energy: { industrial: 0.9 },
  metal: { industrial: 1, agricola: 1.15, turistica: 0.9 },
  components: { industrial: 1.1, agricola: 1, residencial: 1 },
  vehicles: { turistica: 1.2, residencial: 1.1 },
  gadgets: { agricola: 1.1, turistica: 1.3, residencial: 1.2 },
  madeira: { industrial: 1, residencial: 1.1 },
  pedra: { industrial: 1 },
  comida: { agricola: 1.1, residencial: 1 },
  pao: { residencial: 1.1, turistica: 1 },
};

/** Demanda total acumulada no ciclo (soma de todas as especializações). */
export function totalTradeDemandFor(
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
): number {
  if (!demand) return 0;
  return SPECIALIZATION_ORDER.reduce((sum, specialization) => {
    const points = demand[specialization];
    return sum + (typeof points === "number" && Number.isFinite(points) && points > 0 ? points : 0);
  }, 0);
}

/**
 * Soma a demanda de uma carga entregue ao povoado (unidades que chegaram
 * de fato, após a perda da tempestade). Devolve uma demanda nova (não
 * muta a recebida) e arredonda os pontos a 1 casa decimal.
 */
export function accumulateTradeDemand(
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
  exports: Array<{ item: ItemId; units: number }>,
): Partial<Record<SecondCitySpecialization, number>> {
  const next: Partial<Record<SecondCitySpecialization, number>> = {};
  for (const specialization of SPECIALIZATION_ORDER) {
    const current = demand?.[specialization];
    if (typeof current === "number" && Number.isFinite(current) && current > 0) {
      next[specialization] = Math.round(current * 10) / 10;
    }
  }
  for (const lot of exports) {
    if (!lot || !Number.isFinite(lot.units) || lot.units <= 0) continue;
    const weights = TRADE_DEMAND_WEIGHTS[lot.item];
    if (!weights) continue;
    for (const specialization of SPECIALIZATION_ORDER) {
      const weight = weights[specialization];
      if (!weight) continue;
      const added = Math.floor(lot.units) * weight;
      next[specialization] = Math.round(((next[specialization] ?? 0) + added) * 10) / 10;
    }
  }
  return next;
}

/** É dia de revisão anual da especialização? (a cada 365 dias contados do
 *  dia em que a especialização atual passou a valer). */
export function specializationReviewDueToday(specializationSinceDay: number, day: number): boolean {
  if (!Number.isFinite(specializationSinceDay) || !Number.isFinite(day)) return false;
  const since = Math.floor(specializationSinceDay);
  const current = Math.floor(day);
  if (since < 1 || current <= since) return false;
  return (current - since) % SPECIALIZATION_REVIEW_INTERVAL_DAYS === 0;
}

/** Especialização com mais demanda no ciclo (desempate: a atual primeiro,
 *  depois a ordem fixa). Sem demanda, devolve a atual. */
export function bestSpecializationFor(
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
  current: SecondCitySpecialization,
): SecondCitySpecialization {
  let best = current;
  let bestScore = -1;
  for (const specialization of [current, ...SPECIALIZATION_ORDER.filter((item) => item !== current)]) {
    const points = demand?.[specialization];
    const score = typeof points === "number" && Number.isFinite(points) && points > 0 ? points : 0;
    if (score > bestScore) {
      best = specialization;
      bestScore = score;
    }
  }
  return best;
}

/** Demanda da especialização com mais pontos no ciclo (0 sem demanda). */
export function topTradeDemandFor(
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
): { specialization: SecondCitySpecialization; points: number } {
  let top: SecondCitySpecialization = "industrial";
  let points = 0;
  for (const specialization of SPECIALIZATION_ORDER) {
    const value = demand?.[specialization];
    const score = typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
    if (score > points) {
      top = specialization;
      points = score;
    }
  }
  return { specialization: top, points: Math.round(points * 10) / 10 };
}

/**
 * A revisão anual muda a especialização? Só com demanda mínima no ciclo e
 * com a líder superando a atual em 10% — uma viagem atípica não vira a
 * vocação do povoado. Com demanda zero na atual, qualquer líder com
 * demanda mínima muda (a vocação atual não tem procura nenhuma).
 */
export function shouldChangeSpecialization(
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
  current: SecondCitySpecialization,
): boolean {
  if (totalTradeDemandFor(demand) < SPECIALIZATION_MIN_DEMAND) return false;
  const best = bestSpecializationFor(demand, current);
  if (best === current) return false;
  const currentPoints = demand?.[current];
  const currentScore = typeof currentPoints === "number" && Number.isFinite(currentPoints) && currentPoints > 0
    ? currentPoints : 0;
  const bestPoints = demand?.[best];
  const bestScore = typeof bestPoints === "number" && Number.isFinite(bestPoints) && bestPoints > 0
    ? bestPoints : 0;
  return bestScore >= currentScore * SPECIALIZATION_CHANGE_MARGIN;
}

// ---------------------------------------------------------------------------
// Decisão do povoado (v0.52.0, Fase 7, RF-27): a revisão anual deixa de ser
// automática e passa pelo conselho do povoado. O prefeito vota junto com
// os vereadores — os fundadores, até o tamanho do conselho (no povoado
// pequeno, com menos de 10 moradores, o prefeito decide sozinho). Cada
// eleitor vota na especialização com mais demanda no ciclo, com um viés
// pessoal determinístico de 0–5 pontos por especialização (o hash do nome
// do eleitor + o dia): o viés não vira uma demanda forte, mas desempata
// votos próximos e faz o conselho divergir quando o comércio do ano está
// dividido. Ganha a especialização com mais votos; em empate, o voto do
// prefeito decide. A mudança aprovada ainda precisa da folga de demanda
// de `shouldChangeSpecialization` e custa da tesouraria do povoado o
// valor de `specializationTransitionCostFor` (v0.55.0: base de R$ 200
// mais R$ 10 por morador e R$ 20 por casa — reformar o prédio de
// produção e trocar o que o povoado vende fica mais caro conforme o
// povoado cresce) — sem caixa para a transição, a vocação fica até o
// povoado juntar o dinheiro.
// ---------------------------------------------------------------------------

/** Custo de uma transição de vocação, pago pela tesouraria do povoado
 *  (v0.55.0, Fase 7, RF-27): o custo fixo de R$ 200 das v0.52.0–v0.54.0
 *  virou a base de uma fórmula que escala com o tamanho do povoado — um
 *  povoado de 48 moradores e 12 casas paga R$ 920, quase 5× o povoado
 *  recém-fundado (R$ 250 com 3 moradores e 1 casa). A escala acompanha a
 *  arrecadação (R$ 15/morador/mês de imposto): no povoado máximo a
 *  transição custa ~1,5 mês de caixa líquido (imposto menos manutenção),
 *  então continua alcançável sem virar troco — e o povoado pequeno não
 *  fica travado anos juntando dinheiro para a primeira mudança. O valor
 *  é arredondado à dezena para o HUD e os eventos mostrarem número limpo.
 */
export const SPECIALIZATION_TRANSITION_BASE_COST = 200;
/** Custo da transição por morador do povoado (v0.55.0). */
export const SPECIALIZATION_TRANSITION_COST_PER_RESIDENT = 10;
/** Custo da transição por casa do povoado (v0.55.0). */
export const SPECIALIZATION_TRANSITION_COST_PER_HOUSE = 20;

/** Custo de uma transição de vocação para o tamanho atual do povoado
 *  (v0.55.0): base + R$ 10/morador + R$ 20/casa, arredondado à dezena.
 *  Entradas inválidas caem no custo base — a transição nunca fica
 *  gratuita nem com preço negativo. */
export function specializationTransitionCostFor(population: number, houses: number): number {
  const residents = typeof population === "number" && Number.isFinite(population)
    && population > 0 ? Math.floor(population) : 0;
  const homes = typeof houses === "number" && Number.isFinite(houses)
    && houses > 0 ? Math.floor(houses) : 0;
  const raw = SPECIALIZATION_TRANSITION_BASE_COST
    + SPECIALIZATION_TRANSITION_COST_PER_RESIDENT * residents
    + SPECIALIZATION_TRANSITION_COST_PER_HOUSE * homes;
  return Math.round(raw / 10) * 10;
}

/** Duração da obra de transição de vocação, em dias (v0.56.0): a mudança
 *  aprovada pelo conselho leva uma obra cuja duração escala com o tamanho
 *  do povoado — reformar o prédio de produção e trocar o que o povoado
 *  vende demora mais num povoado grande do que num povoado recém-fundado.
 *  A fórmula espelha a do custo (v0.55.0): base de 24 dias + 1 dia a cada
 *  5 moradores + 1 dia por casa, com teto de 60 dias. O povoado
 *  recém-fundado (3 moradores, 1 casa) leva 25 dias e o povoado no teto
 *  (48 moradores, 12 casas) leva 45 — a obra nunca vira um ano de espera
 *  nem um troco de poucos dias. A duração é fixada na aprovação e guardada
 *  no registro da transição: uma transição em andamento mantém a duração
 *  aprovada mesmo que o povoado cresça durante a obra. Durante a obra a
 *  vocação antiga continua valendo; a nova só passa a valer no dia da
 *  entrega (startedDay + durationDays). */
export const SPECIALIZATION_TRANSITION_BASE_DURATION_DAYS = 24;
/** Dias de obra de transição por cada 5 moradores do povoado (v0.56.0). */
export const SPECIALIZATION_TRANSITION_DURATION_PER_FIVE_RESIDENTS = 1;
/** Dias de obra de transição por casa do povoado (v0.56.0). */
export const SPECIALIZATION_TRANSITION_DURATION_PER_HOUSE = 1;
/** Teto da duração da obra de transição de vocação, em dias (v0.56.0). */
export const SPECIALIZATION_TRANSITION_MAX_DURATION_DAYS = 60;

/** Duração da obra de transição de vocação para o tamanho atual do
 *  povoado (v0.56.0): base de 24 dias + 1 dia a cada 5 moradores + 1 dia
 *  por casa, com teto de 60 dias. Entradas inválidas caem na duração base
 *  — a transição nunca fica instantânea nem sem prazo. */
export function specializationTransitionDurationFor(population: number, houses: number): number {
  const residents = typeof population === "number" && Number.isFinite(population)
    && population > 0 ? Math.floor(population) : 0;
  const homes = typeof houses === "number" && Number.isFinite(houses)
    && houses > 0 ? Math.floor(houses) : 0;
  const raw = SPECIALIZATION_TRANSITION_BASE_DURATION_DAYS
    + SPECIALIZATION_TRANSITION_DURATION_PER_FIVE_RESIDENTS * Math.floor(residents / 5)
    + SPECIALIZATION_TRANSITION_DURATION_PER_HOUSE * homes;
  return Math.min(SPECIALIZATION_TRANSITION_MAX_DURATION_DAYS, Math.max(
    SPECIALIZATION_TRANSITION_BASE_DURATION_DAYS, raw));
}

/** Progresso da transição de vocação, de 0 a 100% (v0.54.0): 0% no dia
 *  em que a obra começa, 100% no dia da entrega. Dia ou duração inválidos
 *  devolvem 0. */
export function specializationTransitionProgressFor(
  startedDay: number,
  day: number,
  durationDays: number,
): number {
  if (!Number.isFinite(startedDay) || !Number.isFinite(day) || !Number.isFinite(durationDays)
    || durationDays < 1) return 0;
  const elapsed = Math.floor(day) - Math.floor(startedDay);
  if (elapsed <= 0) return 0;
  if (elapsed >= Math.floor(durationDays)) return 100;
  return Math.round((elapsed / Math.floor(durationDays)) * 100);
}

/** A transição de vocação fica pronta hoje? (v0.54.0) Entrega no dia
 *  startedDay + durationDays — no dia anterior ainda está em obra. */
export function specializationTransitionCompleteToday(
  startedDay: number,
  day: number,
  durationDays: number,
): boolean {
  if (!Number.isFinite(startedDay) || !Number.isFinite(day) || !Number.isFinite(durationDays)
    || durationDays < 1) return false;
  return Math.floor(day) - Math.floor(startedDay) >= Math.floor(durationDays);
}

/** Eleitores da decisão: o prefeito primeiro, depois os fundadores, até
 *  o tamanho do conselho (mínimo 1 — o prefeito decide sozinho quando o
 *  povoado ainda não tem conselho). */
export function settlementVotersFor(
  founders: string[],
  mayorName: string,
  population: number,
): string[] {
  const seats = Math.max(1, councilSizeFor(population));
  const voters = [mayorName, ...(Array.isArray(founders) ? founders : []).filter((name) => name !== mayorName)];
  return voters.filter((name) => typeof name === "string" && name.length > 0).slice(0, seats);
}

/** Voto de um eleitor na revisão: a especialização com mais demanda no
 *  ciclo, somada a um viés pessoal determinístico de 0–5 pontos (hash do
 *  nome + especialização + dia). Determinístico: o mesmo eleitor, no mesmo
 *  dia, com a mesma demanda, vota sempre igual. */
export function voterVoteFor(
  voterId: string,
  day: number,
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
): SecondCitySpecialization {
  let best: SecondCitySpecialization = "industrial";
  let bestScore = -1;
  for (const specialization of SPECIALIZATION_ORDER) {
    const points = demand?.[specialization];
    const base = typeof points === "number" && Number.isFinite(points) && points > 0 ? points : 0;
    const bias = hashId(`${voterId}:${specialization}:${Math.floor(day)}`) % 6;
    const score = base + bias;
    if (score > bestScore) {
      best = specialization;
      bestScore = score;
    }
  }
  return best;
}

/** Apuração dos votos do conselho: quantos votos cada especialização recebeu. */
export function councilVotesFor(
  voters: string[],
  day: number,
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
): Partial<Record<SecondCitySpecialization, number>> {
  const votes: Partial<Record<SecondCitySpecialization, number>> = {};
  if (!Array.isArray(voters)) return votes;
  for (const voter of voters) {
    const choice = voterVoteFor(voter, day, demand);
    votes[choice] = (votes[choice] ?? 0) + 1;
  }
  return votes;
}

/** Resultado da decisão do conselho: vencedor, apuração e se o prefeito
 *  desempatou (o voto dele decide o empate quando está entre os líderes;
 *  se o prefeito votou fora do empate, desempata a ordem fixa). */
export interface SpecializationDecision {
  winner: SecondCitySpecialization;
  votes: Partial<Record<SecondCitySpecialization, number>>;
  mayorTiebreak: boolean;
}

export function specializationDecisionFor(
  voters: string[],
  mayorName: string,
  day: number,
  demand: Partial<Record<SecondCitySpecialization, number>> | undefined,
): SpecializationDecision {
  const votes = councilVotesFor(voters, day, demand);
  let top = 0;
  for (const specialization of SPECIALIZATION_ORDER) {
    top = Math.max(top, votes[specialization] ?? 0);
  }
  const leaders = SPECIALIZATION_ORDER.filter((specialization) => (votes[specialization] ?? 0) === top);
  if (leaders.length === 1) {
    return { winner: leaders[0], votes, mayorTiebreak: false };
  }
  const mayorVote = voterVoteFor(mayorName, day, demand);
  if (leaders.includes(mayorVote)) {
    return { winner: mayorVote, votes, mayorTiebreak: true };
  }
  return { winner: leaders[0], votes, mayorTiebreak: false };
}

/** A tesouraria do povoado cobre o custo de transição de vocação para o
 *  tamanho atual do povoado? (v0.55.0: o custo escala com moradores e
 *  casas — ver `specializationTransitionCostFor`.) */
export function canAffordSpecializationTransition(
  treasury: number,
  population: number,
  houses: number,
): boolean {
  return typeof treasury === "number" && Number.isFinite(treasury)
    && treasury >= specializationTransitionCostFor(population, houses);
}

/** Resumo legível de uma apuração: "2 industrial, 1 agrícola". */
export function specializationVoteSummaryFor(
  votes: Partial<Record<SecondCitySpecialization, number>> | undefined,
): string {
  if (!votes) return "sem votos";
  const parts: string[] = [];
  for (const specialization of SPECIALIZATION_ORDER) {
    const count = votes[specialization];
    if (typeof count === "number" && Number.isFinite(count) && count > 0) {
      parts.push(`${Math.floor(count)} ${SECOND_CITY_SPECIALIZATION_LABELS[specialization]}`);
    }
  }
  return parts.length > 0 ? parts.join(", ") : "sem votos";
}

// ---------------------------------------------------------------------------
// Obras do povoado (v0.53.0, Fase 7, RF-27): a tesouraria do povoado passa
// a financiar obras — o imposto que sobra depois da manutenção vira
// melhoria visível no povoado. O catálogo é fixo e construído em ordem
// (uma obra por vez): poço, praça, ponte de madeira, mercado coberto,
// farol e estrada de terra. Cada obra tem custo (pago pela tesouraria na
// largada), duração em dias e um requisito de tamanho do povoado (casas,
// e mercado aberto para o mercado coberto). Sem caixa para a próxima obra,
// o povoado espera — sem evento e sem dívida: a tesouraria nunca fica
// negativa. A obra em andamento não trava o resto do povoado (o comércio,
// o governo e o crescimento continuam) e, quando pronta, aparece no
// cliente no pátio do povoado.
// ---------------------------------------------------------------------------

/** Ids das obras que o povoado pode construir, na ordem do catálogo. */
export type SettlementWorkId =
  | "poco"
  | "praca"
  | "ponte"
  | "mercado-coberto"
  | "farol"
  | "estrada";

/** Definição de uma obra do povoado: custo, duração e requisito. */
export interface SettlementWorkDefinition {
  id: SettlementWorkId;
  label: string;
  /** Artigo do rótulo ("o poço", "a praça") para as mensagens do jogo. */
  article: "o" | "a";
  /** Custo em R$, pago pela tesouraria no dia em que a obra começa. */
  cost: number;
  /** Duração da obra em dias (entrega no dia startedDay + durationDays). */
  durationDays: number;
  /** Casas mínimas no povoado para começar a obra. */
  minHouses: number;
  /** Exige o mercado aberto no povoado (3 casas, v0.45.0). */
  requiresMarket?: boolean;
}

/** Catálogo de obras do povoado, na ordem em que são construídas. */
export const SETTLEMENT_WORKS: readonly SettlementWorkDefinition[] = [
  { id: "poco", label: "poço", article: "o", cost: 150, durationDays: 5, minHouses: 1 },
  { id: "praca", label: "praça", article: "a", cost: 250, durationDays: 7, minHouses: 3 },
  { id: "ponte", label: "ponte de madeira", article: "a", cost: 400, durationDays: 10, minHouses: 4 },
  { id: "mercado-coberto", label: "mercado coberto", article: "o", cost: 600, durationDays: 12, minHouses: 3, requiresMarket: true },
  { id: "farol", label: "farol", article: "o", cost: 800, durationDays: 14, minHouses: 6 },
  { id: "estrada", label: "estrada de terra", article: "a", cost: 500, durationDays: 8, minHouses: 5 },
];

/** Posição de cada obra no povoado, [dx, dz] em unidades a partir do centro
 *  da ilha: poço, praça e ponte no pátio sul (z=27, livres da escolinha em
 *  -24, da produção em -30 e da prefeitura em 24); o mercado coberto fica
 *  sobre o mercado (0, 15.5); o farol no canto sudeste (36, 27); a estrada
 *  é a faixa de terra entre as duas fileiras de casinhas (z=15.5). */
export const SETTLEMENT_WORK_SPOTS: Record<SettlementWorkId, readonly [number, number]> = {
  poco: [12, 27],
  praca: [0, 27],
  ponte: [-12, 27],
  "mercado-coberto": [0, 15.5],
  farol: [36, 27],
  estrada: [0, 15.5],
};

/** Definição de uma obra pelo id (undefined para id desconhecido). */
export function settlementWorkFor(id: string | undefined): SettlementWorkDefinition | undefined {
  if (typeof id !== "string") return undefined;
  return SETTLEMENT_WORKS.find((work) => work.id === id);
}

/** Rótulo de uma obra pelo id ("obra" para id desconhecido). */
export function settlementWorkLabelFor(id: string | undefined): string {
  return settlementWorkFor(id)?.label ?? "obra";
}

/** A próxima obra do catálogo: a primeira ainda não construída nem em
 *  andamento cujo requisito de tamanho o povoado já cumpre. Sem obra
 *  disponível (catálogo esgotado ou povoado pequeno demais), undefined. */
export function nextSettlementWorkFor(args: {
  houses: number;
  marketDay?: number;
  worksBuilt?: readonly string[];
  currentWorkId?: string;
}): SettlementWorkDefinition | undefined {
  const built = new Set(Array.isArray(args.worksBuilt) ? args.worksBuilt : []);
  const houses = Number.isFinite(args.houses) && args.houses >= 0 ? Math.floor(args.houses) : 0;
  for (const work of SETTLEMENT_WORKS) {
    if (built.has(work.id)) continue;
    if (args.currentWorkId === work.id) continue;
    if (houses < work.minHouses) continue;
    if (work.requiresMarket && args.marketDay === undefined) continue;
    return work;
  }
  return undefined;
}

/** A tesouraria do povoado cobre o custo da obra? */
export function canAffordSettlementWork(treasury: number, work: SettlementWorkDefinition): boolean {
  return typeof treasury === "number" && Number.isFinite(treasury) && treasury >= work.cost;
}

/** Progresso da obra em andamento, 0–100% (arredondado, com teto). */
export function settlementWorkProgressFor(startedDay: number, day: number, durationDays: number): number {
  if (!Number.isFinite(startedDay) || !Number.isFinite(day) || !Number.isFinite(durationDays)) return 0;
  if (durationDays <= 0) return 100;
  const elapsed = Math.floor(day) - Math.floor(startedDay);
  if (elapsed <= 0) return 0;
  return Math.min(100, Math.round((elapsed / Math.floor(durationDays)) * 100));
}

/** A obra em andamento termina hoje? (entrega no dia startedDay + duração). */
export function settlementWorkCompleteToday(startedDay: number, day: number, durationDays: number): boolean {
  if (!Number.isFinite(startedDay) || !Number.isFinite(day) || !Number.isFinite(durationDays)) return false;
  if (durationDays <= 0) return true;
  return Math.floor(day) >= Math.floor(startedDay) + Math.floor(durationDays);
}

/** Resumo legível das obras prontas: "poço, praça" (ou "nenhuma obra"). */
export function settlementWorksSummaryFor(worksBuilt: readonly string[] | undefined): string {
  if (!Array.isArray(worksBuilt) || worksBuilt.length === 0) return "nenhuma obra";
  const labels = worksBuilt
    .map((id) => settlementWorkFor(id)?.label)
    .filter((label): label is string => typeof label === "string");
  return labels.length > 0 ? labels.join(", ") : "nenhuma obra";
}

// ---------------------------------------------------------------------------
// Serviços do povoado (v0.57.0, Fase 7, RF-27): a tesouraria do povoado
// passa a financiar serviços mensais — o imposto que sobra depois da
// manutenção e das obras vira vida no povoado. A assinatura é mensal e
// paga no dia 1º, na ordem de prioridade do catálogo (o povoado pequeno
// com caixa curto fica com o posto de saúde antes da festa): quem está
// ativo e a tesouraria cobre continua; quem está ativo e a tesouraria não
// cobre é cancelado com evento; quem não está ativo e a tesouraria cobre
// é contratado. Sem caixa, o povoado espera — sem evento e sem dívida: a
// tesouraria nunca fica negativa. Os serviços têm efeito de verdade:
// festa dobra os nascimentos e atrai mais migrantes, saúde aumenta os
// nascimentos em 50%, merenda atrai mais migrantes (exige a escolinha),
// estrada tira o atraso de chuva do barco de comércio e iluminação
// acende os lampiões do povoado à noite no cliente.
// ---------------------------------------------------------------------------

/** Ids dos serviços que o povoado pode assinar, na ordem de prioridade. */
export type SettlementServiceId =
  | "saude"
  | "festa"
  | "merenda"
  | "estrada"
  | "iluminacao";

/** Definição de um serviço do povoado: custo mensal e efeito. O custo
 *  escala com o tamanho do povoado (v0.58.0, Fase 7, 14ª entrega): a base
 *  cobre o serviço em si e `perResident`/`perHouse` cobrem o atendimento
 *  de cada morador ou a manutenção de cada casa — o povoado pequeno paga
 *  perto da base e o povoado no teto paga quase o dobro. */
export interface SettlementServiceDefinition {
  id: SettlementServiceId;
  label: string;
  /** Artigo do rótulo ("o posto de saúde", "a festa") para as mensagens. */
  article: "o" | "a";
  /** Custo mensal base em R$, pago pela tesouraria no dia 1º. */
  monthlyCost: number;
  /** Custo extra por morador do povoado por mês (R$). */
  perResident?: number;
  /** Custo extra por casa construída do povoado por mês (R$). */
  perHouse?: number;
  /** Exige a escolinha aberta no povoado (6 casas, v0.45.0). */
  requiresSchool?: boolean;
  /** O que o serviço faz, em uma frase, para o HUD. */
  effect: string;
}

/** Catálogo de serviços do povoado, na ordem de prioridade do pagamento
 *  mensal: saúde primeiro (o povoado com caixa curto fica com o posto
 *  antes da festa), depois festa, merenda, estrada e iluminação. */
export const SETTLEMENT_SERVICES: readonly SettlementServiceDefinition[] = [
  { id: "saude", label: "posto de saúde", article: "o", monthlyCost: 200, perResident: 10, effect: "nascimentos +50% no povoado" },
  { id: "festa", label: "festa do povoado", article: "a", monthlyCost: 120, perResident: 5, effect: "nascimentos ×2 e mais migrantes de barco · festa dias 15–16 de cada mês" },
  { id: "merenda", label: "merenda da escolinha", article: "a", monthlyCost: 100, perResident: 5, requiresSchool: true, effect: "escolinha com merenda: nascimentos +50% e mais migrantes de barco" },
  { id: "estrada", label: "manutenção da estrada", article: "a", monthlyCost: 80, perHouse: 10, effect: "o barco não atrasa com chuva · estrada compactada no povoado" },
  { id: "iluminacao", label: "iluminação pública", article: "a", monthlyCost: 60, perHouse: 5, effect: "lampiões acesos no povoado à noite" },
];

/** Posições dos lampiões do povoado (v0.57.0), [dx, dz] em unidades a partir
 *  do centro da ilha: na faixa entre as duas fileiras de casinhas (z=15.5),
 *  fora do mercado e da estrada (0, 15.5), das casinhas (fileiras em z=11
 *  e z=20), da escolinha, da prefeitura e do prédio de produção. O cliente
 *  só mostra os lampiões quando a iluminação pública está ativa. */
export const SETTLEMENT_LAMP_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-36, 15.5], [-18, 15.5], [18, 15.5], [36, 15.5],
];

/** Definição de um serviço pelo id (undefined para id desconhecido). */
export function settlementServiceFor(id: string | undefined): SettlementServiceDefinition | undefined {
  if (typeof id !== "string") return undefined;
  return SETTLEMENT_SERVICES.find((service) => service.id === id);
}

/** Rótulo de um serviço pelo id ("serviço" para id desconhecido). */
export function settlementServiceLabelFor(id: string | undefined): string {
  return settlementServiceFor(id)?.label ?? "serviço";
}

/** O serviço está ativo no povoado? (lista inválida ou ausente = não). */
export function hasSettlementService(
  services: readonly string[] | undefined,
  id: SettlementServiceId,
): boolean {
  return Array.isArray(services) && services.includes(id);
}

/** Qualidade da escolinha do povoado (v0.59.0): sem escolinha aberta,
 *  escolinha simples, ou escolinha com merenda — a merenda só conta
 *  quando o serviço está ativo E a escolinha já existe (`schoolDay`
 *  definido, 6 casas). A merenda sem escolinha não faz nada. */
export type SettlementSchoolQuality = "sem escola" | "escola" | "escola com merenda";

export function settlementSchoolQualityFor(
  services: readonly string[] | undefined,
  schoolDay: number | undefined,
): SettlementSchoolQuality {
  if (schoolDay === undefined) return "sem escola";
  return hasSettlementService(services, "merenda") ? "escola com merenda" : "escola";
}

/** Multiplicador de nascimentos do povoado pelos serviços ativos (v0.57.0,
 *  estendido na v0.59.0): festa ×2, saúde ×1,5 e merenda com escolinha
 *  ×1,5 — multiplicativos, então festa + saúde + merenda com escolinha
 *  dão ×4,5. A merenda sem escolinha (`schoolDay` ausente) não conta:
 *  o serviço nem chega a ficar ativo sem a escolinha, mas o parâmetro
 *  protege a regra pura contra saves antigos. Sem serviço ativo, 1. */
export function settlementBirthMultiplierFor(
  services: readonly string[] | undefined,
  schoolDay?: number,
): number {
  let multiplier = 1;
  if (hasSettlementService(services, "festa")) multiplier *= 2;
  if (hasSettlementService(services, "saude")) multiplier *= 1.5;
  if (settlementSchoolQualityFor(services, schoolDay) === "escola com merenda") multiplier *= 1.5;
  return multiplier;
}

/** Estado da estrada de terra do povoado (v0.60.0): sem a obra, não há
 *  estrada; com a obra e sem o serviço, é terra batida sem manutenção;
 *  com a obra E a manutenção ativa, a estrada fica compactada — o
 *  cliente mostra a faixa mantida (superfície clara, trilhos de roda e
 *  pedras de borda) e o barco não atrasa com chuva. Quando o serviço é
 *  cancelado por falta de caixa, a estrada volta a ser de terra. */
export type SettlementRoadState = "sem-estrada" | "terra" | "mantida";

export function settlementRoadStateFor(args: {
  worksBuilt?: readonly string[];
  services?: readonly string[];
}): SettlementRoadState {
  const built = Array.isArray(args?.worksBuilt) ? args.worksBuilt : [];
  if (!built.includes("estrada")) return "sem-estrada";
  return hasSettlementService(args?.services, "estrada") ? "mantida" : "terra";
}

/** Rótulo legível do estado da estrada, para o HUD. */
export function settlementRoadLabelFor(state: SettlementRoadState | string | undefined): string {
  if (state === "mantida") return "mantida (manutenção ativa)";
  if (state === "terra") return "de terra (sem manutenção)";
  return "ainda não construída";
}

/** Festa do povoado (v0.59.0): todo mês, nos dias 15 e 16 — data e duração
 *  fixas e visíveis, sem depender de sorteio. O dia 15 abre a festa (evento
 *  na linha do tempo) e o dia 16 encerra; fora da janela, o povoado só
 *  mostra quando falta para a próxima. */
export const SETTLEMENT_FESTIVAL_DAY_OF_MONTH = 15;
export const SETTLEMENT_FESTIVAL_DURATION_DAYS = 2;

/** A festa está acontecendo hoje? (festa ativa e dia 15 ou 16 do mês). */
export function settlementFestivalActiveToday(day: number, services: readonly string[] | undefined): boolean {
  if (!hasSettlementService(services, "festa")) return false;
  const dayOfMonth = dateFromAbsoluteDay(day).dayOfMonth;
  return dayOfMonth >= SETTLEMENT_FESTIVAL_DAY_OF_MONTH
    && dayOfMonth < SETTLEMENT_FESTIVAL_DAY_OF_MONTH + SETTLEMENT_FESTIVAL_DURATION_DAYS;
}

/** Hoje abre a festa? (dia 15 do mês, com a festa ativa — um evento por mês). */
export function settlementFestivalDueToday(day: number, services: readonly string[] | undefined): boolean {
  if (!hasSettlementService(services, "festa")) return false;
  return dateFromAbsoluteDay(day).dayOfMonth === SETTLEMENT_FESTIVAL_DAY_OF_MONTH;
}

/** Estado da festa para o HUD (v0.59.0): se está acontecendo hoje, quando
 *  começa a próxima (dia absoluto) e quando termina, e quantos dias faltam
 *  para ela — 0 quando a festa é hoje. Dia inválido conta como dia 1; sem
 *  a festa ativa, a próxima continua sendo a do calendário (o povoado só
 *  não festeja sem o serviço). */
export function settlementFestivalStatusFor(day: number, services: readonly string[] | undefined): {
  active: boolean;
  nextStartDay: number;
  nextEndDay: number;
  daysUntilNext: number;
} {
  const safeDay = Number.isFinite(day) && day >= 1 ? Math.floor(day) : 1;
  const { month, dayOfMonth } = dateFromAbsoluteDay(safeDay);
  const monthStart = safeDay - dayOfMonth + 1;
  const thisMonthStart = monthStart + SETTLEMENT_FESTIVAL_DAY_OF_MONTH - 1;
  const active = settlementFestivalActiveToday(safeDay, services);
  const nextStartDay = active || safeDay <= thisMonthStart
    ? thisMonthStart
    : monthStart + MONTH_DAYS[month - 1] + SETTLEMENT_FESTIVAL_DAY_OF_MONTH - 1;
  return {
    active,
    nextStartDay,
    nextEndDay: nextStartDay + SETTLEMENT_FESTIVAL_DURATION_DAYS - 1,
    daysUntilNext: active ? 0 : nextStartDay - safeDay,
  };
}

/** A chegada de migrantes de barco tem rolagem extra hoje? (v0.57.0):
 *  festa do povoado ou merenda da escolinha ativas dobram as chances de
 *  um migrante chegar — o barco traz gente também no dia da rolagem de
 *  reforço (`migrationInBoostDueToday`). */
export function settlementArrivalBoostFor(services: readonly string[] | undefined): boolean {
  return hasSettlementService(services, "festa") || hasSettlementService(services, "merenda");
}

/** Bônus de nascimentos nos dias de festa (v0.61.0, Fase 7): nos dias 15
 *  e 16 de cada mês, com a festa ativa, os nascimentos do povoado ganham
 *  ×1,5 extra sobre o multiplicador dos serviços — festa + saúde + merenda
 *  com escolinha chegam a ×6,75 nesses dois dias. Fora da festa, 1. */
export const SETTLEMENT_FESTIVAL_BIRTH_BONUS = 1.5;

export function settlementFestivalBirthBonusFor(
  day: number,
  services: readonly string[] | undefined,
): number {
  return settlementFestivalActiveToday(day, services) ? SETTLEMENT_FESTIVAL_BIRTH_BONUS : 1;
}

/** Chegada de migrante no reforço da festa (v0.61.0, Fase 7): nos dias de
 *  festa, o barco traz gente também no dia da rolagem própria (passo 271,
 *  1 acerto a cada 3 dias de festa) — a festa atrai migrantes, além da
 *  rolagem normal (`migrationInDueToday`) e do reforço de serviço
 *  (`migrationInBoostDueToday`). Sem festa ativa, nunca. */
export function migrationInFestivalBoostDueToday(
  seed: number,
  day: number,
  services: readonly string[] | undefined,
): boolean {
  if (!settlementFestivalActiveToday(day, services)) return false;
  if (!Number.isFinite(seed) || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${Math.floor(seed)}:migration-in-festival`) + Math.floor(day) * 271) % 3 === 0;
}

/** Custo mensal de um serviço no tamanho atual do povoado (v0.58.0):
 *  base + R$ por morador + R$ por casa construída. Id desconhecido custa
 *  0; população/casas inválidas ou negativas contam como 0 — o custo
 *  nunca fica abaixo da base. Exemplos: saúde com 10 moradores e 3 casas
 *  custa 200 + 100 = R$ 300; no teto (48 moradores, 12 casas), R$ 680. */
export function settlementServiceMonthlyCostFor(
  id: string | undefined,
  population: number = 0,
  houses: number = 0,
): number {
  const service = settlementServiceFor(id);
  if (!service) return 0;
  const residents = Number.isFinite(population) && population > 0 ? Math.floor(population) : 0;
  const builtHouses = Number.isFinite(houses) && houses > 0 ? Math.floor(houses) : 0;
  return service.monthlyCost
    + (service.perResident ?? 0) * residents
    + (service.perHouse ?? 0) * builtHouses;
}

/** Custo mensal total dos serviços ativos (R$) no tamanho atual do
 *  povoado. Sem população/casas, vale a soma das bases (o total antigo). */
export function monthlyServicesCostFor(
  services: readonly string[] | undefined,
  population: number = 0,
  houses: number = 0,
): number {
  if (!Array.isArray(services)) return 0;
  return services.reduce(
    (sum, id) => sum + settlementServiceMonthlyCostFor(id, population, houses), 0);
}

/** Resumo legível dos serviços ativos: "posto de saúde, festa do povoado"
 *  (ou "nenhum serviço"). */
export function settlementServicesSummaryFor(services: readonly string[] | undefined): string {
  if (!Array.isArray(services) || services.length === 0) return "nenhum serviço";
  const labels = services
    .map((id) => settlementServiceFor(id)?.label)
    .filter((label): label is string => typeof label === "string");
  return labels.length > 0 ? labels.join(", ") : "nenhum serviço";
}
