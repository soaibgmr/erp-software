import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { EdocController } from "./edoc.controller";
import { cancelIrnSchema, gstinParamSchema, invoiceIdParamSchema, saveEwayBillSchema } from "./edoc.schema";

const controller = container.get<EdocController>(TYPES.EdocController);
const { requireAuth, requirePermission } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);
const manage = requirePermission("einvoice.manage");

// GET /e-invoice/status: provider connected? e-invoicing on for this shop?
export const einvoiceStatusRouter = Router();
einvoiceStatusRouter.use(requireAuth);
einvoiceStatusRouter.get("/status", validate({}), controller.status);

// GET /gstin/:gstin/check: B2B GSTIN check at billing.
export const gstinRouter = Router();
gstinRouter.use(requireAuth);
gstinRouter.get(
  "/:gstin/check",
  requirePermission("pos.use", "invoice.create", "customer.view", "supplier.view"),
  validate({ params: gstinParamSchema }),
  controller.checkGstin,
);

// /invoices/:id/e-invoice and /invoices/:id/e-way-bill (mounted before the invoices router).
export const invoiceEinvoiceRouter = Router({ mergeParams: true });
invoiceEinvoiceRouter.use(requireAuth);
invoiceEinvoiceRouter.post("/", manage, validate({ params: invoiceIdParamSchema }), controller.generateIrn);
invoiceEinvoiceRouter.post(
  "/cancel",
  manage,
  validate({ params: invoiceIdParamSchema, body: cancelIrnSchema }),
  controller.cancelIrn,
);

export const invoiceEwayBillRouter = Router({ mergeParams: true });
invoiceEwayBillRouter.use(requireAuth);
invoiceEwayBillRouter.patch(
  "/",
  manage,
  validate({ params: invoiceIdParamSchema, body: saveEwayBillSchema }),
  controller.saveEwayBill,
);
