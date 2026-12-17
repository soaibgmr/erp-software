import { z } from "zod";
import { ewayBillSchema, irnCancelSchema } from "@erp-software/shared";

export const invoiceIdParamSchema = z.object({ id: z.uuid() });
export const gstinParamSchema = z.object({ gstin: z.string().trim().min(1).max(20) });
export const cancelIrnSchema = irnCancelSchema;
export const saveEwayBillSchema = ewayBillSchema;
