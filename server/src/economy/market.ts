import type { Factory, ItemId, WorldState } from "../../../shared/types";
import { itemNames } from "../../../shared/types";
import {
  BASE_PRICES, createEconomyState, isPublicServiceFactory, normalizeEconomyState, priceForItem, totalCityMoney,
} from "../../../shared/economy";
import { recipes } from "../factories/factories";

/** Preços-base (reexportados da regra pura em shared/economy.ts). */
export const basePrices: Record<ItemId, number> = BASE_PRICES;

const producers: Record<ItemId, string> = {
  ore: "mina",
  coal: "mina",
  energy: "usina",
  metal: "fundicao",
  components: "componentes",
  vehicles: "montadora",
  gadgets: "oficina",
  madeira: "mata",
  pedra: "pedreira",
  comida: "fazenda",
  pao: "padaria",
};

const reserve: Record<ItemId, number> = {
  ore: 4, coal: 3, energy: 4, metal: 2, components: 1, vehicles: 0, gadgets: 0,
  madeira: 4, pedra: 3, comida: 5, pao: 2,
};

/** Preço dinâmico de hoje (Fase C): oferta e demanda com teto de ±30%
 *  (ver shared/economy.ts). O `keep` do mercado local não entra no preço —
 *  só o estoque do vendedor e o que vendeu na semana. */
function dynamicPrice(world: WorldState, seller: Factory, item: ItemId) {
  return priceForItem(item, seller.inventory[item], world.economy?.weeklySales[item] ?? 0);
}

/** Uma venda entre fábricas (ou do mercado): transfere dinheiro e estoque,
 *  sem criar nada — e anota a venda da semana para o preço de amanhã. */
function transfer(world: WorldState, buyer: Factory, seller: Factory, item: ItemId, quantity: number, log: (message: string) => void) {
  const price = dynamicPrice(world, seller, item);
  const total = price * quantity;
  if (quantity <= 0 || buyer.money < total || seller.inventory[item] < quantity) return false;
  buyer.money -= total;
  buyer.expensesTotal += total;
  buyer.inventory[item] += quantity;
  seller.money += total;
  seller.revenueTotal += total;
  seller.inventory[item] -= quantity;
  const economy = world.economy;
  if (economy) {
    economy.weeklySales[item] = (economy.weeklySales[item] ?? 0) + quantity;
  }
  log(`${buyer.name} comprou ${quantity} ${itemNames[item]} de ${seller.name} por R$ ${total} (R$ ${price}/un).`);
  return true;
}

/** Dinheiro que entrou na cidade vindo de fora (venda externa, barco,
 *  migrante): é a única fonte de crescimento do dinheiro total — o resto
 *  é transferência interna. Exportado para world.ts (barco, migrante). */
export function recordExternalIn(world: WorldState, amount: number) {
  if (!world.economy) return;
  world.economy.externalIn += Math.max(0, Math.round(amount));
}

/** Demanda externa da cidade (venda de excedentes para fora): o `keep` dos
 *  itens exportáveis fica acima da reserva de comércio do barco
 *  (TRADE_RESERVE_UNITS = 6) — ver o comentário em `tickMarket`.
 *
 *  Calibragem da Fase F: `weeklyMax` é o teto semanal por item — o
 *  comprador de fora só quer uma quantidade por semana. Sem teto, a
 *  oficina vendia tudo o que produzia (até 4 gadgets por ciclo de
 *  mercado, 40 ciclos/dia) e acumulava R$ 100 mil+ em 30 dias (achado da
 *  Fase C): o dinheiro era legítimo (registrado em `externalIn`, sem
 *  quebrar a conservação), mas a escala era absurda perto dos R$ 22 mil
 *  que todas as famílias juntas ganhavam no mesmo período. Com 12
 *  gadgets/semana (~R$ 1,5 mil/semana), a oficina continua lucrando sem
 *  dominar a economia da cidade.
 *
 *  Correção pós-revisão: a energia tinha o mesmo problema sem teto
 *  (item mais vendido, ~100/semana contando interno+externo). O teto de
 *  100/semana (~R$ 1.300/semana a R$ 13/un) fica na mesma ordem do teto
 *  de gadgets (~R$ 1,5 mil/semana) e morde de verdade — sem teto, a
 *  externa chegava a ~25/dia. Calibragem medida: com 60/semana a usina
 *  quebrava (caixa R$ 800 → R$ 483 em 30 dias, folha ~R$ 350/dia); com
 *  100, fica solvente (30 dias no kit: caixa R$ 800 → R$ 1.048; 9 dias
 *  com comércio: receita R$ 4.173 vs despesa R$ 3.173). O excedente
 *  passa a acumular no estoque (a usina produz ~45/dia e a cidade
 *  consome ~25/dia — superprodução estrutural que o comprador sem teto
 *  escondia): visível no HUD, sem criar nem destruir dinheiro. */
