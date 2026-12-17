import { useParams } from "react-router";
import { formatINR, formatQty, stateName } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { usePurchaseOrder } from "@/features/purchases/api";
import { formatDay } from "@/features/purchases/format";
import { PrintShell } from "./PrintShell";

// A purchase order on A4, to hand over or send to the supplier.
export function PurchaseOrderPrintPage() {
  const { id } = useParams();
  const { me, branch } = useAuth();
  const query = usePurchaseOrder(id);
  const po = query.data;

  return (
    <PrintShell
      size="a4"
      loading={query.isPending}
      error={query.error}
      onRetry={() => query.refetch()}
      toolbar={<span className="text-helper text-slate">Purchase order {po?.number}</span>}
    >
      {po && (
        <>
          <div className="-mx-[12mm] -mt-[12mm] mb-6 h-1 bg-yellow-500 print:mx-0 print:mt-0" aria-hidden />
          <header className="mb-6 flex items-start justify-between gap-6">
            <div>
              <h1 className="text-section font-semibold">{me?.business.name}</h1>
              <p className="text-helper text-slate">{branch?.name}</p>
            </div>
            <div className="text-right">
              <p className="text-section font-semibold">Purchase order</p>
              <p className="font-mono text-helper">{po.number}</p>
              <p className="text-helper text-slate">Date {formatDay(po.orderDate)}</p>
              {po.expectedDate && <p className="text-helper text-slate">Needed by {formatDay(po.expectedDate)}</p>}
            </div>
          </header>
          <section className="mb-6 rounded-card border border-border p-3 text-helper">
            <p className="text-slate">To</p>
            <p className="font-semibold">{po.supplier.name}</p>
            {po.supplierAddress && <p>{po.supplierAddress}</p>}
            <p>
              {[po.supplierGstin && `GSTIN ${po.supplierGstin}`, stateName(po.supplierStateCode), po.supplierMobile]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </section>
          <table className="w-full border-collapse text-helper">
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th className="py-1.5 pr-2 font-semibold">#</th>
                <th className="py-1.5 pr-2 font-semibold">Item</th>
                <th className="py-1.5 pr-2 font-semibold">Brand</th>
                <th className="py-1.5 pr-2 font-semibold">HSN</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Quantity</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Rate</th>
                <th className="py-1.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {po.lines.map((l) => (
                <tr key={l.id} className="border-b border-border break-inside-avoid">
                  <td className="py-1.5 pr-2 align-top text-slate">{l.lineNo}</td>
                  <td className="py-1.5 pr-2 align-top">
                    <p className="font-medium">{l.name}</p>
                    <p className="font-mono text-slate">
                      {l.sku}
                      {l.oemPartNo && ` · ${l.oemPartNo}`}
                    </p>
                  </td>
                  <td className="py-1.5 pr-2 align-top">{l.brandName ?? ""}</td>
                  <td className="py-1.5 pr-2 align-top">{l.hsnCode ?? ""}</td>
                  <td className="py-1.5 pr-2 text-right align-top font-semibold whitespace-nowrap">
                    {formatQty(l.quantity)} {l.unit}
                  </td>
                  <td className="py-1.5 pr-2 text-right align-top">
                    {Number(l.rate) ? formatINR(l.rate, { exact: true }) : ""}
                  </td>
                  <td className="py-1.5 text-right align-top">
                    {Number(l.rate) ? formatINR(Number(l.quantity) * Number(l.rate), { exact: true }) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
            {Number(po.estimatedTotal) > 0 && (
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={6} className="py-2 pr-2 text-right">
                    Estimated total (before GST)
                  </td>
                  <td className="py-2 text-right">{formatINR(po.estimatedTotal, { exact: true })}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {po.note && <p className="mt-6 text-helper">Note: {po.note}</p>}
          <p className="mt-16 text-right text-helper text-slate">Authorised signatory</p>
        </>
      )}
    </PrintShell>
  );
}
