/**
 * Moradias e conservação (Fase 3, 1ª entrega, v0.21.0; RF-31).
 *
 * Cada casa do layout ganha um registro no save com condição própria (0–100):
 * a condição decai um pouco todo dia (ritmo determinístico por casa) e, ao
 * cair ao limiar de reforma, o morador adulto mais rico paga a obra do
 * próprio bolso — custo proporcional aos pontos faltantes. Sem saldo, a
 * casa segue se degradando até um piso (nunca some nem vira ruína jogável).
 * As posições continuam no layout (casas novas são fatia futura da Fase 3);
 * aqui entra só o estado de conservação, que o cliente lê para dessaturar
 * a parede e o HUD mostra como leitura do observador.
 */

import { MAX_HOUSEHOLD_SIZE, SCHOOL_ROOM_CAPACITY, type ProfessionId, type SubjectId } from "./life";

/** Tipo de moradia (v0.29.0): casa solta, prédio com andares, casinha de vila
 *  ou unidade de condomínio (v0.30.0, com portaria e taxa mensal própria). */
export type HouseKind = "house" | "apartment" | "village" | "condominium";

/** Tipo de moradia derivado do id (vila- → vila, predio- → prédio,
 *  cond- → condomínio, resto casa). */
export function houseKindForId(id: string): HouseKind {
  if (typeof id === "string" && id.startsWith("vila-")) return "village";
  if (typeof id === "string" && id.startsWith("predio-")) return "apartment";
  if (typeof id === "string" && id.startsWith("cond-")) return "condominium";
  return "house";
}

/** Tipo guardado no save (lixo vira o tipo derivado do id). */
export function houseKindFor(value: unknown, id: string): HouseKind {
  if (value === "house" || value === "apartment" || value === "village" || value === "condominium") return value;
  return houseKindForId(id);
}

/** Moradores de uma casinha de vila: domicílio pequeno (v0.29.0). */
export const VILLAGE_HOUSE_CAPACITY = 3;
/** Casinha de vila custa 60% da base de uma casa (menor, sem garagem própria). */
export const VILLAGE_CONSTRUCTION_COST_FACTOR = 0.6;
/** Obra de uma casinha de vila: 8 dias (menor que a casa de 10 dias). */
export const VILLAGE_CONSTRUCTION_DURATION_DAYS = 8;
/** Moradores de uma unidade de condomínio: domicílio médio (v0.30.0). */
export const CONDOMINIUM_HOUSE_CAPACITY = 4;
/** Unidade de condomínio custa 80% da base (menor que casa, mas com área
 *  comum, muro e portaria rateados no projeto). */
export const CONDOMINIUM_CONSTRUCTION_COST_FACTOR = 0.8;
/** Obra de uma unidade de condomínio: 9 dias (entre a casinha e a casa). */
export const CONDOMINIUM_CONSTRUCTION_DURATION_DAYS = 9;
/** Taxa mensal de condomínio por unidade ocupada (R$; v0.30.0): cobre
 *  portaria, manutenção das áreas comuns e limpeza do pátio. Dono também
 *  paga — a taxa não é aluguel, é custo do conjunto. */
export const CONDO_FEE_PER_MONTH = 80;

export interface HouseRecord {
  id: string;
  /** Tipo de moradia (v0.29.0): casa, prédio ou casinha de vila. */
  kind: HouseKind;
  /** Condição 0–100 (100 = recém-reformada); decai todo dia até o piso. */
  condition: number;
  /** Dia absoluto da última reforma paga (ou da criação/migração). */
  lastRenovationDay: number;
  /** Quantas reformas pagas esta casa já teve. */
  renovations: number;
  /** Aluguel mensal em atraso (R$); acumula quando os moradores não pagam. */
  rentArrears: number;
  /** Dia absoluto da última cobrança de aluguel (0 = ainda não cobrada). */
  lastRentDay: number;
  /** Total de aluguel já pago pelos moradores desta casa (R$). */
  rentPaidTotal: number;
  /** Compra (v0.23.0): id do morador dono da casa, ou null se alugada. */
  ownerId: string | null;
  /** Dia absoluto da compra (0 = ainda não comprada / alugada). */
  boughtDay: number;
  /** Preço pago na compra (R$); 0 enquanto alugada. */
  purchaseTotal: number;
  /**
   * Construção (v0.24.0): dia absoluto em que a casa foi construída num lote
   * futuro; 0 = casa original do layout (sempre existiu no save).
   */
  builtDay: number;
  /** Custo registrado da construção (R$); 0 nas casas originais do layout. */
  constructionCost: number;
  /**
   * Obra por etapas (v0.27.0): dia absoluto em que a construção começou;
   * 0 = casa original ou já pronta sem obra registrada.
   */
  constructionStartedDay: number;
  /** Progresso da obra 0–100 (100 = pronta/original); derivado dos dias. */
  constructionProgress: number;
  /**
   * Andares (v0.28.0): 1 nas casas; prédios residenciais têm vários andares
   * e cada andar abriga um domicílio de até MAX_HOUSEHOLD_SIZE moradores.
   */
  floors: number;
  /** Taxa de condomínio em atraso (R$; v0.30.0): acumula quando os moradores
   *  da unidade não pagam a taxa do mês; casa fora de condomínio fica em 0. */
  condoArrears: number;
  /** Dia absoluto da última cobrança de taxa de condomínio (0 = nunca cobrada). */
  lastCondoFeeDay: number;
  /** Total de taxa de condomínio já pago pelos moradores desta unidade (R$). */
  condoFeePaidTotal: number;
  /**
   * Reforma com material e mão de obra (v0.34.0): dia absoluto em que a
   * reforma começou; 0 = sem reforma em andamento.
   */
  renovationStartedDay: number;
  /** Progresso da reforma 0–100 (100 = sem reforma em andamento). */
  renovationProgress: number;
  /** Condição da casa quando a reforma começou (a condição sobe daqui até 100). */
  renovationStartCondition: number;
  /** Dias de obra da reforma em andamento (2–10, por pontos faltantes). */
  renovationDurationDays: number;
  /** Material comprado no início da reforma: unidades de metal (Fundição). */
  renovationMaterialMetal: number;
  /** Material comprado no início da reforma: unidades de componentes. */
  renovationMaterialComponents: number;
  /** Total de mão de obra já pago nesta reforma (R$ 25 por dia de obra). */
  renovationLaborPaidTotal: number;
  /** Custo do material pago no início desta reforma (R$). */
  renovationMaterialCost: number;
  /**
   * Pedreiro da reforma (v0.35.0): id do morador adulto da casa que faz a
   * mão de obra (8h–17h no canteiro, em vez da fábrica); null = sem pedreiro
   * na casa (a mão de obra segue abstrata, como diarista de fora, e o
   * dinheiro sai da cidade). Guardado no save para sobreviver à migração.
   */
  renovationBuilderId: string | null;
  /**
   * Financiamento da compra (v0.37.0): total financiado que ainda falta
   * pagar (R$; 0 = à vista ou quitado); parcelas que faltam (24 no início);
   * valor da parcela mensal (R$); dia em que o financiamento começou (0 =
   * nunca financiou); atraso acumulado das parcelas (R$). O dono é dono
   * desde a assinatura — a casa só volta a ser alugada se o financiamento
   * for cancelado por atraso (3 parcelas em atraso) ou sem adulto morador.
   */
  financedTotal: number;
  /** Parcelas mensais que ainda faltam pagar (0 = à vista ou quitado). */
  installmentsLeft: number;
  /** Valor da parcela mensal do financiamento (R$; 0 sem financiamento). */
  monthlyInstallment: number;
  /** Dia absoluto em que o financiamento começou (0 = nunca financiou). */
  financedDay: number;
  /** Atraso acumulado das parcelas do financiamento (R$). */
  financingArrears: number;
}

