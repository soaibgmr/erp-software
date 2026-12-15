import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type { ListOrderListQuery, OrderListAutoRow, OrderListItemDto } from "../order-list.types";

// Order list rows belong to a branch (and so to one business). Reads also check the item's business.
export interface IOrderListRepository {
  list(businessId: string, branchId: string, query: ListOrderListQuery): Promise<Paginated<OrderListItemDto>>;
  findById(businessId: string, branchId: string, id: string): Promise<OrderListItemDto | null>;
  // An active, not deleted item of this business.
  findItem(businessId: string, itemId: string): Promise<{ id: string; name: string } | null>;
  // Adds the item, or updates its row (which then counts as added by hand). Returns the row id.
  upsertManual(
    branchId: string,
    itemId: string,
    data: { quantity: number; note: string | null },
    userId: string,
  ): Promise<string>;
  update(branchId: string, id: string, data: { quantity?: number; note?: string | null }): Promise<boolean>;
  remove(branchId: string, id: string): Promise<boolean>;

  // Called by the stock ledger inside its transaction. Items already on the list are left alone.
  autoAdd(db: Db, rows: OrderListAutoRow[]): Promise<void>;
  // Removes rows the system added (AUTO); rows added by hand stay.
  autoRemove(db: Db, pairs: { branchId: string; itemId: string }[]): Promise<void>;
}
