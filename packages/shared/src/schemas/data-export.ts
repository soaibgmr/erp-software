import { z } from "zod";
import { dateOnlySchema } from "./common.js";

// "Download all my data": the owner downloads each kind of record as Excel or CSV. One file per dataset
// (and per period for bills and payments) keeps every download small enough for the server.
export const EXPORT_DATASETS = [
  "customers",
  "suppliers",
  "items",
  "stock",
  "invoices",
  "invoice-lines",
  "payments",
  "credit-notes",
  "purchase-bills",
  "purchase-bill-lines",
  "supplier-payments",
  "stock-ledger",
] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];

export const EXPORT_DATASET_INFO: Record<ExportDataset, { label: string; description: string; dated: boolean }> = {
  customers: { label: "Customers", description: "Names, mobiles, GSTIN, dues limits and price levels.", dated: false },
  suppliers: { label: "Suppliers", description: "Names, GSTIN, contacts and payment terms.", dated: false },
  items: { label: "Items", description: "Every item with prices, GST, HSN and costs.", dated: false },
  stock: { label: "Stock", description: "Quantity on hand, minimum level and shelf per branch.", dated: false },
  invoices: { label: "Sales bills", description: "One row per bill with totals, GST and what was paid.", dated: true },
  "invoice-lines": { label: "Sales bill lines", description: "Every item sold on every bill.", dated: true },
  payments: { label: "Customer payments", description: "Money received, refunds and reversals.", dated: true },
  "credit-notes": { label: "Credit notes", description: "Sales returns with GST.", dated: true },
  "purchase-bills": { label: "Purchase bills", description: "Supplier bills with totals and GST (ITC).", dated: true },
  "purchase-bill-lines": { label: "Purchase bill lines", description: "Every item bought on every bill.", dated: true },
  "supplier-payments": { label: "Supplier payments", description: "Money paid to suppliers.", dated: true },
  "stock-ledger": { label: "Stock movements", description: "Every stock in and out with the balance after it.", dated: true },
};

export const dataExportQuerySchema = z
  .object({
    format: z.enum(["xlsx", "csv"]).default("xlsx"),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ["to"], message: "Must be on or after the start date" })
  .refine(
    (q) => !q.from || !q.to || Date.parse(q.to) - Date.parse(q.from) <= 400 * 86_400_000,
    { path: ["to"], message: "At most about one year at a time" },
  );
export type DataExportQuery = z.output<typeof dataExportQuerySchema>;
