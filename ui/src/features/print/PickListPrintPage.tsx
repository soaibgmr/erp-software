import { useParams } from "react-router";
import { formatQty } from "@erp-software/shared";
import { useInvoice } from "@/features/invoices/api";
import { formatDateTime } from "@/lib/utils";
import { PrintShell } from "./PrintShell";

// Pick list for one bill: its parts in shelf/bin order, so whoever fetches them walks the racks once.
// Parts without a bin come last.
export function PickListPrintPage() {
  const { id } = useParams();
  const query = useInvoice(id);
  const inv = query.data;
  const lines = (inv?.lines ?? [])
    .filter((l) => l.kind === "ITEM")
    .sort(
      (a, b) =>
        (a.binLocation ?? "￿").localeCompare(b.binLocation ?? "￿", "en", { numeric: true }) || a.lineNo - b.lineNo,
    );

  return (
    <PrintShell
      size="a5"
      loading={query.isPending}
      error={query.error}
      onRetry={() => query.refetch()}
      toolbar={<span className="text-helper text-slate">Pick list {inv?.number}</span>}
    >
      {inv && (
        <>
          <header className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-section font-semibold">Pick list</h1>
              <p className="text-helper text-slate">
                {inv.branch.name} · bill {inv.number}
              </p>
            </div>
            <div className="text-right text-helper">
              <p className="font-medium">{inv.customerName}</p>
              <p className="text-slate">{formatDateTime(inv.invoiceDate)}</p>
              {inv.vehicleNumber && <p className="text-slate">Vehicle {inv.vehicleNumber}</p>}
            </div>
          </header>
          <table className="w-full border-collapse text-helper">
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th className="py-1.5 pr-2 font-semibold">Bin</th>
                <th className="py-1.5 pr-2 font-semibold">Part</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Qty</th>
                <th className="w-10 py-1.5 text-center font-semibold">✓</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-b border-border break-inside-avoid">
                  <td className="py-2 pr-2 align-top font-mono font-semibold">{l.binLocation ?? "—"}</td>
                  <td className="py-2 pr-2 align-top">
                    <p className="font-medium">{l.description}</p>
                    {l.sku && <p className="font-mono text-slate">{l.sku}</p>}
                  </td>
                  <td className="py-2 pr-2 text-right align-top font-semibold whitespace-nowrap">
                    {formatQty(l.quantity)} {l.unit}
                  </td>
                  <td className="py-2 text-center align-top">
                    <span className="inline-block size-4 border border-ink" aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lines.length && <p className="py-8 text-center text-slate">This bill has no parts to pick.</p>}
        </>
      )}
    </PrintShell>
  );
}
