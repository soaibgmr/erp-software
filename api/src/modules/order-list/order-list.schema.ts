import { z } from "zod";
import { paginationQuery, searchQuery } from "../../common/schemas";

export {
  orderListAddSchema as addOrderListSchema,
  orderListUpdateSchema as updateOrderListSchema,
} from "@erp-software/shared";

export const listOrderListQuerySchema = z.object({
  page: paginationQuery.page,
  // Up to 500 so the print view can load the whole list in one go.
  limit: z.coerce.number().int().min(1).max(500).default(20),
  search: searchQuery,
  // A file download of the whole list instead of a page.
  format: z.enum(["csv", "xlsx"]).optional(),
});
