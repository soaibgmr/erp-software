import { inject, injectable } from "inversify";
import { Prisma, PrismaClient, type SerialStatus, type WarrantyClaimStatus } from "@prisma/client";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { fromDateOnly, toDateOnly, todayIn } from "../../common/date-only";
import type { Paginated } from "../../common/pagination";
import type { Db } from "../../common/prisma-types";
import { loadUserNames } from "../../common/user-names";
import type { IWarrantyRepository } from "./interfaces/iwarranty.repository";
import type { CreateClaimData, ListClaimsQuery, SerialDto, SerialRow, WarrantyClaimDto } from "./warranty.types";

const serialSelect = {
  id: true,
  serial: true,
  status: true,
  branchId: true,
  customerId: true,
  soldAt: true,
  warrantyUntil: true,
  replacesId: true,
  item: { select: { id: true, sku: true, name: true } },
  invoice: { select: { id: true, number: true, invoiceDate: true } },
  claims: { select: { id: true, number: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } },
} satisfies Prisma.ItemSerialSelect;

type SerialSelectRow = Prisma.ItemSerialGetPayload<{ select: typeof serialSelect }>;

const claimSelect = {
  id: true,
  number: true,
  status: true,
  customerId: true,
  supplierId: true,
  invoiceId: true,
  complaint: true,
  inWarranty: true,
  outOfWarrantyReason: true,
  sentAt: true,
  resolution: true,
  resolvedAt: true,
  closedAt: true,
  createdById: true,
  createdAt: true,
  branch: { select: { id: true, code: true, name: true } },
  serial: {
    select: { id: true, serial: true, warrantyUntil: true, item: { select: { id: true, sku: true, name: true } } },
  },
  replacementSerial: { select: { serial: true } },
} satisfies Prisma.WarrantyClaimSelect;

type ClaimRow = Prisma.WarrantyClaimGetPayload<{ select: typeof claimSelect }>;

