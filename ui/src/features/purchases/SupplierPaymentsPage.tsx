import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { IndianRupee } from "lucide-react";
import { formatINR, PAYMENT_METHOD_LABELS } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import type { SupplierPayment } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useReverseSupplierPayment, useSupplierPayments } from "./api";
import { formatDay } from "./format";
import { PurchasesTabs } from "./PurchasesTabs";

export function SupplierPaymentsPage() {
  const { can, branch } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = useSupplierPayments({ page });
  const reverse = useReverseSupplierPayment();
  const [reversing, setReversing] = useState<SupplierPayment | null>(null);
  const [reason, setReason] = useState("");

  const columns: Column<SupplierPayment>[] = [
    {
      key: "date",
      header: "Paid on",
      cell: (p) => <span className="whitespace-nowrap tabular">{formatDay(p.paidOn)}</span>,
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (p) => (
        <Link to={`/purchases/suppliers/${p.supplier.id}`} className="font-medium text-navy-700 hover:underline">
          {p.supplier.name}
        </Link>
      ),
    },
    {
      key: "mode",
      header: "Paid by",
      cell: (p) => (
        <div>
          <p>{PAYMENT_METHOD_LABELS[p.mode]}</p>
          {p.reference && <p className="text-helper text-slate">{p.reference}</p>}
        </div>
      ),
    },
    {
      key: "bills",
      header: "Bills",
      cell: (p) =>
        p.kind === "REVERSAL" ? (
          <span className="text-slate">{p.note}</span>
        ) : p.allocations.length ? (
          <span className="text-helper text-slate">
            {p.allocations.map((a) => a.number ?? a.supplierBillNo).join(", ")}
          </span>
        ) : (
          <span className="text-helper text-slate">Advance</span>
        ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (p) => (
        <div className="tabular">
          <p className={Number(p.amount) < 0 ? "font-semibold text-danger" : "font-semibold"}>
            {formatINR(p.amount, { exact: true })}
          </p>
          {p.kind == null && Number(p.amount) > Number(p.allocated) && !p.reversed && (
            <p className="text-helper text-slate">
              {formatINR(Number(p.amount) - Number(p.allocated), { exact: true })} advance
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "",
      cell: (p) =>
        p.kind === "REVERSAL" ? (
          <Badge tone="neutral">Reversal</Badge>
        ) : p.reversed ? (
          <Badge tone="danger">Reversed</Badge>
        ) : (
          can("supplier.pay") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                setReason("");
                setReversing(p);
              }}
            >
              Reverse
            </Button>
          )
        ),
    },
  ];

  return (
    <>
      <PageHeader title="Purchases" description={`Money paid to suppliers from ${branch?.name ?? "this branch"}.`} />
      <PurchasesTabs />
      <Card>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(p) => p.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          empty={
            <EmptyState
              icon={IndianRupee}
              title="No payments to suppliers yet"
              description="Record a payment from the supplier's page or from a bill. It settles their oldest bills first."
            />
          }
        />
        <Pagination
          meta={query.data?.meta}
          onPage={(n) =>
            setParams((x) => {
              x.set("page", String(n));
              return x;
            })
          }
        />
      </Card>
      <Modal
        open={Boolean(reversing)}
        onClose={() => setReversing(null)}
        title="Reverse this payment?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setReversing(null)}>
              Keep payment
            </Button>
            <Button
              variant="danger"
              loading={reverse.isPending}
              disabled={!reason.trim()}
              onClick={async () => {
                if (!reversing) return;
                try {
                  await reverse.mutateAsync({ id: reversing.id, reason: reason.trim() });
                  toast({ message: "Payment reversed; its bills are due again" });
                  setReversing(null);
                } catch (err) {
                  toast({ message: errorMessage(err), tone: "error" });
                }
              }}
            >
              Reverse payment
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-body text-slate">
            For a payment entered by mistake or a bounced cheque. A minus entry is added and the bills it paid are due
            again. The original stays in the records.
          </p>
          <Field label="Reason" required>
            {(p) => (
              <Input {...p} autoFocus maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
        </div>
      </Modal>
    </>
  );
}
