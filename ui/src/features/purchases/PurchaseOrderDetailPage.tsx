import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Download, PackageCheck, Printer, Send } from "lucide-react";
import {
  formatINR,
  formatQty,
  OPEN_PURCHASE_ORDER_STATUSES,
  PURCHASE_BILL_STATUS_LABELS,
  type PurchaseBillStatus,
} from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DescriptionList, PageHeader } from "@/components/ui/Controls";
import { Menu } from "@/components/ui/Menu";
import { ConfirmDialog } from "@/components/ui/Modal";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { cn, errorMessage, formatDateTime } from "@/lib/utils";
import { downloadPurchaseOrder, usePurchaseOrder, usePurchaseOrderAction } from "./api";
import { formatDay, orderBadge } from "./format";

export function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const query = usePurchaseOrder(id);
  const action = usePurchaseOrderAction(id ?? "");
  const [confirm, setConfirm] = useState<"close" | "cancel" | null>(null);

  if (query.isPending) return <Skeleton className="h-96 w-full rounded-card" />;
  if (query.error || !query.data)
    return (
      <ErrorBanner
        title="Couldn't load this order"
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const po = query.data;
  const open = (OPEN_PURCHASE_ORDER_STATUSES as readonly string[]).includes(po.status);
  const received = po.lines.some((l) => Number(l.receivedQty) > 0);
  const manage = can("purchase.manage");
  const badge = orderBadge(po.status);

  const run = async (a: "send" | "close" | "cancel", done: string) => {
    try {
      await action.mutateAsync(a);
      toast({ message: done });
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    }
    setConfirm(null);
  };

  return (
    <>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/orders" className="hover:text-navy-700">
              Purchase orders
            </Link>{" "}
            / {po.number}
          </>
        }
        title={`Purchase order ${po.number}`}
        badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
        description={
          <>
            <Link to={`/purchases/suppliers/${po.supplier.id}`} className="font-medium text-navy-700 hover:underline">
              {po.supplier.name}
            </Link>{" "}
            · {formatDay(po.orderDate)}
          </>
        }
        actions={
          <>
            <Button
              variant="ghost"
              icon={<Printer className="size-4" />}
              onClick={() => window.open(`/print/purchase-order/${po.id}`, "_blank")}
            >
              Print
            </Button>
            <Button
              variant="ghost"
              icon={<Download className="size-4" />}
              onClick={() =>
                downloadPurchaseOrder(po.id).catch((err: unknown) =>
                  toast({ message: errorMessage(err), tone: "error" }),
                )
              }
            >
              Excel
            </Button>
            {manage && po.status === "DRAFT" && (
              <Button
                variant="outline"
                icon={<Send className="size-4" />}
                loading={action.isPending}
                onClick={() => void run("send", `${po.number} marked as sent`)}
              >
                Mark as sent
              </Button>
            )}
            {manage && open && (
              <Button
                icon={<PackageCheck className="size-4" />}
                onClick={() => navigate(`/purchases/bills/new?poId=${po.id}`)}
              >
                Receive goods
              </Button>
            )}
            {manage && open && (
              <Menu
                items={[
                  ...(!received ? [{ label: "Edit order", onSelect: () => navigate("edit") }] : []),
                  { label: "Close (stop waiting)", onSelect: () => setConfirm("close") },
                  ...(!received
                    ? [{ label: "Cancel order", destructive: true, onSelect: () => setConfirm("cancel") }]
                    : []),
                ]}
              />
            )}
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader title="Items" />
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead>
                <tr className="border-b border-border">
                  {["Item", "Ordered", "Received", "Pending", "Rate"].map((h, i) => (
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
                {po.lines.map((l) => (
                  <tr key={l.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-ink">{l.name}</p>
                      <p className="text-helper text-slate">
                        <span className="font-mono">{l.sku}</span>
                        {l.brandName && ` · ${l.brandName}`}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">
                      {formatQty(l.quantity)} {l.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">{formatQty(l.receivedQty)}</td>
                    <td
                      className={cn(
                        "px-4 py-2.5 text-right tabular",
                        Number(l.pendingQty) > 0 && open && "font-semibold text-warning",
                      )}
                    >
                      {formatQty(l.pendingQty)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">
                      {Number(l.rate) ? formatINR(l.rate, { exact: true }) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Expected by", value: formatDay(po.expectedDate) },
                  {
                    label: "Estimated value",
                    value: Number(po.estimatedTotal) ? formatINR(po.estimatedTotal, { exact: true }) : null,
                  },
                  { label: "Sent", value: po.sentAt && formatDateTime(po.sentAt) },
                  { label: "Created by", value: po.createdBy?.name },
                  { label: "Note", value: po.note },
                ]}
              />
            </CardBody>
          </Card>
          {po.bills.length > 0 && (
            <Card>
              <CardHeader title="Bills against this order" />
              <div className="divide-y divide-border">
                {po.bills.map((b) => (
                  <Link
                    key={b.id}
                    to={`/purchases/bills/${b.id}`}
                    className="flex justify-between px-6 py-3 text-body hover:bg-canvas"
                  >
                    <span>
                      <span className="font-medium text-navy-700">{b.number ?? "Draft"}</span>
                      <span className="text-slate"> · their {b.supplierBillNo}</span>
                    </span>
                    <span className="text-slate">
                      {PURCHASE_BILL_STATUS_LABELS[b.status as PurchaseBillStatus] ?? b.status}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "close" ? `Close ${po.number}?` : `Cancel ${po.number}?`}
        body={
          confirm === "close"
            ? "You stop waiting for the pending quantities. Bills already received stay."
            : "The order is cancelled. Nothing has arrived against it."
        }
        confirmLabel={confirm === "close" ? "Close order" : "Cancel order"}
        destructive={confirm === "cancel"}
        loading={action.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run(confirm!, confirm === "close" ? `${po.number} closed` : `${po.number} cancelled`)}
      />
    </>
  );
}
