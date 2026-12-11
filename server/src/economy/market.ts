import type { Factory, ItemId, WorldState } from "../../../shared/types";
import { itemNames } from "../../../shared/types";
import { recipes } from "../factories/factories";

export const basePrices: Record<ItemId, number> = {
  ore: 18,
  coal: 14,
  energy: 12,
  metal: 48,
  components: 72,
  vehicles: 420,
  gadgets: 115,
};

const producers: Record<ItemId, string> = {
  ore: "mina",
  coal: "mina",
  energy: "energia",
  metal: "fundicao",
  components: "componentes",
  vehicles: "montadora",
  gadgets: "sua-fabrica",
};

const reserve: Record<ItemId, number> = {
  ore: 4, coal: 3, energy: 4, metal: 2, components: 1, vehicles: 0, gadgets: 0,
};

function dynamicPrice(seller: Factory, item: ItemId) {
  const stock = seller.inventory[item];
  const scarcity = stock <= reserve[item] + 2 ? 1.35 : stock >= 18 ? 0.78 : 1;
  return Math.round(basePrices[item] * scarcity);
}

function transfer(buyer: Factory, seller: Factory, item: ItemId, quantity: number, log: (message: string) => void) {
  const price = dynamicPrice(seller, item);
  const total = price * quantity;
  if (quantity <= 0 || buyer.money < total || seller.inventory[item] < quantity) return false;
  buyer.money -= total;
  buyer.expensesTotal += total;
  buyer.inventory[item] += quantity;
  seller.money += total;
  seller.revenueTotal += total;
  seller.inventory[item] -= quantity;
  log(`${buyer.name} comprou ${quantity} ${itemNames[item]} de ${seller.name} por R$ ${total}.`);
  return true;
}

export function tickMarket(world: WorldState, log: (message: string) => void) {
  if (world.tick % 144 !== 0) return;

  // Cada fábrica tenta manter insumos para algumas rodadas de produção.
  for (const buyer of world.factories) {
    const recipe = recipes[buyer.id];
    for (const [itemName, amount] of Object.entries(recipe.inputs)) {
      const item = itemName as ItemId;
      const desired = (amount ?? 1) * (buyer.id === "sua-fabrica" ? 10 : 6);
      if (buyer.inventory[item] >= desired) continue;
      const seller = world.factories.find((factory) => factory.id === producers[item]);
      if (!seller || seller.id === buyer.id) continue;
      const available = Math.max(0, seller.inventory[item] - reserve[item]);
      const quantity = Math.min(desired - buyer.inventory[item], available, 6);
      transfer(buyer, seller, item, quantity, log);
    }
  }

  // Mercado externo compra produtos finais e excedentes.
  const externalDemand: { factoryId: string; item: ItemId; keep: number; max: number }[] = [
    { factoryId: "montadora", item: "vehicles", keep: 0, max: 2 },
    { factoryId: "sua-fabrica", item: "gadgets", keep: 1, max: 6 },
    { factoryId: "mina", item: "ore", keep: 14, max: 5 },
    { factoryId: "componentes", item: "components", keep: 12, max: 4 },
  ];
  for (const demand of externalDemand) {
    const seller = world.factories.find((factory) => factory.id === demand.factoryId)!;
    const quantity = Math.min(demand.max, Math.max(0, seller.inventory[demand.item] - demand.keep));
    if (quantity <= 0) continue;
    const total = Math.round(basePrices[demand.item] * 1.12) * quantity;
    seller.inventory[demand.item] -= quantity;
    seller.money += total;
    seller.revenueTotal += total;
    log(`${seller.name} vendeu ${quantity} ${itemNames[demand.item]} para a cidade por R$ ${total}.`);
  }
}
