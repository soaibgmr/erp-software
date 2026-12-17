import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type {
  CreateCreditNoteData,
  CreateInvoiceData,
  CreatePaymentData,
  CreditableLine,
  CreditNoteDto,
  InvoiceDetailDto,
  InvoiceListFilter,
  InvoiceSummaryDto,
  ListCreditNotesQuery,
  LockedInvoice,
  SaleItemRow,
  SaleLabourRow,
  StoredInvoiceStatus,
  VehicleHistoryBillDto,
} from "../invoice.types";

export interface IInvoiceRepository {
  // ---- Master data for pricing ----
  // Non-deleted items of the business with their sellable quantity (on hand − reserved) in the branch.
  findSaleItems(businessId: string, ids: string[], branchId: string): Promise<SaleItemRow[]>;
  findSaleLabour(businessId: string, ids: string[]): Promise<SaleLabourRow[]>;
  // Σ balance due of the customer's open invoices, in paise.
  customerOutstanding(customerId: string): Promise<number>;
  // Locks the customer row (SELECT … FOR UPDATE) and returns their dues, read on that transaction, so
  // two counters selling on credit to the same customer at once can't both pass the limit check.
  lockCustomerOutstanding(db: Db, customerId: string): Promise<number>;

  // ---- Invoices ----
  create(db: Db, data: CreateInvoiceData): Promise<{ id: string }>;
  findDetail(id: string): Promise<InvoiceDetailDto | null>;
  list(filter: InvoiceListFilter): Promise<Paginated<InvoiceSummaryDto>>;
  // SELECT … FOR UPDATE; amounts in paise.
  lockInvoice(db: Db, id: string): Promise<LockedInvoice | null>;
  updateTotals(
    db: Db,
    id: string,
    data: { paidPaise: number; creditedPaise: number; status: StoredInvoiceStatus },
  ): Promise<void>;
  markCancelled(db: Db, id: string, userId: string, reason: string): Promise<void>;
  setVehicleNumber(id: string, vehicleNumber: string | null): Promise<void>;
  // Sales bills in these branches whose vehicle number contains `q`, newest first (max 100).
  vehicleHistory(branchIds: string[], q: string): Promise<VehicleHistoryBillDto[]>;

  // ---- Payments ----
  createPayment(db: Db, data: CreatePaymentData): Promise<{ id: string }>;
  lineIds(db: Db, invoiceId: string): Promise<{ id: string; lineNo: number }[]>;
  createExchanges(
    db: Db,
    rows: { invoiceId: string; itemId: string; description: string; quantity: string; value: string }[],
  ): Promise<void>;
  // Serial-tracked units sold on the bill go back to stock (all of them, or only these lines).
  returnSerialsToStock(db: Db, invoiceId: string, branchId: string, lineIds?: string[]): Promise<number>;
  // Old parts taken back on a bill (to reverse them on cancel).
  findExchanges(db: Db, invoiceId: string): Promise<{ itemId: string; description: string; quantity: number; value: string }[]>;
  findPayment(id: string): Promise<{
    id: string;
    invoiceId: string;
    branchId: string;
    mode: string;
    amountPaise: number;
    kind: string | null;
    reversed: boolean;
  } | null>;
  // Net amount received per method (receipts − reversals − refunds), in paise.
  paymentsByMode(db: Db, invoiceId: string): Promise<{ mode: string; amountPaise: number }[]>;

  // ---- Credit notes ----
  creditableLines(db: Db, invoiceId: string): Promise<CreditableLine[]>;
  createCreditNote(db: Db, data: CreateCreditNoteData): Promise<{ id: string }>;
  addReturned(db: Db, invoiceLineId: string, quantityMilli: number): Promise<void>;
  setCreditNoteRefund(db: Db, id: string, refundedPaise: number): Promise<void>;
  findCreditNote(id: string): Promise<CreditNoteDto | null>;
  listCreditNotes(branchIds: string[], query: ListCreditNotesQuery): Promise<Paginated<CreditNoteDto>>;
  countCreditNotes(invoiceId: string): Promise<number>;

  // ---- Reliability ----
  findIdempotency(
    userId: string,
    key: string,
  ): Promise<{ scope: string; requestHash: string; resourceId: string } | null>;
  saveIdempotency(
    db: Db,
    data: { userId: string; key: string; scope: string; requestHash: string; resourceId: string },
  ): Promise<void>;
  addOutboxEvent(db: Db, businessId: string, type: string, payload: Record<string, unknown>): Promise<void>;
}
