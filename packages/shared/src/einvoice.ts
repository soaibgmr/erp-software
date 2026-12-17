// GST e-invoice (IRN) and e-way bill: the NIC JSON (schema version 1.1) built from a posted bill,
// plus the rules the app checks before sending it to a GST provider (GSP).

import { checkGstin } from "./india.js";
import type { SupplyType } from "./gst.js";

// E-way bill is needed when goods worth more than this move (inter-state; most states use the same limit).
export const EWAY_BILL_THRESHOLD = 50_000;

// IRN can be cancelled only within 24 hours of generation (NIC rule).
export const IRN_CANCEL_HOURS = 24;

export const IRN_CANCEL_REASONS = {
  "1": "Duplicate",
  "2": "Data entry mistake",
  "3": "Order cancelled",
  "4": "Other",
} as const;
export type IrnCancelReason = keyof typeof IRN_CANCEL_REASONS;

export const TRANSPORT_MODES = ["ROAD", "RAIL", "AIR", "SHIP"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];
const TRANSPORT_MODE_CODE: Record<TransportMode, string> = { ROAD: "1", RAIL: "2", AIR: "3", SHIP: "4" };
export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  ROAD: "Road",
  RAIL: "Rail",
  AIR: "Air",
  SHIP: "Ship",
};

// Unit Quantity Codes the GST portal accepts.
const UQC: Record<string, string> = {
  PCS: "NOS",
  SET: "SET",
  PAIR: "PRS",
  KIT: "KIT",
  LTR: "LTR",
  ML: "MLT",
  KG: "KGS",
  GM: "GMS",
  MTR: "MTR",
  ROLL: "ROL",
  BOX: "BOX",
};
export const uqcFor = (unit: string) => UQC[unit.toUpperCase()] ?? "OTH";

export interface EinvoiceParty {
  gstin: string;
  legalName: string;
  tradeName?: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  stateCode: string;
  phone?: string | null;
  email?: string | null;
}

