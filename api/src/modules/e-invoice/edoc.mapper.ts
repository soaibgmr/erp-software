import { toDateOnly } from "../../common/date-only";
import type { TransportMode } from "@erp-software/shared";
import type { EdocDto, EdocRow } from "./edoc.types";

export const SANDBOX_PROVIDER = "sandbox";

export function toEdocDto(r: EdocRow | null | undefined): EdocDto | null {
  if (!r) return null;
  return {
    provider: r.provider,
    test: r.provider === SANDBOX_PROVIDER,
    einvoiceStatus: r.einvoiceStatus,
    irn: r.irn,
    ackNo: r.ackNo,
    ackDate: r.ackDate,
    signedQr: r.signedQr,
    irnCancelledAt: r.irnCancelledAt,
    irnCancelReason: r.irnCancelReason,
    transport: r.transportMode
      ? {
          mode: r.transportMode as TransportMode,
          distanceKm: r.distanceKm ?? 0,
          transporterId: r.transporterId,
          transporterName: r.transporterName,
          vehicleNumber: r.vehicleNumber,
          transportDocNo: r.transportDocNo,
          transportDocDate: r.transportDocDate ? toDateOnly(r.transportDocDate) : null,
        }
      : null,
    ewbNo: r.ewbNo,
    ewbDate: r.ewbDate,
    ewbValidUntil: r.ewbValidUntil,
  };
}