@injectable()
export class WarrantyRepository implements IWarrantyRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  // Customers, replaced serials and the day's date, resolved for a batch of serial rows.
  private async toSerialDtos(rows: SerialSelectRow[]): Promise<SerialDto[]> {
    const customerIds = [...new Set(rows.flatMap((r) => (r.customerId ? [r.customerId] : [])))];
    const replacedIds = [...new Set(rows.flatMap((r) => (r.replacesId ? [r.replacesId] : [])))];
    const [customers, replaced] = await Promise.all([
      customerIds.length
        ? this.prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, mobile: true } })
        : [],
      replacedIds.length
        ? this.prisma.itemSerial.findMany({ where: { id: { in: replacedIds } }, select: { id: true, serial: true } })
        : [],
    ]);
    const customer = new Map(customers.map((c) => [c.id, c]));
    const replacedSerial = new Map(replaced.map((s) => [s.id, s.serial]));
    const today = todayIn(env.APP_TIMEZONE);
    return rows.map((r) => {
      const until = toDateOnly(r.warrantyUntil);
      return {
        id: r.id,
        serial: r.serial,
        status: r.status,
        item: r.item,
        branchId: r.branchId,
        invoice: r.invoice,
        customer: (r.customerId && customer.get(r.customerId)) || null,
        soldAt: r.soldAt,
        warrantyUntil: until,
        inWarranty: until ? until >= today : null,
        replacesSerial: (r.replacesId && replacedSerial.get(r.replacesId)) || null,
        claims: r.claims,
      };
    });
  }

  async findBySerial(businessId: string, serial: string): Promise<SerialDto[]> {
    const rows = await this.prisma.itemSerial.findMany({
      where: { businessId, serial },
      select: serialSelect,
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return this.toSerialDtos(rows);
  }

  async findSerialDto(businessId: string, id: string): Promise<SerialDto | null> {
    const row = await this.prisma.itemSerial.findFirst({ where: { id, businessId }, select: serialSelect });
    return row ? (await this.toSerialDtos([row]))[0]! : null;
  }

  async listItemSerials(businessId: string, itemId: string, status?: SerialStatus): Promise<SerialDto[]> {
    const rows = await this.prisma.itemSerial.findMany({
      where: { businessId, itemId, status },
      select: serialSelect,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 500,
    });
    return this.toSerialDtos(rows);
  }

  async serialsOf(db: Db, businessId: string, itemId: string, serials: string[]): Promise<SerialRow[]> {
    if (!serials.length) return [];
    const rows = await db.$queryRaw<(Omit<SerialRow, "warrantyUntil"> & { warrantyUntil: Date | null })[]>`
      SELECT id, item_id AS "itemId", serial, status::text AS status, branch_id AS "branchId",
             invoice_id AS "invoiceId", customer_id AS "customerId", warranty_until AS "warrantyUntil"
        FROM item_serials
       WHERE business_id = ${businessId}::uuid AND item_id = ${itemId}::uuid AND serial = ANY(${serials}::text[])
       ORDER BY id
         FOR UPDATE`;
    return rows.map((r) => ({ ...r, warrantyUntil: toDateOnly(r.warrantyUntil) }));
  }

  async insertSerials(db: Db, rows: Parameters<IWarrantyRepository["insertSerials"]>[1]) {
    const out: { id: string; serial: string }[] = [];
    for (const r of rows) {
      out.push(
        await db.itemSerial.create({
          data: { ...r, warrantyUntil: fromDateOnly(r.warrantyUntil ?? null) },
          select: { id: true, serial: true },
        }),
      );
    }
    return out;
  }

  async updateSerial(db: Db, id: string, from: SerialStatus[], data: Parameters<IWarrantyRepository["updateSerial"]>[3]) {
    const { warrantyUntil, ...rest } = data;
    const { count } = await db.itemSerial.updateMany({
      where: { id, status: { in: from } },
      data: { ...rest, ...(warrantyUntil !== undefined && { warrantyUntil: fromDateOnly(warrantyUntil) }) },
    });
    return count > 0;
  }

  async returnToStock(db: Db, invoiceId: string, branchId: string, lineIds?: string[]): Promise<number> {
    const { count } = await db.itemSerial.updateMany({
      where: { invoiceId, status: "SOLD", ...(lineIds && { invoiceLineId: { in: lineIds } }) },
      data: {
        status: "IN_STOCK",
        branchId,
        invoiceId: null,
        invoiceLineId: null,
        customerId: null,
        soldAt: null,
        warrantyUntil: null,
      },
    });
    return count;
  }

  async serialsByInvoice(invoiceId: string) {
    const rows = await this.prisma.itemSerial.findMany({
      where: { invoiceId, invoiceLineId: { not: null } },
      select: { invoiceLineId: true, serial: true, warrantyUntil: true },
      orderBy: { serial: "asc" },
    });
    const out = new Map<string, { serial: string; warrantyUntil: string | null }[]>();
    for (const r of rows) {
      const list = out.get(r.invoiceLineId!) ?? [];
      list.push({ serial: r.serial, warrantyUntil: toDateOnly(r.warrantyUntil) });
      out.set(r.invoiceLineId!, list);
    }
    return out;
  }

  invoiceLineIds(db: Db, invoiceId: string) {
    return db.invoiceLine.findMany({ where: { invoiceId }, select: { id: true, lineNo: true }, orderBy: { lineNo: "asc" } });
  }

  createClaim(db: Db, data: CreateClaimData) {
    return db.warrantyClaim.create({ data, select: { id: true } });
  }

  private async toClaimDtos(rows: ClaimRow[]): Promise<WarrantyClaimDto[]> {
    const ids = (pick: (r: ClaimRow) => string | null) => [...new Set(rows.flatMap((r) => (pick(r) ? [pick(r)!] : [])))];
    const [customers, suppliers, invoices, users] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: ids((r) => r.customerId) } },
        select: { id: true, name: true, mobile: true },
      }),
      this.prisma.supplier.findMany({ where: { id: { in: ids((r) => r.supplierId) } }, select: { id: true, name: true } }),
      this.prisma.invoice.findMany({
        where: { id: { in: ids((r) => r.invoiceId) } },
        select: { id: true, number: true, invoiceDate: true },
      }),
      loadUserNames(
        this.prisma,
        rows.map((r) => r.createdById),
      ),
    ]);
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const [c, s, inv] = [byId(customers), byId(suppliers), byId(invoices)];
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      branch: r.branch,
      serial: { id: r.serial.id, serial: r.serial.serial },
      item: r.serial.item,
      customer: (r.customerId && c.get(r.customerId)) || null,
      invoice: (r.invoiceId && inv.get(r.invoiceId)) || null,
      complaint: r.complaint,
      inWarranty: r.inWarranty,
      outOfWarrantyReason: r.outOfWarrantyReason,
      warrantyUntil: toDateOnly(r.serial.warrantyUntil),
      supplier: (r.supplierId && s.get(r.supplierId)) || null,
      sentAt: r.sentAt,
      replacementSerial: r.replacementSerial?.serial ?? null,
      resolution: r.resolution,
      resolvedAt: r.resolvedAt,
      closedAt: r.closedAt,
      createdBy: (r.createdById && users.get(r.createdById)) || null,
      createdAt: r.createdAt,
    }));
  }

  async findClaim(businessId: string, id: string): Promise<WarrantyClaimDto | null> {
    const row = await this.prisma.warrantyClaim.findFirst({ where: { id, businessId }, select: claimSelect });
    return row ? (await this.toClaimDtos([row]))[0]! : null;
  }

  async listClaims(businessId: string, branchIds: string[], q: ListClaimsQuery): Promise<Paginated<WarrantyClaimDto>> {
    const term = q.search?.trim();
    const where: Prisma.WarrantyClaimWhereInput = {
      businessId,
      branchId: { in: branchIds },
      status: q.status,
      ...(term && {
        OR: [
          { number: { contains: term, mode: "insensitive" } },
          { serial: { serial: { contains: term.toUpperCase().replace(/\s+/g, "") } } },
          { serial: { item: { name: { contains: term, mode: "insensitive" } } } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.warrantyClaim.findMany({
        where,
        select: claimSelect,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.warrantyClaim.count({ where }),
    ]);
    return { data: await this.toClaimDtos(rows), page: q.page, limit: q.limit, total };
  }

  async updateClaim(db: Db, id: string, from: WarrantyClaimStatus[], data: Parameters<IWarrantyRepository["updateClaim"]>[3]) {
    const { count } = await db.warrantyClaim.updateMany({ where: { id, status: { in: from } }, data });
    return count > 0;
  }
}
