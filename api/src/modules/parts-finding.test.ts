import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { COMMON_INDIAN_VEHICLES, partNumberKey, vehicleImportRowSchema } from "@erp-software/shared";
import { HttpError } from "../common/http-error";
import { authFor, branch, FakeAudit, ids, stub } from "../test/fakes";
import type { IBranchRepository } from "./branches/interfaces/ibranch.repository";
import { CatalogService } from "./catalog/catalog.service";
import type { ICatalogRepository } from "./catalog/interfaces/icatalog.repository";
import type { IItemRepository } from "./items/interfaces/iitem.repository";
import { ItemService } from "./items/item.service";

// Phase 2: finding parts. Vehicle list import, part numbers and alternates.

async function expectHttp(promise: Promise<unknown>, status: number, message?: RegExp) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
  if (message) expect(JSON.stringify(err)).toMatch(message);
}

describe("part numbers", () => {
  it("match without spaces, dashes or case", () => {
    expect(partNumberKey("16510-M68-K00")).toBe("16510M68K00");
    expect(partNumberKey(" 16510 m68 k00 ")).toBe("16510M68K00");
    expect(partNumberKey("A.B/1")).toBe("AB1");
  });
});

describe("vehicle import rows", () => {
  it("accepts labels or codes for type and fuel, and blank years", () => {
    const r = vehicleImportRowSchema.parse({
      make: "Maruti Suzuki",
      model: "Swift",
      variant: "VXi",
      vehicleType: "Car / SUV",
      fuelType: "petrol",
      yearFrom: "2018",
      yearTo: "",
    });
    expect(r).toMatchObject({ vehicleType: "CAR", fuelType: "PETROL", yearFrom: 2018, yearTo: null });
    expect(vehicleImportRowSchema.parse({ make: "Hero", model: "Splendor", vehicleType: "two_wheeler" }).vehicleType).toBe(
      "TWO_WHEELER",
    );
  });

  it("rejects an unknown type and years in the wrong order", () => {
    expect(vehicleImportRowSchema.safeParse({ make: "A", model: "B", vehicleType: "Boat" }).success).toBe(false);
    expect(vehicleImportRowSchema.safeParse({ make: "A", model: "B", yearFrom: "2020", yearTo: "2010" }).success).toBe(
      false,
    );
  });

  it("the built-in list has no duplicate model within a make", () => {
    for (const m of COMMON_INDIAN_VEHICLES) {
      const names = m.models.map((x) => x.name.toLowerCase());
      expect(new Set(names).size, m.make).toBe(names.length);
    }
  });
});

describe("CatalogService vehicle import", () => {
  function setup() {
    const inserted: { makes: string[]; models: { makeName: string; name: string; variant: string | null }[] } = {
      makes: [],
      models: [],
    };
    const repo = stub<ICatalogRepository>({
      vehicleIndex: async () => ({
        makes: [{ id: "m1", name: "Maruti Suzuki" }],
        models: [{ makeId: "m1", name: "Swift", variant: null }],
      }),
      insertVehicles: async (_b, makes, models) => {
        inserted.makes = makes;
        inserted.models = models;
      },
    });
    return { service: new CatalogService(repo, new FakeAudit()), inserted };
  }

  it("skips models already there (case-insensitive) and adds new makes once", async () => {
    const { service, inserted } = setup();
    const result = await service.importVehicles(authFor("owner"), [
      { Make: "maruti suzuki", Model: "SWIFT" },
      { Make: "Maruti Suzuki", Model: "Swift", Variant: "ZXi" },
      { Make: "Hero", Model: "Splendor Plus", Type: "Two-wheeler" },
      { Make: "HERO", Model: "Passion Pro" },
      { Make: "Hero", Model: "Passion Pro" },
    ]);
    expect(result).toMatchObject({ makesAdded: 1, modelsAdded: 3, skipped: 2, errors: [] });
    expect(inserted.makes).toEqual(["Hero"]);
    expect(inserted.models.map((m) => [m.makeName, m.name, m.variant])).toEqual([
      ["Maruti Suzuki", "Swift", "ZXi"],
      ["Hero", "Splendor Plus", null],
      ["Hero", "Passion Pro", null],
    ]);
  });

  it("saves nothing when a row has an error, and reports its CSV line", async () => {
    const { service, inserted } = setup();
    const result = await service.importVehicles(authFor("owner"), [
      { Make: "Tata", Model: "Ace" },
      { Make: "", Model: "Nexon" },
    ]);
    expect(result.modelsAdded).toBe(0);
    expect(result.errors).toEqual([{ row: 3, message: expect.stringContaining("make") }]);
    expect(inserted.models).toEqual([]);
  });

  it("loads only the chosen kinds from the common list", async () => {
    const { service, inserted } = setup();
    await service.loadCommonVehicles(authFor("owner"), ["TRACTOR"]);
    expect(inserted.models.length).toBeGreaterThan(5);
    expect(inserted.models.every((m) => (m as unknown as { vehicleType: string }).vehicleType === "TRACTOR")).toBe(true);
  });
});

describe("ItemService alternates and part numbers", () => {
  const item1 = "00000000-0000-4000-8000-0000000000a1";
  const item2 = "00000000-0000-4000-8000-0000000000a2";
  const existing = {
    id: item1,
    sku: "OF-1",
    name: "Oil filter",
    mrp: null,
    salePrice: "100.00",
    purchasePrice: "60.00",
    gstRate: 18,
    taxInclusive: false,
    levelPrices: {},
    qtyBreaks: [],
  } as never;
  const writes: unknown[] = [];
  const items = stub<IItemRepository>({
    findById: async (_b, id) => (id === item1 ? existing : null),
    findSkuOwner: async () => null,
    findBarcodeOwners: async () => [],
    countActiveModels: async () => 0,
    countActiveItems: async (_b, list) => list.filter((x) => x === item1 || x === item2).length,
    update: async (_b, _id, data) => {
      writes.push(data);
      return true;
    },
    stockRows: async () => [],
  });
  const branches = stub<IBranchRepository>({ list: async () => [branch(ids.branchA)] });
  const service = new ItemService(items, stub<ICatalogRepository>({}), branches, new FakeAudit());

  it("refuses an item as its own alternate and unknown alternates", async () => {
    await expectHttp(service.update(authFor("owner"), item1, { alternateIds: [item1] }), 400, /own alternate/);
    await expectHttp(
      service.update(authFor("owner"), item1, { alternateIds: ["00000000-0000-4000-8000-0000000000ff"] }),
      400,
      /no longer exists/,
    );
  });

  it("refuses the same part number twice on one item, however it is typed", async () => {
    await expectHttp(
      service.update(authFor("owner"), item1, {
        partNumbers: [
          { kind: "OEM", number: "16510-M68-K00" },
          { kind: "AFTERMARKET", number: "16510m68k00" },
        ],
      }),
      400,
      /listed twice/,
    );
  });

  it("passes valid alternates and part numbers to the repository", async () => {
    await service.update(authFor("owner"), item1, {
      alternateIds: [item2],
      partNumbers: [{ kind: "OEM", number: "16510-M68-K00" }],
    });
    expect(writes.at(-1)).toMatchObject({ alternateIds: [item2], partNumbers: [{ number: "16510-M68-K00" }] });
  });
});
