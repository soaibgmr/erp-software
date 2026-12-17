import { z } from "zod";
import {
  CUSTOMER_TYPES,
  customerCreateSchema,
  customerUpdateSchema,
  dateOnlySchema,
  loginIdentifierSchema,
} from "@erp-software/shared";
import { paginationQuery, searchQuery } from "../../common/schemas";

export { customerCreateSchema as createCustomerSchema, customerUpdateSchema as updateCustomerSchema };

export const listCustomersQuerySchema = z.object({
  ...paginationQuery,
  search: searchQuery,
  type: z.enum(CUSTOMER_TYPES).optional(),
  sort: z.enum(["name", "recent"]).default("recent"),
});

// A mobile number, or an email when it contains "@".
export const lookupCustomerQuerySchema = z.object({ q: loginIdentifierSchema });

export const customerLedgerQuerySchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    // A branch id or "all" (default: every branch the user can see).
    branchId: z.union([z.uuid(), z.literal("all")]).optional(),
    format: z.enum(["json", "csv", "xlsx"]).default("json"),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be on or before To", path: ["from"] });
