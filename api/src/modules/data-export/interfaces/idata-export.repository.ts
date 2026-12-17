import type { ExportDataset } from "@erp-software/shared";
import type { ExportRange, ExportTable } from "../data-export.types";

export interface IDataExportRepository {
  // Rows of one dataset for the business; `range` limits dated datasets.
  table(businessId: string, branchIds: string[], dataset: ExportDataset, range: ExportRange | null): Promise<ExportTable>;
}
