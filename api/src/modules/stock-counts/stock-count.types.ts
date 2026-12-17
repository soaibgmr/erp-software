import type { StockCountCreate, StockCountLines, StockCountStatus } from "@erp-software/shared";

export type CreateStockCountDto = StockCountCreate;
export type SetCountLinesDto = StockCountLines;

export interface ListStockCountsQuery {
  page: number;
  limit: number;
  status?: StockCountStatus;
}

export interface StockCountDto {
  id: string;
  number: string;
  branchId: string;
  status: StockCountStatus;
  category: { id: string; name: string } | null;
  binPrefix: string | null;
  note: string | null;
  // Lines in the count, how many were counted, and how many differ from the system.
  lineCount: number;
  countedCount: number;
  differenceCount: number;
  adjustment: { id: string; number: string; status: string } | null;
  createdBy: { id: string; name: string } | null;
  postedBy: { id: string; name: string } | null;
  createdAt: Date;
  postedAt: Date | null;
  cancelledAt: Date | null;
}

export interface StockCountLineDto {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  barcodes: string[];
  binLocation: string | null;
  // On hand when the count started (or when the item was added to it).
  expectedQty: string;
  countedQty: string | null;
  // counted − expected; null until counted.
  differenceQty: string | null;
  countedAt: Date | null;
}

export interface StockCountDetailDto extends StockCountDto {
  lines: StockCountLineDto[];
}

export interface StockCountRow {
  id: string;
  branchId: string;
  number: string;
  status: StockCountStatus;
  categoryId: string | null;
  binPrefix: string | null;
  note: string | null;
  adjustmentId: string | null;
  createdById: string | null;
  postedById: string | null;
  createdAt: Date;
  postedAt: Date | null;
  cancelledAt: Date | null;
}
