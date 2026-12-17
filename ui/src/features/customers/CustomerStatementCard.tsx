import { useState } from "react";
import { Link } from "react-router";
import { Download, Printer } from "lucide-react";
import { formatINR } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Field";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useBranches } from "@/features/settings/api";
import type { CustomerLedger } from "@/lib/types";
import { openPrintTab } from "@/lib/print";
import { cn, errorMessage } from "@/lib/utils";
import { downloadCustomerLedger, useCustomerLedger } from "./api";
import { financialYearStart, formatDay, STATEMENT_KIND_LABELS, statementPrintPath, todayInIndia } from "./statement";

// The customer's account: bills, payments, refunds and credit notes with a running balance.
export function CustomerStatementCard({ customerId }: { customerId: string }) {
  const toast = useToast();
  const branches = useBranches(false);
  const [from, setFrom] = useState(financialYearStart);
  const [to, setTo] = useState(todayInIndia);
  const [branchId, setBranchId] = useState("");
  const filters = { from, to, branchId: branchId || undefined };
  const ledger = useCustomerLedger(customerId, filters);

  const download = async (format: "csv" | "xlsx") => {
    try {
      await downloadCustomerLedger(customerId, filters, format);
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Card>
      <CardHeader
        title="Statement"
        subtitle="Bills raise the dues; payments and credit notes lower them."
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              icon={<Download className="size-4" />}
              onClick={() => void download("xlsx")}
            >
              Excel
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void download("csv")}>
              CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Printer className="size-4" />}
              onClick={() => openPrintTab(statementPrintPath(customerId, from, to, filters.branchId))}
            >
              Print / PDF
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-end gap-3 border-b border-border px-6 pb-4">
        <Field label="From">
          {(p) => <Input {...p} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}
        </Field>
        <Field label="To">
          {(p) => <Input {...p} type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />}
        </Field>
        {(branches.data?.length ?? 0) > 1 && (
          <Field label="Branch">
            {(p) => (
              <Select {...p} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">All my branches</option>
                {branches.data?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      {ledger.error ? (
        <div className="p-6">
          <ErrorBanner
            title="Couldn't load the statement"
            message={errorMessage(ledger.error)}
            onRetry={() => ledger.refetch()}
          />
        </div>
      ) : !ledger.data ? (
        <div className="p-6">
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <StatementTable ledger={ledger.data} links />
      )}
    </Card>
  );
}

export function StatementTable({ ledger, links = false }: { ledger: CustomerLedger; links?: boolean }) {
  const money = (v: string) => (Number(v) ? formatINR(v, { exact: true }) : "");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-border">
            {["Date", "Entry", "Billed", "Paid / credited", "Balance"].map((h, i) => (
              <th
                key={h}
                className={cn("eyebrow h-10 px-4 font-semibold text-slate", i >= 2 ? "text-right" : "text-left")}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border bg-canvas">
            <td className="px-4 py-2 text-slate tabular">{formatDay(ledger.from)}</td>
            <td className="px-4 py-2 font-medium" colSpan={3}>
              Opening balance
            </td>
            <td className="px-4 py-2 text-right font-medium tabular">{formatINR(ledger.opening, { exact: true })}</td>
          </tr>
          {ledger.entries.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-8 text-center text-slate">
                Nothing in this period.
              </td>
            </tr>
          )}
          {ledger.entries.map((e) => (
            <tr key={`${e.kind}-${e.id}`} className="border-b border-border break-inside-avoid">
              <td className="px-4 py-2 whitespace-nowrap text-slate tabular">{formatDay(e.date)}</td>
              <td className="px-4 py-2">
                <p className="font-medium text-ink">
                  {STATEMENT_KIND_LABELS[e.kind]}{" "}
                  {e.number &&
                    (links ? (
                      <Link
                        to={`/invoices/${e.invoiceId}`}
                        className="font-mono text-helper text-navy-700 hover:underline"
                      >
                        {e.number}
                      </Link>
                    ) : (
                      <span className="font-mono text-helper">{e.number}</span>
                    ))}
                </p>
                <p className="text-helper text-slate">
                  {e.description}
                  {e.reference && ` · ${e.reference}`}
                </p>
              </td>
              <td className="px-4 py-2 text-right tabular">{money(e.debit)}</td>
              <td className="px-4 py-2 text-right text-success tabular">{money(e.credit)}</td>
              <td className="px-4 py-2 text-right font-medium tabular">{formatINR(e.balance, { exact: true })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border font-semibold">
            <td className="px-4 py-2.5" colSpan={2}>
              Closing balance ({ledger.scope.label})
            </td>
            <td className="px-4 py-2.5 text-right tabular">{formatINR(ledger.totals.debit, { exact: true })}</td>
            <td className="px-4 py-2.5 text-right tabular">{formatINR(ledger.totals.credit, { exact: true })}</td>
            <td className="px-4 py-2.5 text-right tabular">{formatINR(ledger.closing, { exact: true })}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
