import { describe, expect, it } from "vitest";
import { matches, searchOfflineItems, searchText } from "./offline-store";

describe("offline item search", () => {
  const text = searchText({
    name: "Bosch Brake Pad Front",
    sku: "BRK-12",
    oemPartNo: "45022-SAA",
    barcodes: ["8901234567890"],
  });

  it("needs every typed word, in any field", () => {
    expect(matches(text, "brake front")).toBe(true);
    expect(matches(text, "brk-12")).toBe(true);
    expect(matches(text, "8901234567890")).toBe(true);
    expect(matches(text, "brake rear")).toBe(false);
  });

  it("finds nothing (instead of failing) where the browser has no storage", async () => {
    expect(await searchOfflineItems("b1", "brake")).toEqual([]);
  });
});
