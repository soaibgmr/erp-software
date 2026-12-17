import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type {
  AllocationData,
  BillChargeData,
  BillHeaderData,
  BillLineData,
  CreditSource,
  DebitNoteDetailDto,
  DebitNoteDto,
  ListDebitNotesQuery,
  ListPurchaseBillsQuery,
  ListSupplierPaymentsQuery,
  LockedBill,
  OpenBillRow,
  PurchaseBillDetailDto,
  PurchaseBillDto,
  PurchaseItemRow,
  SupplierPaymentDto,
} from "../purchase.types";

export interface LockedSupplier {
  id: string;
  name: string;
  gstType: BillHeaderData["supplierGstType"];
  gstin: string | null;
  stateCode: string;
  paymentTermsDays: number;
  isActive: boolean;
}

export interface BillLineRow {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  hsnCode: string | null;
  stockUnit: string;
  stockQtyMilli: number;
  returnedMilli: number;
  gstRate: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  landedUnitCost: number;
  purchaseOrderLineId: string | null;
}

// Bills, debit notes and payments belong to a branch (and so to one business); services check
// branch access. Every money change for a supplier runs after lockSupplier, so they never interleave.
export interface IPurchaseRepository {
  listBills(branchId: string, today: string, query: ListPurchaseBillsQuery): Promise<Paginated<PurchaseBillDto>>;
  findBill(id: string, today: string): Promise<PurchaseBillDetailDto | null>;
  findItems(businessId: string, ids: string[]): Promise<PurchaseItemRow[]>;
  findDuplicateBill(
    supplierId: string,
    supplierBillNo: string,
    financialYear: number,
    excludeId?: string,
  ): Promise<{ id: string; number: string | null; status: string } | null>;
  openBills(db: Db, supplierId: string, branchId: string): Promise<OpenBillRow[]>;
  creditSources(db: Db, supplierId: string, branchId: string): Promise<CreditSource[]>;
  billAllocationsBySource(
    db: Db,
    billId: string,
  ): Promise<{ paymentId: string | null; debitNoteId: string | null; amountPaise: number }[]>;
  paymentAllocationsByBill(db: Db, paymentId: string): Promise<{ billId: string; amountPaise: number }[]>;
  returnedAmounts(
    db: Db,
    billLineIds: string[],
  ): Promise<Map<string, { taxable: number; cgst: number; sgst: number; igst: number }>>;

  lockSupplier(db: Db, businessId: string, supplierId: string): Promise<LockedSupplier | null>;
  lockBill(db: Db, id: string): Promise<LockedBill | null>;
  lockItemsForCost(
    db: Db,
    businessId: string,
    itemIds: string[],
  ): Promise<Map<string, { avgCost: number | null; onHandMilli: number }>>;

  createBill(db: Db, header: BillHeaderData, lines: BillLineData[], charges: BillChargeData[]): Promise<string>;
  replaceDraft(db: Db, id: string, header: BillHeaderData, lines: BillLineData[], charges: BillChargeData[]): Promise<void>;
  deleteDraft(db: Db, id: string): Promise<boolean>;
  setItemCosts(db: Db, rows: { itemId: string; avgCost: number; lastRate: number }[], at: Date): Promise<void>;
  insertAllocations(db: Db, rows: AllocationData[]): Promise<void>;
  recomputeBills(db: Db, billIds: string[], now: Date): Promise<void>;
  cancelBill(db: Db, id: string, userId: string, reason: string, now: Date): Promise<boolean>;
  billHasDebitNotes(db: Db, billId: string): Promise<boolean>;
  billLines(db: Db, billId: string): Promise<BillLineRow[]>;

  createDebitNote(
    db: Db,
    data: {
      branchId: string;
      billId: string;
      supplierId: string;
      number: string;
      noteDate: string;
      reason: string;
      taxable: string;
      cgst: string;
      sgst: string;
      igst: string;
      total: string;
      createdById: string;
    },
    lines: {
      billLineId: string;
      itemId: string;
      quantity: string;
      unitCost: string;
      gstRate: string;
      taxable: string;
      cgst: string;
      sgst: string;
      igst: string;
      total: string;
    }[],
  ): Promise<string>;
  addReturnedQty(db: Db, rows: { billLineId: string; quantity: string }[]): Promise<void>;
  listDebitNotes(branchId: string, query: ListDebitNotesQuery): Promise<Paginated<DebitNoteDto>>;
  findDebitNote(id: string): Promise<DebitNoteDetailDto | null>;

  createPayment(
    db: Db,
    data: {
      branchId: string;
      supplierId: string;
      mode: string;
      amount: string;
      paidOn: string;
      reference: string | null;
      chequeDate: string | null;
      note: string | null;
      kind: "REVERSAL" | null;
      reversesPaymentId: string | null;
      createdById: string;
    },
  ): Promise<string>;
  lockPayment(
    db: Db,
    id: string,
  ): Promise<{ id: string; branchId: string; supplierId: string; kind: string | null; amount: string; mode: string } | null>;
  isReversed(db: Db, paymentId: string): Promise<boolean>;
  listPayments(branchId: string, query: ListSupplierPaymentsQuery): Promise<Paginated<SupplierPaymentDto>>;
  findPayment(id: string): Promise<SupplierPaymentDto | null>;
}
