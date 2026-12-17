import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { toMilli, toPaise } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { fromDateOnly, toDateOnly } from "../../common/date-only";
import type { Paginated } from "../../common/pagination";
import type { Db } from "../../common/prisma-types";
import { loadUserNames } from "../../common/user-names";
import type { IPurchaseRepository } from "./interfaces/ipurchase.repository";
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
} from "./purchase.types";

const m2 = (d: Prisma.Decimal | null | undefined) => (d == null ? "0.00" : d.toFixed(2));
const q3 = (d: Prisma.Decimal) => d.toFixed(3);
const day = (d: Date) => toDateOnly(d)!;

const billListSelect = {
  id: true,
  branchId: true,
  kind: true,
  status: true,
  number: true,
  supplierId: true,
  supplierName: true,
  supplierBillNo: true,
  billDate: true,
  dueDate: true,
  taxableTotal: true,
  cgstTotal: true,
  sgstTotal: true,
  igstTotal: true,
  grandTotal: true,
  paidTotal: true,
  debitedTotal: true,
  createdAt: true,
  purchaseOrder: { select: { id: true, number: true } },
} satisfies Prisma.PurchaseBillSelect;

type BillListRow = Prisma.PurchaseBillGetPayload<{ select: typeof billListSelect }>;

function toBillDto(r: BillListRow, today: string): PurchaseBillDto {
  const outstanding = r.grandTotal.minus(r.paidTotal).minus(r.debitedTotal);
  const open = r.status !== "DRAFT" && r.status !== "CANCELLED" && outstanding.greaterThan(0);
  return {
    id: r.id,
    branchId: r.branchId,
    kind: r.kind,
    status: r.status,
    overdue: open && day(r.dueDate) < today,
    number: r.number,
    supplier: { id: r.supplierId, name: r.supplierName },
    supplierBillNo: r.supplierBillNo,
    billDate: day(r.billDate),
    dueDate: day(r.dueDate),
    taxableTotal: m2(r.taxableTotal),
    taxTotal: m2(r.cgstTotal.plus(r.sgstTotal).plus(r.igstTotal)),
    grandTotal: m2(r.grandTotal),
    paidTotal: m2(r.paidTotal),
    debitedTotal: m2(r.debitedTotal),
    outstanding: m2(r.status === "CANCELLED" || r.status === "DRAFT" ? new Prisma.Decimal(0) : outstanding),
    purchaseOrder: r.purchaseOrder,
    createdAt: r.createdAt,
  };
}

const LIVE_BILL = Prisma.sql`status NOT IN ('DRAFT', 'CANCELLED')`;

