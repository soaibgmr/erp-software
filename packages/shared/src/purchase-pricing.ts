import { calculateLine, type SupplyType } from "./gst.js";
import { divRound, toPaise, type Paise } from "./money.js";
import { apportion } from "./pricing.js";
import { toMilli, type Milli } from "./quantity.js";

// Supplier bill pricing, shared by the purchase entry screen (UI) and bill posting (API).
// Order: qty × rate → line discount (percent, then rupees) → GST per line → other charges
// (freight, packing), taxed at their own rate → round-off to the rupee, or to the supplier's printed total.
// Rates on a supplier bill are before GST.

// Largest round-off accepted when matching the supplier's printed total.
export const MAX_PURCHASE_ROUND_OFF_PAISE = 10_00;

export interface PurchaseLineInput {
  quantity: number; // in the unit on the bill
  rate: number; // rupees per bill unit, before GST
  gstRate: number;
  discountPercent?: number;
  discount?: number; // rupees, after the percent discount
  // Quantity in the item's stock unit (differs only for length items billed in another unit).
  stockQuantity?: number;
}

export interface PurchaseChargeInput {
  amount: number; // rupees, before GST
  gstRate: number;
}

export interface PurchaseInput {
  lines: PurchaseLineInput[];
  charges?: PurchaseChargeInput[];
  supplyType: SupplyType;
  // false for an unregistered or composition supplier: no GST on the bill.
  chargesGst: boolean;
  // Input tax credit can be claimed: GST is then not part of the stock cost.
  itcEligible: boolean;
  // Grand total printed on the supplier's bill; the round-off absorbs the difference.
  billTotal?: number | null;
}

export interface PricedPurchaseLine {
  grossPaise: Paise;
  discountPaise: Paise;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalPaise: Paise;
  chargeSharePaise: Paise; // this line's share of the other charges (taxable value, plus their tax without ITC)
  landedPaise: Paise; // what the goods cost the shop, all units together
  landedUnitCost: number; // rupees per stock unit, 4 decimals
}

export interface PricedPurchaseCharge {
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalPaise: Paise;
}

export interface PricedPurchase {
  lines: PricedPurchaseLine[];
  charges: PricedPurchaseCharge[];
  grossPaise: Paise;
  discountPaise: Paise;
  itemsTaxablePaise: Paise;
  chargesPaise: Paise; // taxable value of the other charges
  taxablePaise: Paise; // items + charges
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  taxPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
  issues: { line?: number; message: string }[];
}

const pct = (paise: Paise, percent: number) => divRound(paise * Math.round(percent * 100), 10_000);