export const EXTERNAL_DEMAND: { factoryId: string; item: ItemId; keep: number; max: number; weeklyMax?: number }[] = [
  { factoryId: "usina", item: "energy", keep: 8, max: 6, weeklyMax: 100 },
  { factoryId: "fazenda", item: "comida", keep: 10, max: 8 },
  { factoryId: "padaria", item: "pao", keep: 2, max: 6 },
  { factoryId: "mata", item: "madeira", keep: 8, max: 5 },
  { factoryId: "pedreira", item: "pedra", keep: 8, max: 5 },
  { factoryId: "oficina", item: "gadgets", keep: 8, max: 4, weeklyMax: 12 },
  { factoryId: "mercado", item: "pao", keep: 2, max: 6 },
  { factoryId: "mercado", item: "comida", keep: 5, max: 6 },
  { factoryId: "montadora", item: "vehicles", keep: 0, max: 2 },
  { factoryId: "sua-fabrica", item: "gadgets", keep: 8, max: 6, weeklyMax: 12 },
  { factoryId: "mina", item: "ore", keep: 14, max: 5 },
  { factoryId: "componentes", item: "components", keep: 12, max: 4 },
];

export function tickMarket(world: WorldState, log: (message: string) => void) {
  if (world.tick % 144 !== 0) return;

  // Cada fábrica tenta manter insumos para algumas rodadas de produção.
  for (const buyer of world.factories) {
    const recipe = recipes[buyer.id];
    if (!recipe) continue;
    for (const [itemName, amount] of Object.entries(recipe.inputs)) {
      const item = itemName as ItemId;
      const desired = (amount ?? 1) * (buyer.id === "sua-fabrica" ? 10 : 6);
      if (buyer.inventory[item] >= desired) continue;
      const seller = world.factories.find((factory) => factory.id === producers[item]);
      if (!seller || seller.id === buyer.id) continue;
      const available = Math.max(0, seller.inventory[item] - reserve[item]);
      const quantity = Math.min(desired - buyer.inventory[item], available, 6);
      transfer(world, buyer, seller, item, quantity, log);
    }
  }

  // O mercado não produz nada: ele repõe o estoque comprando pão da padaria
  // e comida da fazenda, para ter o que vender aos moradores e à cidade.
  const market = world.factories.find((factory) => factory.id === "mercado");
  if (market) {
    for (const [item, desired] of [["pao", 8], ["comida", 12]] as [ItemId, number][]) {
      if (market.inventory[item] >= desired) continue;
      const seller = world.factories.find((factory) => factory.id === producers[item]);
      if (!seller || seller.id === market.id) continue;
      const available = Math.max(0, seller.inventory[item] - reserve[item]);
      const quantity = Math.min(desired - market.inventory[item], available, 6);
      transfer(world, market, seller, item, quantity, log);
    }
    // Prateleira vazia (Fase C): sem pão nem comida para repor, o mercado
    // importa de fora — caro (1,5× o preço-base) e lento (chega amanhã).
    // O dinheiro sai da cidade (externalOut) e a falta fica visível no HUD.
    const economy = world.economy;
    if (economy) {
      for (const item of ["pao", "comida"] as ItemId[]) {
        if (market.inventory[item] > 0) continue;
        if (economy.importsInTransit.some((pending) => pending.item === item)) continue;
        const units = 6;
        const cost = Math.round(BASE_PRICES[item] * 1.5) * units;
        if (market.money < cost) continue;
        market.money -= cost;
        market.expensesTotal += cost;
        economy.externalOut += cost;
        economy.importsInTransit.push({ item, units, cost, arriveDay: world.day + 1 });
        economy.economyEvents.unshift({
          tick: world.tick, day: world.day, kind: "import", item,
          cause: `sem ${itemNames[item]} na cidade — prateleira vazia`,
          message: `Mercado importou ${units} ${itemNames[item]} de fora por R$ ${cost} (chega dia ${world.day + 1}).`,
        });
        economy.economyEvents = economy.economyEvents.slice(0, 40);
        log(`Mercado importou ${units} ${itemNames[item]} de fora por R$ ${cost} (chega dia ${world.day + 1}).`);
      }
    }
  }

  // A cidade compra produtos finais e excedentes do kit.
  // Calibragem da Fase C (limitação da Fase A): o "keep" da venda externa
  // tem que ficar ACIMA da reserva de comércio do barco (TRADE_RESERVE_UNITS
  // = 6) nos itens exportáveis — com keep 4 (energia) e keep 1 (gadgets),
  // o mercado vendia o excedente até abaixo da reserva e o barco nunca
  // partia. Com keep 8, o excedente acima de 6 fica para o barco.
  const externalDemand: { factoryId: string; item: ItemId; keep: number; max: number; weeklyMax?: number }[] = EXTERNAL_DEMAND;
  for (const demand of externalDemand) {
    const seller = world.factories.find((factory) => factory.id === demand.factoryId);
    if (!seller) continue;
    let quantity = Math.min(demand.max, Math.max(0, seller.inventory[demand.item] - demand.keep));
    // Teto semanal (Fase F): o comprador de fora só leva `weeklyMax`
    // unidades do item por semana — o excedente fica para a semana que
    // vem (ou para o barco), em vez de virar dinheiro infinito.
    if (demand.weeklyMax !== undefined && world.economy) {
      const soldThisWeek = world.economy.externalSoldWeek[demand.item] ?? 0;
      quantity = Math.min(quantity, Math.max(0, demand.weeklyMax - soldThisWeek));
    }
    if (quantity <= 0) continue;
    const total = Math.round(BASE_PRICES[demand.item] * 1.12) * quantity;
    seller.inventory[demand.item] -= quantity;
    seller.money += total;
    seller.revenueTotal += total;
    recordExternalIn(world, total);
    if (world.economy) {
      world.economy.weeklySales[demand.item] = (world.economy.weeklySales[demand.item] ?? 0) + quantity;
      if (demand.weeklyMax !== undefined) {
        world.economy.externalSoldWeek[demand.item] =
          (world.economy.externalSoldWeek[demand.item] ?? 0) + quantity;
      }
    }
    log(`${seller.name} vendeu ${quantity} ${itemNames[demand.item]} para a cidade por R$ ${total}.`);
  }
}

