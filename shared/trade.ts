// Comércio entre cidades (Fase 7, RF-27; v0.44.0).
// Regras puras e determinísticas: nada aqui toca o mundo nem o relógio.
// Um barco semanal liga a cidade principal à segunda cidade (Ilha da
// Gaivota): leva o excedente das fábricas e volta com matéria-prima que a
// segunda cidade vende. Preço, prazo, tarifa e risco de atraso/perda são
// regras, não desbloqueio: o barco só existe depois da fundação (v0.43.0).

import type { ItemId } from "./types";
import type { SecondCitySpecialization } from "./secondCity";
import type { DayWeather } from "./weather";

/** Preços-base por unidade (R$), espelhando `basePrices` de server/src/economy/market.ts. */
export const TRADE_BASE_PRICES: Record<ItemId, number> = {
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

/**
 * O que a segunda cidade compra da cidade principal, por especialização
 * (item → multiplicador sobre o preço-base). A turística paga mais por
 * móveis e veículos; a agrícola paga mais por metal (ferramenta).
 */
export const TRADE_EXPORT_CATALOG: Record<SecondCitySpecialization, Array<{ item: ItemId; multiplier: number }>> = {
  industrial: [
    { item: "metal", multiplier: 1 },
    { item: "components", multiplier: 1.1 },
    { item: "energy", multiplier: 0.9 },
  ],
  agricola: [
    { item: "metal", multiplier: 1.15 },
    { item: "components", multiplier: 1 },
    { item: "gadgets", multiplier: 1.1 },
  ],
  turistica: [
    { item: "gadgets", multiplier: 1.3 },
    { item: "vehicles", multiplier: 1.2 },
    { item: "metal", multiplier: 0.9 },
  ],
  residencial: [
    { item: "gadgets", multiplier: 1.2 },
    { item: "vehicles", multiplier: 1.1 },
    { item: "components", multiplier: 1 },
  ],
};

/**
 * O que a segunda cidade vende à cidade principal, por especialização
 * (item → multiplicador sobre o preço-base). A industrial vende minério e
 * carvão baratos; a turística, que não produz, vende caro.
 */
export const TRADE_IMPORT_CATALOG: Record<SecondCitySpecialization, Array<{ item: ItemId; multiplier: number }>> = {
  industrial: [
    { item: "ore", multiplier: 0.9 },
    { item: "coal", multiplier: 0.9 },
    { item: "metal", multiplier: 1 },
  ],
  agricola: [
    { item: "ore", multiplier: 1 },
    { item: "coal", multiplier: 1 },
  ],
  turistica: [
    { item: "ore", multiplier: 1.2 },
    { item: "coal", multiplier: 1.15 },
  ],
  residencial: [
    { item: "ore", multiplier: 1.1 },
    { item: "coal", multiplier: 1.05 },
  ],
};

/** Barco semanal: parte 1 dia a cada 7 após a fundação. */
export const TRADE_INTERVAL_DAYS = 7;
/** Capacidade do barco, em unidades, por sentido da viagem. */
export const BOAT_CAPACITY_UNITS = 24;
/** Tarifa/imposto sobre o valor da carga, nos dois sentidos. */
export const TRADE_TARIFF_RATE = 0.1;
/** Estoque que a fábrica mantém e nunca embarca (reserva de produção). */
export const TRADE_RESERVE_UNITS = 6;
/** Compra máxima de um insumo por fábrica em cada viagem. */
export const TRADE_MAX_IMPORT_PER_FACTORY = 8;
/** Velocidade do barco (km/h) — mesma tabela de referência de shared/terrain.ts. */
export const BOAT_SPEED_KMH = 25;
/** Chuva na partida atrasa a chegada em 1 dia. */
export const TRADE_RAIN_DELAY_DAYS = 1;
/** Tempestade (chuva com intensidade ≥ 0,9) perde 10% da carga. */
export const TRADE_STORM_INTENSITY = 0.9;
export const TRADE_LOSS_RATE = 0.1;

export interface TradeLot {
  factoryId: string;
  item: ItemId;
  units: number;
  /** Preço unitário (R$) já com o multiplicador da especialização. */
  unitPrice: number;
}

export interface TradeShipment {
  id: string;
  departedDay: number;
  arrivalDay: number;
  /** Chuva na partida: chegada 1 dia depois do prazo normal. */
  delayed: boolean;
  /** Tempestade na partida: 10% da carga se perde no mar. */
  storm: boolean;
  exports: TradeLot[];
  imports: TradeLot[];
  /** Receita líquida da exportação (após tarifa e perda), creditada na chegada. */
  exportRevenue: number;
  /** Custo da importação (com tarifa), pago pelas fábricas na partida. */
  importCost: number;
  /** Tarifa total da viagem (exportação + importação). */
  tariffTotal: number;
  /** Unidades perdidas na tempestade (exportação + importação). */
  lostUnits: number;
}

export interface TradeState {
  lastDepartureDay: number;
  /** Dia da última chegada (v0.49.0): o barco volta vazio no dia seguinte. */
  lastArrivalDay?: number;
  inTransit?: TradeShipment;
  shipmentsCompleted: number;
  unitsExported: number;
  unitsImported: number;
  exportRevenueTotal: number;
  importCostTotal: number;
  tariffTotal: number;
  lostUnitsTotal: number;
}

/** Preço unitário de exportação (R$) para o item, dada a especialização. */
export function exportPriceFor(item: ItemId, specialization: SecondCitySpecialization): number {
  const entry = TRADE_EXPORT_CATALOG[specialization].find((candidate) => candidate.item === item);
  if (!entry) return 0;
  return Math.round(TRADE_BASE_PRICES[item] * entry.multiplier);
}

/** Preço unitário de importação (R$) para o item, dada a especialização. */
export function importPriceFor(item: ItemId, specialization: SecondCitySpecialization): number {
  const entry = TRADE_IMPORT_CATALOG[specialization].find((candidate) => candidate.item === item);
  if (!entry) return 0;
  return Math.round(TRADE_BASE_PRICES[item] * entry.multiplier);
}

/** O barco parte hoje? Semanal, a partir do dia seguinte à fundação. */
export function tradeDepartureDueToday(day: number, foundedDay: number): boolean {
  if (!Number.isFinite(day) || !Number.isFinite(foundedDay)) return false;
  if (day <= foundedDay) return false;
  return (Math.floor(day) - Math.floor(foundedDay)) % TRADE_INTERVAL_DAYS === 0;
}

/** Prazo da travessia em dias: 1 dia normal, +1 com chuva na partida.
 *  Na v0.57.0 a manutenção da estrada do povoado tira o atraso: com a
 *  estrada cuidada, o barco chega em 1 dia mesmo com chuva na partida. */
export function tripDaysFor(weather: DayWeather, roadMaintained = false): number {
  return weather.kind === "rain" && !roadMaintained ? 1 + TRADE_RAIN_DELAY_DAYS : 1;
}

/** É tempestade na partida? Chuva forte perde carga no mar. */
export function isStormWeather(weather: DayWeather): boolean {
  return weather.kind === "rain" && weather.intensity >= TRADE_STORM_INTENSITY;
}

/** Unidades perdidas de um lote na tempestade (10%, arredondado para baixo). */
export function lostUnitsForLot(units: number, storm: boolean): number {
  if (!storm || units <= 0) return 0;
  return Math.floor(units * TRADE_LOSS_RATE);
}

/** Tarifa (R$) sobre um valor bruto. */
export function tariffFor(amount: number): number {
  return Math.round(amount * TRADE_TARIFF_RATE);
}

export interface ExportPick {
  lots: TradeLot[];
  totalUnits: number;
}

/**
 * Lotes de exportação: excedente de cada fábrica acima da reserva, na
 * ordem do catálogo e das fábricas, até a capacidade do barco. Fábrica sem
 * excedente não embarca; item fora do catálogo da especialização não sai.
 */
export function pickExportLots(
  factories: Array<{ id: string; inventory: Partial<Record<ItemId, number>> }>,
  specialization: SecondCitySpecialization,
): ExportPick {
  const lots: TradeLot[] = [];
  let remaining = BOAT_CAPACITY_UNITS;
  for (const entry of TRADE_EXPORT_CATALOG[specialization]) {
    if (remaining <= 0) break;
    for (const factory of factories) {
      if (remaining <= 0) break;
      const stock = factory.inventory[entry.item] ?? 0;
      const surplus = Math.max(0, Math.floor(stock) - TRADE_RESERVE_UNITS);
      const units = Math.min(surplus, remaining);
      if (units <= 0) continue;
      lots.push({ factoryId: factory.id, item: entry.item, units, unitPrice: exportPriceFor(entry.item, specialization) });
      remaining -= units;
    }
  }
  return { lots, totalUnits: BOAT_CAPACITY_UNITS - remaining };
}

export interface ImportPick {
  lots: TradeLot[];
  totalUnits: number;
  /** Custo total com tarifa, já limitado ao dinheiro de cada compradora. */
  totalCost: number;
}

/**
 * Lotes de importação: cada fábrica compra até 8 unidades dos insumos da
 * sua receita que a segunda cidade vende, limitada ao dinheiro que ela tem
 * (preço com tarifa) e à capacidade do barco. A compradora paga na partida.
 * Na v0.47.0 o `stock` (estoque regional do povoado) também limita a compra:
 * o povoado só vende o que produziu — sem estoque passado, não há limite
 * (comportamento antigo, usado pelos testes puros).
 */
export function pickImportLots(
  factories: Array<{ id: string; money: number; inventory: Partial<Record<ItemId, number>>; recipeInputs: ItemId[] }>,
  specialization: SecondCitySpecialization,
  stock?: Partial<Record<ItemId, number>>,
): ImportPick {
  const lots: TradeLot[] = [];
  let remaining = BOAT_CAPACITY_UNITS;
  let totalCost = 0;
  // Dinheiro restante de cada compradora durante a montagem da carga: a
  // mesma fábrica pode comprar dois insumos e não pode prometer mais do
  // que tem.
  const moneyLeft = new Map<string, number>();
  for (const factory of factories) moneyLeft.set(factory.id, factory.money);
  // Estoque restante do povoado por item: dois compradores do mesmo insumo
  // dividem o que o povoado tem — sem ele, a carga esgota o estoque.
  const stockLeft = new Map<ItemId, number>();
  if (stock) {
    for (const entry of TRADE_IMPORT_CATALOG[specialization]) {
      const available = stock[entry.item];
      stockLeft.set(entry.item, Number.isFinite(available) && (available ?? 0) > 0 ? Math.floor(available!) : 0);
    }
  }
  for (const entry of TRADE_IMPORT_CATALOG[specialization]) {
    if (remaining <= 0) break;
    const unitPrice = importPriceFor(entry.item, specialization);
    const priceWithTariff = Math.round(unitPrice * (1 + TRADE_TARIFF_RATE));
    if (priceWithTariff <= 0) continue;
    for (const factory of factories) {
      if (remaining <= 0) break;
      if (!factory.recipeInputs.includes(entry.item)) continue;
      const affordable = Math.floor((moneyLeft.get(factory.id) ?? 0) / priceWithTariff);
      const inStock = stock ? (stockLeft.get(entry.item) ?? 0) : Number.POSITIVE_INFINITY;
      const units = Math.min(TRADE_MAX_IMPORT_PER_FACTORY, affordable, remaining, inStock);
      if (units <= 0) continue;
      lots.push({ factoryId: factory.id, item: entry.item, units, unitPrice });
      remaining -= units;
      totalCost += units * priceWithTariff;
      moneyLeft.set(factory.id, (moneyLeft.get(factory.id) ?? 0) - units * priceWithTariff);
      if (stock) stockLeft.set(entry.item, (stockLeft.get(entry.item) ?? 0) - units);
    }
  }
  return { lots, totalUnits: BOAT_CAPACITY_UNITS - remaining, totalCost };
}

/** Receita líquida da exportação na chegada: valor após perda e tarifa. */
export function exportRevenueFor(lots: TradeLot[], storm: boolean): number {
  let gross = 0;
  for (const lot of lots) {
    gross += (lot.units - lostUnitsForLot(lot.units, storm)) * lot.unitPrice;
  }
  return gross - tariffFor(gross);
}

/** Unidades de importação que chegam de fato (após a perda da tempestade). */
export function deliveredImportUnits(lots: TradeLot[], storm: boolean): number {
  return lots.reduce((sum, lot) => sum + (lot.units - lostUnitsForLot(lot.units, storm)), 0);
}

/**
 * Tarifa total da viagem: 10% do bruto exportado (após a perda) + a
 * diferença entre o que as fábricas pagam pela importação e o bruto
 * importado (a tarifa é cobrada por unidade, com arredondamento).
 */
export function shipmentTariffFor(exports: TradeLot[], imports: TradeLot[], storm: boolean): number {
  const exportGross = exports.reduce((sum, lot) => sum + (lot.units - lostUnitsForLot(lot.units, storm)) * lot.unitPrice, 0);
  const importGross = imports.reduce((sum, lot) => sum + lot.units * lot.unitPrice, 0);
  const importPaid = imports.reduce((sum, lot) => sum + lot.units * Math.round(lot.unitPrice * (1 + TRADE_TARIFF_RATE)), 0);
  return tariffFor(exportGross) + (importPaid - importGross);
}

/** Perda total da viagem (exportação + importação) na tempestade. */
export function shipmentLostUnitsFor(exports: TradeLot[], imports: TradeLot[], storm: boolean): number {
  const lost = (lots: TradeLot[]) => lots.reduce((sum, lot) => sum + lostUnitsForLot(lot.units, storm), 0);
  return lost(exports) + lost(imports);
}

/** Próxima partida do barco a partir de um dia (para o HUD). */
export function nextDepartureDay(day: number, foundedDay: number): number {
  if (!Number.isFinite(day) || !Number.isFinite(foundedDay)) return foundedDay + TRADE_INTERVAL_DAYS;
  const current = Math.floor(day);
  const founded = Math.floor(foundedDay);
  if (current <= founded) return founded + TRADE_INTERVAL_DAYS;
  const elapsed = current - founded;
  const remainder = elapsed % TRADE_INTERVAL_DAYS;
  return remainder === 0 ? current : current + (TRADE_INTERVAL_DAYS - remainder);
}
