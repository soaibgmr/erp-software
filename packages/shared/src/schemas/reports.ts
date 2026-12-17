import { z } from "zod";

// ---------- Dashboard ----------

export const DASHBOARD_RANGES = ["today", "7d", "30d"] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DASHBOARD_RANGE_DAYS: Record<DashboardRange, number> = { today: 1, "7d": 7, "30d": 30 };

export const DASHBOARD_RANGE_LABELS: Record<DashboardRange, string> = {
  today: "Today",
  "7d": "7 days",
  "30d": "30 days",
};

// ---------- Reports ----------

export const REPORT_NAMES = [
  "sales-register",
  "day-book",
  "shift",
  "gstr1",
  "gstr3b",
  "hsn-summary",
  "receivables-ageing",
  "stock-valuation",
  "stock-movement",
  "sales-profit",
  "purchase-register",
  "payables-ageing",
  "itc-summary",
  "mechanic-commission",
  "dead-stock",
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

export const SALES_GROUP_BYS = ["invoice", "day", "customer", "item", "category", "mode"] as const;
export type SalesGroupBy = (typeof SALES_GROUP_BYS)[number];

export const SALES_GROUP_BY_LABELS: Record<SalesGroupBy, string> = {
  invoice: "Invoice",
  day: "Day",
  customer: "Customer",
  item: "Item",
  category: "Category",
  mode: "Payment mode",
};

export const PROFIT_GROUP_BYS = ["invoice", "day", "customer", "item", "category"] as const;
export type ProfitGroupBy = (typeof PROFIT_GROUP_BYS)[number];

export const PURCHASE_GROUP_BYS = ["bill", "day", "supplier", "item"] as const;
export type PurchaseGroupBy = (typeof PURCHASE_GROUP_BYS)[number];
export const PURCHASE_GROUP_BY_LABELS: Record<PurchaseGroupBy, string> = {
  bill: "Bill",
  day: "Day",
  supplier: "Supplier",
  item: "Item",
};

// Dead stock: how long without a sale.
export const DEAD_STOCK_PERIODS = ["90d", "180d", "365d"] as const;
export type DeadStockPeriod = (typeof DEAD_STOCK_PERIODS)[number];
export const DEAD_STOCK_PERIOD_LABELS: Record<DeadStockPeriod, string> = { "90d": "90 days", "180d": "180 days", "365d": "1 year" };
export const deadStockDays = (p: DeadStockPeriod) => Number(p.slice(0, -1));

// Every "group by" any report accepts; each report checks its own list.
export const REPORT_GROUP_BYS = [...SALES_GROUP_BYS, "bill", "supplier", ...DEAD_STOCK_PERIODS] as const;
export type ReportGroupBy = (typeof REPORT_GROUP_BYS)[number];

// The "group by" choices a report offers, with labels; null when it has none.
export function reportGroupBys(name: ReportName): { value: ReportGroupBy; label: string }[] | null {
  if (name === "sales-register") return SALES_GROUP_BYS.map((value) => ({ value, label: SALES_GROUP_BY_LABELS[value] }));
  if (name === "sales-profit") return PROFIT_GROUP_BYS.map((value) => ({ value, label: SALES_GROUP_BY_LABELS[value] }));
  if (name === "purchase-register")
    return PURCHASE_GROUP_BYS.map((value) => ({ value, label: PURCHASE_GROUP_BY_LABELS[value] }));
  if (name === "dead-stock") return DEAD_STOCK_PERIODS.map((value) => ({ value, label: DEAD_STOCK_PERIOD_LABELS[value] }));
  return null;
}

// The label of that choice on screen.
export const reportGroupByLabel = (name: ReportName) => (name === "dead-stock" ? "No sale for" : "Group by");

export const REPORT_GROUPS = ["Sales", "Purchases", "GST", "Stock"] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export interface ReportDefinition {
  name: ReportName;
  title: string;
  description: string;
  group: ReportGroup;
  // false: a snapshot as of now (ageing, valuation); the date range is ignored.
  dated: boolean;
  // Extra permission needed on top of report.view (cost and profit figures).
  permission?: "cost.view" | "supplier.view";
}

export const REPORTS: readonly ReportDefinition[] = [
  {
    name: "sales-register",
    title: "Sales register",
    description: "Invoices in the period, or totals by day, customer, item, category or payment mode.",
    group: "Sales",
    dated: true,
  },
  {
    name: "day-book",
    title: "Day book",
    description: "Every invoice, receipt, refund and credit note in order.",
    group: "Sales",
    dated: true,
  },
  {
    name: "shift",
    title: "Shift report",
    description: "Counter shifts opened in the period: sales, expected and counted cash, variance.",
    group: "Sales",
    dated: true,
  },
  {
    name: "receivables-ageing",
    title: "Receivables ageing",
    description: "What each customer owes today, by days past the due date.",
    group: "Sales",
    dated: false,
  },
  {
    name: "gstr1",
    title: "GSTR-1",
    description: "Outward supplies: B2B, B2C large and small, credit notes and HSN summary. Portal JSON download.",
    group: "GST",
    dated: true,
  },
  {
    name: "sales-profit",
    title: "Sales profit",
    description: "Sales net of returns against their cost: profit and margin by invoice, day, customer, item or category.",
    group: "Sales",
    dated: true,
    permission: "cost.view",
  },
  {
    name: "mechanic-commission",
    title: "Mechanic commission",
    description: "Bills referred by mechanics / garages in the period and the commission each has earned.",
    group: "Sales",
    dated: true,
  },
  {
    name: "purchase-register",
    title: "Purchase register",
    description: "Supplier bills entered in the period, or totals by day, supplier or item.",
    group: "Purchases",
    dated: true,
    permission: "supplier.view",
  },
  {
    name: "payables-ageing",
    title: "Supplier dues",
    description: "What the shop owes each supplier today, by days past the due date.",
    group: "Purchases",
    dated: false,
    permission: "supplier.view",
  },
  {
    name: "itc-summary",
    title: "Input tax credit (ITC)",
    description: "GST paid on purchases that can be claimed, by rate, less purchase returns.",
    group: "GST",
    dated: true,
  },
  {
    name: "gstr3b",
    title: "GSTR-3B summary",
    description: "Output tax on sales net of credit notes, eligible input tax credit on purchases, and net tax.",
    group: "GST",
    dated: true,
  },
  {
    name: "hsn-summary",
    title: "HSN / SAC summary",
    description: "Quantity, taxable value and tax per HSN/SAC code and rate, net of credit notes.",
    group: "GST",
    dated: true,
  },
  {
    name: "stock-valuation",
    title: "Stock valuation",
    description: "On-hand quantity at purchase and sale price, with days since the last sale (slow movers).",
    group: "Stock",
    dated: false,
  },
  {
    name: "stock-movement",
    title: "Stock movement",
    description: "Opening, inward, outward and closing quantity per item in the period.",
    group: "Stock",
    dated: true,
  },
  {
    name: "dead-stock",
    title: "Dead stock",
    description: "Items on the shelf with no sale for 90 days, 180 days or a year, and the money stuck in them.",
    group: "Stock",
    dated: false,
    permission: "cost.view",
  },
];

export const reportDefinition = (name: string): ReportDefinition | undefined => REPORTS.find((r) => r.name === name);

export const REPORT_FORMATS = ["json", "csv", "xlsx"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// Shared by every report. from/to are calendar days in the app timezone, both inclusive.
export const reportQuerySchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    // Defaults to the x-branch-id header; "all" = every branch the user can access.
    branchId: z.union([z.uuid(), z.literal("all")]).optional(),
    // "portal" is GSTR-1 only: the JSON file for the GST offline tool.
    format: z.enum([...REPORT_FORMATS, "portal"]).default("json"),
    // Each report has its own default and allowed values (reportGroupBys).
    groupBy: z.enum(REPORT_GROUP_BYS).optional(),
    customerId: z.uuid().optional(),
    supplierId: z.uuid().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be on or before To", path: ["from"] });
export type ReportQuery = z.output<typeof reportQuerySchema>;

export const TALLY_VOUCHER_KINDS = ["sales", "payments"] as const;
export type TallyVoucherKind = (typeof TALLY_VOUCHER_KINDS)[number];

export const tallyExportQuerySchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    branchId: z.union([z.uuid(), z.literal("all")]).optional(),
    // Comma-separated; default all three.
    vouchers: z
      .string()
      .optional()
      .transform((v, ctx) => {
        const kinds = (v ?? TALLY_VOUCHER_KINDS.join(","))
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const bad = kinds.filter((k) => !(TALLY_VOUCHER_KINDS as readonly string[]).includes(k));
        if (bad.length || !kinds.length) {
          ctx.addIssue({ code: "custom", message: `Use ${TALLY_VOUCHER_KINDS.join(", ")}` });
          return z.NEVER;
        }
        return [...new Set(kinds)] as TallyVoucherKind[];
      }),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be on or before To", path: ["from"] });
export type TallyExportQuery = z.output<typeof tallyExportQuerySchema>;

// Longest period a dated report accepts.
export const REPORT_MAX_DAYS = 366;

// ---------- Report result (generic table, rendered by the UI and written to CSV / Excel) ----------

export type ReportColumnType = "text" | "date" | "datetime" | "money" | "qty" | "int" | "percent";

export interface ReportColumn {
  key: string;
  label: string;
  type: ReportColumnType;
}

// Money is a 2-decimal string, quantity a 3-decimal string, dates ISO strings.
export type ReportCell = string | number | null;

export interface ReportTable {
  key: string;
  title?: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  totals?: Record<string, ReportCell>;
}

export interface ReportResult {
  name: ReportName;
  title: string;
  // null for snapshot reports.
  from: string | null;
  to: string | null;
  asOf: string;
  scope: { branchIds: string[]; label: string };
  tables: ReportTable[];
  notes: string[];
}

// GST unit quantity codes (UQC) for the item units.
export const UQC_BY_UNIT: Record<string, string> = {
  PCS: "PCS",
  SET: "SET",
  PAIR: "PRS",
  KIT: "OTH",
  LTR: "LTR",
  ML: "MLT",
  KG: "KGS",
  GM: "GMS",
  MTR: "MTR",
  FT: "MTR", // GST has no feet code: feet are reported in metres (see uqcQuantity)
  ROLL: "ROL",
  BOX: "BOX",
};

// B2C invoices above this value to another state are "B2C large" in GSTR-1 (₹1 lakh from August 2024).
export const B2CL_THRESHOLD_PAISE = 1_00_000_00;

// Overdue buckets for the receivables (customers' dues) ageing, by days past the due date.
export const AGEING_BUCKETS = [
  { key: "current", label: "Not yet due", min: -Infinity, max: 0 },
  { key: "d1_30", label: "1–30 days", min: 1, max: 30 },
  { key: "d31_60", label: "31–60 days", min: 31, max: 60 },
  { key: "d61_90", label: "61–90 days", min: 61, max: 90 },
  { key: "d90_plus", label: "Over 90 days", min: 91, max: Infinity },
] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number]["key"];

export const ageingBucket = (daysOverdue: number): AgeingBucket =>
  AGEING_BUCKETS.find((b) => daysOverdue >= b.min && daysOverdue <= b.max)!.key;
