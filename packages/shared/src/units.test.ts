import { describe, expect, it } from "vitest";
import { canSellIn, convertQuantity, rateInUnit, sellUnitsFor, unitShort } from "./index.js";

describe("length units", () => {
  it("converts feet and metres", () => {
    expect(convertQuantity(10, "FT", "MTR")).toBe(3.048);
    expect(convertQuantity("3.048", "MTR", "FT")).toBe(10);
    expect(convertQuantity(1, "MTR", "FT")).toBe(3.281);
    expect(convertQuantity(2.5, "PCS", "PCS")).toBe(2.5);
  });

  it("converts a price per unit", () => {
    expect(rateInUnit(40, "MTR", "FT")).toBe(12.19);
    expect(rateInUnit(10, "FT", "MTR")).toBe(32.81);
    expect(rateInUnit("99.5", "PCS", "PCS")).toBe(99.5);
  });

  it("knows which units an item can be sold in", () => {
    expect(sellUnitsFor("MTR")).toEqual(["MTR", "FT"]);
    expect(sellUnitsFor("FT")).toEqual(["FT", "MTR"]);
    expect(sellUnitsFor("PCS")).toEqual(["PCS"]);
    expect(canSellIn("MTR", "FT")).toBe(true);
    expect(canSellIn("PCS", "FT")).toBe(false);
    expect(() => convertQuantity(1, "PCS", "FT")).toThrow();
    expect(unitShort("FT")).toBe("ft");
  });
});