/** Andares válidos de uma moradia (inteiro ≥ 1; lixo cai para 1 = casa). */
export function houseFloorsFor(value: unknown): number {
  const floors = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 1;
  return Math.max(1, floors);
}

/** Moradores que cabem na moradia: um domicílio de MAX_HOUSEHOLD_SIZE por andar;
 *  casinha de vila (v0.29.0) abriga um domicílio pequeno de VILLAGE_HOUSE_CAPACITY;
 *  unidade de condomínio (v0.30.0) abriga um domicílio médio de
 *  CONDOMINIUM_HOUSE_CAPACITY. */
export function houseCapacityFor(house: { floors?: number; kind?: HouseKind }): number {
  if (house.kind === "village") return VILLAGE_HOUSE_CAPACITY;
  if (house.kind === "condominium") return CONDOMINIUM_HOUSE_CAPACITY;
  return MAX_HOUSEHOLD_SIZE * houseFloorsFor(house.floors ?? 1);
}

/** Dias de obra por andares: casa = 10 dias; cada andar extra soma 5 dias;
 *  casinha de vila (v0.29.0) leva 8 dias; unidade de condomínio (v0.30.0)
 *  leva 9 dias (a portaria e o muro vão no projeto, não na unidade). */
export function constructionDurationForFloors(floors: number, kind: HouseKind = "house"): number {
  if (kind === "village") return VILLAGE_CONSTRUCTION_DURATION_DAYS;
  if (kind === "condominium") return CONDOMINIUM_CONSTRUCTION_DURATION_DAYS;
  return CONSTRUCTION_DURATION_DAYS + (houseFloorsFor(floors) - 1) * 5;
}

/** Custo base de construir uma casa nova (R$), antes do terreno do lote. */
export const HOUSE_CONSTRUCTION_BASE = 6000;
/** Dias mínimos entre duas construções seguidas de casas novas. */
export const CONSTRUCTION_COOLDOWN_DAYS = 60;
/** Dias que uma casa nova leva da fundação à entrega (obra por etapas, v0.27.0). */
export const CONSTRUCTION_DURATION_DAYS = 10;

/** Progresso 0–100 de uma obra começada em `startedDay` vista em `currentDay`. */
export function constructionProgressFor(
  startedDay: number,
  currentDay: number,
  durationDays: number = CONSTRUCTION_DURATION_DAYS,
): number {
  if (!Number.isFinite(startedDay) || startedDay <= 0) return 100;
  const duration = Number.isFinite(durationDays) && durationDays > 0 ? durationDays : CONSTRUCTION_DURATION_DAYS;
  const elapsed = Math.max(0, Math.floor(currentDay) - Math.floor(startedDay));
  return Math.min(100, Math.floor((elapsed * 100) / duration));
}

/** Casa pronta para morar (original ou obra concluída); obra em andamento não. */
export function isHouseBuilt(house: Pick<HouseRecord, "constructionProgress" | "constructionStartedDay">): boolean {
  return house.constructionProgress >= 100;
}

/**
 * Custo da construção pelo multiplicador de obra do terreno do lote e pelos
 * andares (v0.28.0): cada andar custa a base inteira e a estrutura fica
 * 15% mais cara por andar extra (fundação/estrutura por altura) — prédio
 * alto nunca sai pelo preço de casa no mesmo terreno. Casinha de vila
 * (v0.29.0) custa 60% da base: menor e sem garagem própria, mas divide o
 * pátio e o portão com as vizinhas do conjunto. Unidade de condomínio
 * (v0.30.0) custa 80% da base: menor que casa, com pátio, muro e portaria
 * rateados no projeto do conjunto.
 */
export function constructionCostFor(terrainMultiplier: number, floors: number = 1, kind: HouseKind = "house"): number {
  const multiplier = Number.isFinite(terrainMultiplier) && terrainMultiplier > 0
    ? terrainMultiplier
    : 1;
  if (kind === "village") {
    return Math.max(1, Math.round(HOUSE_CONSTRUCTION_BASE * multiplier * VILLAGE_CONSTRUCTION_COST_FACTOR));
  }
  if (kind === "condominium") {
    return Math.max(1, Math.round(HOUSE_CONSTRUCTION_BASE * multiplier * CONDOMINIUM_CONSTRUCTION_COST_FACTOR));
  }
  const floorCount = houseFloorsFor(floors);
  const heightFactor = 1 + (floorCount - 1) * 0.15;
  return Math.max(1, Math.round(HOUSE_CONSTRUCTION_BASE * multiplier * floorCount * heightFactor));
}

/** Taxa mensal de condomínio da unidade (R$; v0.30.0): só unidades de
 *  condomínio pagam; casa, prédio e vila ficam em 0. */
export function condoFeeFor(kind: HouseKind): number {
  return kind === "condominium" ? CONDO_FEE_PER_MONTH : 0;
}

/** Aluguel mensal base de uma casa (R$), antes do ajuste pela condição. */
export const RENT_BASE_PER_MONTH = 300;

/** Fator do aluguel mensal por faixa de condição da casa. */
export const RENT_FACTOR_BY_BAND: Record<HouseConditionBand, number> = {
  boa: 1.2,
  regular: 1,
  ruim: 0.85,
  "crítica": 0.7,
};

/** Aluguel mensal de uma casa na condição atual (arredondado, mínimo R$ 1).
 *  Prédios (v0.28.0) somam o aluguel de cada andar. */
export function monthlyRentFor(condition: number, floors: number = 1): number {
  const factor = RENT_FACTOR_BY_BAND[houseBandFor(condition)];
  return Math.max(1, Math.round(RENT_BASE_PER_MONTH * factor * houseFloorsFor(floors)));
}

/** Preço base de compra de uma casa (R$), antes do ajuste pela condição. */
export const HOUSE_PURCHASE_BASE = 9000;

/** Fator do preço de compra por faixa de condição da casa. */
export const PURCHASE_FACTOR_BY_BAND: Record<HouseConditionBand, number> = {
  boa: 1.2,
  regular: 1,
  ruim: 0.85,
  "crítica": 0.7,
};

/** Preço de compra de uma casa na condição atual (arredondado, mínimo R$ 1).
 *  Prédios (v0.28.0) custam a soma dos andares. */
export function purchasePriceFor(condition: number, floors: number = 1): number {
  const factor = PURCHASE_FACTOR_BY_BAND[houseBandFor(condition)];
  return Math.max(1, Math.round(HOUSE_PURCHASE_BASE * factor * houseFloorsFor(floors)));
}

