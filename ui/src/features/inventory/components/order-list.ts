import type { OrderListItem } from "@/lib/types";

// What the order list dialog opens for: a new item (optionally already chosen, with a suggested
// quantity) or an existing row to edit.
export type OrderListTarget =
  | { item?: { id: string; name: string; sku: string }; quantity?: string }
  | { row: OrderListItem };

// Suggested order quantity for an item from the Stock page: the reorder quantity, else enough to get
// back to the minimum, else 1 (same rule as the API's automatic rows).
export function suggestedOrderQty(stock: { available: string; minLevel: string; reorderQty: string }): string {
  const reorder = Number(stock.reorderQty);
  const shortBy = Number(stock.minLevel) - Number(stock.available);
  return String(Number(Math.max(reorder, shortBy, 1).toFixed(3)));
}
