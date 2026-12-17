import { Router } from "express";
import { container } from "../../config/inversify.config";
import { TYPES } from "../../config/ioc.types";
import type { AuthMiddleware } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import type { DataExportController } from "./data-export.controller";
import { dataExportQuerySchema, datasetParamSchema } from "./data-export.schema";

const controller = container.get<DataExportController>(TYPES.DataExportController);
const { requireAuth } = container.get<AuthMiddleware>(TYPES.AuthMiddleware);

// /data-export/:dataset — owner only (checked in the service).
export const dataExportRouter = Router();
dataExportRouter.use(requireAuth);
dataExportRouter.get(
  "/:dataset",
  validate({ params: datasetParamSchema, query: dataExportQuerySchema }),
  controller.download,
);