/**
 * Financiamento e valorização (Fase 3, v0.37.0): o preço de tabela
 * (`purchasePriceFor`) é o preço de uma casa no terreno plano do núcleo.
 * O valor de mercado ajusta esse preço pela localização — terreno difícil
 * de construir (colina/montanha, multiplicador alto) vale menos, terreno
 * plano e central vale mais — e é esse valor que a compra e o financiamento
 * usam. A valorização nunca é mágica: condição, andares e terreno explicam
 * o preço inteiro, sem bônus escondido.
 */

/** Fator de valor de mercado pelo multiplicador de obra do terreno do lote:
 *  terreno plano (×1,0) vale ~1,0; colina cara de construir (×2,0) vale
 *  0,85; o fator fica sempre entre 0,85 e 1,15. */
export function locationValueFactorFor(buildCostMultiplier: number): number {
  const multiplier = Number.isFinite(buildCostMultiplier) && buildCostMultiplier > 0
    ? buildCostMultiplier
    : 1;
  // Arredondado a 4 casas para o terreno plano (×1,0) dar exatamente 1,0 —
  // sem o arredondamento, 1,15 − 0,15 dá 0,9999999999999999 em ponto flutuante.
  return Math.round(Math.max(0.85, Math.min(1.15, 1.15 - 0.15 * multiplier)) * 10000) / 10000;
}

/** Valor de mercado de uma moradia (R$): preço de tabela × fator de
 *  localização do lote. Sem lote/terreno conhecido, o fator é 1. */
export function houseValueFor(condition: number, floors: number = 1, buildCostMultiplier: number = 1): number {
  return Math.max(1, Math.round(purchasePriceFor(condition, floors) * locationValueFactorFor(buildCostMultiplier)));
}

/** Entrada do financiamento: 20% do valor de mercado, à vista. */
export const FINANCING_DOWN_PAYMENT_RATE = 0.2;
/** Parcelas mensais do financiamento (2 anos). */
export const FINANCING_INSTALLMENTS = 24;
/** Juros totais sobre o valor financiado (10% no prazo inteiro, sem
 *  capitalização por mês — regra simples e legível no HUD). */
export const FINANCING_INTEREST_RATE = 0.1;
/** Parcelas em atraso que cancelam o financiamento (a casa volta a alugada). */
export const FINANCING_MAX_MISSED_INSTALLMENTS = 3;

/** Condições do financiamento de um valor de mercado (R$): entrada,
 *  total financiado com juros, parcela mensal e número de parcelas. */
export function financingTermsFor(price: number): {
  downPayment: number;
  financedTotal: number;
  monthlyInstallment: number;
  installments: number;
} {
  const safePrice = Math.max(1, Math.floor(price));
  const downPayment = Math.max(1, Math.ceil(safePrice * FINANCING_DOWN_PAYMENT_RATE));
  // round em vez de ceil: 7200 × 1,1 dá 7920.000000000001 em ponto flutuante.
  const financedTotal = Math.max(1, Math.round((safePrice - downPayment) * (1 + FINANCING_INTEREST_RATE)));
  const monthlyInstallment = Math.max(1, Math.ceil(financedTotal / FINANCING_INSTALLMENTS));
  return { downPayment, financedTotal, monthlyInstallment, installments: FINANCING_INSTALLMENTS };
}

/** O morador tem dinheiro para a entrada do financiamento deste valor. */
export function canStartFinancing(money: number, price: number): boolean {
  return Number.isFinite(money) && money >= financingTermsFor(price).downPayment;
}

/** Parcelas inteiras em atraso pelo atraso acumulado (R$) e a parcela mensal. */
export function missedInstallmentsFor(financingArrears: number, monthlyInstallment: number): number {
  if (!Number.isFinite(financingArrears) || financingArrears <= 0) return 0;
  return Math.floor(financingArrears / Math.max(1, Math.floor(monthlyInstallment)));
}

/** A casa está com financiamento ativo (dono pagando parcelas). */
export function isHouseFinanced(house: Pick<HouseRecord, "ownerId" | "installmentsLeft">): boolean {
  return house.ownerId !== null && house.installmentsLeft > 0;
}

/**
 * Venda de casa própria (Fase 3, v0.38.0): o dono pode realizar o valor
 * da casa — vender para o mercado, receber o líquido e seguir morando de
 * aluguel na mesma casa. A venda não é todo dia: a rolagem determinística
 * abre a janela 1 dia a cada ~3 anos por par dono-casa, e só depois de 1
 * ano de posse (nada de comprar e vender no mês seguinte). O líquido é o
 * valor de mercado menos 5% de custo de transação (cartório/corretagem
 * abstratos) menos a dívida que ainda falta do financiamento — com o
 * financiamento, o que falta pagar é quitado na venda; sem líquido
 * positivo não há venda (não faz sentido vender para ficar devendo).
 * Depois de vender, o ex-dono fica 1 ano sem poder comprar outra casa:
 * sem a carência, ele recompraria a mesma casa no dia seguinte, com o
 * dinheiro da venda no bolso, e a cidade viraria um gira-gira de compra
 * e venda. A carência vale para qualquer compra, não só a mesma casa.
 */

/** Custo de transação da venda: 5% do valor de mercado. */
export const SALE_FEE_RATE = 0.05;
/** Janela de venda: 1 dia a cada ~3 anos por par dono-casa. */
export const SALE_ROLL_DAYS = 1095;
/** Posse mínima antes de vender: 1 ano de casa própria. */
export const SALE_MIN_OWNERSHIP_DAYS = 365;
/** Carência para comprar outra casa depois de vender: 1 ano. */
export const SALE_REBUY_COOLDOWN_DAYS = 365;

