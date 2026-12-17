import { describe, expect, it } from "vitest";
import {
  cartReducer,
  emptyCart,
  exchangeTotalPaise,
  isScan,
  lineKey,
  missingSerials,
  toCartBody,
  toChargeParts,
  type CartLine,
} from "./cart";
import { itemToLine } from "./item-to-line";

const oil: Omit<CartLine, "quantity" | "discount"> = {
  kind: "ITEM",
  id: "item-1",
  name: "Castrol GTX 1L",
  sku: "OIL-1",
  unit: "PCS",
  rate: 520,
  gstRate: 18,
  taxInclusive: false,
  available: 10,
  baseUnit: "PCS",
  baseRate: 520,
  baseAvailable: 10,
};

const wire: Omit<CartLine, "quantity" | "discount"> = {
  ...oil,
  id: "item-2",
  name: "Wire 1.5 sq mm",
  unit: "MTR",
  rate: 40,
  available: 100,
  baseUnit: "MTR",
  baseRate: 40,
  baseAvailable: 100,
};

describe("selling in feet", () => {
  it("switches a metre item to feet and sends the unit", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: wire, quantity: 10 });
    s = cartReducer(s, { type: "setUnit", key: lineKey(wire), unit: "FT" });
    expect(s.lines[0]).toMatchObject({ unit: "FT", rate: 12.19, available: 328.084, quantity: "10" });
    expect(toCartBody(s).lines[0]).toEqual({ kind: "ITEM", itemId: "item-2", quantity: 10, unit: "FT", discount: 0 });
    // Adding the same wire again keeps feet; switching back restores the exact metre price.
    s = cartReducer(s, { type: "add", line: wire });
    expect(s.lines[0]).toMatchObject({ unit: "FT", rate: 12.19, quantity: "11" });
    s = cartReducer(s, { type: "setUnit", key: lineKey(wire), unit: "MTR" });
    expect(s.lines[0]).toMatchObject({ unit: "MTR", rate: 40 });
    expect(toCartBody(s).lines[0]).not.toHaveProperty("unit");
  });

  it("ignores feet for an item sold in pieces", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: oil });
    s = cartReducer(s, { type: "setUnit", key: lineKey(oil), unit: "FT" });
    expect(s.lines[0]).toMatchObject({ unit: "PCS", rate: 520 });
  });
});

describe("isScan", () => {
  it("treats a fast burst as a scan and slow typing as search", () => {
    expect(isScan([0, 8, 15, 22, 30, 37])).toBe(true);
    expect(isScan([0, 120, 260, 400])).toBe(false);
    expect(isScan([0, 5, 10])).toBe(false); // too short
    expect(isScan([0, 5, 10, 60, 65])).toBe(false); // one slow gap
  });
});

describe("cartReducer", () => {
  it("adds, merges and steps lines; stepping to zero removes", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: oil });
    s = cartReducer(s, { type: "add", line: oil, quantity: 2 });
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0]!.quantity).toBe("3");
    s = cartReducer(s, { type: "step", key: lineKey(oil), delta: -3 });
    expect(s.lines).toHaveLength(0);
  });

  it("changes the idempotency key whenever the cart changes", () => {
    const a = emptyCart();
    const b = cartReducer(a, { type: "add", line: oil });
    const c = cartReducer(b, { type: "setDiscount", key: lineKey(oil), discount: 10 });
    expect(new Set([a.idempotencyKey, b.idempotencyKey, c.idempotencyKey]).size).toBe(3);
  });

  it("keeps the vehicle number until the bill is cleared, and a change needs a new charge key", () => {
    const a = cartReducer(emptyCart(), { type: "add", line: oil });
    const b = cartReducer(a, { type: "setVehicleNumber", vehicleNumber: "KL 07 CB 4412" });
    expect(b.vehicleNumber).toBe("KL 07 CB 4412");
    expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
    // Price quotes never carry it.
    expect(toCartBody(b)).not.toHaveProperty("vehicleNumber");
    expect(cartReducer(b, { type: "clear" }).vehicleNumber).toBe("");
    const resumed = cartReducer(emptyCart(), {
      type: "load",
      lines: [],
      customer: null,
      billDiscount: null,
      heldCartId: "held-1",
      vehicleNumber: "4412",
    });
    expect(resumed.vehicleNumber).toBe("4412");
  });

  it("builds the API body from ids, quantities and discounts", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: oil, quantity: 1.5 });
    s = cartReducer(s, {
      type: "add",
      line: { ...oil, kind: "LABOUR", id: "lab-1", available: null, baseAvailable: null },
    });
    s = cartReducer(s, { type: "setQty", key: "ITEM:item-1", quantity: "" });
    s = cartReducer(s, { type: "setBillDiscount", billDiscount: { type: "PERCENT", value: 0 } });
    expect(toCartBody(s)).toEqual({
      customerId: null,
      lines: [{ kind: "LABOUR", labourServiceId: "lab-1", quantity: 1, discount: 0 }],
      billDiscount: null,
    });
  });
});

