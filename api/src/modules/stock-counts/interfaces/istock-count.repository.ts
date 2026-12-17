import type { StockCountStatus } from "@erp-software/shared";
import type { Db } from "../../../common/prisma-types";
import type { Paginated } from "../../../common/pagination";
import type { ListStockCountsQuery, StockCountDto, StockCountLineDto, StockCountRow } from "../stock-count.types";

export interface IStockCountRepository {
  create(
    tx: Db,
    data: {
      businessId: string;
      branchId: string;
      number: string;
      categoryId: string | null;
      binPrefix: string | null;
      includeZero: boolean;
      note: string | null;
      createdById: string;
    },
  ): Promise<{ id: string; lineCount: number }>;
  // The count, only if it belongs to a branch of this business.
  find(businessId: string, id: string): Promise<StockCountRow | null>;
  toDto(businessId: string, row: StockCountRow): Promise<StockCountDto>;
  list(businessId: string, branchId: string, query: ListStockCountsQuery): Promise<Paginated<StockCountDto>>;
  lines(countId: string): Promise<StockCountLineDto[]>;
  // Saves counts; an item not in the count is added with today's on hand as expected.
  setCounted(
    businessId: string,
    count: StockCountRow,
    lines: { itemId: string; countedQty: number | null }[],
  ): Promise<{ unknownItemIds: string[] }>;
  // Counted lines whose count differs from expected (signed difference in thousandths).
  differences(countId: string): Promise<{ itemId: string; diffMilli: number }[]>;
  // Changes status only from `from`; false when another request got there first.
  setStatus(
    id: string,
    from: StockCountStatus,
    to: StockCountStatus,
    data?: { postedById?: string | null; adjustmentId?: string | null },
  ): Promise<boolean>;
}
