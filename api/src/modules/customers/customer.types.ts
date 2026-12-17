import type { CustomerCreate, CustomerType, CustomerUpdate, PriceLevel } from "@erp-software/shared";

export type CreateCustomerDto = CustomerCreate;
export type UpdateCustomerDto = CustomerUpdate;

export interface CustomerResponseDto {
  id: string;
  type: CustomerType;
  name: string;
  mobile: string;
  alternatePhone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  stateCode: string | null;
  gstin: string | null;
  // Decimal as a string with 2 places, e.g. "50000.00".
  creditLimit: string;
  creditDays: number;
  priceLevel: PriceLevel;
  // Mechanics: commission on referred bills, "2.50".
  commissionPercent: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListCustomersQuery {
  page: number;
  limit: number;
  search?: string;
  type?: CustomerType;
  sort: "name" | "recent";
}

export interface CreateCustomerData extends CreateCustomerDto {
  createdById: string;
}

export type CustomerLedgerKind = "INVOICE" | "OPENING_BALANCE" | "PAYMENT" | "PAYMENT_REVERSAL" | "REFUND" | "CREDIT_NOTE";

// Raw ledger movement; amount in paise, + raises what the customer owes.
export interface CustomerLedgerMovement {
  date: string; // YYYY-MM-DD in APP_TIMEZONE
  kind: CustomerLedgerKind;
  id: string; // invoice, payment or credit note id
  invoiceId: string;
  number: string | null;
  reference: string | null;
  branchId: string;
  description: string;
  amountPaise: number;
}

export interface CustomerLedgerEntryDto {
  date: string;
  kind: CustomerLedgerKind;
  id: string;
  invoiceId: string;
  number: string | null;
  reference: string | null;
  branchId: string;
  description: string;
  // Bills raise what the customer owes (debit); payments and credit notes lower it (credit).
  debit: string;
  credit: string;
  balance: string;
}

export interface CustomerLedgerDto {
  customer: { id: string; name: string; mobile: string; gstin: string | null; address: string | null };
  from: string | null;
  to: string;
  scope: { branchIds: string[]; label: string };
  opening: string;
  entries: CustomerLedgerEntryDto[];
  totals: { debit: string; credit: string };
  closing: string;
}

export interface CustomerLedgerQuery {
  from?: string;
  to?: string;
  branchId?: string;
  format: "json" | "csv" | "xlsx";
}

export interface CustomerFile {
  fileName: string;
  contentType: string;
  body: string | Buffer;
}
