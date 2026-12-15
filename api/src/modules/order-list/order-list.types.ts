import type { OrderListAdd, OrderListSource, OrderListUpdate } from "@erp-software/shared";
import type { UserRef } from "../../common/user-names";

export type AddOrderListDto = OrderListAdd;
export type UpdateOrderListDto = OrderListUpdate;

export interface OrderListItemDto {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  unit: string;
  // 3-decimal strings. Available = on hand − reserved in this branch.
  available: string;
  minLevel: string;
  quantity: string;
  source: OrderListSource;
  note: string | null;
  // Null for rows the system added (source AUTO).
  addedBy: UserRef | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListOrderListQuery {
  page: number;
  limit: number;
  search?: string;
  format?: "csv" | "xlsx";
}

// One row the stock ledger wants on the list; quantity is a 3-decimal string.
export interface OrderListAutoRow {
  branchId: string;
  itemId: string;
  quantity: string;
}

export interface OrderListFile {
  fileName: string;
  contentType: string;
  body: string | Buffer;
}
