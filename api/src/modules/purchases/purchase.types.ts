import type {
  DebitNoteCreate,
  PurchaseBillCreate,
  PurchaseBillKind,
  PurchaseBillStatus,
  PurchaseBillUpdate,
  SupplierGstType,
  SupplierOpeningBalance,
  SupplierPaymentCreate,
  SupplyType,
} from "@erp-software/shared";
import type { UserRef } from "../../common/user-names";

export type CreatePurchaseBillDto = PurchaseBillCreate;
export type UpdatePurchaseBillDto = PurchaseBillUpdate;
export type CreateDebitNoteDto = DebitNoteCreate;
export type CreateSupplierPaymentDto = SupplierPaymentCreate;
export type SupplierOpeningBalanceDto = SupplierOpeningBalance;

// Money is a 2-decimal string, quantity a 3-decimal string, dates YYYY-MM-DD.

export interface PurchaseBillDto {
  id: string;
  branchId: string;
  kind: PurchaseBillKind;
  status: PurchaseBillStatus;
  overdue: boolean;
  number: string | null;
  supplier: { id: string; name: string };
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  taxableTotal: string;
  taxTotal: string;
  grandTotal: string;
  paidTotal: string;
  debitedTotal: string;
  outstanding: string;
  purchaseOrder: { id: string; number: string } | null;
  createdAt: Date;
}

export interface PurchaseBillLineDto {
  id: string;
  lineNo: number;
  itemId: string;
  sku: string;
  name: string;
  hsnCode: string | null;
  unit: string;
  stockUnit: string;
  quantity: string;
  stockQty: string;
  rate: string;
  discountPercent: string;
  discount: string;
  gstRate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  landedUnitCost: string; // 4 decimals
  returnedQty: string;
  purchaseOrderLineId: string | null;
}

export interface PurchaseBillChargeDto {
  id: string;
  label: string;
  amount: string;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface BillSettlementDto {
  id: string;
  kind: "PAYMENT" | "DEBIT_NOTE";
  sourceId: string;
  // Payment mode and reference, or debit note number.
  label: string;
  date: string;
  amount: string;
  createdAt: Date;
}

export interface PurchaseBillDetailDto extends PurchaseBillDto {
  supplierGstin: string | null;
  supplierState: string;
  supplierGstType: SupplierGstType;
  supplyType: SupplyType;
  itcEligible: boolean;
  grossTotal: string;
  discountTotal: string;
  itemsTaxable: string;
  chargesTaxable: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  note: string | null;
  lines: PurchaseBillLineDto[];
  charges: PurchaseBillChargeDto[];
  debitNotes: { id: string; number: string; noteDate: string; total: string; reason: string }[];
  settlements: BillSettlementDto[];
  createdBy: UserRef | null;
  postedAt: Date | null;
  postedBy: UserRef | null;
  cancelledAt: Date | null;
  cancelledBy: UserRef | null;
  cancelReason: string | null;
}

export interface ListPurchaseBillsQuery {
  page: number;
  limit: number;
  search?: string;
  supplierId?: string;
  status?: PurchaseBillStatus | "OVERDUE" | "OPEN";
  from?: string;
  to?: string;
}

// ---------- Write models (repository input) ----------

export interface BillHeaderData {
  branchId: string;
  supplierId: string;
  kind: PurchaseBillKind;
  status: PurchaseBillStatus;
  number: string | null;
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  financialYear: number;
  supplierName: string;
  supplierGstin: string | null;
  supplierState: string;
  supplierGstType: SupplierGstType;
  supplyType: SupplyType;
  itcEligible: boolean;
  grossTotal: string;
  discountTotal: string;
  itemsTaxable: string;
  chargesTaxable: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  grandTotal: string;
  purchaseOrderId: string | null;
  note: string | null;
  createdById: string;
  postedAt: Date | null;
  postedById: string | null;
}

export interface BillLineData {
  lineNo: number;
  itemId: string;
  sku: string;
  name: string;
  hsnCode: string | null;
  unit: string;
  stockUnit: string;
  quantity: string;
  stockQty: string;
  rate: string;
  discountPercent: string;
  discount: string;
  gstRate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  landedUnitCost: string;
  purchaseOrderLineId: string | null;
}

export interface BillChargeData {
  label: string;
  amount: string;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

// An item as the purchase entry needs it.
export interface PurchaseItemRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  hsnCode: string | null;
  gstRate: string;
  isActive: boolean;
  avgCost: string | null;
  lastPurchaseRate: string | null;
}

// A bill row locked FOR UPDATE.
export interface LockedBill {
  id: string;
  number: string | null;
  branchId: string;
  supplierId: string;
  kind: PurchaseBillKind;
  status: PurchaseBillStatus;
  supplyType: SupplyType;
  grandTotal: string;
  paidTotal: string;
  debitedTotal: string;
  purchaseOrderId: string | null;
}

// Money a supplier holds that isn't set against a bill yet (a payment or debit note), in paise.
export interface CreditSource {
  paymentId: string | null;
  debitNoteId: string | null;
  remainingPaise: number;
}

export interface AllocationData {
  branchId: string;
  supplierId: string;
  billId: string;
  paymentId: string | null;
  debitNoteId: string | null;
  amount: string;
  createdById: string;
}

export interface OpenBillRow {
  id: string;
  number: string | null;
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  outstandingPaise: number;
}

// ---------- Debit notes ----------

export interface DebitNoteDto {
  id: string;
  branchId: string;
  number: string;
  noteDate: string;
  reason: string;
  supplier: { id: string; name: string };
  bill: { id: string; number: string | null; supplierBillNo: string };
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  createdAt: Date;
}

export interface DebitNoteDetailDto extends DebitNoteDto {
  supplierGstin: string | null;
  supplyType: SupplyType;
  lines: {
    id: string;
    billLineId: string;
    itemId: string;
    sku: string;
    name: string;
    hsnCode: string | null;
    unit: string;
    quantity: string;
    unitCost: string;
    gstRate: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    total: string;
  }[];
  createdBy: UserRef | null;
}

export interface ListDebitNotesQuery {
  page: number;
  limit: number;
  supplierId?: string;
  billId?: string;
  from?: string;
  to?: string;
}

// ---------- Supplier payments ----------

export interface SupplierPaymentDto {
  id: string;
  branchId: string;
  supplier: { id: string; name: string };
  mode: string;
  amount: string;
  paidOn: string;
  reference: string | null;
  chequeDate: string | null;
  note: string | null;
  kind: "REVERSAL" | null;
  reversesPaymentId: string | null;
  reversed: boolean;
  // Set against bills; the rest is an advance.
  allocated: string;
  allocations: { billId: string; number: string | null; supplierBillNo: string; amount: string }[];
  createdBy: UserRef | null;
  createdAt: Date;
}

export interface ListSupplierPaymentsQuery {
  page: number;
  limit: number;
  supplierId?: string;
  from?: string;
  to?: string;
}
