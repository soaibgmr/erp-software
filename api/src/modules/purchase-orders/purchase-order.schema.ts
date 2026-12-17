import { z } from "zod";
import {
  PURCHASE_ORDER_STATUSES,
  purchaseOrderCreateSchema,
  purchaseOrderFromOrderListSchema,
  purchaseOrderUpdateSchema,
} from "@erp-software/shared";
import { paginationQuery, searchQuery } from "../../common/schemas";

export {
  purchaseOrderCreateSchema as createPurchaseOrderSchema,
  purchaseOrderFromOrderListSchema as fromOrderListSchema,
  purchaseOrderUpdateSchema as updatePurchaseOrderSchema,
};

export const listPurchaseOrdersQuerySchema = z.object({
  ...paginationQuery,
  search: searchQuery,
  supplierId: z.uuid().optional(),
  // OPEN = draft, sent or partly received.
  status: z.enum([...PURCHASE_ORDER_STATUSES, "OPEN"]).optional(),
});

export const exportQuerySchema = z.object({ format: z.literal("xlsx").default("xlsx") });
