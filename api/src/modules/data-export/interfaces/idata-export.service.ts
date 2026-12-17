import type { DataExportQuery, ExportDataset } from "@erp-software/shared";
import type { AuthContext } from "../../../common/auth-context";
import type { ExportFile } from "../data-export.types";

export interface IDataExportService {
  download(auth: AuthContext, dataset: ExportDataset, query: DataExportQuery): Promise<ExportFile>;
}
