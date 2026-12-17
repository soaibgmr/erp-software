import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { TYPES } from "../../config/ioc.types";
import { loadUserNames, type UserRef } from "../../common/user-names";
import type { IReportRepository } from "./interfaces/ireport.repository";
import type {
  CustomerPaymentRow,
  DayBookRow,
  GstCreditNoteRateRow,
  GstInvoiceRateRow,
  HsnRow,
  OpenDocumentRow,
  PaymentsByModeRow,
  Period,
  SalesByCategoryRow,
  SalesByCustomerRow,
  SalesByDayRow,
  PurchaseRegisterRow,
  PurchaseTaxRow,
  ReportGroupKey,
  SalesByItemRow,
  SalesInvoiceRow,
  SalesProfitRow,
  ReferralRow,
  ShiftReportRow,
  StockMovementRow,
  StockValuationRow,
} from "./report.types";

// Read-only aggregation queries. Sales are filtered on (branch_id, invoice_date), which the
// invoices index covers; payments on (branch_id, received_at). Cancelled invoices never count towards totals.

const inBranches = (column: Prisma.Sql, branchIds: string[]) => Prisma.sql`${column} = ANY(${branchIds}::uuid[])`;
const inPeriod = (column: Prisma.Sql, p: Period) => Prisma.sql`${column} >= ${p.start} AND ${column} < ${p.end}`;

const LIVE = Prisma.sql`i.status <> 'CANCELLED'`;
// Sales only: a customer's old dues (kind OPENING_BALANCE) are owed money, not a sale.
const SALES = Prisma.sql`i.kind = 'SALE'`;

// Lines can be sold in another length unit than the item's (wire stocked in metres, sold in feet).
// Item totals add up in the item's own unit; the GST HSN summary reports feet as metres (no feet UQC).
const inStockUnit = (l: string, col: string) =>
  Prisma.raw(`CASE WHEN ${l}.stock_unit = 'MTR' AND ${l}.unit = 'FT' THEN ROUND(${col} * 0.3048, 3)
    WHEN ${l}.stock_unit = 'FT' AND ${l}.unit = 'MTR' THEN ROUND(${col} / 0.3048, 3) ELSE ${col} END`);
const gstUnit = (l: string) => Prisma.raw(`CASE WHEN ${l}.unit = 'FT' THEN 'MTR' ELSE ${l}.unit END`);
const gstQty = (l: string, col: string) =>
  Prisma.raw(`CASE WHEN ${l}.unit = 'FT' THEN ROUND(${col} * 0.3048, 3) ELSE ${col} END`);

