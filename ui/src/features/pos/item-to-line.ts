import type { ItemLevelPrices, ItemQtyBreak } from "@/lib/types";
import type { CartLine, LinePricing } from "./cart";

export type NewLine = Omit<CartLine, "quantity" | "discount">;

const pricingOf = (salePrice: string, levelPrices?: ItemLevelPrices, qtyBreaks?: ItemQtyBreak[]): LinePricing => ({
  salePrice: Number(salePrice),
  levelPrices: Object.fromEntries(Object.entries(levelPrices ?? {}).map(([k, v]) => [k, Number(v)])),
  qtyBreaks: (qtyBreaks ?? []).map((b) => ({ minQty: Number(b.minQty), price: Number(b.price) })),
});

export const itemToLine = (i: {
  id: string;
  name: string;
  sku: string;
  unit: string;
  salePrice: string;
  gstRate: number;
  taxInclusive: boolean;
  levelPrices?: ItemLevelPrices;
  qtyBreaks?: ItemQtyBreak[];
  trackSerials?: boolean;
  stock: { available: string } | null;
}): NewLine => ({
  kind: "ITEM",
  id: i.id,
  name: i.name,
  sku: i.sku,
  unit: i.unit,
  rate: Number(i.salePrice),
  gstRate: i.gstRate,
  taxInclusive: i.taxInclusive,
  available: i.stock ? Number(i.stock.available) : 0,
  baseUnit: i.unit,
  baseRate: Number(i.salePrice),
  baseAvailable: i.stock ? Number(i.stock.available) : 0,
  pricing: pricingOf(i.salePrice, i.levelPrices, i.qtyBreaks),
  ...(i.trackSerials && { trackSerials: true, serials: [] }),
});
