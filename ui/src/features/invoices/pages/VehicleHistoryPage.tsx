import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Car, Search } from "lucide-react";
import { formatINR, formatMobile, formatQty } from "@erp-software/shared";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { Input } from "@/components/ui/Field";
import { EmptyState, ErrorBanner, NoResults, Skeleton } from "@/components/ui/States";
import { useDebounced } from "@/lib/hooks";
import { errorMessage, formatDateTime } from "@/lib/utils";
import { useVehicleHistory } from "../api";
import { InvoicesTabs, InvoiceStatusBadge } from "../components/common";

// What was fitted to a vehicle before: every bill with its number, in all branches you can see.
export function VehicleHistoryPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const debounced = useDebounced(q.trim().toUpperCase());
  const ready = debounced.replace(/[^A-Z0-9]/g, "").length >= 3;
  const query = useVehicleHistory(debounced);
  const bills = ready ? (query.data ?? []) : [];

  const onChange = (value: string) => {
    setQ(value);
    setParams(value.trim() ? { q: value.trim() } : {}, { replace: true });
  };

  return (
    <>
      <PageHeader title="Invoices" description="Bills raised at the counter." />
      <InvoicesTabs />
      <Card>
        <div className="border-b border-border p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
            <Input
              aria-label="Vehicle number"
              placeholder="Vehicle no., e.g. KL 07 CB 4412 or 4412"
              className="pl-9 uppercase"
              autoFocus
              value={q}
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
        </div>
        {!ready ? (
          <EmptyState
            icon={Car}
            title="Find a vehicle's past bills"
            description="Type the vehicle number, or just its last digits, to see every part sold for it."
          />
        ) : query.error ? (
          <div className="p-6">
            <ErrorBanner
              title="Couldn't load the bills"
              message={errorMessage(query.error)}
              onRetry={() => query.refetch()}
            />
          </div>
        ) : query.isPending ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : !bills.length ? (
          <NoResults query={debounced} />
        ) : (
          <ul className="divide-y divide-border">
            {bills.map((b) => (
              <li key={b.id} className="px-6 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">
                      <span className="font-mono">{b.vehicleNumber}</span>
                      <span className="mx-2 text-slate">·</span>
                      <Link to={`/invoices/${b.id}`} className="font-mono text-navy-700 hover:underline">
                        {b.number}
                      </Link>
                    </p>
                    <p className="text-helper text-slate">
                      {formatDateTime(b.invoiceDate)} · {b.branch.name}
                      {b.customerName && ` · ${b.customerName}`}
                      {b.customerMobile && ` · ${formatMobile(b.customerMobile)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <InvoiceStatusBadge status={b.status} />
                    <span className="font-semibold tabular">{formatINR(b.grandTotal, { exact: true })}</span>
                  </div>
                </div>
                <ul className="mt-2 space-y-0.5 text-helper">
                  {b.lines.map((l, i) => (
                    // react-doctor-disable-next-line no-array-index-as-key -- bill lines have no id here and never reorder
                    <li key={i} className="flex justify-between gap-4">
                      <span>
                        {l.description}
                        {l.sku && <span className="ml-2 font-mono text-slate">{l.sku}</span>}
                      </span>
                      <span className="whitespace-nowrap text-slate tabular">
                        {formatQty(l.quantity)} {l.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
