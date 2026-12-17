import type { StockCountLine } from "@/lib/types";

export type CountFilter = "all" | "pending" | "diff";

// The line a scanned code or typed SKU belongs to.
export const findCountLine = (lines: StockCountLine[], code: string) => {
  const c = code.trim().toLowerCase();
  return lines.find((l) => l.sku.toLowerCase() === c || l.barcodes.some((b) => b.toLowerCase() === c));
};

export const lineMatches = (l: StockCountLine, filter: CountFilter, search: string) => {
  if (filter === "pending" && l.countedQty != null) return false;
  if (filter === "diff" && (l.differenceQty == null || Number(l.differenceQty) === 0)) return false;
  const q = search.trim().toLowerCase();
  return (
    !q ||
    l.name.toLowerCase().includes(q) ||
    l.sku.toLowerCase().includes(q) ||
    (l.binLocation ?? "").toLowerCase().startsWith(q) ||
    l.barcodes.some((b) => b.toLowerCase() === q)
  );
};
