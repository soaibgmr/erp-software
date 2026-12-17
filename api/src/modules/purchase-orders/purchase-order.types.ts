import type {
  PurchaseOrderCreate,
  PurchaseOrderFromOrderList,
  PurchaseOrderStatus,
  PurchaseOrderUpdate,
} from "@erp-software/shared";
import type { UserRef } from "../../common/user-names";

export type CreatePurchaseOrderDto = PurchaseOrderCreate;
export type UpdatePurchaseOrderDto = PurchaseOrderUpdate;
export type PurchaseOrderFromOrderListDto = PurchaseOrderFromOrderList;

export interface PurchaseOrderDto {
  id: string;
  branchId: string;
  number: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; name: string };
  orderDate: string;
  expectedDate: string | null;
  lineCount: number;
  // Σ qty × expected rate, before GST.
  estimatedTotal: string;
  sentAt: Date | null;
  createdAt: Date;
}

export interface PurchaseOrderLineDto {
  id: string;
  lineNo: number;
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  unit: string;
  hsnCode: string | null;
  gstRate: string;
  quantity: string;
  rate: string;
  receivedQty: string;
  pendingQty: string;
}

export interface PurchaseOrderDetailDto extends PurchaseOrderDto {
  note: string | null;
  supplierGstin: string | null;
  supplierStateCode: string;
  supplierAddress: string | null;
  supplierMobile: string | null;
  lines: PurchaseOrderLineDto[];
  bills: { id: string; number: string | null; supplierBillNo: string; billDate: string; status: string }[];
  createdBy: UserRef | null;
}

export interface ListPurchaseOrdersQuery {
  page: number;
  limit: number;
  search?: string;
  supplierId?: string;
  status?: PurchaseOrderStatus | "OPEN";
  format?: "xlsx";
}

export interface PurchaseOrderFile {
  fileName: string;
  contentType: string;
  body: Buffer;
}

// A PO line as bill posting needs it (locked).
export interface LockedOrderLine {
  id: string;
  purchaseOrderId: string;
  itemId: string;
  quantityMilli: number;
  receivedMilli: number;
}

export interface OrderLineData {
  lineNo: number;
  itemId: string;
  quantity: string;
  rate: string;
}
