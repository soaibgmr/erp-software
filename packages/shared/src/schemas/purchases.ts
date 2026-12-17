import { z } from "zod";
import {
  dateOnlySchema,
  optionalEmailSchema,
  optionalGstinSchema,
  optionalMobileSchema,
  optionalPincodeSchema,
  optionalText,
  patchOf,
  requiredText,
  stateCodeSchema,
} from "./common.js";
import { gstRateSchema, hsnSacCodeSchema, ITEM_UNITS, moneySchema, positiveQuantitySchema } from "./inventory.js";
import type { PaymentMethod } from "./sales.js";

// ---------- Suppliers ----------

// REGULAR suppliers charge GST and their bills give input tax credit. COMPOSITION suppliers have a
// GSTIN but can't charge GST; UNREGISTERED ones have no GSTIN. Neither gives input tax credit.
export const SUPPLIER_GST_TYPES = ["REGULAR", "COMPOSITION", "UNREGISTERED"] as const;
export type SupplierGstType = (typeof SUPPLIER_GST_TYPES)[number];

export const SUPPLIER_GST_TYPE_LABELS: Record<SupplierGstType, string> = {
  REGULAR: "Registered (charges GST)",
  COMPOSITION: "Composition dealer (no GST on bill)",
  UNREGISTERED: "Not registered for GST",
};

export const supplierChargesGst = (gstType: SupplierGstType) => gstType === "REGULAR";

export const supplierBaseSchema = z.strictObject({
  name: requiredText(150),
  gstType: z.enum(SUPPLIER_GST_TYPES).default("REGULAR"),
  gstin: optionalGstinSchema,
  stateCode: stateCodeSchema,
  contactPerson: optionalText(100),
  mobile: optionalMobileSchema,
  phone: optionalText(20),
  email: optionalEmailSchema,
  address: optionalText(300),
  city: optionalText(100),
  pincode: optionalPincodeSchema,
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
  notes: optionalText(500),
  isActive: z.boolean().default(true),
});

export interface SupplierRuleInput {
  gstType: SupplierGstType;
  gstin?: string | null;
  stateCode: string;
}

export function supplierRuleIssues(s: SupplierRuleInput): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (s.gstType !== "UNREGISTERED" && !s.gstin)
    issues.push({ path: "gstin", message: "GSTIN is required for a registered supplier" });
  if (s.gstType === "UNREGISTERED" && s.gstin)
    issues.push({ path: "gstType", message: "A supplier with a GSTIN is registered" });
  if (s.gstin && s.gstin.slice(0, 2) !== s.stateCode)
    issues.push({ path: "stateCode", message: "State must match the GSTIN state code" });
  return issues;
}

export const supplierCreateSchema = supplierBaseSchema.superRefine((s, ctx) => {
  for (const issue of supplierRuleIssues(s)) ctx.addIssue({ code: "custom", path: [issue.path], message: issue.message });
});
export const supplierUpdateSchema = patchOf(supplierBaseSchema);

export type SupplierCreateInput = z.input<typeof supplierCreateSchema>;
export type SupplierCreate = z.output<typeof supplierCreateSchema>;
export type SupplierUpdate = z.output<typeof supplierUpdateSchema>;

export const supplierLedgerQuerySchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    format: z.enum(["json", "csv", "xlsx"]).default("json"),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be on or before To", path: ["from"] });
export type SupplierLedgerQuery = z.output<typeof supplierLedgerQuerySchema>;

// What the shop already owed a supplier before it started using this software.
export const supplierOpeningBalanceSchema = z.strictObject({
  amount: moneySchema.refine((v) => v > 0, "Must be more than 0"),
  asOfDate: dateOnlySchema,
  note: optionalText(300),
});
export type SupplierOpeningBalance = z.output<typeof supplierOpeningBalanceSchema>;

// ---------- Purchase bills ----------

export const PURCHASE_BILL_KINDS = ["BILL", "OPENING_BALANCE"] as const;
export type PurchaseBillKind = (typeof PURCHASE_BILL_KINDS)[number];
export const PURCHASE_BILL_KIND_LABELS: Record<PurchaseBillKind, string> = {
  BILL: "Purchase bill",
  OPENING_BALANCE: "Old dues",
};