/** Hoje é o dia da rolagem de venda deste par dono-casa (1 em 1095 dias). */
export function saleDueToday(ownerId: string, houseId: string, day: number): boolean {
  if (!ownerId || !houseId || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${ownerId}:${houseId}:sale`) + Math.floor(day) * 173) % SALE_ROLL_DAYS === 0;
}

/** Custo de transação da venda (R$): 5% do valor de mercado, arredondado. */
export function saleFeeFor(price: number): number {
  return Math.max(0, Math.round(Math.max(0, Math.floor(price)) * SALE_FEE_RATE));
}

/** Dívida a quitar na venda (R$): o que falta do financiamento + atraso. */
export function saleDebtFor(financedTotal: number, financingArrears: number): number {
  return Math.max(0, Math.floor(financedTotal)) + Math.max(0, Math.floor(financingArrears));
}

/** Líquido da venda (R$): valor − taxa − dívida; nunca abaixo de zero. */
export function saleNetFor(price: number, financedTotal: number, financingArrears: number): number {
  return Math.max(0, Math.floor(price) - saleFeeFor(price) - saleDebtFor(financedTotal, financingArrears));
}

/** O morador pode comprar casa hoje (fora da carência de 1 ano após vender). */
export function canBuyAfterSale(lastSaleDay: number, day: number): boolean {
  if (!Number.isFinite(lastSaleDay) || lastSaleDay <= 0) return true;
  return Math.floor(day) - Math.floor(lastSaleDay) >= SALE_REBUY_COOLDOWN_DAYS;
}

/**
 * Segunda moradia (Fase 3, v0.40.0): quem já é dono da casa onde mora pode
 * comprar uma segunda casa como investimento — financiada ou à vista — e
 * passar a receber o aluguel dos moradores dela. A segunda casa não precisa
 * ser a casa onde ele mora: o dono continua morando na primeira e a renda
 * vem da segunda. O limite é 3 casas por morador (casa própria + 2
 * investimentos, v0.64.0) e 3 financiamentos ativos; com qualquer parcela
 * em atraso numa casa própria, ele não financia outra — primeiro quita o
 * que deve. A terceira moradia segue as mesmas regras da segunda, com
 * rolagem própria (passo 211 para não alinhar com a segunda) e janela de
 * 1 dia a cada ~2 anos por par dono-casa; o aluguel dela também é repassado
 * ao dono no dia 1º e a parcela é cobrada onde ele mora, e a venda segue
 * o mesmo líquido.
 * A compra da segunda casa também não é todo dia: a rolagem determinística
 * abre a janela 1 dia a cada ~2 anos por par dono-casa, e a casa alvo tem
 * de estar construída, sem dono e sem atraso de aluguel (casa em reforma
 * não se compra como investimento: o inquilino pagaria aluguel de obra).
 * O aluguel da segunda casa é repassado ao dono no dia 1º (`advanceRent`
 * credita o que os moradores pagaram); casa vazia não rende nada, e o
 * financiamento da segunda casa é cobrado do dono onde ele morar
 * (`advanceFinancing` não exige que o dono more na casa financiada).
 */

/** Máximo de casas que um morador pode ter (própria + 2 investimentos, v0.64.0). */
export const MAX_OWNED_HOUSES = 3;
/** Máximo de financiamentos ativos por morador (as 3 casas, se quiser). */
export const MAX_FINANCED_HOUSES = 3;
/** Janela de compra da segunda moradia: 1 dia a cada ~2 anos por par dono-casa. */
export const SECOND_HOME_ROLL_DAYS = 730;
/** Janela de compra da terceira moradia: 1 dia a cada ~2 anos por par dono-casa. */
export const THIRD_HOME_ROLL_DAYS = 730;

/** Hoje é o dia da rolagem de segunda moradia deste par dono-casa (1 em 730 dias). */
export function secondHomePurchaseDueToday(ownerId: string, houseId: string, day: number): boolean {
  if (!ownerId || !houseId || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${ownerId}:${houseId}:second-home`) + Math.floor(day) * 197) % SECOND_HOME_ROLL_DAYS === 0;
}

/** Hoje é o dia da rolagem de terceira moradia deste par dono-casa (1 em 730 dias). */
export function thirdHomePurchaseDueToday(ownerId: string, houseId: string, day: number): boolean {
  if (!ownerId || !houseId || !Number.isFinite(day) || day < 1) return false;
  return (hashId(`${ownerId}:${houseId}:third-home`) + Math.floor(day) * 211) % THIRD_HOME_ROLL_DAYS === 0;
}

/** Quantas casas este morador já possui (própria + investimentos). */
export function countOwnedHouses(ownerId: string, houses: Array<{ ownerId: string | null }>): number {
  if (!ownerId) return 0;
  return houses.filter((house) => house.ownerId === ownerId).length;
}

/** Quantos financiamentos ativos este morador já tem. */
export function countFinancedHouses(
  ownerId: string,
  houses: Array<{ ownerId: string | null; installmentsLeft: number }>,
): number {
  if (!ownerId) return 0;
  return houses.filter((house) => house.ownerId === ownerId && house.installmentsLeft > 0).length;
}

/** O morador tem parcela em atraso em alguma casa própria. */
export function hasFinancingArrears(
  ownerId: string,
  houses: Array<{ ownerId: string | null; financingArrears: number }>,
): boolean {
  if (!ownerId) return false;
  return houses.some((house) => house.ownerId === ownerId && house.financingArrears > 0);
}

/** Condições de elegibilidade para comprar uma segunda moradia (investimento). */
export interface SecondHomeBuyer {
  id: string;
  alive: boolean;
  ageYears: number;
  lastSaleDay: number;
}

/** O morador pode comprar uma segunda casa hoje (antes da rolagem do dia). */
export function canBuySecondHome(
  buyer: SecondHomeBuyer,
  houses: Array<{ ownerId: string | null; installmentsLeft: number; financingArrears: number }>,
  day: number,
): boolean {
  if (!buyer.alive || buyer.ageYears < 18) return false;
  if (countOwnedHouses(buyer.id, houses) !== 1) return false;
  if (hasFinancingArrears(buyer.id, houses)) return false;
  if (!canBuyAfterSale(buyer.lastSaleDay ?? 0, day)) return false;
  return true;
}

/** O morador pode financiar esta segunda casa (limite de financiamentos ativos). */
export function canFinanceSecondHome(
  buyerId: string,
  houses: Array<{ ownerId: string | null; installmentsLeft: number }>,
): boolean {
  return countFinancedHouses(buyerId, houses) < MAX_FINANCED_HOUSES;
}

/** Condições de elegibilidade para comprar uma terceira moradia (investimento). */
export type ThirdHomeBuyer = SecondHomeBuyer;

/** O morador pode comprar uma terceira casa hoje (antes da rolagem do dia). */
export function canBuyThirdHome(
  buyer: ThirdHomeBuyer,
  houses: Array<{ ownerId: string | null; installmentsLeft: number; financingArrears: number }>,
  day: number,
): boolean {
  if (!buyer.alive || buyer.ageYears < 18) return false;
  if (countOwnedHouses(buyer.id, houses) !== 2) return false;
  if (hasFinancingArrears(buyer.id, houses)) return false;
  if (!canBuyAfterSale(buyer.lastSaleDay ?? 0, day)) return false;
  return true;
}

/** O morador pode financiar esta terceira casa (limite de financiamentos ativos). */
export function canFinanceThirdHome(
  buyerId: string,
  houses: Array<{ ownerId: string | null; installmentsLeft: number }>,
): boolean {
  return countFinancedHouses(buyerId, houses) < MAX_FINANCED_HOUSES;
}

/** Quanto cada adulto morador paga do aluguel do mês (0 sem adultos). */
export function rentShareFor(rent: number, adultCount: number): number {
  if (adultCount <= 0 || rent <= 0) return 0;
  return Math.ceil(rent / adultCount);
}

/** Abaixo desta condição a casa entra na fila de reforma paga. */
export const RENOVATION_THRESHOLD = 35;
/** A condição nunca passa deste piso (casa degradada, nunca destruída). */
export const HOUSE_CONDITION_FLOOR = 10;
/** Custo em R$ por ponto de condição faltando até 100. */
export const RENOVATION_COST_PER_POINT = 6;

/**
 * Reforma com material e mão de obra (Fase 3, v0.34.0): a reforma deixou de
 * ser pagamento instantâneo e virou obra por etapas. O material sai do
 * estoque real das fábricas — metal da Fundição, componentes da fábrica de
 * Componentes — e a mão de obra é paga dia a dia ao morador adulto mais
 * rico da casa (diaristas da cidade, abstraídos no custo). Sem material em
 * estoque ou sem dinheiro, a reforma nem começa; sem saldo no meio da
 * obra, ela pausa (sem decair) até o morador ter dinheiro de novo.
 */