/**
 * Tick diário da economia (Fase C): roda uma vez por dia, no fim do
 * `tickWorld` — preço de hoje por oferta/demanda, reset semanal das vendas
 * e das contas por família, chegada das importações do mercado e
 * recuperação das escassez (o insumo voltou → a fábrica recomeça, com
 * evento). Também fixa a base da conservação do dinheiro no primeiro dia.
 */
export function tickEconomy(world: WorldState, log: (message: string) => void) {
  if (!world.economy) world.economy = normalizeEconomyState(undefined, world.day);
  const economy = world.economy;
  if (economy.moneyBaselineTotal === undefined) {
    economy.moneyBaselineTotal = totalCityMoney(world);
  }

  // Repasse mensal do fundo municipal (Fase F): escola, posto, hospital e
  // prefeitura não vendem nada — o governo de fora repassa todo mês o
  // valor da folha pública estimada (salário/hora da equipe × 220 h/mês,
  // com 10% de folga), para o salário não atrasar para sempre quando o
  // caixa do serviço zera (limitação da Fase C). 220 h ≈ a jornada real do
  // servidor na simulação (~7,3 h/dia × 30 dias — o salário é pago por hora
  // trabalhada, e ninguém trabalha as 9 h do turno todo dia). Com 160 h o
  // fundo zerava no dia 24 e o professor/médico ficava sem receber na
  // última semana do mês (medido em 30 dias por ticks, seed 20261211).
  // O repasse é dinheiro de fora (conta em `externalIn`, como o barco) e
  // vai para o fundo, não para a fábrica — o subsídio só sai quando o
  // salário vence. O primeiro repasse cai no dia 1 (orçamento inicial do
  // município); os seguintes, na virada de cada mês.
  // O bloco fica ANTES do retorno de `lastPriceDay` (abaixo) de propósito:
  // save migrado já tem `lastPriceDay` igual ao dia atual, e sem isso o
  // primeiro repasse só chegaria no dia 2 — um dia de salário público
  // atrasado à toa. Pagar duas vezes no mês é impossível: a guarda é a
  // chave do mês (`lastSubsidyMonthKey`), não o dia.
  const monthKey = world.year * 12 + world.month;
  if (economy.lastSubsidyMonthKey === undefined || economy.lastSubsidyMonthKey !== monthKey) {
    let hourlyTotal = 0;
    for (const factory of world.factories) {
      if (!isPublicServiceFactory(factory.id)) continue;
      for (const resident of world.residents) {
        if (resident.alive && resident.jobFactoryId === factory.id) hourlyTotal += resident.wagePerHour;
      }
    }
    const repasse = Math.round(hourlyTotal * 220 * 1.1);
    economy.lastSubsidyMonthKey = monthKey;
    economy.lastRepasseAmount = repasse;
    if (repasse > 0) {
      economy.municipalFund += repasse;
      economy.externalIn += repasse;
      economy.economyEvents.unshift({
        tick: world.tick, day: world.day, kind: "subsidy",
        cause: "repasse mensal do governo para os serviços públicos",
        message: `Fundo municipal recebeu repasse de R$ ${repasse} (folha pública estimada).`,
      });
      economy.economyEvents = economy.economyEvents.slice(0, 40);
      log(`Fundo municipal recebeu repasse de R$ ${repasse} para pagar os serviços públicos.`);
    }
  }

  if (economy.lastPriceDay === world.day) return;
  economy.lastPriceDay = world.day;

  // Semana nova (a cada 7 dias): vendas e contas por família recomeçam.
  if (world.day - economy.weekStartDay >= 7) {
    economy.weekStartDay = world.day;
    economy.weeklySales = {};
    economy.weeklyFamily = {};
    economy.externalSoldWeek = {};
  }

  // Preço de hoje por item, com o estoque de cada vendedor e o que vendeu
  // na semana — e o histórico para o gráfico simples do HUD (30 dias).
  // A oferta é a soma dos vendedores do item na cidade (pão: padaria +
  // mercado; comida: fazenda + mercado; madeira/pedra: origem + oficina) —
  // o preço cai quando a cidade tem estoque, não só quando um vendedor tem.
  const stockForPrice = (item: ItemId): number => {
    const stockOf = (factoryId: string) =>
      world.factories.find((factory) => factory.id === factoryId)?.inventory[item] ?? 0;
    switch (item) {
      case "pao": return stockOf("padaria") + stockOf("mercado");
      case "comida": return stockOf("fazenda") + stockOf("mercado");
      case "madeira": return stockOf("mata") + stockOf("oficina");
      case "pedra": return stockOf("pedreira") + stockOf("oficina");
      default: return stockOf(producers[item]);
    }
  };
  const prices: Partial<Record<ItemId, number>> = {};
  for (const item of ["pao", "comida", "madeira", "pedra", "energy"] as ItemId[]) {
    prices[item] = priceForItem(item, stockForPrice(item), economy.weeklySales[item] ?? 0);
  }
  economy.prices = prices;
  economy.priceHistory.push({
    day: world.day,
    pao: prices.pao ?? BASE_PRICES.pao,
    comida: prices.comida ?? BASE_PRICES.comida,
    madeira: prices.madeira ?? BASE_PRICES.madeira,
    pedra: prices.pedra ?? BASE_PRICES.pedra,
    energy: prices.energy ?? BASE_PRICES.energy,
  });
  economy.priceHistory = economy.priceHistory.slice(-30);

  // Chegada das importações do mercado: o estoque volta e a falta acaba.
  const arrived = economy.importsInTransit.filter((pending) => pending.arriveDay <= world.day);
  if (arrived.length > 0) {
    const market = world.factories.find((factory) => factory.id === "mercado");
    for (const pending of arrived) {
      if (market) market.inventory[pending.item] += pending.units;
      economy.economyEvents.unshift({
        tick: world.tick, day: world.day, kind: "recovered", item: pending.item,
        cause: `importação de ${pending.units} ${itemNames[pending.item]} chegou`,
        message: `Chegaram ${pending.units} ${itemNames[pending.item]} importados no mercado — prateleira reposta.`,
      });
      log(`Chegaram ${pending.units} ${itemNames[pending.item]} importados no mercado.`);
    }
    economy.economyEvents = economy.economyEvents.slice(0, 40);
    economy.importsInTransit = economy.importsInTransit.filter((pending) => pending.arriveDay > world.day);
  }

  // Recuperação da escassez: o insumo voltou ao estoque da fábrica → ela
  // recomeça, a escassez fecha com evento e o HUD limpa o alerta.
  if (economy.shortages.length > 0) {
    const stillShort = [];
    for (const shortage of economy.shortages) {
      const factory = world.factories.find((candidate) => candidate.id === shortage.factoryId);
      const recipe = factory ? recipes[factory.id] : undefined;
      const needed = recipe?.inputs[shortage.item] ?? 1;
      const recovered = factory !== undefined && factory.inventory[shortage.item] >= needed
        && !factory.status.startsWith("parada — fornecimento");
      if (recovered) {
        economy.economyEvents.unshift({
          tick: world.tick, day: world.day, kind: "recovered", item: shortage.item, factoryId: shortage.factoryId,
          cause: `${itemNames[shortage.item]} voltou ao estoque`,
          message: `${shortage.factoryName} voltou a produzir — ${itemNames[shortage.item]} reposto (falta desde o dia ${shortage.sinceDay}).`,
        });
        log(`${shortage.factoryName} voltou a produzir — ${itemNames[shortage.item]} reposto.`);
      } else {
        stillShort.push(shortage);
      }
    }
    economy.shortages = stillShort;
    economy.economyEvents = economy.economyEvents.slice(0, 40);
  }
}

export { createEconomyState };
