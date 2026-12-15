import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { HttpError } from "../../common/http-error";
import { authFor, ids, stub } from "../../test/fakes";
import type { IOrderListRepository } from "./interfaces/iorder-list.repository";
import { OrderListService } from "./order-list.service";
import type { OrderListItemDto } from "./order-list.types";

const itemId = "40000000-0000-4000-8000-000000000001";
const rowId = "50000000-0000-4000-8000-000000000001";

const row: OrderListItemDto = {
  id: rowId,
  itemId,
  sku: "BP-1",
  name: "Brake pad",
  oemPartNo: null,
  brandName: "Bosch",
  unit: "SET",
  available: "0.000",
  minLevel: "0.000",
  quantity: "4.000",
  source: "MANUAL",
  note: null,
  addedBy: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

async function expectHttp(promise: Promise<unknown>, status: number) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
}

function setup(items: string[] = [itemId]) {
  const calls: { businessId?: string; upsert?: unknown } = {};
  const repo = stub<IOrderListRepository>({
    findItem: async (businessId, id) => {
      calls.businessId = businessId;
      return items.includes(id) ? { id, name: "Brake pad" } : null;
    },
    upsertManual: async (branchId, id, data, userId) => {
      calls.upsert = { branchId, id, data, userId };
      return rowId;
    },
    findById: async (_businessId, _branchId, id) => (id === rowId ? row : null),
    list: async () => ({ data: [row], page: 1, limit: 5000, total: 1 }),
  });
  return { svc: new OrderListService(repo), calls };
}

describe("OrderListService", () => {
  it("adds an item of the user's business by hand", async () => {
    const { svc, calls } = setup();
    const auth = authFor("owner");
    const out = await svc.add(auth, ids.branchA, { itemId, quantity: 4, note: null });
    expect(out.id).toBe(rowId);
    expect(calls.businessId).toBe(auth.businessId);
    expect(calls.upsert).toEqual({ branchId: ids.branchA, id: itemId, data: { quantity: 4, note: null }, userId: auth.userId });
  });

  it("refuses an item that isn't in the business", async () => {
    const { svc } = setup([]);
    await expectHttp(svc.add(authFor("owner"), ids.branchA, { itemId, quantity: 1, note: null }), 400);
  });

  it("refuses a branch the user can't access", async () => {
    const { svc } = setup();
    const auth = { ...authFor("owner"), branchIds: [] };
    await expectHttp(svc.list(auth, ids.branchA, { page: 1, limit: 20 }), 403);
  });

  it("answers 404 for a row that isn't on the list", async () => {
    const { svc } = setup();
    await expectHttp(svc.remove(authFor("owner"), ids.branchA, itemId), 404);
  });

  it("exports the list as Excel and CSV", async () => {
    const { svc } = setup();
    const xlsx = await svc.exportFile(authFor("owner"), ids.branchA, { page: 1, limit: 20, format: "xlsx" });
    expect(xlsx.fileName).toMatch(/^order-list_\d{8}\.xlsx$/);
    const csv = await svc.exportFile(authFor("owner"), ids.branchA, { page: 1, limit: 20, format: "csv" });
    expect(String(csv.body)).toContain("Brake pad");
  });
});