export function pricePurchase(input: PurchaseInput): PricedPurchase {
  const issues: PricedPurchase["issues"] = [];
  const supplyType = input.supplyType;
  const tax = (taxablePaise: Paise, gstRate: number) =>
    input.chargesGst
      ? calculateLine({ quantity: 1, rate: taxablePaise / 100, gstRate }, supplyType)
      : { taxablePaise, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalPaise: taxablePaise };

  const lines = input.lines.map((l, i) => {
    const grossPaise = divRound(toMilli(l.quantity) * toPaise(l.rate), 1000);
    let discountPaise = pct(grossPaise, l.discountPercent ?? 0) + toPaise(l.discount ?? 0);
    if ((l.discountPercent ?? 0) < 0 || (l.discount ?? 0) < 0) issues.push({ line: i, message: "Discount can't be negative" });
    if (discountPaise > grossPaise) {
      issues.push({ line: i, message: "Discount is more than the line amount" });
      discountPaise = grossPaise;
    }
    return { grossPaise, discountPaise, ...tax(grossPaise - Math.max(discountPaise, 0), l.gstRate) };
  });

  const charges = (input.charges ?? []).map((c) => tax(toPaise(c.amount), c.gstRate));

  // Charges become part of the goods' cost, spread by each line's taxable value.
  const chargeCostPaise = charges.reduce(
    (s, c) => s + c.taxablePaise + (input.itcEligible ? 0 : c.totalPaise - c.taxablePaise),
    0,
  );
  const shares = apportion(
    chargeCostPaise,
    lines.map((l) => l.taxablePaise),
  );

  const pricedLines: PricedPurchaseLine[] = lines.map((l, i) => {
    const ownTax = input.itcEligible ? 0 : l.totalPaise - l.taxablePaise;
    const landedPaise = l.taxablePaise + ownTax + shares[i]!;
    const line = input.lines[i]!;
    return {
      ...l,
      chargeSharePaise: shares[i]!,
      landedPaise,
      landedUnitCost: unitCost(landedPaise, toMilli(line.stockQuantity ?? line.quantity)),
    };
  });

  const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
  const itemsTaxablePaise = sum(lines, (l) => l.taxablePaise);
  const chargesPaise = sum(charges, (c) => c.taxablePaise);
  const cgstPaise = sum(lines, (l) => l.cgstPaise) + sum(charges, (c) => c.cgstPaise);
  const sgstPaise = sum(lines, (l) => l.sgstPaise) + sum(charges, (c) => c.sgstPaise);
  const igstPaise = sum(lines, (l) => l.igstPaise) + sum(charges, (c) => c.igstPaise);
  const taxPaise = cgstPaise + sgstPaise + igstPaise;
  const exactPaise = itemsTaxablePaise + chargesPaise + taxPaise;

  let totalPaise = divRound(exactPaise, 100) * 100;
  if (input.billTotal != null) {
    const printed = toPaise(input.billTotal);
    if (Math.abs(printed - exactPaise) > MAX_PURCHASE_ROUND_OFF_PAISE) {
      issues.push({ message: `Totals don't match the supplier's bill (difference ${formatDiff(printed - exactPaise)})` });
    } else {
      totalPaise = printed;
    }
  }

  return {
    lines: pricedLines,
    charges,
    grossPaise: sum(lines, (l) => l.grossPaise),
    discountPaise: sum(lines, (l) => l.discountPaise),
    itemsTaxablePaise,
    chargesPaise,
    taxablePaise: itemsTaxablePaise + chargesPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    taxPaise,
    roundOffPaise: totalPaise - exactPaise,
    totalPaise,
    issues,
  };
}

const formatDiff = (paise: Paise) => `₹${(Math.abs(paise) / 100).toFixed(2)}`;

// Rupees per unit with 4 decimals, from a total in paise and a quantity in thousandths.
export function unitCost(totalPaise: Paise, quantityMilli: Milli): number {
  if (quantityMilli <= 0) return 0;
  // paise × 100 = ten-thousandths of a rupee; × 1000 / milli = per unit.
  return divRound(totalPaise * 100 * 1000, quantityMilli) / 10_000;
}

// Moving weighted average cost after goods come in. Stock already on hand (all branches together)
// keeps its old average; nothing (or less than nothing) on hand means the new cost is the average.
export function movingAverageCost(
  onHandMilli: Milli,
  oldAverage: number | null,
  addedMilli: Milli,
  addedUnitCost: number,
): number {
  if (addedMilli <= 0) return oldAverage ?? addedUnitCost;
  if (oldAverage == null || onHandMilli <= 0) return round4(addedUnitCost);
  const oldValue = onHandMilli * Math.round(oldAverage * 10_000);
  const addedValue = addedMilli * Math.round(addedUnitCost * 10_000);
  return divRound(oldValue + addedValue, onHandMilli + addedMilli) / 10_000;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

// Splits a payment (or credit) across open bills, oldest first. Returns the allocations and what is left.
export function allocateOldestFirst<T extends { id: string; outstandingPaise: Paise }>(
  amountPaise: Paise,
  bills: T[],
): { allocations: { id: string; amountPaise: Paise }[]; leftPaise: Paise } {
  let left = amountPaise;
  const allocations: { id: string; amountPaise: Paise }[] = [];
  for (const b of bills) {
    if (left <= 0) break;
    const take = Math.min(left, b.outstandingPaise);
    if (take > 0) {
      allocations.push({ id: b.id, amountPaise: take });
      left -= take;
    }
  }
  return { allocations, leftPaise: left };
}
