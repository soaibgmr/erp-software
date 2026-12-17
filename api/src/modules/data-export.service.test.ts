import { describe, expect, it } from "vitest";
import { HttpError } from "../common/http-error";
import { authFor, FakeAudit, stub } from "../test/fakes";
import { DataExportService, financialYearStart, MAX_EXPORT_ROWS } from "./data-export/data-export.service";
import type { IDataExportRepository } from "./data-export/interfaces/idata-export.repository";
import type { ExportRange } from "./data-export/data-export.types";

function setup(rows = 2) {
  const calls: { dataset: string; range: ExportRange | null }[] = [];
  const audit = new FakeAudit();
  const repo = stub<IDataExportRepository>({
    table: async (_b, _br, dataset, range) => {
      calls.push({ dataset, range });
      return { headers: ["Name", "Amount"], rows: Array.from({ length: rows }, (_, i) => [`Row ${i}`, i]) };
    },
  });
  return { svc: new DataExportService(repo, audit), calls, audit };
}

describe("DataExportService", () => {
  it("is for the owner only", async () => {
    const { svc } = setup();
    const err = await svc.download(authFor("manager"), "customers", { format: "xlsx" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(403);
  });

  it("writes a CSV with a BOM, and audits the download", async () => {
    const { svc, audit } = setup();
    const file = await svc.download(authFor("owner"), "customers", { format: "csv" });
    expect(file.fileName).toMatch(/^customers-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(String(file.body)).toBe("﻿Name,Amount\r\nRow 0,0\r\nRow 1,1");
    expect(audit.entries[0]).toMatchObject({ action: "data.export", after: { dataset: "customers", rows: 2 } });
  });

  it("limits dated data to the chosen days", async () => {
    const { svc, calls } = setup();
    const file = await svc.download(authFor("owner"), "invoices", { format: "xlsx", from: "2026-04-01", to: "2026-04-30" });
    expect(file.fileName).toBe("invoices-2026-04-01-to-2026-04-30.xlsx");
    expect(calls[0]!.range!.start.toISOString()).toBe("2026-03-31T18:30:00.000Z");
    expect(calls[0]!.range!.end.toISOString()).toBe("2026-04-30T18:30:00.000Z");
    expect(calls[0]!.range!.toDay.toISOString()).toBe("2026-04-30T00:00:00.000Z");
  });

  it("asks for a shorter period when the file would be too big", async () => {
    const { svc } = setup(MAX_EXPORT_ROWS + 1);
    const err = await svc.download(authFor("owner"), "invoice-lines", { format: "xlsx" }).catch((e: unknown) => e);
    expect((err as HttpError).status).toBe(400);
  });

  it("starts the financial year on 1 April", () => {
    expect(financialYearStart("2026-12-16")).toBe("2026-04-01");
    expect(financialYearStart("2027-02-10")).toBe("2026-04-01");
  });
});
