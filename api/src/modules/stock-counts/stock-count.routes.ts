import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { StockCountController } from "./stock-count.controller";
import { createStockCountSchema, listStockCountsQuerySchema, setCountLinesSchema } from "./stock-count.schema";

const controller = container.get<StockCountController>(TYPES.StockCountController);
const { requireAuth, requirePermission, requireBranch } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);
const view = requirePermission("inventory.view", "inventory.manage");
const manage = requirePermission("inventory.manage");

// Stock audit of the current branch (x-branch-id).
export const stockCountsRouter = Router();

stockCountsRouter.use(requireAuth);

stockCountsRouter.get("/", view, requireBranch, validate({ query: listStockCountsQuerySchema }), controller.list);
stockCountsRouter.post("/", manage, requireBranch, validate({ body: createStockCountSchema }), controller.create);
stockCountsRouter.get("/:id", view, validate({ params: idParamSchema }), controller.get);
stockCountsRouter.patch(
  "/:id/lines",
  manage,
  validate({ params: idParamSchema, body: setCountLinesSchema }),
  controller.setLines,
);
stockCountsRouter.post("/:id/post", manage, validate({ params: idParamSchema }), controller.post);
stockCountsRouter.post("/:id/cancel", manage, validate({ params: idParamSchema }), controller.cancel);