/** Preço de uma unidade de metal comprada da Fundição para a reforma (R$). */
export const RENOVATION_METAL_PRICE = 30;
/** Preço de uma unidade de componentes comprada para a reforma (R$). */
export const RENOVATION_COMPONENTS_PRICE = 45;
/** Mão de obra da reforma por dia de obra (R$, paga dia a dia). */
export const RENOVATION_LABOR_PER_DAY = 25;
/** Dias de obra de uma reforma: 1 dia a cada 10 pontos faltantes (2–10). */
export const RENOVATION_MIN_DURATION_DAYS = 2;
export const RENOVATION_MAX_DURATION_DAYS = 10;

/** Material da reforma pelos pontos faltantes: 1 metal a cada 15 pontos e
 *  1 componente a cada 20 pontos (mínimo 1 de cada quando há o que reformar). */
export function renovationMaterialFor(missingPoints: number): { metal: number; components: number } {
  const missing = Math.max(0, Math.floor(missingPoints));
  if (missing <= 0) return { metal: 0, components: 0 };
  return {
    metal: Math.max(1, Math.ceil(missing / 15)),
    components: Math.max(1, Math.ceil(missing / 20)),
  };
}

/** Dias de obra da reforma pelos pontos faltantes (2–10 dias). */
export function renovationDurationFor(missingPoints: number): number {
  const missing = Math.max(0, Math.floor(missingPoints));
  if (missing <= 0) return 0;
  return Math.max(
    RENOVATION_MIN_DURATION_DAYS,
    Math.min(RENOVATION_MAX_DURATION_DAYS, Math.ceil(missing / 10)),
  );
}

/** Custo do material da reforma (R$), pelo preço de cada insumo. */
export function renovationMaterialCostFor(material: { metal: number; components: number }): number {
  return Math.max(0, Math.floor(material.metal)) * RENOVATION_METAL_PRICE
    + Math.max(0, Math.floor(material.components)) * RENOVATION_COMPONENTS_PRICE;
}

/** Custo total da mão de obra da reforma (R$), pelos dias de obra. */
export function renovationLaborCostFor(durationDays: number): number {
  return Math.max(0, Math.floor(durationDays)) * RENOVATION_LABOR_PER_DAY;
}

/** Custo total da reforma (R$): material pago no início + mão de obra. */
export function renovationTotalCostFor(missingPoints: number): number {
  const material = renovationMaterialFor(missingPoints);
  return renovationMaterialCostFor(material) + renovationLaborCostFor(renovationDurationFor(missingPoints));
}

/** Casa com reforma em andamento (começou e ainda não chegou a 100%). */
export function isHouseUnderRenovation(house: Pick<HouseRecord, "renovationStartedDay" | "renovationProgress">): boolean {
  return house.renovationStartedDay > 0 && house.renovationProgress < 100;
}

/**
 * Pedreiro da reforma (Fase 3, v0.35.0): a mão de obra da v0.34.0 era um
 * custo abstrato pago a "diaristas da cidade" — o dinheiro sumia. Agora a
 * obra tem um rosto: um morador adulto da própria casa, que trabalha no
 * canteiro em horário de obra (8h–17h) em vez de ir à fábrica e recebe os
 * R$ 25/dia — o dinheiro circula dentro da cidade, e o pedreiro ganha
 * experiência (cada reforma concluída conta na ficha dele).
 */

/** Horário de obra do pedreiro: das 8h às 17h (dentro do turno da manhã). */
export const BUILDER_WORK_START_HOUR = 8;
export const BUILDER_WORK_END_HOUR = 17;

/** Hora dentro do horário de obra do pedreiro (8h ≤ hora < 17h). */
export function isBuilderWorkTime(hour: number): boolean {
  if (!Number.isFinite(hour)) return false;
  return hour >= BUILDER_WORK_START_HOUR && hour < BUILDER_WORK_END_HOUR;
}

/** Morador elegível a pedreiro (adulto vivo da casa em reforma). */
export interface RenovationBuilderCandidate {
  id: string;
  alive: boolean;
  ageYears: number;
  homeId: string;
  jobFactoryId: string;
  wagePerHour: number;
  profession?: ProfessionId;
}

/**
 * Escolhe o pedreiro da reforma entre os adultos da casa: primeiro o
 * pedreiro formal (v0.39.0 — o ofício reconhecido tem prioridade na obra);
 * depois quem está desempregado (não tira ninguém da fábrica); senão, quem
 * tem o menor salário por hora (a obra custa menos à cidade em produção
 * perdida); desempate determinístico por id. Sem adulto na casa, null — a
 * obra segue com mão de obra abstrata (v0.34.0) e o dinheiro sai da cidade.
 */
export function pickRenovationBuilder(
  candidates: RenovationBuilderCandidate[],
  houseId: string,
): string | null {
  const adults = candidates.filter(
    (candidate) => candidate.alive && candidate.ageYears >= 18 && candidate.homeId === houseId,
  );
  if (adults.length === 0) return null;
  const sorted = [...adults].sort((a, b) => {
    const aFormal = a.profession === "pedreiro" ? 0 : 1;
    const bFormal = b.profession === "pedreiro" ? 0 : 1;
    if (aFormal !== bFormal) return aFormal - bFormal;
    const aUnemployed = a.jobFactoryId === "" ? 0 : 1;
    const bUnemployed = b.jobFactoryId === "" ? 0 : 1;
    if (aUnemployed !== bUnemployed) return aUnemployed - bUnemployed;
    if (a.wagePerHour !== b.wagePerHour) return a.wagePerHour - b.wagePerHour;
    return a.id.localeCompare(b.id);
  });
  return sorted[0].id;
}

/** Condição da casa após `progress`% da reforma (sobe do início até 100). */
export function renovationConditionFor(startCondition: number, progress: number): number {
  const start = Math.max(HOUSE_CONDITION_FLOOR, Math.min(100, startCondition));
  const safeProgress = Math.max(0, Math.min(100, progress));
  return Math.min(100, start + ((100 - start) * safeProgress) / 100);
}

