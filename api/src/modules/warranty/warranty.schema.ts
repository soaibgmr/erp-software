import { z } from "zod";
import {
  SERIAL_STATUSES,
  serialLookupQuerySchema,
  serialStockInSchema,
  WARRANTY_CLAIM_STATUSES,
  warrantyClaimCloseSchema,
  warrantyClaimCreateSchema,
  warrantyClaimRejectSchema,
  warrantyClaimReplaceSchema,
  warrantyClaimSendSchema,
} from "@erp-software/shared";
import { paginationQuery, searchQuery } from "../../common/schemas";

export {
  serialLookupQuerySchema,
  serialStockInSchema,
  warrantyClaimCloseSchema as closeClaimSchema,
  warrantyClaimRejectSchema as rejectClaimSchema,
  warrantyClaimReplaceSchema as replaceClaimSchema,
  warrantyClaimSendSchema as sendClaimSchema,
};

// The item, when several items share the serial number.
export const createClaimSchema = warrantyClaimCreateSchema.extend({ itemId: z.uuid().optional() });

export const itemSerialsQuerySchema = z.object({ status: z.enum(SERIAL_STATUSES).optional() });
export const itemIdParamSchema = z.object({ itemId: z.uuid() });

export const listClaimsQuerySchema = z.object({
  ...paginationQuery,
  search: searchQuery,
  status: z.enum(WARRANTY_CLAIM_STATUSES).optional(),
  branchId: z.union([z.uuid(), z.literal("all")]).optional(),
});
