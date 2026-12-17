import type { SerialStatus, WarrantyClaimStatus } from "@erp-software/shared";
import type { UserRef } from "../../common/user-names";

export interface SerialDto {
  id: string;
  serial: string;
  status: SerialStatus;
  item: { id: string; sku: string; name: string };
  branchId: string | null;
  invoice: { id: string; number: string; invoiceDate: Date } | null;
  customer: { id: string; name: string; mobile: string } | null;
  soldAt: Date | null;
  // Last day of warranty (YYYY-MM-DD); null when the item has none or the unit isn't sold.
  warrantyUntil: string | null;
  // null when there is no warranty date.
  inWarranty: boolean | null;
  // A replacement unit: the serial of the unit it replaced.
  replacesSerial: string | null;
  claims: { id: string; number: string; status: WarrantyClaimStatus; createdAt: Date }[];
}

export interface WarrantyClaimDto {
  id: string;
  number: string;
  status: WarrantyClaimStatus;
  branch: { id: string; code: string; name: string };
  serial: { id: string; serial: string };
  item: { id: string; sku: string; name: string };
  customer: { id: string; name: string; mobile: string } | null;
  invoice: { id: string; number: string; invoiceDate: Date } | null;
  complaint: string;
  inWarranty: boolean;
  outOfWarrantyReason: string | null;
  warrantyUntil: string | null;
  supplier: { id: string; name: string } | null;
  sentAt: Date | null;
  replacementSerial: string | null;
  resolution: string | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdBy: UserRef | null;
  createdAt: Date;
}

export interface ListClaimsQuery {
  page: number;
  limit: number;
  status?: WarrantyClaimStatus;
  search?: string;
  // A branch id or "all"; default the x-branch-id header.
  branchId?: string;
}

export interface ItemSerialsQuery {
  status?: SerialStatus;
}

// One unit sold on a bill line.
export interface SaleSerial {
  itemId: string;
  serial: string;
  invoiceLineId: string;
  warrantyMonths: number;
}

// Raw serial row as stored.
export interface SerialRow {
  id: string;
  itemId: string;
  serial: string;
  status: SerialStatus;
  branchId: string | null;
  invoiceId: string | null;
  customerId: string | null;
  warrantyUntil: string | null;
}

export interface CreateClaimData {
  businessId: string;
  branchId: string;
  number: string;
  serialId: string;
  itemId: string;
  customerId: string | null;
  invoiceId: string | null;
  complaint: string;
  inWarranty: boolean;
  outOfWarrantyReason: string | null;
  createdById: string;
}