export const PURCHASE_BILL_STATUSES = ["DRAFT", "UNPAID", "PARTIALLY_PAID", "PAID", "CANCELLED"] as const;
export type PurchaseBillStatus = (typeof PURCHASE_BILL_STATUSES)[number];
export const PURCHASE_BILL_STATUS_LABELS: Record<PurchaseBillStatus | "OVERDUE", string> = {
  DRAFT: "Draft",
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Partly paid",
  PAID: "Paid",
  CANCELLED: "Cancelled",
  OVERDUE: "Overdue",
};

export const purchaseBillLineSchema = z
  .strictObject({
    itemId: z.uuid(),
    quantity: positiveQuantitySchema,
    // The unit on the supplier's bill (wire bought in feet while stocked in metres). Omitted = the item's unit.
    unit: z.enum(ITEM_UNITS).optional(),
    rate: moneySchema,
    discountPercent: z.coerce.number().min(0).max(100).multipleOf(0.01).default(0),
    discount: moneySchema.default(0),
    gstRate: gstRateSchema,
    hsnCode: z.preprocess((v) => (v === "" ? null : v), hsnSacCodeSchema.nullable().optional()),
    poLineId: z.uuid().nullable().optional(),
  })
  .refine((l) => !(l.discountPercent > 0 && l.discount > 0), {
    message: "Enter the discount as a percent or in rupees, not both",
    path: ["discount"],
  });
export type PurchaseBillLineInput = z.output<typeof purchaseBillLineSchema>;

export const purchaseChargeSchema = z.strictObject({
  label: requiredText(40),
  amount: moneySchema.refine((v) => v > 0, "Must be more than 0"),
  gstRate: gstRateSchema,
});
export type PurchaseChargeInputDto = z.output<typeof purchaseChargeSchema>;

const purchaseBillBody = z.strictObject({
  supplierId: z.uuid("Choose a supplier"),
  supplierBillNo: requiredText(40),
  billDate: dateOnlySchema,
  // Default: bill date + the supplier's payment terms.
  dueDate: dateOnlySchema.nullable().optional(),
  lines: z.array(purchaseBillLineSchema).min(1, "Add at least one item").max(200),
  charges: z.array(purchaseChargeSchema).max(5).default([]),
  // The grand total printed on the supplier's bill; the round-off makes up the difference (at most ₹10).
  billTotal: moneySchema.nullable().optional(),
  // Default: true for a registered supplier. Turn off for goods whose GST can't be claimed.
  itcEligible: z.boolean().optional(),
  poId: z.uuid().nullable().optional(),
  note: optionalText(300),
});

const noRepeatedPoLines = (b: { lines: { poLineId?: string | null }[] }) => {
  const ids = b.lines.map((l) => l.poLineId).filter(Boolean);
  return new Set(ids).size === ids.length;
};

export const purchaseBillCreateSchema = purchaseBillBody
  .extend({
    // false: keep as a draft (no stock, no number); true: post now.
    post: z.boolean().default(true),
  })
  .refine(noRepeatedPoLines, { message: "Each order line can appear only once", path: ["lines"] });
export type PurchaseBillCreate = z.output<typeof purchaseBillCreateSchema>;

// A draft is replaced as a whole.
export const purchaseBillUpdateSchema = purchaseBillBody.refine(noRepeatedPoLines, {
  message: "Each order line can appear only once",
  path: ["lines"],
});
export type PurchaseBillUpdate = z.output<typeof purchaseBillUpdateSchema>;

export const purchaseCancelSchema = z.strictObject({ reason: requiredText(200) });
export type PurchaseCancel = z.output<typeof purchaseCancelSchema>;

// ---------- Debit notes (purchase returns) ----------

