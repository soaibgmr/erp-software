// Price levels and quantity breaks: which unit price a customer pays for an item.
// The POS (instant preview) and the API (the bill) both use resolveUnitPrice, so they always agree.

export const PRICE_LEVELS = ["RETAIL", "MECHANIC", "DEALER", "WHOLESALE"] as const;
export type PriceLevel = (typeof PRICE_LEVELS)[number];

export const PRICE_LEVEL_LABELS: Record<PriceLevel, string> = {
  RETAIL: "Retail (sale price)",
  MECHANIC: "Mechanic price",
  DEALER: "Dealer price",
  WHOLESALE: "Wholesale price",
};

// Levels with their own price column on the item; RETAIL is the item's sale price.
export const EXTRA_PRICE_LEVELS = ["MECHANIC", "DEALER", "WHOLESALE"] as const satisfies readonly PriceLevel[];
export type ExtraPriceLevel = (typeof EXTRA_PRICE_LEVELS)[number];

export interface QtyBreak {
  // In the item's own unit.
  minQty: number;
  price: number;
}

export interface ItemPricing {
  salePrice: number;
  levelPrices?: Partial<Record<ExtraPriceLevel, number | null>> | null;
  qtyBreaks?: QtyBreak[] | null;
}

export type PriceSource = "SALE" | "LEVEL" | "QTY_BREAK";

/**
 * The customer's list price is their level's price when the item has one, else the sale price.
 * A quantity break applies when the quantity (in the item's unit) reaches its minimum, and only
 * if it is lower than the list price. Prices are in the item's tax basis (inclusive or not).
 */
export function resolveUnitPrice(
  p: ItemPricing,
  level: PriceLevel | null | undefined,
  quantity: number,
): { price: number; source: PriceSource } {
  const levelPrice = level && level !== "RETAIL" ? p.levelPrices?.[level] : null;
  let best = { price: p.salePrice, source: "SALE" as PriceSource };
  if (levelPrice != null && levelPrice > 0) best = { price: levelPrice, source: "LEVEL" };
  for (const b of p.qtyBreaks ?? []) {
    if (quantity + 1e-9 >= b.minQty && b.price > 0 && b.price < best.price) best = { price: b.price, source: "QTY_BREAK" };
  }
  return best;
}
