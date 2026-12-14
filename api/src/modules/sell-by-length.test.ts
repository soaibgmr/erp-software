import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { defaultSettings, type SettingsGroup } from "@erp-software/shared";
import { HttpError } from "../common/http-error";
import { authFor, ids, stub } from "../test/fakes";
import type { IBranchRepository } from "./branches/interfaces/ibranch.repository";
import type { BranchResponseDto } from "./branches/branch.types";
import type { IBusinessRepository } from "./business/interfaces/ibusiness.repository";
import type { ICustomerRepository } from "./customers/interfaces/icustomer.repository";
import { CartPricer } from "./invoices/cart-pricer.service";
import type { IInvoiceRepository } from "./invoices/interfaces/iinvoice.repository";
import { stockQuantityOf, stockUnitCostOf } from "./invoices/invoice.rules";
import type { ISettingsService } from "./settings/interfaces/isettings.service";

const wireId = "40000000-0000-4000-8000-000000000101";
const filterId = "40000000-0000-4000-8000-000000000102";

function pricer() {
  const row = (id: string, name: string, unit: string, salePrice: number, purchasePrice: number) => ({
    id,
    sku: name.slice(0, 4),
    name,
    unit,
    hsnCode: "8544",
    gstRate: 18,
    salePrice,
    purchasePrice,
    taxInclusive: false,
    isActive: true,
    available: 100,
  });
  const invoices = stub<IInvoiceRepository>({
    findSaleItems: async () =>
      [row(wireId, "Wire 1.5 sq mm", "MTR", 40, 30), row(filterId, "Oil filter", "PCS", 500, 300)] as never,
    findSaleLabour: async () => [],
  });
  return new CartPricer(
    invoices,
    stub<ICustomerRepository>({}),
    stub<IBranchRepository>({
      findById: async () => ({ id: ids.branchA, stateCode: "32", gstin: "32AAACA1234A1Z5" }) as BranchResponseDto,
    }),
    stub<ISettingsService>({ get: async (_b: string, g: SettingsGroup) => defaultSettings(g) as never }),
    stub<IBusinessRepository>({}),
  );
}

describe("selling wire in metres or feet", () => {
  const counter = authFor("counter");

  it("prices a metre item sold in feet per foot and takes metres from stock", async () => {
    const { lines, quote } = await pricer().price(counter, ids.branchA, {
      lines: [{ kind: "ITEM", itemId: wireId, quantity: 10, unit: "FT", discount: 0 }],
    });
    expect(lines[0]).toMatchObject({
      unit: "FT",
      quantity: 10,
      rate: 12.19,
      unitCost: 9.14,
      stockUnit: "MTR",
      stockQuantity: 3.048,
      stockUnitCost: 30,
      taxablePaise: 12_190,
    });
    expect(quote.lines[0]).toMatchObject({ unit: "FT", rate: "12.19", available: "328.084" });
  });

  it("keeps the item's unit when no unit is sent", async () => {
    const { lines } = await pricer().price(counter, ids.branchA, {
      lines: [{ kind: "ITEM", itemId: wireId, quantity: 2.5, discount: 0 }],
    });
    expect(lines[0]).toMatchObject({ unit: "MTR", rate: 40, stockQuantity: 2.5 });
  });

  it("refuses feet for an item that isn't sold by length", async () => {
    const err = await pricer()
      .price(counter, ids.branchA, { lines: [{ kind: "ITEM", itemId: filterId, quantity: 1, unit: "FT", discount: 0 }] })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
  });

  it("returns and cancels put metres back for a line sold in feet", () => {
    expect(stockQuantityOf(5, "FT", "MTR")).toBe(1.524);
    expect(stockQuantityOf(2, "PCS", null)).toBe(2);
    expect(stockUnitCostOf(9.14, "FT", "MTR")).toBe(29.99);
    expect(stockUnitCostOf(300, "PCS", null)).toBe(300);
  });
});
