import type { SerialStatus, WarrantyClaimStatus } from "@erp-software/shared";
import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type { CreateClaimData, ListClaimsQuery, SerialDto, SerialRow, WarrantyClaimDto } from "../warranty.types";

export interface IWarrantyRepository {
  // Every unit with this serial in the business (several items may share a serial).
  findBySerial(businessId: string, serial: string): Promise<SerialDto[]>;
  findSerialDto(businessId: string, id: string): Promise<SerialDto | null>;
  listItemSerials(businessId: string, itemId: string, status?: SerialStatus): Promise<SerialDto[]>;
  // Rows for these serials of one item, locked for update when `db` is a transaction.
  serialsOf(db: Db, businessId: string, itemId: string, serials: string[]): Promise<SerialRow[]>;
  insertSerials(
    db: Db,
    rows: {
      businessId: string;
      itemId: string;
      serial: string;
      status: SerialStatus;
      branchId: string | null;
      invoiceId?: string | null;
      invoiceLineId?: string | null;
      customerId?: string | null;
      soldAt?: Date | null;
      warrantyUntil?: string | null;
      replacesId?: string | null;
    }[],
  ): Promise<{ id: string; serial: string }[]>;
  // Changes a serial only while its status is one of `from`; false if it wasn't.
  updateSerial(
    db: Db,
    id: string,
    from: SerialStatus[],
    data: {
      status: SerialStatus;
      branchId?: string | null;
      invoiceId?: string | null;
      invoiceLineId?: string | null;
      customerId?: string | null;
      soldAt?: Date | null;
      warrantyUntil?: string | null;
      replacesId?: string | null;
    },
  ): Promise<boolean>;
  // Units sold on a bill go back to stock (cancel); `lineIds` limits it to those lines (credit note).
  returnToStock(db: Db, invoiceId: string, branchId: string, lineIds?: string[]): Promise<number>;
  // Serials sold on each line of a bill.
  serialsByInvoice(invoiceId: string): Promise<Map<string, { serial: string; warrantyUntil: string | null }[]>>;
  invoiceLineIds(db: Db, invoiceId: string): Promise<{ id: string; lineNo: number }[]>;

  createClaim(db: Db, data: CreateClaimData): Promise<{ id: string }>;
  findClaim(businessId: string, id: string): Promise<WarrantyClaimDto | null>;
  listClaims(businessId: string, branchIds: string[], q: ListClaimsQuery): Promise<Paginated<WarrantyClaimDto>>;
  // Changes a claim only while its status is one of `from`; false if it wasn't.
  updateClaim(
    db: Db,
    id: string,
    from: WarrantyClaimStatus[],
    data: {
      status: WarrantyClaimStatus;
      supplierId?: string | null;
      sentAt?: Date;
      replacementSerialId?: string;
      resolution?: string | null;
      resolvedAt?: Date;
      closedAt?: Date;
    },
  ): Promise<boolean>;
}