@injectable()
export class ReportRepository implements IReportRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  userNames(ids: string[]): Promise<Map<string, UserRef>> {
    return loadUserNames(this.prisma, ids);
  }

  salesInvoices(branchIds: string[], p: Period, customerId?: string) {
    const customer = customerId ? Prisma.sql`AND i.customer_id = ${customerId}::uuid` : Prisma.empty;
    return this.prisma.$queryRaw<SalesInvoiceRow[]>`
      SELECT i.id, i.number, i.invoice_date AS "invoiceDate", b.code AS "branchCode",
             i.customer_name AS "customerName", i.customer_gstin AS "customerGstin", i.status::text AS status,
             i.vehicle_number AS "vehicleNumber",
             i.taxable_total::text AS taxable, i.cgst_total::text AS cgst, i.sgst_total::text AS sgst,
             i.igst_total::text AS igst, i.round_off::text AS "roundOff", i.grand_total::text AS "grandTotal",
             i.paid_total::text AS paid, i.credited_total::text AS credited
        FROM invoices i JOIN branches b ON b.id = i.branch_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${SALES} ${customer}
       ORDER BY i.invoice_date, i.number`;
  }

  async salesByDay(branchIds: string[], p: Period) {
    const rows = await this.prisma.$queryRaw<(Omit<SalesByDayRow, "bills"> & { bills: bigint })[]>`
      SELECT to_char((i.invoice_date AT TIME ZONE ${p.timeZone})::date, 'YYYY-MM-DD') AS day,
             COUNT(*) AS bills, SUM(i.taxable_total)::text AS taxable,
             SUM(i.cgst_total + i.sgst_total + i.igst_total)::text AS tax, SUM(i.grand_total)::text AS total
        FROM invoices i
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY 1 ORDER BY 1`;
    return rows.map((r) => ({ ...r, bills: Number(r.bills) }));
  }

  async salesByCustomer(branchIds: string[], p: Period) {
    const rows = await this.prisma.$queryRaw<(Omit<SalesByCustomerRow, "bills"> & { bills: bigint })[]>`
      SELECT i.customer_id AS "customerId", COALESCE(c.name, 'Walk-in customers') AS name, c.mobile,
             COUNT(*) AS bills, SUM(i.taxable_total)::text AS taxable,
             SUM(i.cgst_total + i.sgst_total + i.igst_total)::text AS tax, SUM(i.grand_total)::text AS total,
             SUM(GREATEST(i.grand_total - i.paid_total - i.credited_total, 0))::text AS balance
        FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY i.customer_id, c.name, c.mobile
       ORDER BY SUM(i.grand_total) DESC`;
    return rows.map((r) => ({ ...r, bills: Number(r.bills) }));
  }

  salesByItem(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<SalesByItemRow[]>`
      SELECT l.kind::text AS kind, MAX(l.sku) AS sku, MAX(l.description) AS description, MAX(COALESCE(l.stock_unit, l.unit)) AS unit,
             SUM(${inStockUnit("l", "l.quantity")})::text AS quantity, SUM(${inStockUnit("l", "l.returned_qty")})::text AS "returnedQty",
             SUM(l.taxable)::text AS taxable, SUM(l.cgst + l.sgst + l.igst)::text AS tax, SUM(l.total)::text AS total
        FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY l.kind, COALESCE(l.item_id, l.labour_service_id), CASE WHEN l.item_id IS NULL AND l.labour_service_id IS NULL THEN l.description END
       ORDER BY SUM(l.total) DESC`;
  }

  async salesByCategory(branchIds: string[], p: Period) {
    const rows = await this.prisma.$queryRaw<(Omit<SalesByCategoryRow, "lines"> & { lines: bigint })[]>`
      SELECT CASE WHEN l.kind = 'LABOUR' THEN 'Labour' ELSE COALESCE(c.name, 'Uncategorised') END AS category,
             COUNT(*) AS lines, SUM(${inStockUnit("l", "l.quantity")})::text AS quantity, SUM(l.taxable)::text AS taxable,
             SUM(l.cgst + l.sgst + l.igst)::text AS tax, SUM(l.total)::text AS total
        FROM invoice_lines l
        JOIN invoices i ON i.id = l.invoice_id
        LEFT JOIN items it ON it.id = l.item_id
        LEFT JOIN item_categories c ON c.id = it.category_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY 1 ORDER BY SUM(l.total) DESC`;
    return rows.map((r) => ({ ...r, lines: Number(r.lines) }));
  }

  async paymentsByMode(branchIds: string[], p: Period) {
    const rows = await this.prisma.$queryRaw<(Omit<PaymentsByModeRow, "receipts"> & { receipts: bigint })[]>`
      SELECT p.mode, COUNT(*) FILTER (WHERE p.kind IS NULL) AS receipts,
             COALESCE(SUM(p.amount) FILTER (WHERE p.amount > 0), 0)::text AS received,
             COALESCE(-SUM(p.amount) FILTER (WHERE p.amount < 0), 0)::text AS returned,
             SUM(p.amount)::text AS net
        FROM payments p
       WHERE ${inBranches(Prisma.sql`p.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`p.received_at`, p)}
       GROUP BY p.mode ORDER BY SUM(p.amount) DESC`;
    return rows.map((r) => ({ ...r, receipts: Number(r.receipts) }));
  }

  dayBook(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<DayBookRow[]>`
      SELECT * FROM (
        SELECT i.invoice_date AS at,
               CASE WHEN i.kind = 'OPENING_BALANCE' THEN (CASE WHEN i.status = 'CANCELLED' THEN 'Old dues (cancelled)' ELSE 'Old dues' END)
                    WHEN i.status = 'CANCELLED' THEN 'Sales invoice (cancelled)' ELSE 'Sales invoice' END AS type,
               i.number, COALESCE(i.customer_name, 'Walk-in') AS party, NULL::text AS mode,
               (CASE WHEN i.status = 'CANCELLED' THEN 0 ELSE i.grand_total END)::text AS value,
               '0' AS "moneyIn", '0' AS "moneyOut"
          FROM invoices i
         WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)}
        UNION ALL
        SELECT p.received_at,
               CASE WHEN p.mode = 'EXCHANGE' THEN (CASE WHEN p.amount < 0 THEN 'Old part returned' ELSE 'Old part taken in' END)
                    WHEN p.kind IS NULL THEN 'Receipt' WHEN p.kind = 'REFUND' THEN 'Refund' ELSE 'Receipt reversal' END,
               i.number, COALESCE(i.customer_name, 'Walk-in'), p.mode,
               (CASE WHEN p.mode = 'EXCHANGE' THEN ABS(p.amount)::text END),
               (CASE WHEN p.mode = 'EXCHANGE' THEN 0 ELSE GREATEST(p.amount, 0) END)::text,
               (CASE WHEN p.mode = 'EXCHANGE' THEN 0 ELSE GREATEST(-p.amount, 0) END)::text
          FROM payments p JOIN invoices i ON i.id = p.invoice_id
         WHERE ${inBranches(Prisma.sql`p.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`p.received_at`, p)}
        UNION ALL
        SELECT cn.created_at, 'Credit note', cn.number, COALESCE(i.customer_name, 'Walk-in'), NULL, cn.total::text, '0', '0'
          FROM credit_notes cn JOIN invoices i ON i.id = cn.invoice_id
         WHERE ${inBranches(Prisma.sql`cn.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`cn.created_at`, p)}
      ) x
      ORDER BY at, number`;
  }

  async shifts(branchIds: string[], p: Period) {
    const rows = await this.prisma.$queryRaw<(Omit<ShiftReportRow, "bills"> & { bills: bigint })[]>`
      SELECT s.id, b.code AS "branchCode", s.counter, s.user_id AS "userId", s.opened_at AS "openedAt",
             s.closed_at AS "closedAt", s.status::text AS status, s.opening_cash::text AS "openingCash", s.counted,
             (SELECT COUNT(*) FROM invoices i WHERE i.shift_id = s.id AND ${LIVE}) AS bills,
             (SELECT COALESCE(SUM(i.grand_total), 0) FROM invoices i WHERE i.shift_id = s.id AND ${LIVE})::text AS sales,
             (SELECT COALESCE(SUM(pm.amount), 0) FROM payments pm WHERE pm.shift_id = s.id AND pm.mode <> 'EXCHANGE')::text AS "netPayments"
        FROM shifts s JOIN branches b ON b.id = s.branch_id
       WHERE ${inBranches(Prisma.sql`s.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`s.opened_at`, p)}
       ORDER BY s.opened_at`;
    return rows.map((r) => ({ ...r, bills: Number(r.bills) }));
  }

  referrals(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<ReferralRow[]>`
      SELECT i.id AS "invoiceId", i.number, i.invoice_date AS date, b.code AS "branchCode",
             i.customer_name AS "customerName", m.id AS "mechanicId", m.name AS "mechanicName",
             m.mobile AS "mechanicMobile", COALESCE(i.referral_commission_percent, 0)::text AS percent,
             i.taxable_total::text AS taxable,
             (SELECT COALESCE(SUM(cn.taxable_total), 0) FROM credit_notes cn WHERE cn.invoice_id = i.id)::text AS returned
        FROM invoices i JOIN branches b ON b.id = i.branch_id JOIN customers m ON m.id = i.referred_by_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       ORDER BY m.name, i.invoice_date`;
  }

  gstInvoiceRates(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<GstInvoiceRateRow[]>`
      SELECT i.id, i.number, i.invoice_date AS date, i.customer_gstin AS "customerGstin",
             i.customer_name AS "customerName", i.place_of_supply AS "placeOfSupply", i.supply_type::text AS "supplyType",
             i.grand_total::text AS "grandTotal", i.round_off::text AS "roundOff", l.gst_rate::text AS rate,
             SUM(l.taxable)::text AS taxable, SUM(l.cgst)::text AS cgst, SUM(l.sgst)::text AS sgst, SUM(l.igst)::text AS igst
        FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY i.id, l.gst_rate
       ORDER BY i.invoice_date, i.number, l.gst_rate`;
  }

  gstCreditNoteRates(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<GstCreditNoteRateRow[]>`
      SELECT cn.id, cn.number, cn.created_at AS date, i.customer_gstin AS "customerGstin",
             i.customer_name AS "customerName", i.place_of_supply AS "placeOfSupply", i.supply_type::text AS "supplyType",
             cn.total::text AS "grandTotal", cn.round_off::text AS "roundOff", il.gst_rate::text AS rate,
             SUM(cl.taxable)::text AS taxable, SUM(cl.cgst)::text AS cgst, SUM(cl.sgst)::text AS sgst, SUM(cl.igst)::text AS igst,
             i.number AS "invoiceNumber", i.invoice_date AS "invoiceDate", i.grand_total::text AS "invoiceGrandTotal"
        FROM credit_notes cn
        JOIN credit_note_lines cl ON cl.credit_note_id = cn.id
        JOIN invoice_lines il ON il.id = cl.invoice_line_id
        JOIN invoices i ON i.id = cn.invoice_id
       WHERE ${inBranches(Prisma.sql`cn.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`cn.created_at`, p)}
       GROUP BY cn.id, i.id, il.gst_rate
       ORDER BY cn.created_at, cn.number, il.gst_rate`;
  }

  // HSN descriptions are per shop, so the lookup is limited to this business.
  hsnSummary(businessId: string, branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<HsnRow[]>`
      SELECT x.hsn, (SELECT h.description FROM hsn_sac_codes h WHERE h.code = x.hsn AND h.business_id = ${businessId}::uuid AND h.deleted_at IS NULL LIMIT 1) AS description,
             x.kind, x.unit, x.rate::text AS rate, SUM(x.qty)::text AS quantity, SUM(x.taxable)::text AS taxable,
             SUM(x.cgst)::text AS cgst, SUM(x.sgst)::text AS sgst, SUM(x.igst)::text AS igst
        FROM (
          SELECT COALESCE(l.hsn_sac, '') AS hsn, l.kind::text AS kind, ${gstUnit("l")} AS unit, l.gst_rate AS rate,
                 ${gstQty("l", "l.quantity")} AS qty,
                 l.taxable, l.cgst, l.sgst, l.igst
            FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
           WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
          UNION ALL
          SELECT COALESCE(il.hsn_sac, ''), il.kind::text, ${gstUnit("il")}, il.gst_rate, -${gstQty("il", "cl.quantity")}, -cl.taxable, -cl.cgst, -cl.sgst, -cl.igst
            FROM credit_note_lines cl
            JOIN credit_notes cn ON cn.id = cl.credit_note_id
            JOIN invoice_lines il ON il.id = cl.invoice_line_id
           WHERE ${inBranches(Prisma.sql`cn.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`cn.created_at`, p)}
        ) x
       GROUP BY x.hsn, x.kind, x.unit, x.rate
       ORDER BY x.hsn, x.rate`;
  }

  openInvoices(branchIds: string[], timeZone: string) {
    return this.prisma.$queryRaw<OpenDocumentRow[]>`
      SELECT i.customer_id AS "partyId", COALESCE(c.name, i.customer_name, 'Walk-in') AS party,
             COALESCE(c.mobile, i.customer_mobile) AS mobile,
             to_char((COALESCE(i.due_date, i.invoice_date) AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "dueDate",
             (i.grand_total - i.paid_total - i.credited_total)::text AS owed
        FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${LIVE}
         AND i.grand_total - i.paid_total - i.credited_total > 0`;
  }

  stockValuation(branchIds: string[]) {
    return this.prisma.$queryRaw<StockValuationRow[]>`
      SELECT i.id AS "itemId", i.sku, i.name, c.name AS category, i.unit::text AS unit,
             SUM(bs.on_hand)::text AS "onHand", ROUND(COALESCE(i.avg_cost, i.purchase_price), 2)::text AS "purchasePrice", i.sale_price::text AS "salePrice",
             (SELECT MAX(l.created_at) FROM stock_ledger l
               WHERE l.item_id = i.id AND l.type = 'SALE' AND ${inBranches(Prisma.sql`l.branch_id`, branchIds)}) AS "lastSaleAt",
             (SELECT MAX(l.created_at) FROM stock_ledger l
               WHERE l.item_id = i.id AND l.quantity > 0 AND ${inBranches(Prisma.sql`l.branch_id`, branchIds)}) AS "lastInAt"
        FROM branch_stock bs
        JOIN items i ON i.id = bs.item_id
        LEFT JOIN item_categories c ON c.id = i.category_id
       WHERE ${inBranches(Prisma.sql`bs.branch_id`, branchIds)} AND i.deleted_at IS NULL
       GROUP BY i.id, c.name
      HAVING SUM(bs.on_hand) <> 0
       ORDER BY i.name`;
  }

  stockMovement(branchIds: string[], p: Period) {
    const inRange = inPeriod(Prisma.sql`l.created_at`, p);
    return this.prisma.$queryRaw<StockMovementRow[]>`
      SELECT * FROM (
        SELECT i.id AS "itemId", i.sku, i.name, i.unit::text AS unit,
               COALESCE(SUM(l.quantity) FILTER (WHERE l.created_at < ${p.start}), 0)::text AS opening,
               COALESCE(SUM(l.quantity) FILTER (WHERE ${inRange} AND l.quantity > 0), 0)::text AS inward,
               COALESCE(-SUM(l.quantity) FILTER (WHERE ${inRange} AND l.quantity < 0), 0)::text AS outward,
               COALESCE(-SUM(l.quantity) FILTER (WHERE ${inRange} AND l.type IN ('SALE', 'SALE_CANCEL', 'SALE_RETURN')), 0)::text AS sold,
               COUNT(*) FILTER (WHERE ${inRange}) AS moves
          FROM stock_ledger l JOIN items i ON i.id = l.item_id
         WHERE ${inBranches(Prisma.sql`l.branch_id`, branchIds)} AND l.created_at < ${p.end}
         GROUP BY i.id
      ) x
      WHERE x.moves > 0 OR x.opening::numeric <> 0
      ORDER BY x.name`;
  }

  customerPayments(branchIds: string[], p: Period) {
    return this.prisma.$queryRaw<CustomerPaymentRow[]>`
      SELECT p.id, p.received_at AS "receivedAt", p.mode, p.amount::text AS amount, p.kind, p.reference,
             i.number AS "invoiceNumber", COALESCE(i.customer_name, 'Walk-in') AS party
        FROM payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE ${inBranches(Prisma.sql`p.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`p.received_at`, p)}
       ORDER BY p.received_at`;
  }

  async businessName(businessId: string) {
    const b = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { legalName: true, gstin: true },
    });
    return b ?? { legalName: "ERP Software", gstin: null };
  }

  // ---------- Profit ----------

  // Invoices dated in the period, net of everything returned against them (credit notes of any date).
  // Cost = the cost recorded on each line at sale × quantity kept; labour has no cost.
  async salesProfit(branchIds: string[], p: Period, groupBy: ReportGroupKey) {
    const tz = p.timeZone;
    const keys: Record<ReportGroupKey, [Prisma.Sql, Prisma.Sql, Prisma.Sql]> = {
      invoice: [
        Prisma.sql`i.id::text`,
        Prisma.sql`MAX(i.number)`,
        Prisma.sql`MAX(to_char((i.invoice_date AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') || ' · ' || COALESCE(cu.name, i.customer_name, 'Walk-in'))`,
      ],
      day: [
        Prisma.sql`to_char((i.invoice_date AT TIME ZONE ${tz})::date, 'YYYY-MM-DD')`,
        Prisma.sql`to_char((i.invoice_date AT TIME ZONE ${tz})::date, 'YYYY-MM-DD')`,
        Prisma.sql`COUNT(DISTINCT i.id)::text || ' bills'`,
      ],
      customer: [
        Prisma.sql`COALESCE(i.customer_id::text, 'name:' || COALESCE(i.customer_name, 'Walk-in'))`,
        Prisma.sql`MAX(COALESCE(cu.name, i.customer_name, 'Walk-in'))`,
        Prisma.sql`MAX(COALESCE(cu.mobile, i.customer_mobile))`,
      ],
      item: [
        Prisma.sql`COALESCE(l.item_id::text, l.labour_service_id::text, 'text:' || l.description)`,
        Prisma.sql`MAX(l.description)`,
        Prisma.sql`MAX(l.sku)`,
      ],
      category: [
        Prisma.sql`CASE WHEN l.kind = 'LABOUR' THEN 'Labour' ELSE COALESCE(c.name, 'Uncategorised') END`,
        Prisma.sql`MAX(CASE WHEN l.kind = 'LABOUR' THEN 'Labour' ELSE COALESCE(c.name, 'Uncategorised') END)`,
        Prisma.sql`NULL`,
      ],
    };
    const [key, label, detail] = keys[groupBy];
    const rows = await this.prisma.$queryRaw<(Omit<SalesProfitRow, "noCost"> & { noCost: bigint })[]>`
      SELECT ${key} AS key, ${label} AS label, ${detail} AS detail,
             SUM(${inStockUnit("l", "(l.quantity - l.returned_qty)")})::text AS quantity,
             SUM(l.taxable - COALESCE(cn.taxable, 0))::text AS sales,
             ROUND(SUM(COALESCE(l.unit_cost, 0) * (l.quantity - l.returned_qty)), 2)::text AS cost,
             COUNT(*) FILTER (WHERE l.kind = 'ITEM' AND l.unit_cost IS NULL AND l.quantity > l.returned_qty) AS "noCost"
        FROM invoice_lines l
        JOIN invoices i ON i.id = l.invoice_id
        LEFT JOIN customers cu ON cu.id = i.customer_id
        LEFT JOIN items it ON it.id = l.item_id
        LEFT JOIN item_categories c ON c.id = it.category_id
        LEFT JOIN LATERAL (SELECT SUM(n.taxable) AS taxable FROM credit_note_lines n WHERE n.invoice_line_id = l.id) cn ON true
       WHERE ${inBranches(Prisma.sql`i.branch_id`, branchIds)} AND ${inPeriod(Prisma.sql`i.invoice_date`, p)} AND ${LIVE} AND ${SALES}
       GROUP BY 1
       ORDER BY ${groupBy === "invoice" || groupBy === "day" ? Prisma.sql`MIN(i.invoice_date)` : Prisma.sql`SUM(l.taxable - COALESCE(cn.taxable, 0)) DESC`}`;
    return rows.map((r) => ({ ...r, noCost: Number(r.noCost) }));
  }

  // ---------- Purchases ----------

  // Posted supplier bills (not drafts, not cancelled, not old dues) dated in the period.
  async purchaseRegister(branchIds: string[], p: Period, groupBy: "bill" | "day" | "supplier" | "item", supplierId?: string) {
    const where = Prisma.sql`${inBranches(Prisma.sql`b.branch_id`, branchIds)} AND b.kind = 'BILL'
      AND b.status NOT IN ('DRAFT', 'CANCELLED') AND b.bill_date BETWEEN ${p.fromDay}::date AND ${p.toDay}::date
      ${supplierId ? Prisma.sql`AND b.supplier_id = ${supplierId}::uuid` : Prisma.empty}`;
    type Raw = Omit<PurchaseRegisterRow, "bills"> & { bills: bigint };
    let rows: Raw[];
    if (groupBy === "item") {
      rows = await this.prisma.$queryRaw<Raw[]>`
        SELECT l.item_id::text AS key, MAX(l.name) AS label, MAX(l.sku) AS detail, NULL AS "supplierGstin",
               COUNT(DISTINCT b.id) AS bills, SUM(l.stock_qty)::text AS quantity,
               SUM(l.taxable)::text AS taxable, SUM(l.cgst)::text AS cgst, SUM(l.sgst)::text AS sgst,
               SUM(l.igst)::text AS igst, SUM(l.total)::text AS total, NULL AS paid, NULL AS balance
          FROM purchase_bill_lines l JOIN purchase_bills b ON b.id = l.bill_id
         WHERE ${where}
         GROUP BY l.item_id ORDER BY SUM(l.taxable) DESC`;
    } else {
      const keys = {
        bill: [Prisma.sql`b.id::text`, Prisma.sql`MAX(b.number)`, Prisma.sql`MAX(to_char(b.bill_date, 'YYYY-MM-DD') || ' · ' || b.supplier_name || ' · ' || b.supplier_bill_no)`, Prisma.sql`MAX(b.supplier_gstin)`, Prisma.sql`MIN(b.bill_date), MAX(b.number)`],
        day: [Prisma.sql`to_char(b.bill_date, 'YYYY-MM-DD')`, Prisma.sql`to_char(b.bill_date, 'YYYY-MM-DD')`, Prisma.sql`NULL`, Prisma.sql`NULL`, Prisma.sql`1`],
        supplier: [Prisma.sql`b.supplier_id::text`, Prisma.sql`MAX(b.supplier_name)`, Prisma.sql`NULL`, Prisma.sql`MAX(b.supplier_gstin)`, Prisma.sql`SUM(b.grand_total) DESC`],
      }[groupBy];
      const [key, label, detail, gstin, order] = keys;
      rows = await this.prisma.$queryRaw<Raw[]>`
        SELECT ${key} AS key, ${label} AS label, ${detail} AS detail, ${gstin} AS "supplierGstin",
               COUNT(*) AS bills, NULL AS quantity,
               SUM(b.taxable_total)::text AS taxable, SUM(b.cgst_total)::text AS cgst, SUM(b.sgst_total)::text AS sgst,
               SUM(b.igst_total)::text AS igst, SUM(b.grand_total)::text AS total, SUM(b.paid_total)::text AS paid,
               SUM(b.grand_total - b.paid_total - b.debited_total)::text AS balance
          FROM purchase_bills b
         WHERE ${where}
         GROUP BY 1 ORDER BY ${order}`;
    }
    return rows.map((r) => ({ ...r, bills: Number(r.bills) }));
  }

  // Supplier bills still due today, with the supplier's mobile, for the ageing table.
  openPurchaseBills(branchIds: string[]) {
    return this.prisma.$queryRaw<OpenDocumentRow[]>`
      SELECT b.supplier_id AS "partyId", COALESCE(s.name, b.supplier_name) AS party, s.mobile,
             to_char(b.due_date, 'YYYY-MM-DD') AS "dueDate",
             (b.grand_total - b.paid_total - b.debited_total)::text AS owed
        FROM purchase_bills b LEFT JOIN suppliers s ON s.id = b.supplier_id
       WHERE ${inBranches(Prisma.sql`b.branch_id`, branchIds)} AND b.status IN ('UNPAID', 'PARTIALLY_PAID')
         AND b.grand_total - b.paid_total - b.debited_total > 0`;
  }

  // GST on posted bills (item lines and charges) by bill date, and on debit notes by note date, per rate.
  purchaseTax(branchIds: string[], p: Period) {
    const billsIn = Prisma.sql`${inBranches(Prisma.sql`b.branch_id`, branchIds)} AND b.kind = 'BILL' AND b.status NOT IN ('DRAFT', 'CANCELLED')`;
    return this.prisma.$queryRaw<PurchaseTaxRow[]>`
      SELECT 'BILL' AS source, x.itc AS "itcEligible", x.rate::text AS rate, SUM(x.taxable)::text AS taxable,
             SUM(x.cgst)::text AS cgst, SUM(x.sgst)::text AS sgst, SUM(x.igst)::text AS igst
        FROM (
          SELECT b.itc_eligible AS itc, l.gst_rate AS rate, l.taxable, l.cgst, l.sgst, l.igst
            FROM purchase_bill_lines l JOIN purchase_bills b ON b.id = l.bill_id
           WHERE ${billsIn} AND b.bill_date BETWEEN ${p.fromDay}::date AND ${p.toDay}::date
          UNION ALL
          SELECT b.itc_eligible, ch.gst_rate, ch.amount, ch.cgst, ch.sgst, ch.igst
            FROM purchase_bill_charges ch JOIN purchase_bills b ON b.id = ch.bill_id
           WHERE ${billsIn} AND b.bill_date BETWEEN ${p.fromDay}::date AND ${p.toDay}::date
        ) x
       GROUP BY x.itc, x.rate
      UNION ALL
      SELECT 'DEBIT_NOTE', b.itc_eligible, l.gst_rate::text, SUM(l.taxable)::text, SUM(l.cgst)::text,
             SUM(l.sgst)::text, SUM(l.igst)::text
        FROM debit_note_lines l JOIN debit_notes d ON d.id = l.debit_note_id JOIN purchase_bills b ON b.id = d.bill_id
       WHERE ${inBranches(Prisma.sql`d.branch_id`, branchIds)} AND d.note_date BETWEEN ${p.fromDay}::date AND ${p.toDay}::date
       GROUP BY b.itc_eligible, l.gst_rate
       ORDER BY 3`;
  }
}
