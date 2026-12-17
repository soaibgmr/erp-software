import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Download, FilePlus2, IndianRupee, Pencil, Printer } from "lucide-react";
import { formatINR, formatMobile, SUPPLIER_GST_TYPE_LABELS, stateName } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, KpiCard } from "@/components/ui/Card";
import { DescriptionList, PageHeader } from "@/components/ui/Controls";
import { Field, Input, Select } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Modal";
import { Menu } from "@/components/ui/Menu";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useBranches } from "@/features/settings/api";
import type { SupplierLedger } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";
import { downloadSupplierLedger, useDeleteSupplier, useSupplier, useSupplierLedger } from "./api";
import { formatDay, today } from "./format";
import { SupplierOldDuesDialog } from "./SupplierOldDuesDialog";
import { SupplierPaymentDialog } from "./SupplierPaymentDialog";

const KIND_LABEL: Record<SupplierLedger["entries"][number]["kind"], string> = {
  OPENING_BALANCE: "Old dues",
  BILL: "Bill",
  DEBIT_NOTE: "Return",
  PAYMENT: "Payment",
  PAYMENT_REVERSAL: "Payment reversed",
};

const fyStart = () => {
  const t = today();
  const y = Number(t.slice(0, 4));
  return Number(t.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`;
};

export function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can, branch } = useAuth();
  const supplier = useSupplier(id);
  const branches = useBranches(false);
  const remove = useDeleteSupplier();
  const [from, setFrom] = useState(fyStart);
  const [to, setTo] = useState(today);
  const [branchId, setBranchId] = useState<string>("");
  const filters = { from, to, branchId: branchId || undefined };
  const ledger = useSupplierLedger(id, filters);
  const [paying, setPaying] = useState(false);
  const [oldDues, setOldDues] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (supplier.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  if (supplier.error || !supplier.data) {
    return (
      <ErrorBanner
        title="Couldn't load this supplier"
        message={errorMessage(supplier.error)}
        onRetry={() => supplier.refetch()}
      />
    );
  }
  const s = supplier.data;
  const balance = Number(s.balance);

  const download = async (format: "csv" | "xlsx") => {
    try {
      await downloadSupplierLedger(s.id, filters, format);
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/suppliers" className="hover:text-navy-700">
              Suppliers
            </Link>{" "}
            / {s.name}
          </>
        }
        title={s.name}
        badge={!s.isActive && <Badge tone="neutral">Inactive</Badge>}
        description={[s.gstin ?? "Not registered for GST", stateName(s.stateCode), s.mobile && formatMobile(s.mobile)]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            {can("purchase.manage") && s.isActive && (
              <Button
                variant="outline"
                icon={<FilePlus2 className="size-4" />}
                onClick={() => navigate(`/purchases/bills/new?supplierId=${s.id}`)}
              >
                New bill
              </Button>
            )}
            {can("supplier.pay") && (
              <Button variant="accent" icon={<IndianRupee className="size-4" />} onClick={() => setPaying(true)}>
                Pay
              </Button>
            )}
            {can("supplier.manage") && (
              <>
                <Button variant="outline" icon={<Pencil className="size-4" />} onClick={() => navigate("edit")}>
                  Edit
                </Button>
                <Menu
                  items={[
                    { label: "Add old dues", onSelect: () => setOldDues(true) },
                    { label: "Delete supplier", destructive: true, onSelect: () => setDeleting(true) },
                  ]}
                />
              </>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="You owe"
          value={balance > 0 ? formatINR(balance) : "₹0"}
          sub={`${s.openBills} ${s.openBills === 1 ? "bill" : "bills"} due · your branches`}
        />
        <KpiCard
          label="Overdue"
          value={formatINR(s.overdue)}
          sub={`Bills older than ${s.paymentTermsDays} days`}
          badge={Number(s.overdue) > 0 && <Badge tone="danger">Pay soon</Badge>}
        />
        <KpiCard label="Advance with supplier" value={formatINR(s.advance)} sub="Paid or returned, not yet used" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader
            title="Ledger"
            subtitle="Bills raise what you owe; payments and returns lower it."
            actions={
              <div className="flex gap-2 print:hidden">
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
                <Button size="sm" variant="ghost" icon={<Printer className="size-4" />} onClick={() => window.print()}>
                  Print
                </Button>
              </div>
            }
          />
          <div className="flex flex-wrap items-end gap-3 border-b border-border px-6 pb-4 print:hidden">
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
                    <option value="">{branch?.name ?? "This branch"}</option>
                    <option value="all">All my branches</option>
                    {branches.data
                      ?.filter((b) => b.id !== branch?.id)
                      .map((b) => (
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
                title="Couldn't load the ledger"
                message={errorMessage(ledger.error)}
                onRetry={() => ledger.refetch()}
              />
            </div>
          ) : !ledger.data ? (
            <div className="p-6">
              <Skeleton className="h-48 w-full" />
            </div>
          ) : (
            <LedgerTable ledger={ledger.data} />
          )}
        </Card>

        <Card>
          <CardHeader title="Details" />
          <CardBody>
            <DescriptionList
              items={[
                { label: "GST", value: SUPPLIER_GST_TYPE_LABELS[s.gstType] },
                { label: "Contact person", value: s.contactPerson },
                { label: "Phone", value: s.phone },
                { label: "Email", value: s.email },
                { label: "Address", value: [s.address, s.city, s.pincode].filter(Boolean).join(", ") },
                { label: "Pay within", value: `${s.paymentTermsDays} days` },
                { label: "Notes", value: s.notes },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <SupplierPaymentDialog supplier={s} open={paying} onClose={() => setPaying(false)} />
      <SupplierOldDuesDialog supplier={s} open={oldDues} onClose={() => setOldDues(false)} />
      <ConfirmDialog
        open={deleting}
        title={`Delete ${s.name}?`}
        body="Their bills and payments stay in your records. A supplier with bills still due or open orders can't be deleted."
        confirmLabel="Delete supplier"
        loading={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(s.id);
            toast({ message: `${s.name} deleted` });
            navigate("/purchases/suppliers");
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
            setDeleting(false);
          }
        }}
      />
    </>
  );
}

// Bills and old dues link to the bill; returns to the returns list.
const entryLink = (e: SupplierLedger["entries"][number]) =>
  e.kind === "BILL" || e.kind === "OPENING_BALANCE"
    ? `/purchases/bills/${e.id}`
    : e.kind === "DEBIT_NOTE"
      ? "/purchases/returns"
      : null;

function LedgerTable({ ledger }: { ledger: SupplierLedger }) {
  const money = (v: string) => (Number(v) ? formatINR(v, { exact: true }) : "");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-border">
            {["Date", "Entry", "Reference", "Paid / returned", "Billed", "Balance"].map((h, i) => (
              <th
                key={h}
                className={cn("eyebrow h-10 px-4 font-semibold text-slate", i >= 3 ? "text-right" : "text-left")}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border bg-canvas">
            <td className="px-4 py-2 text-slate tabular">{formatDay(ledger.from)}</td>
            <td className="px-4 py-2 font-medium" colSpan={4}>
              Opening balance
            </td>
            <td className="px-4 py-2 text-right font-medium tabular">{formatINR(ledger.opening, { exact: true })}</td>
          </tr>
          {ledger.entries.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-8 text-center text-slate">
                Nothing in this period.
              </td>
            </tr>
          )}
          {ledger.entries.map((e) => (
            <tr key={`${e.kind}-${e.id}`} className="border-b border-border">
              <td className="px-4 py-2 whitespace-nowrap text-slate tabular">{formatDay(e.date)}</td>
              <td className="px-4 py-2">
                <p className="font-medium text-ink">
                  {KIND_LABEL[e.kind]}{" "}
                  {e.number &&
                    (entryLink(e) ? (
                      <Link to={entryLink(e)!} className="font-mono text-helper text-navy-700 hover:underline">
                        {e.number}
                      </Link>
                    ) : (
                      <span className="font-mono text-helper text-navy-700">{e.number}</span>
                    ))}
                </p>
                <p className="text-helper text-slate">{e.description}</p>
              </td>
              <td className="px-4 py-2 text-slate">{e.reference}</td>
              <td className="px-4 py-2 text-right text-success tabular">{money(e.debit)}</td>
              <td className="px-4 py-2 text-right tabular">{money(e.credit)}</td>
              <td className="px-4 py-2 text-right font-medium tabular">{formatINR(e.balance, { exact: true })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border font-semibold">
            <td className="px-4 py-2.5" colSpan={3}>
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
