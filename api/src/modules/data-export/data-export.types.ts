import type { XlsxCell } from "../../common/xlsx";

export interface ExportTable {
  headers: string[];
  rows: XlsxCell[][];
}

// Inclusive day range turned into instants in the app timezone.
export interface ExportRange {
  start: Date;
  end: Date; // exclusive
  // The same days for @db.Date columns.
  fromDay: Date;
  toDay: Date; // inclusive
}

export interface ExportFile {
  fileName: string;
  contentType: string;
  body: Buffer | string;
}