export const debitNoteCreateSchema = z.strictObject({
  reason: requiredText(200),
  noteDate: dateOnlySchema.optional(),
  lines: z
    .array(z.strictObject({ billLineId: z.uuid(), quantity: positiveQuantitySchema }))
    .min(1, "Choose at least one line")
    .max(200)
    .refine((ls) => new Set(ls.map((l) => l.billLineId)).size === ls.length, "Each line can appear only once"),
});
export type DebitNoteCreate = z.output<typeof debitNoteCreateSchema>;

// ---------- Supplier payments ----------

export const SUPPLIER_PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"] as const satisfies readonly PaymentMethod[];
export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export const supplierPaymentCreateSchema = z
  .strictObject({
    supplierId: z.uuid("Choose a supplier"),
    mode: z.enum(SUPPLIER_PAYMENT_METHODS),
    amount: moneySchema.refine((v) => v > 0, "Must be more than 0"),
    paidOn: dateOnlySchema,
    // UTR, cheque number, …
    reference: optionalText(60),
    chequeDate: dateOnlySchema.nullable().optional(),
    note: optionalText(200),
    // Bills this payment settles. Omitted = oldest bills first; anything left is an advance.
    allocations: z
      .array(z.strictObject({ billId: z.uuid(), amount: moneySchema.refine((v) => v > 0, "Must be more than 0") }))
      .max(100)
      .optional(),
  })
  .superRefine((p, ctx) => {
    if (p.mode === "CHEQUE" && !p.reference)
      ctx.addIssue({ code: "custom", path: ["reference"], message: "Enter the cheque number" });
    if (p.chequeDate && p.mode !== "CHEQUE")
      ctx.addIssue({ code: "custom", path: ["chequeDate"], message: "Only for cheques" });
    if (p.allocations) {
      if (new Set(p.allocations.map((a) => a.billId)).size !== p.allocations.length)
        ctx.addIssue({ code: "custom", path: ["allocations"], message: "Each bill can appear only once" });
      const total = p.allocations.reduce((s, a) => s + Math.round(a.amount * 100), 0);
      if (total > Math.round(p.amount * 100))
        ctx.addIssue({ code: "custom", path: ["allocations"], message: "Bills add up to more than the payment" });
    }
  });
export type SupplierPaymentCreate = z.output<typeof supplierPaymentCreateSchema>;

export const supplierPaymentReverseSchema = z.strictObject({ reason: requiredText(200) });

// ---------- Purchase orders ----------

export const PURCHASE_ORDER_STATUSES = ["DRAFT", "SENT", "PARTLY_RECEIVED", "RECEIVED", "CLOSED", "CANCELLED"] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];
export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  PARTLY_RECEIVED: "Partly received",
  RECEIVED: "Received",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
};
// Orders that can still receive goods.
export const OPEN_PURCHASE_ORDER_STATUSES: readonly PurchaseOrderStatus[] = ["DRAFT", "SENT", "PARTLY_RECEIVED"];

export const purchaseOrderCreateSchema = z.strictObject({
  supplierId: z.uuid("Choose a supplier"),
  expectedDate: dateOnlySchema.nullable().optional(),
  note: optionalText(300),
  lines: z
    .array(
      z.strictObject({
        itemId: z.uuid(),
        quantity: positiveQuantitySchema,
        // Expected rate before GST; 0 = not agreed yet.
        rate: moneySchema.default(0),
      }),
    )
    .min(1, "Add at least one item")
    .max(200)
    .refine((ls) => new Set(ls.map((l) => l.itemId)).size === ls.length, "Each item can appear only once"),
});
export type PurchaseOrderCreate = z.output<typeof purchaseOrderCreateSchema>;
export const purchaseOrderUpdateSchema = patchOf(purchaseOrderCreateSchema);
export type PurchaseOrderUpdate = z.output<typeof purchaseOrderUpdateSchema>;

export const purchaseOrderFromOrderListSchema = z.strictObject({
  supplierId: z.uuid("Choose a supplier"),
  orderListItemIds: z.array(z.uuid()).min(1, "Pick at least one item").max(200),
  expectedDate: dateOnlySchema.nullable().optional(),
  note: optionalText(300),
});
export type PurchaseOrderFromOrderList = z.output<typeof purchaseOrderFromOrderListSchema>;
