import { z } from "zod";
import { dateOnlySchema, supplierCreateSchema, supplierUpdateSchema } from "@erp-software/shared";
import { paginationQuery, searchQuery } from "../../common/schemas";

export { supplierCreateSchema as createSupplierSchema, supplierUpdateSchema as updateSupplierSchema };

export const listSuppliersQuerySchema = z.object({
  ...paginationQuery,
  search: searchQuery,
  isActive: z.stringbool().optional(),
  withDues: z.stringbool().optional(),
  sort: z.enum(["name", "recent", "balance"]).default("name"),
});

export const ledgerQuerySchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    // A branch id or "all"; default the x-branch-id header.
    branchId: z.union([z.uuid(), z.literal("all")]).optional(),
    format: z.enum(["json", "csv", "xlsx"]).default("json"),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be on or before To", path: ["from"] });
