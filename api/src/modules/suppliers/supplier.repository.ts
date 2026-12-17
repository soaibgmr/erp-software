import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { toPaise } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { Paginated } from "../../common/pagination";
import type { ISupplierRepository } from "./interfaces/isupplier.repository";
import type {
  CreateSupplierData,
  LedgerMovement,
  ListSuppliersQuery,
  SupplierBalanceDto,
  SupplierResponseDto,
  UpdateSupplierDto,
} from "./supplier.types";

const supplierSelect = {
  id: true,
  name: true,
  gstType: true,
  gstin: true,
  stateCode: true,
  contactPerson: true,
  mobile: true,
  phone: true,
  email: true,
  address: true,
  city: true,
  pincode: true,
  paymentTermsDays: true,
  notes: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupplierSelect;

const inBranches = (column: Prisma.Sql, branchIds: string[]) => Prisma.sql`${column} = ANY(${branchIds}::uuid[])`;

// Bills that count towards what we owe: posted, not cancelled.
const OWED = Prisma.sql`b.status NOT IN ('DRAFT', 'CANCELLED')`;

const zero: SupplierBalanceDto = { balance: "0.00", overdue: "0.00", openBills: 0 };

@injectable()
export class SupplierRepository implements ISupplierRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  findById(businessId: string, id: string): Promise<SupplierResponseDto | null> {
    return this.prisma.supplier.findFirst({ where: { id, businessId, deletedAt: null }, select: supplierSelect });
  }

  findByGstin(businessId: string, gstin: string, excludeId?: string): Promise<SupplierResponseDto | null> {
    return this.prisma.supplier.findFirst({
      where: { businessId, gstin, deletedAt: null, ...(excludeId && { id: { not: excludeId } }) },
      select: supplierSelect,
    });
  }

  async list(
    businessId: string,
    branchIds: string[],
    today: string,
    q: ListSuppliersQuery,
  ): Promise<Paginated<SupplierResponseDto & SupplierBalanceDto>> {
    const digits = q.search?.replace(/\D/g, "");
    const where: Prisma.SupplierWhereInput = {
      businessId,
      deletedAt: null,
      isActive: q.isActive,
      ...(q.search && {
        OR: [
          { name: { contains: q.search, mode: "insensitive" } },
          { gstin: { startsWith: q.search.toUpperCase() } },
          { city: { contains: q.search, mode: "insensitive" } },
          ...(digits && digits.length >= 3 ? [{ mobile: { contains: digits } }] : []),
        ],
      }),
    };

    // Sorting or filtering by balance needs every supplier's balance first.
    if (q.sort === "balance" || q.withDues) {
      const all = await this.prisma.supplier.findMany({ where, select: supplierSelect, orderBy: { name: "asc" } });
      const balances = await this.balances(
        branchIds,
        all.map((s) => s.id),
        today,
      );
      let rows = all.map((s) => ({ ...s, ...(balances.get(s.id) ?? zero) }));
      if (q.withDues) rows = rows.filter((r) => toPaise(r.balance) > 0);
      if (q.sort === "balance") rows.sort((a, b) => toPaise(b.balance) - toPaise(a.balance));
      return { data: rows.slice((q.page - 1) * q.limit, q.page * q.limit), page: q.page, limit: q.limit, total: rows.length };
    }

    const orderBy: Prisma.SupplierOrderByWithRelationInput = q.sort === "name" ? { name: "asc" } : { createdAt: "desc" };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({ where, select: supplierSelect, orderBy, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.supplier.count({ where }),
    ]);
    const balances = await this.balances(
      branchIds,
      rows.map((s) => s.id),
      today,
    );
    return { data: rows.map((s) => ({ ...s, ...(balances.get(s.id) ?? zero) })), page: q.page, limit: q.limit, total };
  }

  // Balance per supplier over the given branches: bills − debit notes − payments (net of reversals).
  async balances(branchIds: string[], supplierIds: string[], today: string): Promise<Map<string, SupplierBalanceDto>> {
    if (!supplierIds.length || !branchIds.length) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; balance: string; overdue: string; openBills: number }[]
    >`
      WITH bills AS (
        SELECT b.supplier_id,
               SUM(b.grand_total) AS total,
               SUM(GREATEST(b.grand_total - b.paid_total - b.debited_total, 0))
                 FILTER (WHERE b.due_date < ${today}::date) AS overdue,
               COUNT(*) FILTER (WHERE b.grand_total - b.paid_total - b.debited_total > 0) AS open_bills
        FROM purchase_bills b
        WHERE b.supplier_id = ANY(${supplierIds}::uuid[]) AND ${inBranches(Prisma.sql`b.branch_id`, branchIds)} AND ${OWED}
        GROUP BY b.supplier_id
      ), dn AS (
        SELECT d.supplier_id, SUM(d.total) AS total FROM debit_notes d
        WHERE d.supplier_id = ANY(${supplierIds}::uuid[]) AND ${inBranches(Prisma.sql`d.branch_id`, branchIds)}
        GROUP BY d.supplier_id
      ), pay AS (
        SELECT p.supplier_id, SUM(p.amount) AS total FROM supplier_payments p
        WHERE p.supplier_id = ANY(${supplierIds}::uuid[]) AND ${inBranches(Prisma.sql`p.branch_id`, branchIds)}
        GROUP BY p.supplier_id
      )
      SELECT s.id,
             (COALESCE(bills.total, 0) - COALESCE(dn.total, 0) - COALESCE(pay.total, 0))::text AS balance,
             COALESCE(bills.overdue, 0)::text AS overdue,
             COALESCE(bills.open_bills, 0)::int AS "openBills"
      FROM unnest(${supplierIds}::uuid[]) AS s(id)
      LEFT JOIN bills ON bills.supplier_id = s.id
      LEFT JOIN dn ON dn.supplier_id = s.id
      LEFT JOIN pay ON pay.supplier_id = s.id`;
    return new Map(
      rows.map((r) => [
        r.id,
        { balance: Number(r.balance).toFixed(2), overdue: Number(r.overdue).toFixed(2), openBills: r.openBills },
      ]),
    );
  }

  // Paid or returned to the supplier but not set against any bill yet.
  async advance(branchIds: string[], supplierId: string): Promise<string> {
    const [row] = await this.prisma.$queryRaw<{ advance: string }[]>`
      SELECT (
        COALESCE((SELECT SUM(amount) FROM supplier_payments p
                  WHERE p.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`p.branch_id`, branchIds)}), 0)
      + COALESCE((SELECT SUM(total) FROM debit_notes d
                  WHERE d.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`d.branch_id`, branchIds)}), 0)
      - COALESCE((SELECT SUM(amount) FROM supplier_allocations a
                  WHERE a.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`a.branch_id`, branchIds)}), 0)
      )::text AS advance`;
    return Number(row?.advance ?? 0).toFixed(2);
  }

  // Every movement in the supplier's account in the branches, oldest first.
  async ledger(branchIds: string[], supplierId: string, to: string): Promise<LedgerMovement[]> {
    const rows = await this.prisma.$queryRaw<
      {
        date: Date;
        kind: LedgerMovement["kind"];
        id: string;
        number: string | null;
        reference: string | null;
        branchId: string;
        description: string;
        amount: string;
        createdAt: Date;
      }[]
    >`
      SELECT b.bill_date AS date,
             CASE WHEN b.kind = 'OPENING_BALANCE' THEN 'OPENING_BALANCE' ELSE 'BILL' END AS kind,
             b.id, b.number, CASE WHEN b.kind = 'BILL' THEN b.supplier_bill_no END AS reference,
             b.branch_id AS "branchId",
             CASE WHEN b.kind = 'OPENING_BALANCE' THEN COALESCE(b.note, 'Old dues') ELSE 'Purchase bill' END AS description,
             b.grand_total::text AS amount, b.posted_at AS "createdAt"
      FROM purchase_bills b
      WHERE b.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`b.branch_id`, branchIds)} AND ${OWED}
        AND b.bill_date <= ${to}::date
      UNION ALL
      SELECT d.note_date, 'DEBIT_NOTE', d.id, d.number, pb.supplier_bill_no, d.branch_id,
             'Goods returned: ' || d.reason, (-d.total)::text, d.created_at
      FROM debit_notes d JOIN purchase_bills pb ON pb.id = d.bill_id
      WHERE d.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`d.branch_id`, branchIds)}
        AND d.note_date <= ${to}::date
      UNION ALL
      SELECT p.paid_on, CASE WHEN p.kind = 'REVERSAL' THEN 'PAYMENT_REVERSAL' ELSE 'PAYMENT' END, p.id, NULL,
             p.reference, p.branch_id,
             CASE WHEN p.kind = 'REVERSAL' THEN 'Payment reversed' || COALESCE(': ' || p.note, '')
                  ELSE 'Payment (' || p.mode || ')' || COALESCE(': ' || p.note, '') END,
             (-p.amount)::text, p.created_at
      FROM supplier_payments p
      WHERE p.supplier_id = ${supplierId}::uuid AND ${inBranches(Prisma.sql`p.branch_id`, branchIds)}
        AND p.paid_on <= ${to}::date
      ORDER BY 1, 9`;
    return rows.map((r) => ({
      date: r.date.toISOString().slice(0, 10),
      kind: r.kind,
      id: r.id,
      number: r.number,
      reference: r.reference,
      branchId: r.branchId,
      description: r.description,
      amountPaise: toPaise(r.amount),
      createdAt: r.createdAt,
    }));
  }

  create(businessId: string, data: CreateSupplierData): Promise<SupplierResponseDto> {
    return this.prisma.supplier.create({ data: { ...data, businessId }, select: supplierSelect });
  }

  async update(businessId: string, id: string, data: UpdateSupplierDto): Promise<SupplierResponseDto | null> {
    const { count } = await this.prisma.supplier.updateMany({ where: { id, businessId, deletedAt: null }, data });
    if (count === 0) return null;
    return this.findById(businessId, id);
  }

  async softDelete(businessId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.supplier.updateMany({
      where: { id, businessId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return count > 0;
  }

  // Anything still open with the supplier in any branch: unpaid bills, drafts, advances or open orders.
  async hasOpenBusiness(supplierId: string): Promise<boolean> {
    const [row] = await this.prisma.$queryRaw<{ open: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM purchase_bills b WHERE b.supplier_id = ${supplierId}::uuid
          AND (b.status = 'DRAFT' OR (b.status <> 'CANCELLED' AND b.grand_total - b.paid_total - b.debited_total <> 0))
      ) OR EXISTS (
        SELECT 1 FROM purchase_orders o WHERE o.supplier_id = ${supplierId}::uuid
          AND o.status IN ('DRAFT', 'SENT', 'PARTLY_RECEIVED')
      ) OR (
        COALESCE((SELECT SUM(amount) FROM supplier_payments WHERE supplier_id = ${supplierId}::uuid), 0)
        + COALESCE((SELECT SUM(total) FROM debit_notes WHERE supplier_id = ${supplierId}::uuid), 0)
        - COALESCE((SELECT SUM(amount) FROM supplier_allocations WHERE supplier_id = ${supplierId}::uuid), 0)
      ) <> 0 AS open`;
    return row?.open ?? false;
  }
}
