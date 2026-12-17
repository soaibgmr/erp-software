import type { EinvoicePayload, TransportDetails } from "@erp-software/shared";
import type { EwbResult, GstinLookup, IrnResult } from "../edoc.types";

// A GST Suvidha Provider (GSP) that talks to the IRP / e-way bill portal on the shop's behalf.
// Adapters for real GSPs implement this; the app only ever calls these methods.
export interface IGspProvider {
  readonly name: string;
  // false: no provider connected; every call explains that.
  readonly connected: boolean;
  generateIrn(sellerGstin: string, payload: EinvoicePayload): Promise<IrnResult>;
  cancelIrn(sellerGstin: string, irn: string, reasonCode: string, remark: string): Promise<{ cancelledAt: Date }>;
  // E-way bill for a bill that already has an IRN (part B: transport).
  generateEwbByIrn(sellerGstin: string, irn: string, transport: TransportDetails): Promise<EwbResult>;
  // Taxpayer details from the GST portal; null when unavailable.
  lookupGstin(gstin: string): Promise<GstinLookup | null>;
}
