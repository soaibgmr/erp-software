import { z } from "zod";
import { optionalText, requiredText } from "./common.js";
import { serialNumberSchema } from "./sales.js";

export const SERIAL_STATUSES = ["IN_STOCK", "SOLD", "IN_CLAIM", "REPLACED", "RETURNED", "SCRAPPED"] as const;
export type SerialStatus = (typeof SERIAL_STATUSES)[number];
export const SERIAL_STATUS_LABELS: Record<SerialStatus, string> = {
  IN_STOCK: "In stock",
  SOLD: "Sold",
  IN_CLAIM: "In warranty claim",
  REPLACED: "Replaced under warranty",
  RETURNED: "Returned by customer",
  SCRAPPED: "Scrapped",
};

// Units received before the software, or found on the shelf: their serials go into stock.
export const serialStockInSchema = z.strictObject({
  serials: z
    .array(serialNumberSchema)
    .min(1, "Enter at least one serial number")
    .max(500)
    .refine((s) => new Set(s).size === s.length, "The same serial number is entered twice"),
});
export type SerialStockIn = z.output<typeof serialStockInSchema>;

export const serialLookupQuerySchema = z.object({ q: serialNumberSchema });

// ---------- Warranty claims ----------

export const WARRANTY_CLAIM_STATUSES = ["OPEN", "SENT_TO_SUPPLIER", "REPLACED", "REJECTED", "CLOSED"] as const;
export type WarrantyClaimStatus = (typeof WARRANTY_CLAIM_STATUSES)[number];
export const WARRANTY_CLAIM_STATUS_LABELS: Record<WarrantyClaimStatus, string> = {
  OPEN: "Open",
  SENT_TO_SUPPLIER: "Sent to supplier",
  REPLACED: "Replaced",
  REJECTED: "Rejected",
  CLOSED: "Closed",
};

export const warrantyClaimCreateSchema = z.strictObject({
  serial: serialNumberSchema,
  complaint: requiredText(500),
  // A claim after the warranty has ended needs a reason (goodwill); it is recorded.
  outOfWarrantyReason: optionalText(200),
});
export type WarrantyClaimCreate = z.output<typeof warrantyClaimCreateSchema>;

export const warrantyClaimSendSchema = z.strictObject({
  supplierId: z.uuid().nullable().optional(),
  note: optionalText(300),
});
export type WarrantyClaimSend = z.output<typeof warrantyClaimSendSchema>;

// Give the customer a new unit from stock; its warranty ends when the old one's did.
export const warrantyClaimReplaceSchema = z.strictObject({
  replacementSerial: serialNumberSchema,
  note: optionalText(300),
});
export type WarrantyClaimReplace = z.output<typeof warrantyClaimReplaceSchema>;

export const warrantyClaimRejectSchema = z.strictObject({ reason: requiredText(300) });
export const warrantyClaimCloseSchema = z.strictObject({ note: optionalText(300) });