export interface EinvoiceLineInput {
  description: string;
  hsnSac: string | null;
  isService: boolean;
  unit: string;
  quantity: string; // 3 decimals
  rate: string; // per unit, before GST
  gross: string; // quantity × rate (before discount)
  discount: string;
  taxable: string;
  gstRate: number;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface TransportDetails {
  mode: TransportMode;
  distanceKm: number;
  transporterId?: string | null;
  transporterName?: string | null;
  vehicleNumber?: string | null;
  transportDocNo?: string | null;
  transportDocDate?: string | null; // YYYY-MM-DD
}

export interface EinvoiceInput {
  documentType: "INV" | "CRN";
  number: string;
  date: string; // YYYY-MM-DD
  supplyType: SupplyType;
  seller: EinvoiceParty;
  buyer: EinvoiceParty;
  // Place of supply (state code).
  placeOfSupply: string;
  lines: EinvoiceLineInput[];
  totals: {
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    roundOff: string;
    total: string;
    discount: string;
  };
  transport?: TransportDetails | null;
}

const num = (s: string | number) => Math.round(Number(s) * 100) / 100;
const ddmmyyyy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const trimTo = (s: string | null | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Address lines are 1–100 characters; NIC refuses an empty Addr1.
const party = (p: EinvoiceParty, extra: Record<string, unknown> = {}) => ({
  Gstin: p.gstin,
  LglNm: trimTo(p.legalName, 100),
  ...(p.tradeName && { TrdNm: trimTo(p.tradeName, 100) }),
  Addr1: trimTo(p.address, 100) || trimTo(p.city, 100),
  ...(p.address && p.address.length > 100 && { Addr2: trimTo(p.address.slice(100), 100) }),
  Loc: trimTo(p.city, 50) || trimTo(p.address, 50),
  Pin: Number(p.pincode),
  Stcd: p.stateCode,
  ...(p.phone && { Ph: p.phone.replace(/\D/g, "").slice(-12) }),
  ...(p.email && { Em: trimTo(p.email, 100) }),
  ...extra,
});

// What stops an e-invoice from being accepted; empty = ready to send.
export function einvoiceIssues(input: EinvoiceInput): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  const check = (who: "seller" | "buyer", label: string) => {
    const p = input[who];
    const g = checkGstin(p.gstin ?? "");
    if (!g.valid) issues.push({ path: `${who}.gstin`, message: `${label} GSTIN: ${g.reason}` });
    if (!/^[1-9]\d{5}$/.test(p.pincode ?? ""))
      issues.push({ path: `${who}.pincode`, message: `Add the ${label.toLowerCase()}'s 6-digit PIN code` });
    if (!trimTo(p.address, 100) && !trimTo(p.city, 100))
      issues.push({ path: `${who}.address`, message: `Add the ${label.toLowerCase()}'s address` });
  };
  check("seller", "Your");
  check("buyer", "Customer");
  if (input.seller.gstin && input.seller.gstin === input.buyer.gstin)
    issues.push({ path: "buyer.gstin", message: "The customer's GSTIN is your own" });
  input.lines.forEach((l, i) => {
    if (!/^\d{4,8}$/.test(l.hsnSac ?? ""))
      issues.push({ path: `lines.${i}.hsnSac`, message: `${l.description}: add an HSN/SAC code (4–8 digits)` });
  });
  if (!input.lines.length) issues.push({ path: "lines", message: "The bill has no lines" });
  if (input.transport && !(input.transport.distanceKm >= 0 && input.transport.distanceKm <= 4000))
    issues.push({ path: "transport.distanceKm", message: "Distance must be 0–4000 km" });
  return issues;
}

// The NIC e-invoice JSON (version 1.1). Amounts in rupees with 2 decimals.
export function buildEinvoicePayload(input: EinvoiceInput) {
  const inter = input.supplyType === "INTER_STATE";
  const t = input.transport;
  return {
    Version: "1.1",
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N", IgstOnIntra: "N" },
    DocDtls: { Typ: input.documentType, No: trimTo(input.number, 16), Dt: ddmmyyyy(input.date) },
    SellerDtls: party(input.seller),
    BuyerDtls: party(input.buyer, { Pos: input.placeOfSupply }),
    ItemList: input.lines.map((l, i) => ({
      SlNo: String(i + 1),
      PrdDesc: trimTo(l.description, 300),
      IsServc: l.isService ? "Y" : "N",
      HsnCd: l.hsnSac,
      Qty: Number(Number(l.quantity).toFixed(3)),
      Unit: l.isService ? "OTH" : uqcFor(l.unit),
      UnitPrice: Number(Number(l.rate).toFixed(3)),
      TotAmt: num(l.gross),
      Discount: num(l.discount),
      AssAmt: num(l.taxable),
      GstRt: l.gstRate,
      IgstAmt: inter ? num(l.igst) : 0,
      CgstAmt: inter ? 0 : num(l.cgst),
      SgstAmt: inter ? 0 : num(l.sgst),
      TotItemVal: num(l.total),
    })),
    ValDtls: {
      AssVal: num(input.totals.taxable),
      CgstVal: inter ? 0 : num(input.totals.cgst),
      SgstVal: inter ? 0 : num(input.totals.sgst),
      IgstVal: inter ? num(input.totals.igst) : 0,
      RndOffAmt: num(input.totals.roundOff),
      TotInvVal: num(input.totals.total),
    },
    ...(t && {
      EwbDtls: {
        ...(t.transporterId && { TransId: t.transporterId }),
        ...(t.transporterName && { TransName: trimTo(t.transporterName, 100) }),
        Distance: Math.round(t.distanceKm),
        TransMode: TRANSPORT_MODE_CODE[t.mode],
        ...(t.transportDocNo && { TransDocNo: trimTo(t.transportDocNo, 15) }),
        ...(t.transportDocDate && { TransDocDt: ddmmyyyy(t.transportDocDate) }),
        ...(t.vehicleNumber && { VehNo: t.vehicleNumber.replace(/[\s-]/g, "").toUpperCase(), VehType: "R" }),
      },
    }),
  };
}
export type EinvoicePayload = ReturnType<typeof buildEinvoicePayload>;
