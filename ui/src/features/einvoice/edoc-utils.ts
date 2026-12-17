import { EWAY_BILL_THRESHOLD, IRN_CANCEL_HOURS } from "@erp-software/shared";
import type { InvoiceDetail, InvoiceEdoc } from "@/lib/types";

// An e-invoice can be cancelled on the GST portal only within 24 hours of its acknowledgement.
export function irnCancellable(edoc: InvoiceEdoc | null | undefined, now = Date.now()): boolean {
  if (edoc?.einvoiceStatus !== "GENERATED" || !edoc.ackDate) return false;
  return now - new Date(edoc.ackDate).getTime() <= IRN_CANCEL_HOURS * 3_600_000;
}

// Bills that may need an e-invoice (to a GSTIN) or an e-way bill (goods worth more than ₹50,000).
export function needsEdocCard(inv: InvoiceDetail): boolean {
  if (inv.edoc) return true;
  if (inv.kind !== "SALE" || inv.status === "CANCELLED") return false;
  return Boolean(inv.customerGstin) || Number(inv.grandTotal) > EWAY_BILL_THRESHOLD;
}

// The GST portal's field paths ("buyer.pincode") as words the counter understands.
const FIELD_WORDS: Record<string, string> = {
  "seller.gstin": "Your GSTIN (Settings → Business or the branch)",
  "seller.legalName": "Your legal name (Settings → Business)",
  "seller.address": "Your address (Settings → Business or the branch)",
  "seller.city": "Your city (Settings → Business or the branch)",
  "seller.pincode": "Your PIN code (Settings → Business or the branch)",
  "seller.stateCode": "Your state (Settings → Business or the branch)",
  "buyer.gstin": "Customer's GSTIN",
  "buyer.legalName": "Customer's name",
  "buyer.address": "Customer's address",
  "buyer.city": "Customer's city",
  "buyer.pincode": "Customer's PIN code",
};

export function fieldWords(path: string): string {
  if (FIELD_WORDS[path]) return FIELD_WORDS[path];
  const line = /^lines\.(\d+)\.(\w+)/.exec(path);
  if (line) return `Item line ${Number(line[1]) + 1} (${line[2] === "hsnSac" ? "HSN code" : line[2]})`;
  return path;
}
