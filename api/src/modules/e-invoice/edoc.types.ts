import type { EinvoicePayload, EwayBillInput, IrnCancel, TransportMode } from "@erp-software/shared";

export type CancelIrnDto = IrnCancel;
export type SaveEwayBillDto = EwayBillInput;

// The bill's e-invoice (IRN) and e-way bill, as shown and printed.
export interface EdocDto {
  provider: string | null;
  // Made with the sandbox provider: not registered with the GST portal, not valid for filing.
  test: boolean;
  einvoiceStatus: "GENERATED" | "CANCELLED" | null;
  irn: string | null;
  ackNo: string | null;
  ackDate: Date | null;
  signedQr: string | null;
  irnCancelledAt: Date | null;
  irnCancelReason: string | null;
  transport: {
    mode: TransportMode;
    distanceKm: number;
    transporterId: string | null;
    transporterName: string | null;
    vehicleNumber: string | null;
    transportDocNo: string | null;
    transportDocDate: string | null;
  } | null;
  ewbNo: string | null;
  ewbDate: Date | null;
  ewbValidUntil: Date | null;
}

export interface EdocRow {
  invoiceId: string;
  provider: string | null;
  einvoiceStatus: "GENERATED" | "CANCELLED" | null;
  irn: string | null;
  ackNo: string | null;
  ackDate: Date | null;
  signedQr: string | null;
  irnCancelledAt: Date | null;
  irnCancelReason: string | null;
  transportMode: string | null;
  distanceKm: number | null;
  transporterId: string | null;
  transporterName: string | null;
  vehicleNumber: string | null;
  transportDocNo: string | null;
  transportDocDate: Date | null;
  ewbNo: string | null;
  ewbDate: Date | null;
  ewbValidUntil: Date | null;
}

export type EdocWrite = Partial<Omit<EdocRow, "invoiceId">> & { updatedById: string };

// ---------- GST provider (GSP) ----------

export interface IrnResult {
  irn: string;
  ackNo: string;
  ackDate: Date;
  signedQr: string;
  // Set when the e-way bill was made together with the IRN (transport details sent).
  ewb?: EwbResult | null;
}

export interface EwbResult {
  ewbNo: string;
  ewbDate: Date;
  ewbValidUntil: Date | null;
}

export interface GstinLookup {
  legalName: string;
  tradeName: string | null;
  // As the GST portal reports it: "Active", "Cancelled", "Suspended"…
  status: string;
}

export interface GstinCheckDto {
  gstin: string;
  valid: boolean;
  reason: string | null;
  stateCode: string | null;
  stateName: string | null;
  // From the GST portal through the provider; null when no provider is connected.
  portal: GstinLookup | null;
}

export type { EinvoicePayload };