describe("price levels and quantity prices", () => {
  const battery: Omit<CartLine, "quantity" | "discount"> = {
    ...oil,
    id: "item-9",
    name: "Battery 35Ah",
    rate: 4000,
    baseRate: 4000,
    pricing: { salePrice: 4000, levelPrices: { MECHANIC: 3800 }, qtyBreaks: [{ minQty: 5, price: 3700 }] },
  };
  const mechanic = { id: "c1", priceLevel: "MECHANIC", name: "Babu Garage" } as never;

  it("re-prices when the quantity reaches a quantity price", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: battery, quantity: 4 });
    expect(s.lines[0]!.rate).toBe(4000);
    s = cartReducer(s, { type: "step", key: lineKey(battery), delta: 1 });
    expect(s.lines[0]!.rate).toBe(3700);
    s = cartReducer(s, { type: "setQty", key: lineKey(battery), quantity: "2" });
    expect(s.lines[0]!.rate).toBe(4000);
  });

  it("re-prices for the customer's price level, and back when they change", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: battery });
    s = cartReducer(s, { type: "setCustomer", customer: mechanic });
    expect(s.lines[0]!.rate).toBe(3800);
    s = cartReducer(s, { type: "setCustomer", customer: null });
    expect(s.lines[0]!.rate).toBe(4000);
  });

  it("takes the server's rates only for the same lines, keeping the charge key", () => {
    const s = cartReducer(emptyCart(), { type: "add", line: { ...oil, pricing: undefined }, quantity: 2 });
    const synced = cartReducer(s, {
      type: "syncRates",
      rates: [{ key: lineKey(oil), quantity: 2, unit: "PCS", rate: 500 }],
    });
    expect(synced.lines[0]).toMatchObject({ rate: 500, baseRate: 500 });
    expect(synced.idempotencyKey).toBe(s.idempotencyKey);
    const stale = cartReducer(s, {
      type: "syncRates",
      rates: [{ key: lineKey(oil), quantity: 3, unit: "PCS", rate: 500 }],
    });
    expect(stale).toBe(s);
  });
});

describe("serials and old-part exchange", () => {
  const battery = itemToLine({
    id: "bat-1",
    name: "Battery 35Ah",
    sku: "BAT-1",
    unit: "PCS",
    salePrice: "4000",
    gstRate: 28,
    taxInclusive: true,
    trackSerials: true,
    stock: { available: "5" },
  });

  it("needs one serial per unit and sends them only with the charge", () => {
    let s = cartReducer(emptyCart(), { type: "add", line: battery, quantity: 2 });
    expect(missingSerials(s)).toHaveLength(1);
    s = cartReducer(s, { type: "setSerials", key: "ITEM:bat-1", serials: ["EX1", "EX2"] });
    expect(missingSerials(s)).toHaveLength(0);
    expect(toCartBody(s).lines[0]).not.toHaveProperty("serials");
    expect(toChargeParts(s).lines[0]).toMatchObject({ serials: ["EX1", "EX2"] });
  });

  it("sends exchanges without the display name", () => {
    const s = cartReducer(emptyCart(), {
      type: "setExchanges",
      exchanges: [{ itemId: "scrap-1", name: "Old battery", quantity: 1, value: 500 }],
    });
    expect(exchangeTotalPaise(s)).toBe(50_000);
    expect(toChargeParts(s).exchanges).toEqual([{ itemId: "scrap-1", quantity: 1, value: 500 }]);
  });
});
