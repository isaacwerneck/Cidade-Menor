// Economia visível e viva (Fase C, PLANO-FINAL §6): materiais com origem e
// transporte a pé, preço por oferta e demanda com teto de ±30%, escassez
// com causa e consequência, contas por família/empresa e relatório da
// economia. Regras puras e determinísticas — nada aqui toca o mundo nem
// o relógio; o servidor aplica estas regras em tickMarket/tickEconomy e
// os testes de aceitação usam as mesmas funções.

import type { ItemId, WorldState } from "./types";
import { itemNames } from "./types";

/** Preço-base por unidade (R$), herdado do mercado do kit (Fase A). */
export const BASE_PRICES: Record<ItemId, number> = {
  ore: 18,
  coal: 14,
  energy: 12,
  metal: 48,
  components: 72,
  vehicles: 420,
  gadgets: 115,
  madeira: 8,
  pedra: 10,
  comida: 6,
  pao: 9,
};

/** Teto de variação do preço por oferta/demanda (plano §6.2): ±30%. */
export const PRICE_BAND = 0.3;

/** Estoque baixo o bastante para o preço subir (unidades no vendedor). */
export const LOW_STOCK = 2;
/** Estoque alto o bastante para o preço cair. */
export const HIGH_STOCK = 20;
/** Vendas na semana que empurram o preço para baixo. */
export const HIGH_WEEKLY_SALES = 10;

/**
 * Preço de hoje (R$) para o item, por oferta e demanda, sempre dentro de
 * ±30% do preço-base: sem estoque → +30%; estoque baixo → +20%; estoque
 * na reserva → +10%; estoque alto → −15%; vendeu muito na semana → −5%
 * extra (piso −30%). Sem estoque o preço existe, mas a prateleira está
 * vazia — ninguém compra o que não há (ver `shelfEmptyFor`).
 */
export function priceForItem(item: ItemId, stock: number, soldThisWeek = 0): number {
  const base = BASE_PRICES[item];
  let factor = 1;
  if (stock <= 0) factor = 1 + PRICE_BAND;
  else if (stock <= LOW_STOCK) factor = 1.2;
  else if (stock <= 5) factor = 1.1;
  else if (stock >= HIGH_STOCK) factor = 0.85;
  if (soldThisWeek >= HIGH_WEEKLY_SALES && stock > 0) factor -= 0.05;
  factor = Math.max(1 - PRICE_BAND, Math.min(1 + PRICE_BAND, factor));
  return Math.max(1, Math.round(base * factor));
}

/** Um material do kit e de onde ele vem no mapa (plano §6.1). */
export type MaterialItem = "madeira" | "pedra" | "comida" | "energy";

export const MATERIAL_ORIGINS: Record<MaterialItem, { siteId: string; siteName: string }> = {
  madeira: { siteId: "mata", siteName: "Mata" },
  pedra: { siteId: "pedreira", siteName: "Pedreira" },
  comida: { siteId: "fazenda", siteName: "Fazenda" },
  energy: { siteId: "usina", siteName: "Usina" },
};

/** Rota de transporte a pé: quem extrai leva a carga até quem consome. */
export interface HaulRoute {
  item: MaterialItem;
  fromFactoryId: string;
  toFactoryId: string;
  toName: string;
}

export const HAUL_ROUTES: HaulRoute[] = [
  { item: "madeira", fromFactoryId: "mata", toFactoryId: "oficina", toName: "Oficina" },
  { item: "pedra", fromFactoryId: "pedreira", toFactoryId: "oficina", toName: "Oficina" },
  { item: "comida", fromFactoryId: "fazenda", toFactoryId: "mercado", toName: "Mercado" },
];

export const haulRouteFor = (factoryId: string): HaulRoute | undefined =>
  HAUL_ROUTES.find((route) => route.fromFactoryId === factoryId);

/** Unidades por viagem de transporte a pé. */
export const HAUL_LOAD = 5;
/** O destino só recebe carga enquanto o estoque dele estiver abaixo disto. */
export const HAUL_DEST_MAX = 12;
/** Carregando, a pessoa anda a 60% da velocidade (plano §6.1: mais devagar com carga). */
export const CARRY_SPEED_FACTOR = 0.6;

/** Texto do HUD para quem está carregando: "voltando com 5 madeira". */
export function carryingThought(item: ItemId, amount: number): string {
  return `voltando com ${amount} ${itemNames[item]}`;
}

