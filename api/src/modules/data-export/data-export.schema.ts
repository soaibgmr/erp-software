import { z } from "zod";
import { dataExportQuerySchema, EXPORT_DATASETS } from "@erp-software/shared";

export { dataExportQuerySchema };
export const datasetParamSchema = z.object({ dataset: z.enum(EXPORT_DATASETS) });
