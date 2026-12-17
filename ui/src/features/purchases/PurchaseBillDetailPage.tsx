import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { IndianRupee, Pencil, Undo2 } from "lucide-react";
import { formatINR, formatQty, stateName } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DescriptionList, PageHeader } from "@/components/ui/Controls";
import { Field, Input } from "@/components/ui/Field";
import { Menu } from "@/components/ui/Menu";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import type { PurchaseBillDetail } from "@/lib/types";
import { cn, errorMessage, formatDateTime } from "@/lib/utils";
import { usePurchaseBill, usePurchaseBillAction } from "./api";
import { DebitNoteDialog } from "./DebitNoteDialog";
import { billBadge, formatDay } from "./format";
import { SupplierPaymentDialog } from "./SupplierPaymentDialog";

export function PurchaseBillDetailPage() {
  const { id } = useParams();
  const query = usePurchaseBill(id);
  if (query.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  if (query.error || !query.data)
    return (
      <ErrorBanner
        title="Couldn't load this bill"
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  return <BillDetail bill={query.data} />;
}

function BillDetail({ bill }: { bill: PurchaseBillDetail }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const action = usePurchaseBillAction(bill.id);
  const [returning, setReturning] = useState(false);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState("");

  const draft = bill.status === "DRAFT";
  const live = !draft && bill.status !== "CANCELLED";
  const isBill = bill.kind === "BILL";
  const canReturn =
    live && isBill && can("purchase.manage") && bill.lines.some((l) => Number(l.stockQty) > Number(l.returnedQty));
  const inter = bill.supplyType === "INTER_STATE";
  const badge = billBadge(bill);
  const m = (v: string) => formatINR(v, { exact: true });

  const run = async (a: Parameters<typeof action.mutateAsync>[0], done: string) => {
    try {
      await action.mutateAsync(a);
      toast({ message: done });
      return true;
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
      return false;
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/bills" className="hover:text-navy-700">
              Purchase bills
            </Link>{" "}
            / {bill.number ?? "Draft"}
          </>
        }
        title={bill.kind === "OPENING_BALANCE" ? `Old dues ${bill.number}` : `Bill ${bill.number ?? "(draft)"}`}
        badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
        description={
          <>
            <Link to={`/purchases/suppliers/${bill.supplier.id}`} className="font-medium text-navy-700 hover:underline">
              {bill.supplier.name}
            </Link>
            {isBill && ` · their bill ${bill.supplierBillNo}`} · {formatDay(bill.billDate)}
          </>
        }
        actions={
          <>
            {draft && can("purchase.manage") && (
              <>
                <Button variant="outline" icon={<Pencil className="size-4" />} onClick={() => navigate("edit")}>
                  Edit draft
                </Button>
                <Button
                  loading={action.isPending}
                  onClick={() => void run({ action: "post" }, "Bill posted; stock added")}
                >
                  Post bill
                </Button>
              </>
            )}
            {canReturn && (
              <Button variant="outline" icon={<Undo2 className="size-4" />} onClick={() => setReturning(true)}>
                Return goods
              </Button>
            )}
            {live && Number(bill.outstanding) > 0 && can("supplier.pay") && (
              <Button variant="accent" icon={<IndianRupee className="size-4" />} onClick={() => setPaying(true)}>
                Pay {formatINR(bill.outstanding)}
              </Button>
            )}
            {can("purchase.manage") && (draft || live) && (
              <Menu
                items={[
                  draft
                    ? { label: "Delete draft", destructive: true, onSelect: () => setDeleting(true) }
                    : { label: "Cancel bill", destructive: true, onSelect: () => setCancelling(true) },
                ]}
              />
            )}
          </>
        }
      />

      {bill.status === "CANCELLED" && (
        <div className="mb-6 rounded-card border border-border bg-canvas p-4 text-body text-slate">
          Cancelled {formatDateTime(bill.cancelledAt)}
          {bill.cancelledBy && ` by ${bill.cancelledBy.name}`}: {bill.cancelReason}. Its stock was taken back out and
          any payment became an advance.
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {isBill && (
            <Card>
              <CardHeader title="Items" subtitle="Cost is per stock unit after discount, with freight spread in." />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-body">
                  <thead>
                    <tr className="border-b border-border">
                      {[
                        "Item",
                        "Qty",
                        "Rate",
                        "Disc",
                        "Taxable",
                        inter ? "IGST" : "CGST + SGST",
                        "Total",
                        "Cost / unit",
                      ].map((h, i) => (
                        <th
                          key={h}
                          className={cn("eyebrow h-10 px-4 font-semibold text-slate", i ? "text-right" : "text-left")}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bill.lines.map((l) => (
                      <tr key={l.id} className="border-b border-border align-top last:border-0">
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/inventory/items/${l.itemId}`}
                            className="font-medium text-ink hover:text-navy-700"
                          >
                            {l.name}
                          </Link>
                          <p className="text-helper text-slate">
                            <span className="font-mono">{l.sku}</span>
                            {l.hsnCode && ` · HSN ${l.hsnCode}`} · GST {Number(l.gstRate)}%
                            {Number(l.returnedQty) > 0 && (
                              <span className="text-warning"> · {formatQty(l.returnedQty)} returned</span>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular">
                          {formatQty(l.quantity)} {l.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular">{m(l.rate)}</td>
                        <td className="px-4 py-2.5 text-right tabular">{Number(l.discount) ? m(l.discount) : "—"}</td>
                        <td className="px-4 py-2.5 text-right tabular">{m(l.taxable)}</td>
                        <td className="px-4 py-2.5 text-right tabular">
                          {m(String(Number(l.cgst) + Number(l.sgst) + Number(l.igst)))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular">{m(l.total)}</td>
                        <td className="px-4 py-2.5 text-right text-slate tabular">
                          {can("cost.view") ? formatINR(Number(l.landedUnitCost).toFixed(2), { exact: true }) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {bill.charges.length > 0 && (
                <CardBody className="border-t border-border">
                  <p className="mb-2 text-body font-medium text-ink">Charges</p>
                  {bill.charges.map((c) => (
                    <p key={c.id} className="flex justify-between text-body text-slate">
                      <span>
                        {c.label} (GST {Number(c.gstRate)}%)
                      </span>
                      <span className="tabular">{m(c.total)}</span>
                    </p>
                  ))}
                </CardBody>
              )}
            </Card>
          )}

          {(bill.settlements.length > 0 || bill.debitNotes.length > 0) && (
            <Card>
              <CardHeader title="Payments and returns" />
              <div className="divide-y divide-border">
                {bill.settlements.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-6 py-3 text-body">
                    <div>
                      <p className="font-medium text-ink">
                        {s.kind === "PAYMENT" ? "Payment" : "Return"} · {s.label}
                      </p>
                      <p className="text-helper text-slate">{formatDay(s.date)}</p>
                    </div>
                    <span className={cn("tabular font-medium", Number(s.amount) < 0 ? "text-danger" : "text-success")}>
                      {m(s.amount)}
                    </span>
                  </div>
                ))}
                {bill.debitNotes.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-6 py-3 text-body">
                    <div>
                      <p className="font-medium text-ink">Debit note {d.number}</p>
                      <p className="text-helper text-slate">
                        {formatDay(d.noteDate)} · {d.reason}
                      </p>
                    </div>
                    <span className="tabular text-slate">{m(d.total)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Amounts" />
            <CardBody>
              <dl className="space-y-1.5 text-body">
                {isBill && (
                  <>
                    <Amount label="Items (after discount)" value={m(bill.itemsTaxable)} />
                    {Number(bill.chargesTaxable) > 0 && <Amount label="Charges" value={m(bill.chargesTaxable)} />}
                    {inter ? (
                      <Amount label="IGST" value={m(bill.igstTotal)} />
                    ) : (
                      <>
                        <Amount label="CGST" value={m(bill.cgstTotal)} />
                        <Amount label="SGST" value={m(bill.sgstTotal)} />
                      </>
                    )}
                    <Amount label="Round off" value={m(bill.roundOff)} />
                  </>
                )}
                <div className="border-t border-border pt-2">
                  <Amount label="Bill total" value={m(bill.grandTotal)} strong />
                </div>
                {Number(bill.paidTotal) > 0 && <Amount label="Paid" value={m(bill.paidTotal)} />}
                {Number(bill.debitedTotal) > 0 && <Amount label="Returned" value={m(bill.debitedTotal)} />}
                {live && <Amount label={bill.overdue ? "Overdue" : "To pay"} value={m(bill.outstanding)} strong />}
              </dl>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Due date", value: formatDay(bill.dueDate) },
                  { label: "Supplier GSTIN", value: bill.supplierGstin ?? "Not registered" },
                  { label: "Supplier state", value: stateName(bill.supplierState) ?? bill.supplierState },
                  {
                    label: "GST claim (ITC)",
                    value: isBill ? (bill.itcEligible ? "Can be claimed" : "Not claimable") : "—",
                  },
                  {
                    label: "Purchase order",
                    value: bill.purchaseOrder && (
                      <Link to={`/purchases/orders/${bill.purchaseOrder.id}`} className="text-navy-700 hover:underline">
                        {bill.purchaseOrder.number}
                      </Link>
                    ),
                  },
                  { label: "Entered by", value: bill.createdBy?.name },
                  {
                    label: "Posted",
                    value:
                      bill.postedAt &&
                      `${formatDateTime(bill.postedAt)}${bill.postedBy ? ` by ${bill.postedBy.name}` : ""}`,
                  },
                  { label: "Note", value: bill.note },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </div>

      <DebitNoteDialog bill={bill} open={returning} onClose={() => setReturning(false)} />
      <SupplierPaymentDialog supplier={bill.supplier} billId={bill.id} open={paying} onClose={() => setPaying(false)} />
      <ConfirmDialog
        open={deleting}
        title="Delete this draft?"
        body="The draft is removed. Nothing was added to stock yet."
        confirmLabel="Delete draft"
        loading={action.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          if (await run({ action: "delete" }, "Draft deleted")) navigate("/purchases/bills");
          else setDeleting(false);
        }}
      />
      <Modal
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancel ${bill.number}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelling(false)}>
              Keep bill
            </Button>
            <Button
              variant="danger"
              loading={action.isPending}
              disabled={!reason.trim()}
              onClick={async () => {
                if (await run({ action: "cancel", reason: reason.trim() }, `${bill.number} cancelled`))
                  setCancelling(false);
              }}
            >
              Cancel bill
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-body text-slate">
            Its goods are taken back out of stock. Anything already paid on it stays with {bill.supplier.name} as an
            advance. A bill with returned goods can't be cancelled.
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

function Amount({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong ? "font-semibold text-ink" : "text-slate")}>
      <dt>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}