/** Serviço público que o município financia (Fase F): escola, posto,
 *  hospital e prefeitura não vendem nada — sem o fundo municipal, o
 *  salário atrasa para sempre quando o caixa zera (limitação da Fase C).
 *  A faculdade não é `Factory` (é prédio + estado em `growth.college`) e
 *  seus professores são pagos pela escola, onde já trabalham de manhã. */
export const PUBLIC_SERVICE_FACTORY_IDS = ["escola", "posto", "hospital", "prefeitura"] as const;

export function isPublicServiceFactory(factoryId: string): boolean {
  return (PUBLIC_SERVICE_FACTORY_IDS as readonly string[]).includes(factoryId);
}

/** Evento da economia, com causa legível (plano §6.3, invariante 10). */
export type EconomyEventKind = "shortage" | "recovered" | "empty-shelf" | "import" | "price-spike" | "subsidy";

export interface EconomyEvent {
  tick: number;
  day: number;
  kind: EconomyEventKind;
  /** Item do evento, quando há um (repasse não tem item). */
  item?: ItemId;
  factoryId?: string;
  cause: string;
  message: string;
}

/** Uma escassez ativa: o que falta, onde, desde quando e por quê. */
export interface ShortageRecord {
  item: ItemId;
  factoryId: string;
  factoryName: string;
  sinceDay: number;
  cause: string;
}

/** Uma importação do mercado a caminho (cara e lenta, plano §6.3). */
export interface PendingImport {
  item: ItemId;
  units: number;
  cost: number;
  arriveDay: number;
}

/** Contas da semana por família (renda de salários, despesa na loja). */
export interface FamilyWeekBook {
  income: number;
  expenses: number;
}

export interface EconomyState {
  /** Preço de hoje por item (atualizado a cada virada de dia). */
  prices: Partial<Record<ItemId, number>>;
  /** Último dia em que os preços foram atualizados. */
  lastPriceDay: number;
  /** Preço do pão e da comida por dia, para o gráfico simples do HUD (30 dias). */
  priceHistory: Array<{ day: number; pao: number; comida: number; madeira: number; pedra: number; energy: number }>;
  /** Unidades vendidas nesta semana, por item (zera a cada 7 dias). */
  weeklySales: Partial<Record<ItemId, number>>;
  /** Dia em que a semana atual começou (para o reset semanal). */
  weekStartDay: number;
  /** Contas da semana por família (chave = homeId). */
  weeklyFamily: Record<string, FamilyWeekBook>;
  /** Escassez ativa (obra/fábrica parada por falta de material). */
  shortages: ShortageRecord[];
  /** Linha do tempo da economia (cap 40, os mais recentes primeiro). */
  economyEvents: EconomyEvent[];
  /** Importações do mercado a caminho. */
  importsInTransit: PendingImport[];
  /** Dinheiro que entrou na cidade vindo de fora (venda externa, barco, migrante). */
  externalIn: number;
  /** Dinheiro que saiu da cidade para fora (importação do mercado). */
  externalOut: number;
  /** Vendas externas desta semana, por item (zera a cada 7 dias, junto com
   *  `weeklySales`): o teto semanal da demanda externa (Fase F) — o
   *  comprador de fora só quer uma quantidade por semana, sem limite de
   *  comprador a oficina vendia tudo o que produzia. */
  externalSoldWeek: Partial<Record<ItemId, number>>;
  /** Fundo municipal (Fase F): dinheiro público para pagar o salário dos
   *  serviços que não vendem nada (escola, posto, hospital, prefeitura).
   *  Entra por repasse mensal de fora (conta em `externalIn`, como o
   *  barco) e só sai como subsídio de salário — nunca fica negativo. */
  municipalFund: number;
  /** Total já pago em subsídio de salário dos serviços públicos. */
  publicSubsidyTotal: number;
  /** Mês (ano×12+mês) do último repasse — o repasse é mensal, no dia 1º. */
  lastSubsidyMonthKey?: number;
  /** Valor do último repasse mensal (para o HUD). */
  lastRepasseAmount?: number;
  /** Dinheiro total da cidade (moradores + fábricas) no primeiro dia da
   *  economia — base da conservação: o total só cresce com `externalIn`
   *  (produção vendida para fora); o resto é transferência interna. */
  moneyBaselineTotal?: number;
  /** Corte de fornecimento em vigor (cenário de teste da Fase C): a origem
   *  do item não produz até `untilDay` — a cidade tem que sentir e se recuperar. */
  supplyCut?: { item: MaterialItem; untilDay: number };
}

