import { describe, expect, it } from "vitest";
import {
  allocateOldestFirst,
  movingAverageCost,
  pricePurchase,
  unitCost,
} from "./purchase-pricing.js";
import { supplierCreateSchema, supplierPaymentCreateSchema } from "./schemas/purchases.js";

const base = { supplyType: "INTRA_STATE" as const, chargesGst: true, itcEligible: true };

describe("pricePurchase", () => {
  it("splits GST into CGST + SGST inside the state", () => {
    const p = pricePurchase({ ...base, lines: [{ quantity: 10, rate: 100, gstRate: 18 }] });
    expect(p.taxablePaise).toBe(100000);
    expect(p.cgstPaise).toBe(9000);
    expect(p.sgstPaise).toBe(9000);
    expect(p.igstPaise).toBe(0);
    expect(p.totalPaise).toBe(118000);
    expect(p.lines[0]!.landedUnitCost).toBe(100);
  });

  it("uses IGST for a supplier from another state", () => {
    const p = pricePurchase({ ...base, supplyType: "INTER_STATE", lines: [{ quantity: 2, rate: 250, gstRate: 28 }] });
    expect(p.igstPaise).toBe(14000);
    expect(p.cgstPaise + p.sgstPaise).toBe(0);
    expect(p.totalPaise).toBe(64000);
  });

  it("applies the percent discount, then the rupee discount", () => {
    const p = pricePurchase({
      ...base,
      lines: [{ quantity: 1, rate: 1000, gstRate: 18, discountPercent: 10, discount: 50 }],
    });
    expect(p.discountPaise).toBe(15000);
    expect(p.taxablePaise).toBe(85000);
  });

  it("refuses a discount larger than the line", () => {
    const p = pricePurchase({ ...base, lines: [{ quantity: 1, rate: 100, gstRate: 18, discount: 150 }] });
    expect(p.issues[0]!.message).toMatch(/more than the line/);
  });

  it("spreads freight over the lines by value into the landed cost (GST on freight is credit, not cost)", () => {
    const p = pricePurchase({
      ...base,
      lines: [
        { quantity: 10, rate: 300, gstRate: 18 }, // 3000
        { quantity: 1, rate: 1000, gstRate: 28 }, // 1000
      ],
      charges: [{ amount: 400, gstRate: 18 }],
    });
    expect(p.chargesPaise).toBe(40000);
    expect(p.lines[0]!.chargeSharePaise).toBe(30000);
    expect(p.lines[1]!.chargeSharePaise).toBe(10000);
    expect(p.lines[0]!.landedUnitCost).toBe(330);
    expect(p.lines[1]!.landedUnitCost).toBe(1100);
    // Tax: 540 + 280 on goods, 72 on freight; total 4000 + 400 + 892.
    expect(p.taxPaise).toBe(89200);
    expect(p.totalPaise).toBe(529200);
  });

  it("puts GST into cost when the credit can't be claimed", () => {
    const p = pricePurchase({ ...base, itcEligible: false, lines: [{ quantity: 4, rate: 100, gstRate: 18 }] });
    expect(p.lines[0]!.landedUnitCost).toBe(118);
  });

  it("charges no GST for an unregistered supplier", () => {
    const p = pricePurchase({
      ...base,
      chargesGst: false,
      itcEligible: false,
      lines: [{ quantity: 3, rate: 99.5, gstRate: 18 }],
    });
    expect(p.taxPaise).toBe(0);
    expect(p.totalPaise).toBe(29900); // 298.50 rounded to the rupee
    expect(p.roundOffPaise).toBe(50);
  });

  it("matches the supplier's printed total within ₹10 and refuses more", () => {
    const lines = [{ quantity: 7, rate: 13.33, gstRate: 18 }]; // 93.31 + 16.80 tax (8.40 + 8.40)
    const ok = pricePurchase({ ...base, lines, billTotal: 110 });
    expect(ok.issues).toEqual([]);
    expect(ok.totalPaise).toBe(11000);
    expect(ok.roundOffPaise).toBe(11000 - (9331 + 840 + 840));
    const off = pricePurchase({ ...base, lines, billTotal: 125 });
    expect(off.issues[0]!.message).toBe("Totals don't match the supplier's bill (difference ₹14.89)");
  });

  it("costs per stock unit for wire billed in feet and stocked in metres", () => {
    const p = pricePurchase({ ...base, lines: [{ quantity: 100, rate: 3, gstRate: 18, stockQuantity: 30.48 }] });
    expect(p.lines[0]!.landedUnitCost).toBeCloseTo(9.8425, 4);
  });
});

describe("cost helpers", () => {
  it("unitCost keeps 4 decimals", () => {
    expect(unitCost(10000, 3000)).toBe(33.3333);
    expect(unitCost(500, 0)).toBe(0);
  });

  it("moving average weighs old stock and new goods", () => {
    // 10 on hand at ₹100, 30 more at ₹120 → (1000 + 3600) / 40 = 115
    expect(movingAverageCost(10_000, 100, 30_000, 120)).toBe(115);
  });

  it("moving average restarts when nothing (or less) is on hand", () => {
    expect(movingAverageCost(0, 100, 5_000, 120)).toBe(120);
    expect(movingAverageCost(-2_000, 100, 5_000, 120)).toBe(120);
    expect(movingAverageCost(5_000, null, 5_000, 80.5)).toBe(80.5);
  });

  it("allocates oldest first and returns what is left", () => {
    const r = allocateOldestFirst(25000, [
      { id: "a", outstandingPaise: 10000 },
      { id: "b", outstandingPaise: 0 },
      { id: "c", outstandingPaise: 20000 },
    ]);
    expect(r.allocations).toEqual([
      { id: "a", amountPaise: 10000 },
      { id: "c", amountPaise: 15000 },
    ]);
    expect(r.leftPaise).toBe(0);
    expect(allocateOldestFirst(5000, []).leftPaise).toBe(5000);
  });
});

describe("supplier rules", () => {
  const valid = { name: "Sri Balaji Auto", gstType: "REGULAR", gstin: "27AAPFU0939F1ZV", stateCode: "27" };

  it("accepts a registered supplier whose state matches the GSTIN", () => {
    expect(supplierCreateSchema.safeParse(valid).success).toBe(true);
  });

  it("needs a GSTIN unless unregistered, and the state must match it", () => {
    expect(supplierCreateSchema.safeParse({ ...valid, gstin: undefined }).success).toBe(false);
    expect(supplierCreateSchema.safeParse({ ...valid, stateCode: "29" }).success).toBe(false);
    expect(
      supplierCreateSchema.safeParse({ name: "Local mechanic", gstType: "UNREGISTERED", stateCode: "33" }).success,
    ).toBe(true);
  });

  it("a cheque payment needs its number, and allocations can't exceed the amount", () => {
    const p = { supplierId: "11111111-1111-4111-8111-111111111111", mode: "CHEQUE", amount: 100, paidOn: "2026-12-16" };
    expect(supplierPaymentCreateSchema.safeParse(p).success).toBe(false);
    expect(
      supplierPaymentCreateSchema.safeParse({
        ...p,
        mode: "UPI",
        allocations: [{ billId: "22222222-2222-4222-8222-222222222222", amount: 150 }],
      }).success,
    ).toBe(false);
  });
});