@injectable()
export class PurchaseRepository implements IPurchaseRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  // ---------- Reads ----------

  async listBills(branchId: string, today: string, q: ListPurchaseBillsQuery): Promise<Paginated<PurchaseBillDto>> {
    const where: Prisma.PurchaseBillWhereInput = {
      branchId,
      supplierId: q.supplierId,
      ...(q.from || q.to
        ? { billDate: { ...(q.from && { gte: fromDateOnly(q.from)! }), ...(q.to && { lte: fromDateOnly(q.to)! }) } }
        : {}),
      ...(q.search && {
        OR: [
          { number: { contains: q.search, mode: "insensitive" } },
          { supplierBillNo: { contains: q.search, mode: "insensitive" } },
          { supplierName: { contains: q.search, mode: "insensitive" } },
        ],
      }),
    };
    if (q.status === "OPEN" || q.status === "OVERDUE") {
      where.status = { in: ["UNPAID", "PARTIALLY_PAID"] };
      if (q.status === "OVERDUE") where.dueDate = { lt: fromDateOnly(today)! };
    } else if (q.status) {
      where.status = q.status;
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseBill.findMany({
        where,
        select: billListSelect,
        orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.purchaseBill.count({ where }),
    ]);
    return { data: rows.map((r) => toBillDto(r, today)), page: q.page, limit: q.limit, total };
  }

  async findBill(id: string, today: string): Promise<PurchaseBillDetailDto | null> {
    const b = await this.prisma.purchaseBill.findUnique({
      where: { id },
      include: {
        purchaseOrder: { select: { id: true, number: true } },
        lines: { orderBy: { lineNo: "asc" } },
        charges: true,
        debitNotes: { orderBy: { createdAt: "asc" } },
        allocations: {
          orderBy: { createdAt: "asc" },
          include: {
            payment: { select: { mode: true, reference: true, paidOn: true } },
            debitNote: { select: { number: true, noteDate: true } },
          },
        },
      },
    });
    if (!b) return null;
    const names = await loadUserNames(this.prisma, [b.createdById, b.postedById, b.cancelledById]);
    return {
      ...toBillDto(b, today),
      supplierGstin: b.supplierGstin,
      supplierState: b.supplierState,
      supplierGstType: b.supplierGstType,
      supplyType: b.supplyType,
      itcEligible: b.itcEligible,
      grossTotal: m2(b.grossTotal),
      discountTotal: m2(b.discountTotal),
      itemsTaxable: m2(b.itemsTaxable),
      chargesTaxable: m2(b.chargesTaxable),
      cgstTotal: m2(b.cgstTotal),
      sgstTotal: m2(b.sgstTotal),
      igstTotal: m2(b.igstTotal),
      roundOff: m2(b.roundOff),
      note: b.note,
      lines: b.lines.map((l) => ({
        id: l.id,
        lineNo: l.lineNo,
        itemId: l.itemId,
        sku: l.sku,
        name: l.name,
        hsnCode: l.hsnCode,
        unit: l.unit,
        stockUnit: l.stockUnit,
        quantity: q3(l.quantity),
        stockQty: q3(l.stockQty),
        rate: m2(l.rate),
        discountPercent: m2(l.discountPercent),
        discount: m2(l.discount),
        gstRate: m2(l.gstRate),
        taxable: m2(l.taxable),
        cgst: m2(l.cgst),
        sgst: m2(l.sgst),
        igst: m2(l.igst),
        total: m2(l.total),
        landedUnitCost: l.landedUnitCost.toFixed(4),
        returnedQty: q3(l.returnedQty),
        purchaseOrderLineId: l.purchaseOrderLineId,
      })),
      charges: b.charges.map((c) => ({
        id: c.id,
        label: c.label,
        amount: m2(c.amount),
        gstRate: m2(c.gstRate),
        cgst: m2(c.cgst),
        sgst: m2(c.sgst),
        igst: m2(c.igst),
        total: m2(c.total),
      })),
      debitNotes: b.debitNotes.map((d) => ({
        id: d.id,
        number: d.number,
        noteDate: day(d.noteDate),
        total: m2(d.total),
        reason: d.reason,
      })),
      settlements: b.allocations.map((a) => ({
        id: a.id,
        kind: a.paymentId ? ("PAYMENT" as const) : ("DEBIT_NOTE" as const),
        sourceId: (a.paymentId ?? a.debitNoteId)!,
        label: a.payment
          ? [a.payment.mode, a.payment.reference].filter(Boolean).join(" · ")
          : (a.debitNote?.number ?? "Debit note"),
        date: day(a.payment?.paidOn ?? a.debitNote?.noteDate ?? a.createdAt),
        amount: m2(a.amount),
        createdAt: a.createdAt,
      })),
      createdBy: b.createdById ? (names.get(b.createdById) ?? null) : null,
      postedAt: b.postedAt,
      postedBy: b.postedById ? (names.get(b.postedById) ?? null) : null,
      cancelledAt: b.cancelledAt,
      cancelledBy: b.cancelledById ? (names.get(b.cancelledById) ?? null) : null,
      cancelReason: b.cancelReason,
    };
  }

  async findItems(businessId: string, ids: string[]): Promise<PurchaseItemRow[]> {
    const rows = await this.prisma.item.findMany({
      where: { businessId, id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        sku: true,
        name: true,
        unit: true,
        hsnCode: true,
        gstRate: true,
        isActive: true,
        avgCost: true,
        lastPurchaseRate: true,
      },
    });
    return rows.map((r) => ({
      ...r,
      gstRate: r.gstRate.toFixed(2),
      avgCost: r.avgCost?.toFixed(4) ?? null,
      lastPurchaseRate: r.lastPurchaseRate?.toFixed(2) ?? null,
    }));
  }

  async findDuplicateBill(
    supplierId: string,
    supplierBillNo: string,
    financialYear: number,
    excludeId?: string,
  ): Promise<{ id: string; number: string | null; status: string } | null> {
    return this.prisma.purchaseBill.findFirst({
      where: {
        supplierId,
        kind: "BILL",
        financialYear,
        status: { not: "CANCELLED" },
        supplierBillNo: { equals: supplierBillNo, mode: "insensitive" },
        ...(excludeId && { id: { not: excludeId } }),
      },
      select: { id: true, number: true, status: true },
    });
  }

  async openBills(db: Db, supplierId: string, branchId: string): Promise<OpenBillRow[]> {
    const rows = await db.$queryRaw<
      { id: string; number: string | null; supplierBillNo: string; billDate: Date; dueDate: Date; outstanding: string }[]
    >`
      SELECT id, number, supplier_bill_no AS "supplierBillNo", bill_date AS "billDate", due_date AS "dueDate",
             (grand_total - paid_total - debited_total)::text AS outstanding
      FROM purchase_bills
      WHERE supplier_id = ${supplierId}::uuid AND branch_id = ${branchId}::uuid AND ${LIVE_BILL}
        AND grand_total - paid_total - debited_total > 0
      ORDER BY bill_date, created_at`;
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      supplierBillNo: r.supplierBillNo,
      billDate: day(r.billDate),
      dueDate: day(r.dueDate),
      outstandingPaise: toPaise(r.outstanding),
    }));
  }

  // Payments (not reversed) and debit notes with money not yet set against a bill, oldest first.
  async creditSources(db: Db, supplierId: string, branchId: string): Promise<CreditSource[]> {
    const rows = await db.$queryRaw<{ paymentId: string | null; debitNoteId: string | null; remaining: string }[]>`
      SELECT * FROM (
        SELECT p.id AS "paymentId", NULL::uuid AS "debitNoteId", p.created_at AS at,
               (p.amount - COALESCE((SELECT SUM(a.amount) FROM supplier_allocations a WHERE a.payment_id = p.id), 0))::text AS remaining
        FROM supplier_payments p
        WHERE p.supplier_id = ${supplierId}::uuid AND p.branch_id = ${branchId}::uuid AND p.kind IS NULL
          AND NOT EXISTS (SELECT 1 FROM supplier_payments r WHERE r.reverses_payment_id = p.id)
        UNION ALL
        SELECT NULL::uuid, d.id, d.created_at,
               (d.total - COALESCE((SELECT SUM(a.amount) FROM supplier_allocations a WHERE a.debit_note_id = d.id), 0))::text
        FROM debit_notes d
        WHERE d.supplier_id = ${supplierId}::uuid AND d.branch_id = ${branchId}::uuid
      ) s
      WHERE remaining::numeric > 0
      ORDER BY at`;
    return rows.map((r) => ({
      paymentId: r.paymentId,
      debitNoteId: r.debitNoteId,
      remainingPaise: toPaise(r.remaining),
    }));
  }

  // What is set against a bill, net per payment / debit note (to release it).
  async billAllocationsBySource(
    db: Db,
    billId: string,
  ): Promise<{ paymentId: string | null; debitNoteId: string | null; amountPaise: number }[]> {
    const rows = await db.$queryRaw<{ paymentId: string | null; debitNoteId: string | null; amount: string }[]>`
      SELECT payment_id AS "paymentId", debit_note_id AS "debitNoteId", SUM(amount)::text AS amount
      FROM supplier_allocations WHERE bill_id = ${billId}::uuid
      GROUP BY payment_id, debit_note_id
      HAVING SUM(amount) <> 0`;
    return rows.map((r) => ({ paymentId: r.paymentId, debitNoteId: r.debitNoteId, amountPaise: toPaise(r.amount) }));
  }

  async paymentAllocationsByBill(db: Db, paymentId: string): Promise<{ billId: string; amountPaise: number }[]> {
    const rows = await db.$queryRaw<{ billId: string; amount: string }[]>`
      SELECT bill_id AS "billId", SUM(amount)::text AS amount
      FROM supplier_allocations WHERE payment_id = ${paymentId}::uuid
      GROUP BY bill_id HAVING SUM(amount) <> 0`;
    return rows.map((r) => ({ billId: r.billId, amountPaise: toPaise(r.amount) }));
  }

  // Debit-note amounts already taken from each bill line.
  async returnedAmounts(
    db: Db,
    billLineIds: string[],
  ): Promise<Map<string, { taxable: number; cgst: number; sgst: number; igst: number }>> {
    if (!billLineIds.length) return new Map();
    const rows = await db.$queryRaw<{ id: string; taxable: string; cgst: string; sgst: string; igst: string }[]>`
      SELECT bill_line_id AS id, SUM(taxable)::text AS taxable, SUM(cgst)::text AS cgst,
             SUM(sgst)::text AS sgst, SUM(igst)::text AS igst
      FROM debit_note_lines WHERE bill_line_id = ANY(${billLineIds}::uuid[])
      GROUP BY bill_line_id`;
    return new Map(
      rows.map((r) => [
        r.id,
        { taxable: toPaise(r.taxable), cgst: toPaise(r.cgst), sgst: toPaise(r.sgst), igst: toPaise(r.igst) },
      ]),
    );
  }

  // ---------- Locks ----------

  async lockSupplier(db: Db, businessId: string, supplierId: string) {
    const rows = await db.$queryRaw<
      {
        id: string;
        name: string;
        gstType: BillHeaderData["supplierGstType"];
        gstin: string | null;
        stateCode: string;
        paymentTermsDays: number;
        isActive: boolean;
      }[]
    >`
      SELECT id, name, gst_type::text AS "gstType", gstin, state_code AS "stateCode",
             payment_terms_days AS "paymentTermsDays", is_active AS "isActive"
      FROM suppliers WHERE id = ${supplierId}::uuid AND business_id = ${businessId}::uuid AND deleted_at IS NULL
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  async lockBill(db: Db, id: string): Promise<LockedBill | null> {
    const rows = await db.$queryRaw<LockedBill[]>`
      SELECT id, number, branch_id AS "branchId", supplier_id AS "supplierId", kind::text AS kind,
             status::text AS status, supply_type::text AS "supplyType", grand_total::text AS "grandTotal",
             paid_total::text AS "paidTotal", debited_total::text AS "debitedTotal",
             purchase_order_id AS "purchaseOrderId"
      FROM purchase_bills WHERE id = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  }

  // Item rows locked in id order (cost update), with on hand summed over every branch, in thousandths.
  async lockItemsForCost(
    db: Db,
    businessId: string,
    itemIds: string[],
  ): Promise<Map<string, { avgCost: number | null; onHandMilli: number }>> {
    const unique = [...new Set(itemIds)].sort();
    const locked = await db.$queryRaw<{ id: string; avgCost: string | null }[]>`
      SELECT id, avg_cost::text AS "avgCost" FROM items
      WHERE id = ANY(${unique}::uuid[]) AND business_id = ${businessId}::uuid
      ORDER BY id FOR UPDATE`;
    const stock = await db.$queryRaw<{ itemId: string; onHand: string }[]>`
      SELECT item_id AS "itemId", SUM(on_hand)::text AS "onHand" FROM branch_stock
      WHERE item_id = ANY(${unique}::uuid[]) GROUP BY item_id`;
    const onHand = new Map(stock.map((s) => [s.itemId, toMilli(s.onHand)]));
    return new Map(
      locked.map((i) => [
        i.id,
        { avgCost: i.avgCost == null ? null : Number(i.avgCost), onHandMilli: onHand.get(i.id) ?? 0 },
      ]),
    );
  }

  // ---------- Writes ----------

  async createBill(db: Db, header: BillHeaderData, lines: BillLineData[], charges: BillChargeData[]): Promise<string> {
    const bill = await db.purchaseBill.create({
      data: {
        ...header,
        billDate: fromDateOnly(header.billDate)!,
        dueDate: fromDateOnly(header.dueDate)!,
        lines: { create: lines },
        charges: { create: charges },
      },
      select: { id: true },
    });
    return bill.id;
  }

  async replaceDraft(
    db: Db,
    id: string,
    header: BillHeaderData,
    lines: BillLineData[],
    charges: BillChargeData[],
  ): Promise<void> {
    // The draft keeps whoever started it.
    const { createdById: _keep, ...rest } = header;
    await db.purchaseBillLine.deleteMany({ where: { billId: id } });
    await db.purchaseBillCharge.deleteMany({ where: { billId: id } });
    await db.purchaseBill.update({
      where: { id },
      data: {
        ...rest,
        billDate: fromDateOnly(header.billDate)!,
        dueDate: fromDateOnly(header.dueDate)!,
        lines: { create: lines },
        charges: { create: charges },
      },
    });
  }

  async deleteDraft(db: Db, id: string): Promise<boolean> {
    // Drafts are working rows: nothing refers to them, so they are removed outright.
    const { count } = await db.purchaseBill.deleteMany({ where: { id, status: "DRAFT" } });
    return count > 0;
  }

  async setItemCosts(
    db: Db,
    rows: { itemId: string; avgCost: number; lastRate: number }[],
    at: Date,
  ): Promise<void> {
    for (const r of rows) {
      await db.item.update({
        where: { id: r.itemId },
        data: {
          avgCost: r.avgCost.toFixed(4),
          lastPurchaseRate: r.lastRate.toFixed(2),
          lastPurchasedAt: at,
          purchasePrice: r.lastRate.toFixed(2),
        },
      });
    }
  }

  async insertAllocations(db: Db, rows: AllocationData[]): Promise<void> {
    if (rows.length) await db.supplierAllocation.createMany({ data: rows });
  }

  // paid / debited totals and the status from the allocations; drafts and cancelled bills keep their status.
  async recomputeBills(db: Db, billIds: string[], now: Date): Promise<void> {
    const ids = [...new Set(billIds)];
    if (!ids.length) return;
    await db.$executeRaw`
      UPDATE purchase_bills b SET
        paid_total = x.paid,
        debited_total = x.debited,
        status = CASE
          WHEN b.status IN ('DRAFT', 'CANCELLED') THEN b.status
          WHEN b.grand_total - x.paid - x.debited <= 0 THEN 'PAID'::purchase_bill_status
          WHEN x.paid + x.debited > 0 THEN 'PARTIALLY_PAID'::purchase_bill_status
          ELSE 'UNPAID'::purchase_bill_status END,
        updated_at = ${now}
      FROM (
        SELECT b2.id,
               COALESCE(SUM(a.amount) FILTER (WHERE a.payment_id IS NOT NULL), 0) AS paid,
               COALESCE(SUM(a.amount) FILTER (WHERE a.debit_note_id IS NOT NULL), 0) AS debited
        FROM purchase_bills b2 LEFT JOIN supplier_allocations a ON a.bill_id = b2.id
        WHERE b2.id = ANY(${ids}::uuid[])
        GROUP BY b2.id
      ) x
      WHERE b.id = x.id`;
  }

  async markPosted(
    db: Db,
    id: string,
    data: { number: string; status: "UNPAID"; postedAt: Date; postedById: string },
  ): Promise<void> {
    await db.purchaseBill.update({ where: { id }, data });
  }

  async cancelBill(db: Db, id: string, userId: string, reason: string, now: Date): Promise<boolean> {
    const { count } = await db.purchaseBill.updateMany({
      where: { id, status: { notIn: ["DRAFT", "CANCELLED"] } },
      data: { status: "CANCELLED", cancelledAt: now, cancelledById: userId, cancelReason: reason },
    });
    return count > 0;
  }

  async billHasDebitNotes(db: Db, billId: string): Promise<boolean> {
    return (await db.debitNote.count({ where: { billId } })) > 0;
  }

  async billLines(db: Db, billId: string) {
    const rows = await db.purchaseBillLine.findMany({ where: { billId }, orderBy: { lineNo: "asc" } });
    return rows.map((l) => ({
      id: l.id,
      itemId: l.itemId,
      sku: l.sku,
      name: l.name,
      hsnCode: l.hsnCode,
      stockUnit: l.stockUnit,
      stockQtyMilli: toMilli(l.stockQty.toString()),
      returnedMilli: toMilli(l.returnedQty.toString()),
      gstRate: Number(l.gstRate),
      taxablePaise: toPaise(l.taxable.toString()),
      cgstPaise: toPaise(l.cgst.toString()),
      sgstPaise: toPaise(l.sgst.toString()),
      igstPaise: toPaise(l.igst.toString()),
      landedUnitCost: Number(l.landedUnitCost),
      purchaseOrderLineId: l.purchaseOrderLineId,
    }));
  }

  async createDebitNote(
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
  ): Promise<string> {
    const dn = await db.debitNote.create({
      data: { ...data, noteDate: fromDateOnly(data.noteDate)!, lines: { create: lines } },
      select: { id: true },
    });
    return dn.id;
  }

  async addReturnedQty(db: Db, rows: { billLineId: string; quantity: string }[]): Promise<void> {
    for (const r of rows) {
      await db.purchaseBillLine.update({
        where: { id: r.billLineId },
        data: { returnedQty: { increment: r.quantity } },
      });
    }
  }

  async listDebitNotes(branchId: string, q: ListDebitNotesQuery): Promise<Paginated<DebitNoteDto>> {
    const where: Prisma.DebitNoteWhereInput = {
      branchId,
      supplierId: q.supplierId,
      billId: q.billId,
      ...(q.from || q.to
        ? { noteDate: { ...(q.from && { gte: fromDateOnly(q.from)! }), ...(q.to && { lte: fromDateOnly(q.to)! }) } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.debitNote.findMany({
        where,
        include: { bill: { select: { id: true, number: true, supplierBillNo: true, supplierName: true } } },
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.debitNote.count({ where }),
    ]);
    return { data: rows.map(toDebitNoteDto), page: q.page, limit: q.limit, total };
  }

  async findDebitNote(id: string): Promise<DebitNoteDetailDto | null> {
    const d = await this.prisma.debitNote.findUnique({
      where: { id },
      include: {
        bill: {
          select: {
            id: true,
            number: true,
            supplierBillNo: true,
            supplierName: true,
            supplierGstin: true,
            supplyType: true,
            lines: { select: { id: true, sku: true, name: true, hsnCode: true, stockUnit: true } },
          },
        },
        lines: true,
      },
    });
    if (!d) return null;
    const names = await loadUserNames(this.prisma, [d.createdById]);
    const billLines = new Map(d.bill.lines.map((l) => [l.id, l]));
    return {
      ...toDebitNoteDto(d),
      supplierGstin: d.bill.supplierGstin,
      supplyType: d.bill.supplyType,
      lines: d.lines.map((l) => {
        const bl = billLines.get(l.billLineId);
        return {
          id: l.id,
          billLineId: l.billLineId,
          itemId: l.itemId,
          sku: bl?.sku ?? "",
          name: bl?.name ?? "",
          hsnCode: bl?.hsnCode ?? null,
          unit: bl?.stockUnit ?? "",
          quantity: q3(l.quantity),
          unitCost: l.unitCost.toFixed(4),
          gstRate: m2(l.gstRate),
          taxable: m2(l.taxable),
          cgst: m2(l.cgst),
          sgst: m2(l.sgst),
          igst: m2(l.igst),
          total: m2(l.total),
        };
      }),
      createdBy: d.createdById ? (names.get(d.createdById) ?? null) : null,
    };
  }

  async createPayment(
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
  ): Promise<string> {
    const p = await db.supplierPayment.create({
      data: { ...data, paidOn: fromDateOnly(data.paidOn)!, chequeDate: fromDateOnly(data.chequeDate) },
      select: { id: true },
    });
    return p.id;
  }

  async lockPayment(db: Db, id: string) {
    const rows = await db.$queryRaw<
      { id: string; branchId: string; supplierId: string; kind: string | null; amount: string; mode: string }[]
    >`
      SELECT id, branch_id AS "branchId", supplier_id AS "supplierId", kind, amount::text AS amount, mode
      FROM supplier_payments WHERE id = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  }

  async isReversed(db: Db, paymentId: string): Promise<boolean> {
    return (await db.supplierPayment.count({ where: { reversesPaymentId: paymentId } })) > 0;
  }

  async listPayments(branchId: string, q: ListSupplierPaymentsQuery): Promise<Paginated<SupplierPaymentDto>> {
    const where: Prisma.SupplierPaymentWhereInput = {
      branchId,
      supplierId: q.supplierId,
      ...(q.from || q.to
        ? { paidOn: { ...(q.from && { gte: fromDateOnly(q.from)! }), ...(q.to && { lte: fromDateOnly(q.to)! }) } }
        : {}),
    };
    const [ids, total] = await this.prisma.$transaction([
      this.prisma.supplierPayment.findMany({
        where,
        select: { id: true },
        orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.supplierPayment.count({ where }),
    ]);
    return { data: await this.paymentDtos(ids.map((r) => r.id)), page: q.page, limit: q.limit, total };
  }

  async findPayment(id: string): Promise<SupplierPaymentDto | null> {
    const [dto] = await this.paymentDtos([id]);
    return dto ?? null;
  }

  private async paymentDtos(ids: string[]): Promise<SupplierPaymentDto[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.supplierPayment.findMany({
      where: { id: { in: ids } },
      include: {
        supplier: { select: { id: true, name: true } },
        allocations: { include: { bill: { select: { id: true, number: true, supplierBillNo: true } } } },
      },
    });
    const reversed = new Set(
      (
        await this.prisma.supplierPayment.findMany({
          where: { reversesPaymentId: { in: ids } },
          select: { reversesPaymentId: true },
        })
      ).map((r) => r.reversesPaymentId),
    );
    const names = await loadUserNames(
      this.prisma,
      rows.map((r) => r.createdById),
    );
    const byId = new Map(
      rows.map((p) => {
        const perBill = new Map<string, { billId: string; number: string | null; supplierBillNo: string; paise: number }>();
        for (const a of p.allocations) {
          const e = perBill.get(a.billId) ?? {
            billId: a.billId,
            number: a.bill.number,
            supplierBillNo: a.bill.supplierBillNo,
            paise: 0,
          };
          e.paise += toPaise(a.amount.toString());
          perBill.set(a.billId, e);
        }
        const allocations = [...perBill.values()]
          .filter((e) => e.paise !== 0)
          .map((e) => ({ billId: e.billId, number: e.number, supplierBillNo: e.supplierBillNo, amount: (e.paise / 100).toFixed(2) }));
        const dto: SupplierPaymentDto = {
          id: p.id,
          branchId: p.branchId,
          supplier: p.supplier,
          mode: p.mode,
          amount: m2(p.amount),
          paidOn: day(p.paidOn),
          reference: p.reference,
          chequeDate: toDateOnly(p.chequeDate),
          note: p.note,
          kind: p.kind === "REVERSAL" ? "REVERSAL" : null,
          reversesPaymentId: p.reversesPaymentId,
          reversed: reversed.has(p.id),
          allocated: (allocations.reduce((s, a) => s + toPaise(a.amount), 0) / 100).toFixed(2),
          allocations,
          createdBy: p.createdById ? (names.get(p.createdById) ?? null) : null,
          createdAt: p.createdAt,
        };
        return [p.id, dto] as const;
      }),
    );
    return ids.map((id) => byId.get(id)).filter((d): d is SupplierPaymentDto => !!d);
  }
}

type DebitNoteRow = Prisma.DebitNoteGetPayload<{
  include: { bill: { select: { id: true; number: true; supplierBillNo: true; supplierName: true } } };
}>;

function toDebitNoteDto(d: DebitNoteRow): DebitNoteDto {
  return {
    id: d.id,
    branchId: d.branchId,
    number: d.number,
    noteDate: day(d.noteDate),
    reason: d.reason,
    supplier: { id: d.supplierId, name: d.bill.supplierName },
    bill: { id: d.bill.id, number: d.bill.number, supplierBillNo: d.bill.supplierBillNo },
    taxable: m2(d.taxable),
    cgst: m2(d.cgst),
    sgst: m2(d.sgst),
    igst: m2(d.igst),
    total: m2(d.total),
    createdAt: d.createdAt,
  };
}
