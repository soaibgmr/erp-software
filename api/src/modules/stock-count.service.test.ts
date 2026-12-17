import { describe, expect, it } from "vitest";
import type { Db } from "../common/prisma-types";
import type { IUnitOfWork } from "../common/unit-of-work";
import { authFor, FakeAudit, ids, stub } from "../test/fakes";
import type { IDocumentSequenceService } from "./document-sequences/interfaces/idocument-sequence.service";
import type { IStockAdjustmentService } from "./stock/interfaces/istock.service";
import type { StockAdjustmentDetailDto } from "./stock/stock.types";
import type { IStockCountRepository } from "./stock-counts/interfaces/istock-count.repository";
import { StockCountService } from "./stock-counts/stock-count.service";
import type { StockCountRow } from "./stock-counts/stock-count.types";

const uow: IUnitOfWork = { run: (fn) => fn({} as Db) };

function harness(opts: { diffs: { itemId: string; diffMilli: number }[]; adjustmentFails?: boolean }) {
  const row: StockCountRow = {
    id: "c1",
    branchId: ids.branchA,
    number: "SC-26-00001",
    status: "COUNTING",
    categoryId: null,
    binPrefix: "R2",
    note: null,
    adjustmentId: null,
    createdById: null,
    postedById: null,
    createdAt: new Date(),
    postedAt: null,
    cancelledAt: null,
  };
  const statuses: string[] = [];
  const adjustments: unknown[] = [];
  const repo = stub<IStockCountRepository>({
    find: async () => ({ ...row }),
    differences: async () => opts.diffs,
    setStatus: async (_id, from, to) => {
      if (from !== row.status) return false;
      row.status = to;
      statuses.push(`${from}>${to}`);
      return true;
    },
    toDto: async (_b, r) => ({
      ...r,
      category: null,
      lineCount: 2,
      countedCount: 2,
      differenceCount: opts.diffs.length,
      adjustment: null,
      createdBy: null,
      postedBy: null,
    }),
    lines: async () => [],
  });
  const svc = new StockCountService(
    repo,
    stub<IStockAdjustmentService>({
      create: async (_a, _b, input) => {
        if (opts.adjustmentFails) throw new Error("not enough stock");
        adjustments.push(input);
        return { id: "adj1", number: "ADJ-26-00001" } as StockAdjustmentDetailDto;
      },
    }),
    uow,
    stub<IDocumentSequenceService>({}),
    new FakeAudit(),
  );
  return { svc, statuses, adjustments, row };
}

describe("StockCountService.post", () => {
  it("posts only the differences as one count-correction adjustment", async () => {
    const h = harness({
      diffs: [
        { itemId: "i1", diffMilli: -2000 },
        { itemId: "i2", diffMilli: 500 },
      ],
    });
    await h.svc.post(authFor("owner"), "c1");
    expect(h.adjustments).toEqual([
      {
        reason: "COUNT_CORRECTION",
        note: "Stock count SC-26-00001",
        lines: [
          { itemId: "i1", quantity: -2 },
          { itemId: "i2", quantity: 0.5 },
        ],
      },
    ]);
    expect(h.statuses).toEqual(["COUNTING>POSTED", "POSTED>POSTED"]);
  });

  it("finishes without an adjustment when everything matches", async () => {
    const h = harness({ diffs: [] });
    await h.svc.post(authFor("owner"), "c1");
    expect(h.adjustments).toEqual([]);
    expect(h.statuses).toEqual(["COUNTING>POSTED"]);
  });

  it("reopens the count when the adjustment fails", async () => {
    const h = harness({ diffs: [{ itemId: "i1", diffMilli: -1000 }], adjustmentFails: true });
    await expect(h.svc.post(authFor("owner"), "c1")).rejects.toThrow("not enough stock");
    expect(h.row.status).toBe("COUNTING");
  });

  it("refuses a count of a branch the user can't access", async () => {
    const h = harness({ diffs: [] });
    await expect(h.svc.post(authFor("counter", [ids.branchB]), "c1")).rejects.toMatchObject({ status: 404 });
  });
});
