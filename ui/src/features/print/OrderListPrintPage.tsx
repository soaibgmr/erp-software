import { formatQty } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { useOrderList } from "@/features/inventory/api";
import { formatDate } from "@/lib/utils";
import { PrintShell } from "./PrintShell";

// The branch's order list on A4, to hand or send to a supplier. Loads up to 500 rows (the API's page limit).
export function OrderListPrintPage() {
  const { branch } = useAuth();
  const query = useOrderList({ page: 1, limit: 500 });
  const rows = query.data?.data ?? [];
  const total = query.data?.meta?.total ?? 0;

  return (
    <PrintShell
      size="a4"
      loading={query.isPending}
      error={query.error}
      onRetry={() => query.refetch()}
      toolbar={<span className="text-helper text-slate">Order list · {total} items</span>}
    >
      <div className="-mx-[12mm] -mt-[12mm] mb-6 h-1 bg-yellow-500 print:mx-0 print:mt-0" aria-hidden />
      <header className="mb-6 flex items-end justify-between gap-6">
        <div>
          <h1 className="text-section font-semibold">Order list</h1>
          <p className="text-helper text-slate">{branch?.name}</p>
        </div>
        {query.dataUpdatedAt > 0 && (
          <p className="text-helper text-slate">{formatDate(new Date(query.dataUpdatedAt).toISOString())}</p>
        )}
      </header>

      {rows.length ? (
        <table className="w-full border-collapse text-helper">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-1.5 pr-2 font-semibold">#</th>
              <th className="py-1.5 pr-2 font-semibold">Item</th>
              <th className="py-1.5 pr-2 font-semibold">Brand</th>
              <th className="py-1.5 pr-2 text-right font-semibold">Available</th>
              <th className="py-1.5 pr-2 text-right font-semibold">Order qty</th>
              <th className="py-1.5 font-semibold">Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-border break-inside-avoid">
                <td className="py-1.5 pr-2 align-top text-slate">{i + 1}</td>
                <td className="py-1.5 pr-2 align-top">
                  <p className="font-medium">{r.name}</p>
                  <p className="font-mono text-slate">
                    {r.sku}
                    {r.oemPartNo && ` · ${r.oemPartNo}`}
                  </p>
                </td>
                <td className="py-1.5 pr-2 align-top">{r.brandName ?? ""}</td>
                <td className="py-1.5 pr-2 text-right align-top">{formatQty(r.available)}</td>
                <td className="py-1.5 pr-2 text-right align-top font-semibold whitespace-nowrap">
                  {formatQty(r.quantity)} {r.unit}
                </td>
                <td className="py-1.5 align-top">{r.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="py-12 text-center text-slate">Nothing to order.</p>
      )}
      {total > rows.length && (
        <p className="mt-4 text-helper text-slate">
          Showing the first {rows.length} of {total} items. Download Excel for the full list.
        </p>
      )}
    </PrintShell>
  );
}
