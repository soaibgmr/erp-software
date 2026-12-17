import { pricePurchase, supplyTypeFor, supplierChargesGst, type SupplierGstType } from "@erp-software/shared";
import type { ItemSearchResult, PurchaseBillDetail, PurchaseOrderDetail } from "@/lib/types";

// One typed line of the purchase bill form. Numbers stay as typed text until submit.
export interface BillLine {
  key: string;
  item: Pick<ItemSearchResult, "id" | "sku" | "name" | "unit" | "brandName" | "hsnCode" | "gstRate">;
  quantity: string;
  rate: string;
  discountPercent: string;
  gstRate: string;
  poLineId: string | null;
  // Rate on the last bill (per stock unit), for the "rate went up" warning; null when unknown.
  lastRate: number | null;
}

export interface BillCharge {
  key: string;
  label: string;
  amount: string;
  gstRate: string;
}

let n = 0;
export const newKey = () => `k${++n}`;

const num = (v: string) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

// Live totals with the same pricing the server uses when the bill is saved.
export function priceBill(args: {
  lines: BillLine[];
  charges: BillCharge[];
  supplier: { gstType: SupplierGstType; stateCode: string } | undefined;
  branchStateCode: string;
  itcEligible: boolean;
  billTotal: string;
}) {
  const chargesGst = args.supplier ? supplierChargesGst(args.supplier.gstType) : true;
  const supplyType = supplyTypeFor(args.supplier?.stateCode ?? args.branchStateCode, args.branchStateCode);
  const priced = pricePurchase({
    lines: args.lines.map((l) => ({
      quantity: num(l.quantity),
      rate: num(l.rate),
      gstRate: num(l.gstRate),
      discountPercent: num(l.discountPercent),
    })),
    charges: args.charges
      .filter((c) => num(c.amount) > 0)
      .map((c) => ({ amount: num(c.amount), gstRate: num(c.gstRate) })),
    supplyType,
    chargesGst,
    itcEligible: chargesGst && args.itcEligible,
    billTotal: args.billTotal.trim() ? num(args.billTotal) : null,
  });
  return { priced, supplyType, chargesGst };
}

// Body for POST/PATCH /purchase-bills.
export function billBody(f: {
  supplierId: string;
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  billTotal: string;
  itcEligible: boolean;
  poId: string | null;
  note: string;
  lines: BillLine[];
  charges: BillCharge[];
}) {
  return {
    supplierId: f.supplierId,
    supplierBillNo: f.supplierBillNo.trim(),
    billDate: f.billDate,
    dueDate: f.dueDate || null,
    billTotal: f.billTotal.trim() ? num(f.billTotal) : null,
    itcEligible: f.itcEligible,
    poId: f.poId,
    note: f.note.trim() || null,
    lines: f.lines.map((l) => ({
      itemId: l.item.id,
      quantity: num(l.quantity),
      rate: num(l.rate),
      discountPercent: num(l.discountPercent),
      discount: 0,
      gstRate: num(l.gstRate),
      poLineId: l.poLineId,
    })),
    charges: f.charges
      .filter((c) => c.label.trim() && num(c.amount) > 0)
      .map((c) => ({ label: c.label.trim(), amount: num(c.amount), gstRate: num(c.gstRate) })),
  };
}

export const linesFromDraft = (b: PurchaseBillDetail): BillLine[] =>
  b.lines.map((l) => ({
    key: newKey(),
    item: {
      id: l.itemId,
      sku: l.sku,
      name: l.name,
      unit: l.unit as ItemSearchResult["unit"],
      brandName: null,
      hsnCode: l.hsnCode,
      gstRate: Number(l.gstRate),
    },
    quantity: String(Number(l.quantity)),
    rate: l.rate,
    // Drafts keep a percent discount as typed; a rupee discount comes back as its percent of the line.
    discountPercent:
      Number(l.discountPercent) > 0
        ? String(Number(l.discountPercent))
        : Number(l.discount) > 0
          ? ((Number(l.discount) * 100) / (Number(l.quantity) * Number(l.rate))).toFixed(2)
          : "",
    gstRate: String(Number(l.gstRate)),
    poLineId: l.purchaseOrderLineId,
    lastRate: null,
  }));

// "Receive goods": the order's pending quantities at its expected rates.
export const linesFromOrder = (po: PurchaseOrderDetail): BillLine[] =>
  po.lines
    .filter((l) => Number(l.pendingQty) > 0)
    .map((l) => ({
      key: newKey(),
      item: {
        id: l.itemId,
        sku: l.sku,
        name: l.name,
        unit: l.unit as ItemSearchResult["unit"],
        brandName: l.brandName,
        hsnCode: l.hsnCode,
        gstRate: Number(l.gstRate),
      },
      quantity: String(Number(l.pendingQty)),
      rate: Number(l.rate) > 0 ? l.rate : "",
      discountPercent: "",
      gstRate: String(Number(l.gstRate)),
      poLineId: l.id,
      lastRate: null,
    }));

// The rate went up by more than 10% since the last bill.
export const rateJumped = (l: BillLine) => l.lastRate != null && l.lastRate > 0 && num(l.rate) > l.lastRate * 1.1;