export function createEconomyState(day = 1): EconomyState {
  return {
    prices: {},
    lastPriceDay: 0,
    priceHistory: [],
    weeklySales: {},
    weekStartDay: day,
    weeklyFamily: {},
    shortages: [],
    economyEvents: [],
    importsInTransit: [],
    externalIn: 0,
    externalOut: 0,
    externalSoldWeek: {},
    municipalFund: 0,
    publicSubsidyTotal: 0,
    lastSubsidyMonthKey: undefined,
    lastRepasseAmount: undefined,
    moneyBaselineTotal: undefined,
    supplyCut: undefined,
  };
}

/** Normalização do estado da economia guardado (Fase C): saves v1 da
 *  Fase A/B não têm `economy` — ganham o estado inicial sem rejeitar o save. */
export function normalizeEconomyState(raw: unknown, day = 1): EconomyState {
  const base = createEconomyState(day);
  if (!raw || typeof raw !== "object") return base;
  const state = raw as Partial<EconomyState>;
  const prices: Partial<Record<ItemId, number>> = {};
  for (const [item, price] of Object.entries(state.prices ?? {})) {
    if (typeof price === "number" && price > 0) prices[item as ItemId] = price;
  }
  const weeklySales: Partial<Record<ItemId, number>> = {};
  for (const [item, units] of Object.entries(state.weeklySales ?? {})) {
    if (typeof units === "number" && units >= 0) weeklySales[item as ItemId] = Math.floor(units);
  }
  const externalSoldWeek: Partial<Record<ItemId, number>> = {};
  for (const [item, units] of Object.entries(state.externalSoldWeek ?? {})) {
    if (typeof units === "number" && units >= 0) externalSoldWeek[item as ItemId] = Math.floor(units);
  }
  const shortages = Array.isArray(state.shortages)
    ? state.shortages.filter((entry): entry is ShortageRecord =>
      !!entry && typeof entry.item === "string" && typeof entry.factoryId === "string"
      && typeof entry.sinceDay === "number" && typeof entry.cause === "string")
    : [];
  const economyEvents = Array.isArray(state.economyEvents)
    ? state.economyEvents.filter((entry): entry is EconomyEvent =>
      !!entry && typeof entry.day === "number" && typeof entry.message === "string").slice(0, 40)
    : [];
  const importsInTransit = Array.isArray(state.importsInTransit)
    ? state.importsInTransit.filter((entry): entry is PendingImport =>
      !!entry && typeof entry.item === "string" && typeof entry.units === "number"
      && entry.units > 0 && typeof entry.arriveDay === "number")
    : [];
  const supplyCut = state.supplyCut
    && typeof state.supplyCut.item === "string" && typeof state.supplyCut.untilDay === "number"
    ? { item: state.supplyCut.item as MaterialItem, untilDay: Math.floor(state.supplyCut.untilDay) }
    : undefined;
  return {
    ...base,
    prices,
    lastPriceDay: typeof state.lastPriceDay === "number" ? state.lastPriceDay : 0,
    priceHistory: Array.isArray(state.priceHistory) ? state.priceHistory.slice(-30) : [],
    weeklySales,
    weekStartDay: typeof state.weekStartDay === "number" ? state.weekStartDay : day,
    weeklyFamily: (state.weeklyFamily ?? {}) as Record<string, FamilyWeekBook>,
    shortages,
    economyEvents,
    importsInTransit,
    externalIn: typeof state.externalIn === "number" && state.externalIn >= 0 ? state.externalIn : 0,
    externalOut: typeof state.externalOut === "number" && state.externalOut >= 0 ? state.externalOut : 0,
    externalSoldWeek,
    municipalFund: typeof state.municipalFund === "number" && state.municipalFund >= 0 ? state.municipalFund : 0,
    publicSubsidyTotal: typeof state.publicSubsidyTotal === "number" && state.publicSubsidyTotal >= 0 ? state.publicSubsidyTotal : 0,
    lastSubsidyMonthKey: typeof state.lastSubsidyMonthKey === "number" ? state.lastSubsidyMonthKey : undefined,
    lastRepasseAmount: typeof state.lastRepasseAmount === "number" && state.lastRepasseAmount >= 0 ? state.lastRepasseAmount : undefined,
    moneyBaselineTotal: typeof state.moneyBaselineTotal === "number" ? state.moneyBaselineTotal : undefined,
    supplyCut,
  };
}

