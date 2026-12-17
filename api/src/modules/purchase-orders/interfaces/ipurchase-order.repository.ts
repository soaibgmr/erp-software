import type { PurchaseOrderStatus } from "@erp-software/shared";
import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type {
  ListPurchaseOrdersQuery,
  LockedOrderLine,
  OrderLineData,
  PurchaseOrderDetailDto,
  PurchaseOrderDto,
} from "../purchase-order.types";

// Purchase orders belong to a branch; services check branch access (and so the business).
export interface IPurchaseOrderRepository {
  list(branchId: string, query: ListPurchaseOrdersQuery): Promise<Paginated<PurchaseOrderDto>>;
  findById(id: string): Promise<PurchaseOrderDetailDto | null>;
  // Items of this business, not deleted; lastRate = last purchase rate, else the purchase price.
  findItems(
    businessId: string,
    ids: string[],
  ): Promise<{ id: string; name: string; isActive: boolean; lastRate: string }[]>;
  findOrderListRows(
    businessId: string,
    branchId: string,
    ids: string[],
  ): Promise<{ id: string; itemId: string; quantity: string; rate: string }[]>;
  deleteOrderListRows(db: Db, branchId: string, ids: string[]): Promise<void>;
  create(
    db: Db,
    data: {
      branchId: string;
      supplierId: string;
      number: string;
      orderDate: string;
      expectedDate: string | null;
      note: string | null;
      createdById: string;
    },
    lines: OrderLineData[],
  ): Promise<string>;
  lock(
    db: Db,
    id: string,
  ): Promise<{ id: string; number: string; branchId: string; supplierId: string; status: PurchaseOrderStatus } | null>;
  hasReceipts(db: Db, id: string): Promise<boolean>;
  update(
    db: Db,
    id: string,
    data: { supplierId?: string; expectedDate?: string | null; note?: string | null },
    lines: OrderLineData[] | undefined,
  ): Promise<void>;
  setStatus(db: Db, id: string, status: PurchaseOrderStatus, sentAt?: Date): Promise<void>;
  // Bill posting: lines locked in id order; received quantities change with bills and their cancellation.
  lockLines(db: Db, lineIds: string[]): Promise<LockedOrderLine[]>;
  addReceived(db: Db, rows: { lineId: string; quantity: string }[]): Promise<void>;
  recomputeStatus(db: Db, id: string): Promise<void>;
}
