import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { OrderListController } from "./order-list.controller";
import { addOrderListSchema, listOrderListQuerySchema, updateOrderListSchema } from "./order-list.schema";

const controller = container.get<OrderListController>(TYPES.OrderListController);
const { requireAuth, requirePermission, requireBranch } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);
const view = requirePermission("inventory.view", "inventory.manage");
const manage = requirePermission("inventory.manage");

// The order list of the current branch (x-branch-id).
export const orderListRouter = Router();

orderListRouter.use(requireAuth);

orderListRouter.get("/", view, requireBranch, validate({ query: listOrderListQuerySchema }), controller.list);
orderListRouter.post("/", manage, requireBranch, validate({ body: addOrderListSchema }), controller.add);
orderListRouter.patch(
  "/:id",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: updateOrderListSchema }),
  controller.update,
);
orderListRouter.delete("/:id", manage, requireBranch, validate({ params: idParamSchema }), controller.remove);
