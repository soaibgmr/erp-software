import { z } from "zod";
import { STOCK_COUNT_STATUSES, stockCountCreateSchema, stockCountLinesSchema } from "@erp-software/shared";
import { paginationQuery } from "../../common/schemas";

export const createStockCountSchema = stockCountCreateSchema;
export const setCountLinesSchema = stockCountLinesSchema;
export const listStockCountsQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(STOCK_COUNT_STATUSES).optional(),
});
