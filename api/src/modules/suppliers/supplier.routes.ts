import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import { idParamSchema } from "../../common/schemas";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { openingBalanceSchema } from "../purchases/purchase.schema";
import type { SupplierController } from "./supplier.controller";
import {
  createSupplierSchema,
  ledgerQuerySchema,
  listSuppliersQuerySchema,
  updateSupplierSchema,
} from "./supplier.schema";

const controller = container.get<SupplierController>(TYPES.SupplierController);
const { requireAuth, requirePermission, requireBranch, optionalBranch } = container.get<AuthMiddleware>(
  TYPES.AuthMiddleware,
);
const view = requirePermission("supplier.view", "supplier.manage");
const manage = requirePermission("supplier.manage");

export const suppliersRouter = Router();

suppliersRouter.use(requireAuth);

suppliersRouter.get("/", view, validate({ query: listSuppliersQuerySchema }), controller.list);
suppliersRouter.post("/", manage, validate({ body: createSupplierSchema }), controller.create);
suppliersRouter.get("/:id", view, validate({ params: idParamSchema }), controller.getById);
suppliersRouter.patch("/:id", manage, validate({ params: idParamSchema, body: updateSupplierSchema }), controller.update);
suppliersRouter.delete("/:id", manage, validate({ params: idParamSchema }), controller.remove);

// Branch: ?branchId= (an id or "all"), else the x-branch-id header.
suppliersRouter.get(
  "/:id/ledger",
  view,
  optionalBranch,
  validate({ params: idParamSchema, query: ledgerQuerySchema }),
  controller.ledger,
);
// Bills still due in the current branch, oldest first (for the payment screen).
suppliersRouter.get(
  "/:id/open-bills",
  requirePermission("supplier.view", "supplier.pay"),
  requireBranch,
  validate({ params: idParamSchema }),
  controller.openBills,
);
suppliersRouter.post(
  "/:id/opening-balance",
  manage,
  requireBranch,
  validate({ params: idParamSchema, body: openingBalanceSchema }),
  controller.openingBalance,
);
