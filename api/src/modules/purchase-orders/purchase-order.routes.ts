import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { PurchaseOrderController } from "./purchase-order.controller";
import {
  createPurchaseOrderSchema,
  exportQuerySchema,
  fromOrderListSchema,
  listPurchaseOrdersQuerySchema,
  updatePurchaseOrderSchema,
} from "./purchase-order.schema";

const controller = container.get<PurchaseOrderController>(TYPES.PurchaseOrderController);
const { requireAuth, requirePermission, requireBranch } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);
const view = requirePermission("purchase.view", "purchase.manage");
const manage = requirePermission("purchase.manage");

export const purchaseOrdersRouter = Router();

purchaseOrdersRouter.use(requireAuth);

purchaseOrdersRouter.get("/", view, requireBranch, validate({ query: listPurchaseOrdersQuerySchema }), controller.list);
purchaseOrdersRouter.post("/", manage, requireBranch, validate({ body: createPurchaseOrderSchema }), controller.create);
purchaseOrdersRouter.post(
  "/from-order-list",
  manage,
  requireBranch,
  validate({ body: fromOrderListSchema }),
  controller.fromOrderList,
);
purchaseOrdersRouter.get("/:id", view, validate({ params: idParamSchema }), controller.getById);
purchaseOrdersRouter.get(
  "/:id/export",
  view,
  validate({ params: idParamSchema, query: exportQuerySchema }),
  controller.exportFile,
);
purchaseOrdersRouter.patch(
  "/:id",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: updatePurchaseOrderSchema }),
  controller.update,
);
purchaseOrdersRouter.post("/:id/send", manage, requireBranch, validate({ params: idParamSchema }), controller.send);
purchaseOrdersRouter.post("/:id/close", manage, requireBranch, validate({ params: idParamSchema }), controller.close);
purchaseOrdersRouter.post("/:id/cancel", manage, requireBranch, validate({ params: idParamSchema }), controller.cancel);
