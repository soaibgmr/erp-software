import { useParams, useSearchParams } from "react-router";
import { formatINR, formatMobile } from "@erp-software/shared";
import { useCustomerLedger } from "@/features/customers/api";
import { StatementTable } from "@/features/customers/CustomerStatementCard";
import { formatDay } from "@/features/customers/statement";
import { useBusiness } from "@/features/settings/api";
import { PrintShell } from "./PrintShell";

// A4 statement of account for a customer; "Save as PDF" in the print dialog gives the PDF.
export function CustomerStatementPrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const filters = {
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    branchId: params.get("branchId") ?? undefined,
  };
  const query = useCustomerLedger(id, filters);
  const business = useBusiness();
  const l = query.data;
  const b = business.data;

  return (
    <PrintShell
      size="a4"
      loading={query.isPending}
      error={query.error}
      onRetry={() => query.refetch()}
      toolbar={<span className="text-helper text-slate">Statement · {l?.customer.name}</span>}
    >
      {l && (
        <>
          <div className="-mx-[12mm] -mt-[12mm] mb-6 h-1 bg-yellow-500 print:mx-0 print:mt-0" aria-hidden />
          <header className="mb-6 flex items-start justify-between gap-6">
            <div>
              <h1 className="text-section font-semibold">{b?.tradeName || b?.legalName}</h1>
              <p className="text-helper text-slate">
                {[b?.address, b?.city, b?.pincode].filter(Boolean).join(", ")}
                {b?.gstin && <> · GSTIN {b.gstin}</>}
              </p>
              {b?.phone && <p className="text-helper text-slate">{b.phone}</p>}
            </div>
            <div className="text-right">
              <p className="text-body font-semibold">Statement of account</p>
              <p className="text-helper text-slate">
                {formatDay(l.from)} to {formatDay(l.to)}
              </p>
            </div>
          </header>
          <section className="mb-6 flex items-end justify-between gap-6 rounded-card border border-border p-4">
            <div className="text-helper">
              <p className="text-body font-semibold">{l.customer.name}</p>
              <p>{formatMobile(l.customer.mobile)}</p>
              {l.customer.address && <p className="text-slate">{l.customer.address}</p>}
              {l.customer.gstin && <p className="text-slate">GSTIN {l.customer.gstin}</p>}
            </div>
            <div className="text-right">
              <p className="eyebrow text-slate">Balance due</p>
              <p className="text-section font-semibold tabular">{formatINR(l.closing, { exact: true })}</p>
            </div>
          </section>
          <StatementTable ledger={l} />
          <p className="mt-6 text-helper text-slate">
            A negative balance means you have paid more than your bills (an advance with us).
          </p>
        </>
      )}
    </PrintShell>
  );
}
