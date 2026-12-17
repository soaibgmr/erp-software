import { describe, expect, it } from "vitest";
import { defaultSettings, type SettingsGroup } from "@erp-software/shared";
import { HttpError } from "../common/http-error";
import type { Db } from "../common/prisma-types";
import type { IUnitOfWork } from "../common/unit-of-work";
import { authFor, FakeAudit, ids, stub } from "../test/fakes";
import type { IBranchRepository } from "./branches/interfaces/ibranch.repository";
import type { IDocumentSequenceService } from "./document-sequences/interfaces/idocument-sequence.service";
import type { IItemRepository } from "./items/interfaces/iitem.repository";
import type { ISettingsService } from "./settings/interfaces/isettings.service";
import type { IStockService } from "./stock/interfaces/istock.service";
import type { StockMovement } from "./stock/stock.types";
import type { IWarrantyRepository } from "./warranty/interfaces/iwarranty.repository";
import { warrantyEnd } from "./warranty/warranty-dates";
import { WarrantyService } from "./warranty/warranty.service";
import type { SerialDto, SerialRow, WarrantyClaimDto } from "./warranty/warranty.types";

const tx = {} as Db;
const itemId = "40000000-0000-4000-8000-000000000001";

async function expectHttp(promise: Promise<unknown>, status: number) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
  return err as HttpError;
}

describe("warrantyEnd", () => {
  it("ends the day before the same date months later", () => {
    expect(warrantyEnd("2026-12-16", 12)).toBe("2027-12-15");
    expect(warrantyEnd("2026-01-01", 24)).toBe("2027-12-31");
  });
  it("handles month ends and no warranty", () => {
    expect(warrantyEnd("2026-01-31", 1)).toBe("2026-02-27");
    expect(warrantyEnd("2026-05-10", 0)).toBeNull();
  });
});

function unit(over: Partial<SerialDto> = {}): SerialDto {
  return {
    id: "s-1",
    serial: "EX1",
    status: "SOLD",
    item: { id: itemId, sku: "BAT-1", name: "Battery 35Ah" },
    branchId: ids.branchA,
    invoice: { id: "inv-1", number: "INV-26-00001", invoiceDate: new Date() },
    customer: { id: "c-1", name: "Ravi", mobile: "9800000000" },
    soldAt: new Date(),
    warrantyUntil: "2099-01-01",
    inWarranty: true,
    replacesSerial: null,
    claims: [],
    ...over,
  };
}

function setup(opts: { units?: SerialDto[]; known?: SerialRow[]; claimStatus?: WarrantyClaimDto["status"] } = {}) {
  const serialUpdates: { id: string; from: string[]; status: string }[] = [];
  const inserted: { serial: string; status: string; warrantyUntil?: string | null }[] = [];
  const claimUpdates: { from: string[]; status: string }[] = [];
  const moves: StockMovement[] = [];
  const audit = new FakeAudit();
  const claim = (): WarrantyClaimDto => ({
    id: "wc-1",
    number: "WC-26-00001",
    status: opts.claimStatus ?? "OPEN",
    branch: { id: ids.branchA, code: "MAIN", name: "Main" },
    serial: { id: "s-1", serial: "EX1" },
    item: { id: itemId, sku: "BAT-1", name: "Battery 35Ah" },
    customer: { id: "c-1", name: "Ravi", mobile: "9800000000" },
    invoice: null,
    complaint: "Not charging",
    inWarranty: true,
    outOfWarrantyReason: null,
    warrantyUntil: "2028-06-30",
    supplier: null,
    sentAt: null,
    replacementSerial: null,
    resolution: null,
    resolvedAt: null,
    closedAt: null,
    createdBy: null,
    createdAt: new Date(),
  });
  const repo = stub<IWarrantyRepository>({
    findBySerial: async () => opts.units ?? [unit()],
    serialsOf: async (_db, _b, _i, serials) => (opts.known ?? []).filter((k) => serials.includes(k.serial)),
    updateSerial: async (_db, id, from, data) => {
      serialUpdates.push({ id, from, status: data.status });
      const row = (opts.known ?? []).find((k) => k.id === id);
      return row ? from.includes(row.status) : true;
    },
    insertSerials: async (_db, rows) => {
      inserted.push(...rows);
      return rows.map((r, i) => ({ id: `new-${i}`, serial: r.serial }));
    },
    createClaim: async () => ({ id: "wc-1" }),
    findClaim: async () => claim(),
    updateClaim: async (_db, _id, from, data) => {
      claimUpdates.push({ from, status: data.status });
      return true;
    },
  });
  const uow: IUnitOfWork = { run: (work) => work(tx) };
  const svc = new WarrantyService(
    repo,
    stub<IItemRepository>({}),
    stub<IBranchRepository>({}),
    uow,
    stub<IStockService>({
      post: async (_db, _a, m) => {
        moves.push(...m);
      },
    }),
    stub<IDocumentSequenceService>({
      next: async () => ({ number: "WC-26-00001", sequence: 1, financialYear: 2026 }),
    }),
    stub<ISettingsService>({ get: async (_b: string, g: SettingsGroup) => defaultSettings(g) as never }),
    audit,
  );
  return { svc, serialUpdates, inserted, claimUpdates, moves, audit };
}