function hashId(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  // Finalizador splitmix-like: ids parecidos ("casa-1", "casa-2") não
  // compartilham os bits baixos, então condição/decadência variam de verdade.
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

export function clampHouseCondition(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(HOUSE_CONDITION_FLOOR, Math.min(100, value));
}

// --- Crescimento por demanda (Fase D, PLANO-FINAL §7) ---

/**
 * Obra por etapas com material e trabalhador de verdade (Fase D, §7.2):
 * fundação → paredes → telhado → acabamento. Cada etapa consome material
 * do estoque real (madeira da mata, pedra da pedreira, pagos ao produtor
 * pelo preço-base) e dias de pedreiro (R$ 25/dia, como a reforma). Sem
 * material, sem pedreiro ou sem dinheiro do patrocinador, a obra para no
 * estágio em que está — com andaime visível e o motivo no HUD. Nada surge
 * do nada: casa exige lote, dinheiro, material e trabalhador.
 */
export type ProjectKind =
  | "casa" | "sala-escola" | "faculdade" | "hospital"
  | "prefeitura" | "templo" | "delegacia" | "bombeiros";

export type ProjectStage = "fundacao" | "paredes" | "telhado" | "acabamento" | "pronta";

export const PROJECT_STAGES: ProjectStage[] = [
  "fundacao", "paredes", "telhado", "acabamento",
];

export const PROJECT_STAGE_LABELS: Record<ProjectStage, string> = {
  fundacao: "fundação",
  paredes: "paredes",
  telhado: "telhado",
  acabamento: "acabamento",
  pronta: "pronta",
};

/** Uso do solo do lote que o projeto ocupa quando entregue. */
export type ProjectLotUse = "residencial" | "serviço";

/** Especificação de um tipo de obra: material total e dias por etapa. */
export interface ProjectSpec {
  label: string;
  /** Material total da obra (madeira da mata + pedra da pedreira). */
  material: { madeira: number; pedra: number };
  /** Material por etapa (soma = material total). */
  stageMaterials: Array<{ madeira: number; pedra: number }>;
  /** Dias de pedreiro por etapa (soma = duração total). */
  stageDays: number[];
  /** Uso do lote depois de entregue. */
  lotUse: ProjectLotUse;
  /** Nome do prédio de serviço (só para os tipos que viram prédio). */
  buildingName?: string;
}

export const PROJECT_SPECS: Record<ProjectKind, ProjectSpec> = {
  casa: {
    label: "casa",
    material: { madeira: 12, pedra: 8 },
    stageMaterials: [
      { madeira: 0, pedra: 4 },
      { madeira: 4, pedra: 4 },
      { madeira: 6, pedra: 0 },
      { madeira: 2, pedra: 0 },
    ],
    stageDays: [2, 3, 2, 2],
    lotUse: "residencial",
  },
  "sala-escola": {
    label: "sala da escola",
    material: { madeira: 7, pedra: 4 },
    stageMaterials: [
      { madeira: 0, pedra: 2 },
      { madeira: 3, pedra: 2 },
      { madeira: 3, pedra: 0 },
      { madeira: 1, pedra: 0 },
    ],
    stageDays: [1, 2, 1, 1],
    lotUse: "serviço",
  },
  faculdade: {
    label: "faculdade",
    material: { madeira: 20, pedra: 20 },
    stageMaterials: [
      { madeira: 2, pedra: 8 },
      { madeira: 6, pedra: 8 },
      { madeira: 8, pedra: 4 },
      { madeira: 4, pedra: 0 },
    ],
    stageDays: [3, 5, 4, 3],
    lotUse: "serviço",
    buildingName: "Faculdade",
  },
  hospital: {
    label: "hospital",
    material: { madeira: 25, pedra: 25 },
    stageMaterials: [
      { madeira: 3, pedra: 10 },
      { madeira: 8, pedra: 10 },
      { madeira: 10, pedra: 5 },
      { madeira: 4, pedra: 0 },
    ],
    stageDays: [4, 6, 5, 4],
    lotUse: "serviço",
    buildingName: "Hospital",
  },
  prefeitura: {
    label: "prefeitura",
    material: { madeira: 30, pedra: 30 },
    stageMaterials: [
      { madeira: 4, pedra: 12 },
      { madeira: 10, pedra: 12 },
      { madeira: 12, pedra: 6 },
      { madeira: 4, pedra: 0 },
    ],
    stageDays: [4, 7, 5, 4],
    lotUse: "serviço",
    buildingName: "Prefeitura",
  },
  templo: {
    label: "templo",
    material: { madeira: 15, pedra: 15 },
    stageMaterials: [
      { madeira: 2, pedra: 6 },
      { madeira: 5, pedra: 6 },
      { madeira: 6, pedra: 3 },
      { madeira: 2, pedra: 0 },
    ],
    stageDays: [3, 4, 3, 2],
    lotUse: "serviço",
    buildingName: "Templo",
  },
  delegacia: {
    label: "delegacia",
    material: { madeira: 15, pedra: 15 },
    stageMaterials: [
      { madeira: 2, pedra: 6 },
      { madeira: 5, pedra: 6 },
      { madeira: 6, pedra: 3 },
      { madeira: 2, pedra: 0 },
    ],
    stageDays: [3, 4, 3, 2],
    lotUse: "serviço",
    buildingName: "Delegacia",
  },
  bombeiros: {
    label: "quartel de bombeiros",
    material: { madeira: 18, pedra: 18 },
    stageMaterials: [
      { madeira: 2, pedra: 7 },
      { madeira: 6, pedra: 7 },
      { madeira: 7, pedra: 4 },
      { madeira: 3, pedra: 0 },
    ],
    stageDays: [3, 5, 3, 3],
    lotUse: "serviço",
    buildingName: "Quartel de Bombeiros",
  },
};

/** Preço-base do material de obra (R$; mesmo base da economia, Fase C). */
export const PROJECT_MATERIAL_PRICES = { madeira: 8, pedra: 10 } as const;
/** Diária do pedreiro na obra (R$; igual à reforma, v0.34.0). */
export const PROJECT_LABOR_PER_DAY = RENOVATION_LABOR_PER_DAY;

/** Dias totais de pedreiro de um tipo de obra. */
export function projectDurationFor(kind: ProjectKind): number {
  return PROJECT_SPECS[kind].stageDays.reduce((sum, days) => sum + days, 0);
}

/** Custo total de um tipo de obra (R$): material a preço-base + diárias. */
export function projectCostFor(kind: ProjectKind): number {
  const spec = PROJECT_SPECS[kind];
  return spec.material.madeira * PROJECT_MATERIAL_PRICES.madeira
    + spec.material.pedra * PROJECT_MATERIAL_PRICES.pedra
    + projectDurationFor(kind) * PROJECT_LABOR_PER_DAY;
}

/** Uma obra em andamento (ou parada) por demanda. */
export interface ConstructionProject {
  id: string;
  kind: ProjectKind;
  /** Lote da obra (vazio reservado, quarteirão novo ou o lote da escola). */
  lotId: string;
  /** Casa nova que a obra vai entregar (só kind "casa"). */
  houseId?: string;
  /** Etapa atual (0–3 trabalhando, 4 = pronta/entregue). */
  stageIndex: number;
  /** Dias de pedreiro já trabalhados na etapa atual. */
  daysWorkedThisStage: number;
  /** Material já comprado e reservado na obra, por item. */
  materialPaid: { madeira: number; pedra: number };
  /** Id da casa (homeId) da família patrocinadora; undefined = sem patrocinador ainda. */
  sponsorHomeId?: string;
  /** Pedreiro da obra (adulto com habilidade de alvenaria). */
  builderId?: string;
  /** Dia absoluto em que a obra começou. */
  startedDay: number;
  /** Motivo da parada, quando a obra está parada (HUD): "falta madeira",
   *  "falta pedra", "falta pedreiro" ou "sem dinheiro do patrocinador". */
  stalledReason?: string;
  /** Demanda que originou a obra. */
  demandId?: string;
  /** Quem vai morar na casa (só kind "casa" com casal esperando). */
  moverIds?: string[];
}

/** Etapa atual da obra, como rótulo. */
export function projectStageFor(project: ConstructionProject): ProjectStage {
  return project.stageIndex >= PROJECT_STAGES.length ? "pronta" : PROJECT_STAGES[project.stageIndex];
}

/** Progresso da obra 0–100 (por dias de pedreiro trabalhados). */
export function projectProgressFor(project: ConstructionProject): number {
  const spec = PROJECT_SPECS[project.kind];
  const total = projectDurationFor(project.kind);
  let worked = 0;
  for (let index = 0; index < project.stageIndex && index < spec.stageDays.length; index += 1) {
    worked += spec.stageDays[index];
  }
  worked += Math.min(project.daysWorkedThisStage, spec.stageDays[Math.min(project.stageIndex, spec.stageDays.length - 1)] ?? 0);
  return Math.max(0, Math.min(100, Math.floor((worked * 100) / Math.max(1, total))));
}

/** A obra está parada (tem motivo registrado)? */
export function isProjectStalled(project: ConstructionProject): boolean {
  return project.stalledReason !== undefined && project.stageIndex < PROJECT_STAGES.length;
}

/** Uma demanda de crescimento: a cidade precisa de algo e o HUD mostra. */
export type DemandKind =
  | "moradia" | "sala-escola" | "faculdade" | "hospital"
  | "prefeitura" | "templo" | "delegacia" | "bombeiros" | "professor";

export interface HousingDemand {
  id: string;
  kind: DemandKind;
  /** Chave de dedup: família (homeId), turma ou serviço — uma demanda
   *  aguardando por chave; sem ela o HUD encheria de repetidas. */
  key: string;
  label: string;
  detail: string;
  sinceDay: number;
  status: "aguardando" | "em-obra" | "atendida";
  projectId?: string;
  /** Quem vai morar na casa (só moradia com casal esperando). */
  moverIds?: string[];
  /** Casa (homeId) da família que precisa (só moradia). */
  familyHomeId?: string;
}

/** Prédio de serviço entregue por obra da Fase D (hospital, prefeitura,
 *  faculdade, templo, delegacia, bombeiros) — o cliente desenha pelo lote. */
export interface ServiceBuilding {
  id: string;
  kind: ProjectKind;
  lotId: string;
  name: string;
  deliveredDay: number;
}

/** Estado da faculdade (Fase D, §7.5): professor por matéria, formandos e
 *  quem espera para se formar porque a matéria fechou. */
export interface CollegeState {
  /** Prédio entregue (dia absoluto); undefined = ainda sem prédio. */
  buildingDeliveredDay?: number;
  /** Professor por matéria (id do morador); matéria sem professor não abre. */
  teachers: Partial<Record<SubjectId, string>>;
  /** Formandos: morador → matéria em que se formou. */
  graduates: Record<string, SubjectId>;
  /** Quem concluiu os dias mas espera o professor para se formar. */
  graduationWaits: Record<string, { subject: SubjectId; sinceDay: number }>;
}

/** Estado do crescimento por demanda (Fase D): demandas, obras, faculdade,
 *  prédios entregues, ocorrências e o primeiro dia de cada necessidade de
 *  moradia (para o invariante dos 90 dias). */
export interface GrowthState {
  demands: HousingDemand[];
  projects: ConstructionProject[];
  college: CollegeState;
  buildings: ServiceBuilding[];
  /** Ocorrências que pedem delegacia/bombeiros (morte na cidade, dia + tipo). */
  occurrences: Array<{ day: number; kind: string }>;
  /** Primeiro dia em que cada chave de moradia passou a precisar de casa. */
  housingNeedSince: Record<string, number>;
  /** Quarteirões novos abertos (bandas de lotes dentro da grade). */
  blocksOpened: number;
}

export function createGrowthState(): GrowthState {
  return {
    demands: [],
    projects: [],
    college: { teachers: {}, graduates: {}, graduationWaits: {} },
    buildings: [],
    occurrences: [],
    housingNeedSince: {},
    blocksOpened: 0,
  };
}

/** Normalização do estado de crescimento guardado (Fase D): saves v1 da
 *  Fase A/B/C não têm `growth` — ganham o estado inicial sem rejeitar o
 *  save; registro inválido é descartado, sem apagar a cidade. */
export function normalizeGrowthState(raw: unknown): GrowthState {
  const base = createGrowthState();
  if (!raw || typeof raw !== "object") return base;
  const state = raw as Partial<GrowthState>;
  const demands = Array.isArray(state.demands)
    ? state.demands.filter((entry): entry is HousingDemand =>
      !!entry && typeof entry.id === "string" && typeof entry.kind === "string"
      && typeof entry.key === "string" && typeof entry.sinceDay === "number"
      && typeof entry.label === "string" && typeof entry.detail === "string")
    : [];
  const projects = Array.isArray(state.projects)
    ? state.projects.filter((entry): entry is ConstructionProject =>
      !!entry && typeof entry.id === "string" && typeof entry.kind === "string"
      && typeof entry.lotId === "string" && typeof entry.stageIndex === "number"
      && typeof entry.startedDay === "number")
    : [];
  const buildings = Array.isArray(state.buildings)
    ? state.buildings.filter((entry): entry is ServiceBuilding =>
      !!entry && typeof entry.id === "string" && typeof entry.lotId === "string"
      && typeof entry.name === "string" && typeof entry.deliveredDay === "number")
    : [];
  const occurrences = Array.isArray(state.occurrences)
    ? state.occurrences.filter((entry): entry is { day: number; kind: string } =>
      !!entry && typeof entry.day === "number" && typeof entry.kind === "string")
    : [];
  const college: Partial<CollegeState> = state.college && typeof state.college === "object" ? state.college : {};
  return {
    demands,
    projects,
    college: {
      buildingDeliveredDay: typeof college.buildingDeliveredDay === "number"
        ? college.buildingDeliveredDay : undefined,
      teachers: (college.teachers ?? {}) as Partial<Record<SubjectId, string>>,
      graduates: (college.graduates ?? {}) as Record<string, SubjectId>,
      graduationWaits: (college.graduationWaits ?? {}) as Record<string, { subject: SubjectId; sinceDay: number }>,
    },
    buildings,
    occurrences,
    housingNeedSince: (state.housingNeedSince ?? {}) as Record<string, number>,
    blocksOpened: typeof state.blocksOpened === "number" && state.blocksOpened >= 0
      ? Math.floor(state.blocksOpened) : 0,
  };
}

/** Pedreiro da obra (Fase D): adulto vivo com habilidade de alvenaria —
 *  primeiro o pedreiro formal, depois quem está desempregado (não tira
 *  ninguém da fábrica), senão o de menor salário; desempate por id.
 *  Sem adulto com alvenaria, null — e a obra para com "falta pedreiro". */
export interface ProjectBuilderCandidate {
  id: string;
  alive: boolean;
  ageYears: number;
  jobFactoryId: string;
  wagePerHour: number;
  profession?: string;
  skills: readonly string[];
}

export function pickProjectBuilder(
  candidates: readonly ProjectBuilderCandidate[],
): string | null {
  const builders = candidates.filter(
    (candidate) => candidate.alive && candidate.ageYears >= 18 && candidate.skills.includes("alvenaria"),
  );
  if (builders.length === 0) return null;
  const sorted = [...builders].sort((a, b) => {
    const aFormal = a.profession === "pedreiro" ? 0 : 1;
    const bFormal = b.profession === "pedreiro" ? 0 : 1;
    if (aFormal !== bFormal) return aFormal - bFormal;
    const aUnemployed = a.jobFactoryId === "" ? 0 : 1;
    const bUnemployed = b.jobFactoryId === "" ? 0 : 1;
    if (aUnemployed !== bUnemployed) return aUnemployed - bUnemployed;
    if (a.wagePerHour !== b.wagePerHour) return a.wagePerHour - b.wagePerHour;
    return a.id.localeCompare(b.id);
  });
  return sorted[0].id;
}

/** Resumo do crescimento para o HUD (Fase D, §7.1/§7.5): demandas,
 *  obras com estágio e motivo da parada, escola e faculdade. Puro — o
 *  cliente usa o mesmo resumo que os testes. */
export interface GrowthSummary {
  waitingFamilies: number;
  demandsWaiting: Array<{ kind: DemandKind; label: string; detail: string; sinceDay: number }>;
  projects: Array<{
    id: string; kind: ProjectKind; label: string; lotId: string;
    stage: ProjectStage; progress: number; stalledReason?: string;
  }>;
  schoolRooms: number;
  schoolStudents: number;
  schoolCapacity: number;
  schoolWaitingStudents: number;
  schoolTeachers: number;
  collegeBuilding: boolean;
  collegeOpen: SubjectId[];
  collegeWaiting: SubjectId[];
  collegeStudents: number;
  collegeGraduates: number;
}

export function growthSummaryFor(input: {
  demands: readonly HousingDemand[];
  projects: readonly ConstructionProject[];
  schoolRooms: number;
  schoolStudents: number;
  schoolTeachers: number;
  college: CollegeState;
  collegeStudents: number;
  openSubjects: readonly SubjectId[];
}): GrowthSummary {
  const schoolCapacity = input.schoolRooms * SCHOOL_ROOM_CAPACITY;
  const teacherCapacity = input.schoolTeachers * SCHOOL_ROOM_CAPACITY;
  const effectiveCapacity = Math.min(schoolCapacity, teacherCapacity);
  return {
    waitingFamilies: input.demands.filter(
      (demand) => demand.kind === "moradia" && demand.status !== "atendida",
    ).length,
    demandsWaiting: input.demands
      .filter((demand) => demand.status !== "atendida")
      .map((demand) => ({
        kind: demand.kind, label: demand.label, detail: demand.detail, sinceDay: demand.sinceDay,
      })),
    projects: input.projects
      .filter((project) => project.stageIndex < PROJECT_STAGES.length)
      .map((project) => ({
        id: project.id,
        kind: project.kind,
        label: PROJECT_SPECS[project.kind].label,
        lotId: project.lotId,
        stage: projectStageFor(project),
        progress: projectProgressFor(project),
        stalledReason: project.stalledReason,
      })),
    schoolRooms: input.schoolRooms,
    schoolStudents: input.schoolStudents,
    schoolCapacity,
    schoolWaitingStudents: Math.max(0, input.schoolStudents - effectiveCapacity),
    schoolTeachers: input.schoolTeachers,
    collegeBuilding: input.college.buildingDeliveredDay !== undefined,
    collegeOpen: [...input.openSubjects],
    collegeWaiting: (["matematica", "lingua", "ciencias", "historia", "tecnica"] as SubjectId[])
      .filter((subject) => !input.openSubjects.includes(subject)),
    collegeStudents: input.collegeStudents,
    collegeGraduates: Object.keys(input.college.graduates).length,
  };
}


/** Condição de uma casa recém-criada/migrada: 55–95, determinística por id. */
export function initialHouseConditionForId(id: string): number {
  return 55 + (hashId(id) % 41);
}

/** Pontos de condição perdidos por dia: 0,04–0,10 conforme a casa. */
export function houseDecayPerDayForId(id: string): number {
  return 0.04 + (hashId(`${id}#decay`) % 7) * 0.01;
}

/** Custo da reforma completa a partir da condição atual (0 se já está 100). */
export function renovationCostFor(condition: number): number {
  const missing = 100 - Math.min(100, Math.max(0, condition));
  return Math.ceil(missing * RENOVATION_COST_PER_POINT);
}

export type HouseConditionBand = "boa" | "regular" | "ruim" | "crítica";

/** Faixa legível da condição para o HUD (≤ limiar = crítica, pedindo reforma). */
export function houseBandFor(condition: number): HouseConditionBand {
  if (condition >= 70) return "boa";
  if (condition >= 45) return "regular";
  if (condition > RENOVATION_THRESHOLD) return "ruim";
  return "crítica";
}

/** Registro inicial de uma casa (criação de mundo ou migração de save antigo). */
export function createHouseRecord(id: string, day: number): HouseRecord {
  const safeDay = Math.max(1, Math.floor(day));
  return {
    id,
    kind: houseKindForId(id),
    condition: initialHouseConditionForId(id),
    lastRenovationDay: safeDay,
    renovations: 0,
    rentArrears: 0,
    // A primeira cobrança cai no próximo dia 1º do mês após a criação/migração.
    lastRentDay: safeDay,
    rentPaidTotal: 0,
    ownerId: null,
    boughtDay: 0,
    purchaseTotal: 0,
    builtDay: 0,
    constructionCost: 0,
    constructionStartedDay: 0,
    constructionProgress: 100,
    floors: 1,
    condoArrears: 0,
    lastCondoFeeDay: safeDay,
    condoFeePaidTotal: 0,
    // v25 (Fase 3): reforma com material e mão de obra — sem reforma em
    // andamento em casa recém-criada/migrada (progresso 100 = sem obra).
    renovationStartedDay: 0,
    renovationProgress: 100,
    renovationStartCondition: 100,
    renovationDurationDays: 0,
    renovationMaterialMetal: 0,
    renovationMaterialComponents: 0,
    renovationLaborPaidTotal: 0,
    renovationMaterialCost: 0,
    // v26 (Fase 3): pedreiro da reforma — casa nova não tem obra em andamento.
    renovationBuilderId: null,
    // v28 (Fase 3): financiamento da compra — casa nova é alugada, sem
    // financiamento (à vista ou financiado só vira dono quem mora nela).
    financedTotal: 0,
    installmentsLeft: 0,
    monthlyInstallment: 0,
    financedDay: 0,
    financingArrears: 0,
  };
}

/**
 * Registro de uma casa recém-construída num lote futuro (v0.24.0): nasce em
 * condição 100 (obra nova), sem dono, sem atraso e com o custo da obra pelo
 * terreno do lote já registrado.
 */
export function createBuiltHouseRecord(id: string, day: number, constructionCost: number): HouseRecord {
  const safeDay = Math.max(1, Math.floor(day));
  const record = createHouseRecord(id, safeDay);
  record.condition = 100;
  record.builtDay = safeDay;
  record.constructionCost = Math.max(0, Math.floor(constructionCost));
  return record;
}

/**
 * Registro de uma casa recém-saída do papel (v0.27.0): a obra começa hoje
 * (progresso 0, ainda não morável nem cobrável) e só vira casa pronta ao
 * completar CONSTRUCTION_DURATION_DAYS — quem conclui é advanceConstruction.
 */
export function createUnderConstructionHouseRecord(
  id: string,
  day: number,
  constructionCost: number,
  floors: number = 1,
  kind?: HouseKind,
): HouseRecord {
  const safeDay = Math.max(1, Math.floor(day));
  const record = createHouseRecord(id, safeDay);
  record.condition = 100;
  record.builtDay = 0;
  record.constructionCost = Math.max(0, Math.floor(constructionCost));
  record.constructionStartedDay = safeDay;
  record.constructionProgress = 0;
  record.floors = houseFloorsFor(floors);
  record.kind = kind ?? houseKindForId(id);
  return record;
}
