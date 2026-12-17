import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { PurchaseController } from "./purchase.controller";
import {
  cancelPurchaseBillSchema,
  createDebitNoteSchema,
  createPurchaseBillSchema,
  createSupplierPaymentSchema,
  listDebitNotesQuerySchema,
  listPurchaseBillsQuerySchema,
  listSupplierPaymentsQuerySchema,
  reverseSupplierPaymentSchema,
  updatePurchaseBillSchema,
} from "./purchase.schema";

const controller = container.get<PurchaseController>(TYPES.PurchaseController);
const { requireAuth, requirePermission, requireBranch } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);
const view = requirePermission("purchase.view", "purchase.manage");
const manage = requirePermission("purchase.manage");
const payView = requirePermission("supplier.pay", "supplier.view");
const pay = requirePermission("supplier.pay");

// Every purchase document belongs to the current branch (x-branch-id).
export const purchaseBillsRouter = Router();
purchaseBillsRouter.use(requireAuth);
purchaseBillsRouter.get("/", view, requireBranch, validate({ query: listPurchaseBillsQuerySchema }), controller.listBills);
purchaseBillsRouter.post("/", manage, requireBranch, validate({ body: createPurchaseBillSchema }), controller.createBill);
purchaseBillsRouter.get("/:id", view, validate({ params: idParamSchema }), controller.getBill);
purchaseBillsRouter.patch(
  "/:id",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: updatePurchaseBillSchema }),
  controller.updateBill,
);
purchaseBillsRouter.delete("/:id", manage, requireBranch, validate({ params: idParamSchema }), controller.deleteBill);
purchaseBillsRouter.post("/:id/post", manage, requireBranch, validate({ params: idParamSchema }), controller.postBill);
purchaseBillsRouter.post(
  "/:id/cancel",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: cancelPurchaseBillSchema }),
  controller.cancelBill,
);
purchaseBillsRouter.post(
  "/:id/debit-notes",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: createDebitNoteSchema }),
  controller.createDebitNote,
);

export const debitNotesRouter = Router();
debitNotesRouter.use(requireAuth);
debitNotesRouter.get("/", view, requireBranch, validate({ query: listDebitNotesQuerySchema }), controller.listDebitNotes);
debitNotesRouter.get("/:id", view, validate({ params: idParamSchema }), controller.getDebitNote);

export const supplierPaymentsRouter = Router();
supplierPaymentsRouter.use(requireAuth);
supplierPaymentsRouter.get(
  "/",
  payView,
  requireBranch,
  validate({ query: listSupplierPaymentsQuerySchema }),
  controller.listPayments,
);
supplierPaymentsRouter.post("/", pay, requireBranch, validate({ body: createSupplierPaymentSchema }), controller.createPayment);
supplierPaymentsRouter.get("/:id", payView, validate({ params: idParamSchema }), controller.getPayment);
supplierPaymentsRouter.post(
  "/:id/reverse",
  pay,
  requireBranch,
  validate({ params: idParamSchema, body: reverseSupplierPaymentSchema }),
  controller.reversePayment,
);