const row = (over: Partial<SerialRow>): SerialRow => ({
  id: "s-1",
  itemId,
  serial: "EX1",
  status: "IN_STOCK",
  branchId: ids.branchA,
  invoiceId: null,
  customerId: null,
  warrantyUntil: null,
  ...over,
});

describe("WarrantyService.recordSale", () => {
  const auth = authFor("counter");
  const sale = (serials: string[]) => ({
    invoiceId: "inv-1",
    branchId: ids.branchA,
    customerId: "c-1",
    soldOn: "2026-12-16",
    serials: serials.map((serial) => ({ itemId, serial, invoiceLineId: "l-1", warrantyMonths: 12 })),
  });

  it("sells a unit from stock and creates unknown serials as sold", async () => {
    const { svc, serialUpdates, inserted } = setup({ known: [row({})] });
    await svc.recordSale(tx, auth, sale(["EX1", "EX9"]));
    expect(serialUpdates).toEqual([{ id: "s-1", from: ["IN_STOCK", "RETURNED"], status: "SOLD" }]);
    expect(inserted).toEqual([expect.objectContaining({ serial: "EX9", status: "SOLD", warrantyUntil: "2027-12-15" })]);
  });

  it("refuses a serial that is already sold", async () => {
    const { svc } = setup({ known: [row({ status: "SOLD" })] });
    await expectHttp(svc.recordSale(tx, auth, sale(["EX1"])), 409);
  });
});

describe("WarrantyService claims", () => {
  const manager = authFor("manager");

  it("opens a claim for a sold unit in warranty", async () => {
    const { svc, serialUpdates, audit } = setup();
    const claim = await svc.createClaim(manager, ids.branchA, { serial: "EX1", complaint: "Not charging" });
    expect(claim.number).toBe("WC-26-00001");
    expect(serialUpdates).toContainEqual({ id: "s-1", from: ["SOLD"], status: "IN_CLAIM" });
    expect(audit.entries.map((e) => e.action)).toContain("warranty.claim.open");
  });

  it("needs a reason when the warranty has ended, and refuses a unit still in stock", async () => {
    const ended = setup({ units: [unit({ inWarranty: false, warrantyUntil: "2020-01-01" })] });
    const err = await expectHttp(ended.svc.createClaim(manager, ids.branchA, { serial: "EX1", complaint: "Dead" }), 400);
    expect(JSON.stringify(err.details)).toContain("outOfWarrantyReason");
    const inStock = setup({ units: [unit({ status: "IN_STOCK" })] });
    await expectHttp(inStock.svc.createClaim(manager, ids.branchA, { serial: "EX1", complaint: "Dead" }), 409);
  });

  it("refuses a branch the user can't access", async () => {
    const { svc } = setup();
    await expectHttp(svc.createClaim(manager, ids.branchB, { serial: "EX1", complaint: "Dead" }), 403);
  });

  it("replaces with a new unit from stock: one out of stock, old unit REPLACED, same warranty end", async () => {
    const { svc, moves, inserted, serialUpdates, claimUpdates } = setup();
    await svc.replaceClaim(manager, "wc-1", { replacementSerial: "EX2" });
    expect(moves).toEqual([expect.objectContaining({ type: "WARRANTY_REPLACEMENT", quantity: -1, itemId })]);
    expect(inserted).toEqual([expect.objectContaining({ serial: "EX2", status: "SOLD", warrantyUntil: "2028-06-30" })]);
    expect(serialUpdates).toContainEqual({ id: "s-1", from: ["IN_CLAIM"], status: "REPLACED" });
    expect(claimUpdates[0]).toEqual({ from: ["OPEN", "SENT_TO_SUPPLIER"], status: "REPLACED" });
  });

  it("rejects: the unit goes back to the customer; closing needs a settled claim", async () => {
    const { svc, serialUpdates } = setup();
    await svc.rejectClaim(manager, "wc-1", "Physical damage");
    expect(serialUpdates).toContainEqual({ id: "s-1", from: ["IN_CLAIM"], status: "SOLD" });
    await expectHttp(svc.closeClaim(manager, "wc-1", null), 400);
  });
});
