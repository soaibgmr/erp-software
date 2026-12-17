import { inject, injectable } from "inversify";
import { EXPORT_DATASET_INFO, toCsv, type DataExportQuery, type ExportDataset } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import type { AuthContext } from "../../common/auth-context";
import { addDays as addDayOnly, fromDateOnly, todayIn } from "../../common/date-only";
import { badRequest, forbidden } from "../../common/http-error";
import { buildXlsx } from "../../common/xlsx";
import { startOfDayIn } from "../../utils/time";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IDataExportRepository } from "./interfaces/idata-export.repository";
import type { IDataExportService } from "./interfaces/idata-export.service";
import type { ExportFile, ExportRange } from "./data-export.types";

// Bigger files than this don't fit in one response on the host: the owner picks a shorter period.
export const MAX_EXPORT_ROWS = 60_000;

// Start of the financial year (1 April) that contains `day`.
export const financialYearStart = (day: string) => {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return `${m >= 4 ? y : y - 1}-04-01`;
};

@injectable()
export class DataExportService implements IDataExportService {
  constructor(
    @inject(TYPES.DataExportRepository) private readonly repo: IDataExportRepository,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  async download(auth: AuthContext, dataset: ExportDataset, query: DataExportQuery): Promise<ExportFile> {
    // All of the shop's data, every branch: only the owner.
    if (!auth.isOwner) throw forbidden("Only the owner can download all of the shop's data");
    const info = EXPORT_DATASET_INFO[dataset];
    const today = todayIn(env.APP_TIMEZONE);
    const from = query.from ?? financialYearStart(today);
    const to = query.to ?? today;
    const range: ExportRange | null = info.dated
      ? {
          start: startOfDayIn(from, env.APP_TIMEZONE),
          end: startOfDayIn(addDayOnly(to, 1), env.APP_TIMEZONE),
          fromDay: fromDateOnly(from)!,
          toDay: fromDateOnly(to)!,
        }
      : null;

    const table = await this.repo.table(auth.businessId, auth.branchIds, dataset, range);
    if (table.rows.length > MAX_EXPORT_ROWS) {
      throw badRequest(`${table.rows.length} rows is too many for one file. Choose a shorter period.`);
    }
    await this.audit.record(auth, {
      action: "data.export",
      entity: "Business",
      entityId: auth.businessId,
      after: { dataset, from: info.dated ? from : null, to: info.dated ? to : null, rows: table.rows.length },
    });

    const base = `${dataset}${info.dated ? `-${from}-to-${to}` : `-${today}`}`;
    if (query.format === "csv") {
      return {
        fileName: `${base}.csv`,
        contentType: "text/csv; charset=utf-8",
        body: "﻿" + toCsv([table.headers, ...table.rows]),
      };
    }
    return {
      fileName: `${base}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildXlsx([{ name: info.label, rows: [table.headers, ...table.rows], widths: table.headers.map(() => 16) }]),
    };
  }
}
