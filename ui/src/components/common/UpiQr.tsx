import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { isUpiId, upiPayLink } from "@erp-software/shared";
import { cn } from "@/lib/utils";

// QR code any UPI app can scan to pay the shop (amount and bill number filled in).
export function UpiQr({
  upiId,
  payeeName,
  amount,
  note,
  size = 120,
  className,
  caption = true,
}: {
  upiId: string | null | undefined;
  payeeName: string;
  amount?: number | null;
  note?: string | null;
  size?: number;
  className?: string;
  caption?: boolean;
}) {
  const valid = isUpiId(upiId);
  const link = valid ? upiPayLink({ upiId, payeeName, amount, note }) : null;
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!link) return;
    let live = true;
    QRCode.toDataURL(link, { margin: 1, width: size * 2, errorCorrectionLevel: "M" })
      .then((data) => live && setSrc(data))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [link, size]);

  if (!link || !src) return null;
  return (
    <figure className={cn("inline-flex flex-col items-center gap-1", className)}>
      <img src={src} width={size} height={size} alt={`UPI QR code to pay ${upiId}`} />
      {caption && <figcaption className="text-center text-[10px] leading-tight text-slate">Scan to pay by UPI · {upiId}</figcaption>}
    </figure>
  );
}
