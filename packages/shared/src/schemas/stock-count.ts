import { z } from "zod";
import { optionalText } from "./common.js";
import { nonNegativeQuantitySchema } from "./inventory.js";

// Stock audit: count the shelf (all of it, one category or one rack) and post the differences
// as one stock adjustment.

export const STOCK_COUNT_STATUSES = ["COUNTING", "POSTED", "CANCELLED"] as const;
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number];
export const STOCK_COUNT_STATUS_LABELS: Record<StockCountStatus, string> = {
  COUNTING: "Counting",
  POSTED: "Posted",
  CANCELLED: "Cancelled",
};

const optionalUuid = z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().optional());

export const stockCountCreateSchema = z.strictObject({
  // Only items of this category, and/or whose rack (bin) starts with this text; both empty = the whole branch.
  categoryId: optionalUuid,
  binPrefix: optionalText(40),
  // Also list items with nothing on hand (to find stock the system doesn't know about).
  includeZero: z.boolean().default(false),
  note: optionalText(300),
});
export type StockCountCreate = z.output<typeof stockCountCreateSchema>;

export const stockCountLinesSchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        itemId: z.uuid(),
        // null clears the count (not counted yet).
        countedQty: nonNegativeQuantitySchema.nullable(),
      }),
    )
    .min(1)
    .max(500),
});
export type StockCountLines = z.output<typeof stockCountLinesSchema>;
