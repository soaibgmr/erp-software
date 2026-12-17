import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { TRANSPORT_MODE_LABELS } from "@erp-software/shared";
import type { InvoiceEdoc } from "@/lib/types";
import { formatDate, formatDateTime } from "@/lib/utils";
import { BoxLabel } from "./PrintShell";

// The signed QR code from the GST portal (the e-invoice's proof); any GST verification app can scan it.
function SignedQr({ value, size }: { value: string; size: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: "L" })
      .then((data) => live && setSrc(data))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt="E-invoice QR code" /> : null;
}

// A4/A5: IRN, ack, e-way bill and transport, with the signed QR. Nothing when the bill has neither document.
export function EdocPrintBlock({ edoc }: { edoc: InvoiceEdoc | null | undefined }) {
  if (!edoc) return null;
  const irn = edoc.einvoiceStatus === "GENERATED" ? edoc : null;
  const t = edoc.transport;
  if (!irn && !edoc.ewbNo) return null;
  return (
    <section className="mt-4 flex items-start justify-between gap-4 rounded-input border border-border p-3 text-helper">
      <div className="min-w-0 space-y-0.5">
        <BoxLabel>{irn ? "E-invoice" : "E-way bill"}</BoxLabel>
        {edoc.test && <p className="font-semibold text-danger">TEST ONLY · not registered on the GST portal</p>}
        {irn?.irn && (
          <p className="text-slate">
            IRN <span className="font-mono break-all text-ink">{irn.irn}</span>
          </p>
        )}
        {irn?.ackNo && (
          <p className="text-slate">
            Ack no. <span className="text-ink">{irn.ackNo}</span>
            {irn.ackDate && ` · ${formatDateTime(irn.ackDate)}`}
          </p>
        )}
        {edoc.ewbNo && (
          <p className="text-slate">
            E-way bill <span className="font-semibold text-ink">{edoc.ewbNo}</span>
            {edoc.ewbDate && ` · ${formatDate(edoc.ewbDate)}`}
            {edoc.ewbValidUntil && ` · valid till ${formatDateTime(edoc.ewbValidUntil)}`}
          </p>
        )}
        {t && (
          <p className="text-slate">
            {TRANSPORT_MODE_LABELS[t.mode]} · {t.distanceKm} km
            {t.vehicleNumber && ` · Vehicle ${t.vehicleNumber}`}
            {t.transporterName && ` · ${t.transporterName}`}
            {t.transportDocNo && ` · Doc ${t.transportDocNo}`}
          </p>
        )}
      </div>
      {irn?.signedQr && <SignedQr value={irn.signedQr} size={110} />}
    </section>
  );
}
