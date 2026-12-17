import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { WarrantyController } from "./warranty.controller";
import {
  closeClaimSchema,
  createClaimSchema,
  itemIdParamSchema,
  itemSerialsQuerySchema,
  listClaimsQuerySchema,
  rejectClaimSchema,
  replaceClaimSchema,
  sendClaimSchema,
  serialLookupQuerySchema,
  serialStockInSchema,
} from "./warranty.schema";

const controller = container.get<WarrantyController>(TYPES.WarrantyController);
const { requireAuth, requirePermission, requireBranch, optionalBranch } = container.get<AuthMiddleware>(
  TYPES.AuthMiddleware,
);
const view = requirePermission("warranty.view", "warranty.manage");
const manage = requirePermission("warranty.manage");

// /serials/lookup?q=: warranty check by serial number.
export const serialsRouter = Router();
serialsRouter.use(requireAuth);
serialsRouter.get("/lookup", view, validate({ query: serialLookupQuerySchema }), controller.lookup);

// /items/:itemId/serials (mounted before /items).
export const itemSerialsRouter = Router({ mergeParams: true });
itemSerialsRouter.use(requireAuth);
itemSerialsRouter.get(
  "/",
  requirePermission("warranty.view", "warranty.manage", "inventory.view"),
  validate({ params: itemIdParamSchema, query: itemSerialsQuerySchema }),
  controller.itemSerials,
);
itemSerialsRouter.post(
  "/",
  requirePermission("warranty.manage", "inventory.manage"),
  requireBranch,
  validate({ params: itemIdParamSchema, body: serialStockInSchema }),
  controller.stockIn,
);

export const warrantyClaimsRouter = Router();
warrantyClaimsRouter.use(requireAuth);
warrantyClaimsRouter.get("/", view, optionalBranch, validate({ query: listClaimsQuerySchema }), controller.listClaims);
warrantyClaimsRouter.post("/", manage, requireBranch, validate({ body: createClaimSchema }), controller.createClaim);
warrantyClaimsRouter.get("/:id", view, validate({ params: idParamSchema }), controller.getClaim);
warrantyClaimsRouter.post("/:id/send", manage, validate({ params: idParamSchema, body: sendClaimSchema }), controller.sendClaim);
warrantyClaimsRouter.post(
  "/:id/replace",
  manage,
  validate({ params: idParamSchema, body: replaceClaimSchema }),
  controller.replaceClaim,
);
warrantyClaimsRouter.post(
  "/:id/reject",
  manage,
  validate({ params: idParamSchema, body: rejectClaimSchema }),
  controller.rejectClaim,
);
warrantyClaimsRouter.post("/:id/close", manage, validate({ params: idParamSchema, body: closeClaimSchema }), controller.closeClaim);