/** Causa provável da falta de um material (plano §6.3): diz de onde ele
 *  vem e o que travou — nunca só "faltou". */
export function shortageCauseFor(item: MaterialItem, producerStock: number, producerName: string): string {
  const origin = MATERIAL_ORIGINS[item];
  if (producerStock <= 0) {
    return `${origin.siteName} sem estoque — ninguém trouxe ${itemNames[item]} de lá`;
  }
  return `${producerName} sem ${itemNames[item]} — a ${origin.siteName} tem ${producerStock}, mas ninguém transportou`;
}

/** Dinheiro total da cidade (moradores vivos + fábricas + fundo municipal):
 *  base da conservação. O fundo é dinheiro da cidade (vem de fora por
 *  repasse, contado em `externalIn`), então entra no total — sem ele, o
 *  repasse sumiria do total e a conservação ficaria frouxa. */
export function totalCityMoney(world: WorldState): number {
  const residents = world.residents.filter((resident) => resident.alive)
    .reduce((sum, resident) => sum + resident.money, 0);
  const factories = world.factories.reduce((sum, factory) => sum + factory.money, 0);
  return residents + factories + (world.economy?.municipalFund ?? 0);
}

/** Dinheiro total por família (soma dos moradores vivos da casa). */
export function familyMoneyFor(world: WorldState, homeId: string): number {
  return world.residents
    .filter((resident) => resident.alive && resident.homeId === homeId)
    .reduce((sum, resident) => sum + resident.money, 0);
}

/** Resumo da economia para o HUD (plano §6.5): o que mais vendeu na
 *  semana, o que está em falta, para onde foi o dinheiro e quem está
 *  indo buscar o quê. Puro — o cliente usa o mesmo resumo que os testes. */
export interface EconomySummary {
  topSellerWeek: { item: ItemId; units: number } | null;
  shortages: ShortageRecord[];
  carriers: Array<{ name: string; item: ItemId; amount: number; toName: string }>;
  totalMoney: number;
  externalIn: number;
  externalOut: number;
  prices: Partial<Record<ItemId, number>>;
  importsInTransit: PendingImport[];
  /** Família com menos dinheiro (para o inspetor de contas). */
  poorestFamily: { homeId: string; money: number } | null;
  /** Fundo municipal (Fase F): saldo, último repasse e subsídios pagos. */
  municipalFund: number;
  lastRepasseAmount?: number;
  publicSubsidyTotal: number;
}

export function economySummaryFor(world: WorldState): EconomySummary {
  const economy = world.economy;
  const sales = Object.entries(economy?.weeklySales ?? {}) as [ItemId, number][];
  sales.sort((a, b) => b[1] - a[1]);
  const carriers = world.residents
    .filter((resident) => resident.alive && resident.carrying)
    .map((resident) => ({
      name: resident.name,
      item: resident.carrying!.item,
      amount: resident.carrying!.amount,
      toName: HAUL_ROUTES.find((route) => route.toFactoryId === resident.haulTargetId)?.toName
        ?? resident.haulTargetId ?? "?",
    }));
  const homeIds = [...new Set(world.residents.filter((resident) => resident.alive).map((resident) => resident.homeId))];
  let poorestFamily: EconomySummary["poorestFamily"] = null;
  for (const homeId of homeIds) {
    const money = familyMoneyFor(world, homeId);
    if (!poorestFamily || money < poorestFamily.money) poorestFamily = { homeId, money };
  }
  return {
    topSellerWeek: sales.length > 0 && sales[0][1] > 0 ? { item: sales[0][0], units: sales[0][1] } : null,
    shortages: economy?.shortages ?? [],
    carriers,
    totalMoney: totalCityMoney(world),
    externalIn: economy?.externalIn ?? 0,
    externalOut: economy?.externalOut ?? 0,
    prices: economy?.prices ?? {},
    importsInTransit: economy?.importsInTransit ?? [],
    poorestFamily,
    municipalFund: economy?.municipalFund ?? 0,
    lastRepasseAmount: economy?.lastRepasseAmount,
    publicSubsidyTotal: economy?.publicSubsidyTotal ?? 0,
  };
}
