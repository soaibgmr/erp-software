// Length items (wire, hose) are stocked and priced in one unit but can be sold in another:
// a wire stocked in metres can be billed in feet, and the other way round.
// Stock always moves in the item's own unit; the bill line keeps the unit the customer bought in.
import { divRound, toPaise, fromPaise } from "./money.js";
import { fromMilli, toMilli } from "./quantity.js";
import type { ItemUnit } from "./schemas/inventory.js";

// Metres in one unit, as an exact fraction: 1 ft = 0.3048 m.
const METRES_PER_UNIT: Partial<Record<string, readonly [number, number]>> = {
  MTR: [1, 1],
  FT: [3048, 10000],
};

// The units an item can be sold in at the counter; its own unit first.
export function sellUnitsFor(unit: string): ItemUnit[] {
  if (!METRES_PER_UNIT[unit]) return [unit as ItemUnit];
  return [unit as ItemUnit, ...(Object.keys(METRES_PER_UNIT).filter((u) => u !== unit) as ItemUnit[])];
}

export const canSellIn = (itemUnit: string, soldUnit: string): boolean =>
  itemUnit === soldUnit || (!!METRES_PER_UNIT[itemUnit] && !!METRES_PER_UNIT[soldUnit]);

function ratio(from: string, to: string): readonly [number, number] {
  const f = METRES_PER_UNIT[from];
  const t = METRES_PER_UNIT[to];
  if (!f || !t) throw new RangeError(`Can't convert ${from} to ${to}`);
  // value_in_to = value_in_from × (f[0]/f[1]) / (t[0]/t[1])
  return [f[0] * t[1], f[1] * t[0]];
}

// A quantity in another unit, rounded to 3 decimals: convertQuantity(10, "FT", "MTR") = 3.048.
export function convertQuantity(quantity: number | string, from: string, to: string): number {
  if (from === to) return fromMilli(toMilli(quantity));
  const [n, d] = ratio(from, to);
  return fromMilli(divRound(toMilli(quantity) * n, d));
}

// A price per `from` unit as a price per `to` unit, rounded to the paisa: ₹40/m = ₹12.19/ft.
export function rateInUnit(rate: number | string, from: string, to: string): number {
  if (from === to) return fromPaise(toPaise(rate));
  // A price per unit converts the opposite way to a quantity.
  const [n, d] = ratio(to, from);
  return fromPaise(divRound(toPaise(rate) * n, d));
}

// Short label for a unit on bills and in the cart: "m", "ft"; other units as they are.
export const UNIT_SHORT_LABELS: Partial<Record<string, string>> = { MTR: "m", FT: "ft" };
export const unitShort = (unit: string): string => UNIT_SHORT_LABELS[unit] ?? unit;
