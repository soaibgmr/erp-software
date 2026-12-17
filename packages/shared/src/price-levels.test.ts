import { describe, expect, it } from "vitest";
import { resolveUnitPrice } from "./price-levels.js";
import { customerCreateSchema } from "./schemas/customer.js";
import { itemRuleIssues } from "./schemas/inventory.js";

const item = {
  salePrice: 500,
  levelPrices: { MECHANIC: 450, DEALER: 420 },
  qtyBreaks: [
    { minQty: 10, price: 470 },
    { minQty: 50, price: 400 },
  ],
};

describe("resolveUnitPrice", () => {
  it("retail pays the sale price", () => {
    expect(resolveUnitPrice(item, "RETAIL", 1)).toEqual({ price: 500, source: "SALE" });
    expect(resolveUnitPrice(item, null, 1)).toEqual({ price: 500, source: "SALE" });
  });

  it("a level without its own price falls back to the sale price", () => {
    expect(resolveUnitPrice(item, "WHOLESALE", 1)).toEqual({ price: 500, source: "SALE" });
  });

  it("uses the level price", () => {
    expect(resolveUnitPrice(item, "MECHANIC", 2)).toEqual({ price: 450, source: "LEVEL" });
  });

  it("a quantity price applies from its minimum and only when it is lower", () => {
    expect(resolveUnitPrice(item, "RETAIL", 9.999).price).toBe(500);
    expect(resolveUnitPrice(item, "RETAIL", 10)).toEqual({ price: 470, source: "QTY_BREAK" });
    // The mechanic already pays 450, lower than the 10+ price.
    expect(resolveUnitPrice(item, "MECHANIC", 10)).toEqual({ price: 450, source: "LEVEL" });
    expect(resolveUnitPrice(item, "DEALER", 50)).toEqual({ price: 400, source: "QTY_BREAK" });
  });
});

describe("item price rules", () => {
  const base = { salePrice: 500, mrp: 600, gstRate: 18, taxInclusive: false };

  it("refuses a level price above the MRP with GST", () => {
    // 520 + 18% = 613.60 > 600
    expect(itemRuleIssues({ ...base, levelPrices: { DEALER: 520, MECHANIC: 480 } }).map((i) => i.path)).toEqual([
      "levelPrices.DEALER",
    ]);
  });

  it("refuses duplicate quantities and quantity prices not below the sale price", () => {
    const issues = itemRuleIssues({
      ...base,
      mrp: 700,
      qtyBreaks: [
        { minQty: 5, price: 480 },
        { minQty: 5, price: 500 },
      ],
    });
    expect(issues.map((i) => i.path)).toEqual(["qtyBreaks", "qtyBreaks.1.price"]);
  });
});

describe("customer pricing fields", () => {
  it("defaults to retail with no commission", () => {
    const c = customerCreateSchema.parse({ type: "RETAIL", name: "Asha", mobile: "9847012345" });
    expect(c).toMatchObject({ priceLevel: "RETAIL", commissionPercent: 0 });
  });

  it("only a mechanic earns commission", () => {
    const r = customerCreateSchema.safeParse({ type: "DEALER", name: "A1 Spares", mobile: "9847012346", commissionPercent: 2 });
    expect(r.success).toBe(false);
    const ok = customerCreateSchema.safeParse({
      type: "MECHANIC",
      name: "Babu Garage",
      mobile: "9847012347",
      commissionPercent: 2.5,
      priceLevel: "MECHANIC",
    });
    expect(ok.success).toBe(true);
  });
});
