import type { SupplierCreate, SupplierGstType, SupplierLedgerQuery, SupplierUpdate } from "@erp-software/shared";

export type CreateSupplierDto = SupplierCreate;
export type UpdateSupplierDto = SupplierUpdate;

export interface SupplierResponseDto {
  id: string;
  name: string;
  gstType: SupplierGstType;
  gstin: string | null;
  stateCode: string;
  contactPerson: string | null;
  mobile: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  paymentTermsDays: number;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Money owed to the supplier in the branches the user can see; 2-decimal strings.
export interface SupplierBalanceDto {
  // Bills − debit notes − payments. Negative = the supplier holds an advance from us.
  balance: string;
  // Part of the balance past its due date.
  overdue: string;
  openBills: number;
}

export interface SupplierListRowDto extends SupplierResponseDto, SupplierBalanceDto {}

export interface SupplierDetailDto extends SupplierResponseDto, SupplierBalanceDto {
  // Paid or returned but not yet set against a bill (per branch, summed).
  advance: string;
}

export interface ListSuppliersQuery {
  page: number;
  limit: number;
  search?: string;
  isActive?: boolean;
  // Only suppliers we owe money to.
  withDues?: boolean;
  sort: "name" | "recent" | "balance";
}

export interface CreateSupplierData extends CreateSupplierDto {
  createdById: string;
}

export type LedgerEntryKind = "OPENING_BALANCE" | "BILL" | "DEBIT_NOTE" | "PAYMENT" | "PAYMENT_REVERSAL";

export interface SupplierLedgerEntryDto {
  date: string; // YYYY-MM-DD
  kind: LedgerEntryKind;
  id: string; // bill, debit note or payment id
  number: string | null; // our number (PB-…, DN-…)
  reference: string | null; // supplier's bill no., UTR, cheque no.
  branchId: string;
  description: string;
  // What we owe goes up with a bill (credit) and down with a payment or return (debit).
  debit: string;
  credit: string;
  balance: string;
}

export interface SupplierLedgerDto {
  supplier: { id: string; name: string; gstin: string | null };
  from: string | null;
  to: string;
  scope: { branchIds: string[]; label: string };
  opening: string;
  entries: SupplierLedgerEntryDto[];
  totals: { debit: string; credit: string };
  closing: string;
}

export type LedgerQuery = SupplierLedgerQuery & { branchId?: string };

// Raw ledger movement from the repository; amount in paise, + raises what we owe.
export interface LedgerMovement {
  date: string;
  kind: LedgerEntryKind;
  id: string;
  number: string | null;
  reference: string | null;
  branchId: string;
  description: string;
  amountPaise: number;
  createdAt: Date;
}

export interface SupplierFile {
  fileName: string;
  contentType: string;
  body: string | Buffer;
}
