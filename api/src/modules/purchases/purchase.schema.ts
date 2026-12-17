import { z } from "zod";
import {
  dateOnlySchema,
  debitNoteCreateSchema,
  PURCHASE_BILL_STATUSES,
  purchaseBillCreateSchema,
  purchaseBillUpdateSchema,
  purchaseCancelSchema,
  supplierOpeningBalanceSchema,
  supplierPaymentCreateSchema,
  supplierPaymentReverseSchema,
} from "@erp-software/shared";
import { paginationQuery, searchQuery } from "../../common/schemas";

export {
  debitNoteCreateSchema as createDebitNoteSchema,
  purchaseBillCreateSchema as createPurchaseBillSchema,
  purchaseBillUpdateSchema as updatePurchaseBillSchema,
  purchaseCancelSchema as cancelPurchaseBillSchema,
  supplierOpeningBalanceSchema as openingBalanceSchema,
  supplierPaymentCreateSchema as createSupplierPaymentSchema,
  supplierPaymentReverseSchema as reverseSupplierPaymentSchema,
};

const period = {
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
};

export const listPurchaseBillsQuerySchema = z.object({
  ...paginationQuery,
  ...period,
  search: searchQuery,
  supplierId: z.uuid().optional(),
  // OPEN = unpaid or partly paid; OVERDUE = open and past the due date.
  status: z.enum([...PURCHASE_BILL_STATUSES, "OPEN", "OVERDUE"]).optional(),
});

export const listDebitNotesQuerySchema = z.object({
  ...paginationQuery,
  ...period,
  supplierId: z.uuid().optional(),
  billId: z.uuid().optional(),
});

export const listSupplierPaymentsQuerySchema = z.object({
  ...paginationQuery,
  ...period,
  supplierId: z.uuid().optional(),
});

export const supplierIdParamSchema = z.object({ supplierId: z.uuid() });
