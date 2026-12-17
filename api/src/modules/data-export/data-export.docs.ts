import { EXPORT_DATASETS } from "@erp-software/shared";
import { operation, pathParam, type Paths, queryParams } from "../../docs/openapi.helpers";
import { dataExportQuerySchema } from "./data-export.schema";

export const dataExportPaths: Paths = {
  "/api/v1/data-export/{dataset}": {
    get: operation({
      tag: "Data export",
      summary: "Download one kind of the shop's data (owner only)",
      description:
        "An Excel (default) or CSV file of every record of this kind in the business, all branches. Bills, payments and " +
        "stock movements take `from`/`to` (default: this financial year; at most about a year). More than 60,000 rows → 400.",
      parameters: [pathParam("dataset", { type: "string", enum: [...EXPORT_DATASETS] }), ...queryParams(dataExportQuerySchema)],
      responses: { 200: { description: "The file" } },
    }),
  },
};
