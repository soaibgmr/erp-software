import { useNavigate, useSearchParams } from "react-router";
import { ClipboardList, Plus } from "lucide-react";
import { formatINR, type PurchaseOrderStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { EmptyState, NoResults } from "@/components/ui/States";
import type { PurchaseOrder } from "@/lib/types";
import { usePurchaseOrders } from "./api";
import { formatDay, orderBadge } from "./format";
import { PurchasesTabs } from "./PurchasesTabs";

const FILTERS: { value: PurchaseOrderStatus | "OPEN" | undefined; label: string }[] = [
  { value: "OPEN", label: "Waiting" },
  { value: undefined, label: "All" },
  { value: "RECEIVED", label: "Received" },
  { value: "CLOSED", label: "Closed" },
  { value: "CANCELLED", label: "Cancelled" },
];

export function PurchaseOrdersPage() {
  const navigate = useNavigate();
  const { can, branch } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  // Default: orders still waiting for goods.
  const raw = params.get("status");
  const status = raw === "ALL" ? undefined : ((raw as PurchaseOrderStatus | "OPEN" | null) ?? "OPEN");
  const query = usePurchaseOrders({ page, status });

  const columns: Column<PurchaseOrder>[] = [
    {
      key: "number",
      header: "Order",
      cell: (o) => <span className="font-mono text-helper font-medium text-navy-700">{o.number}</span>,
    },
    {
      key: "date",
      header: "Date",
      cell: (o) => <span className="whitespace-nowrap tabular">{formatDay(o.orderDate)}</span>,
    },
    { key: "supplier", header: "Supplier", cell: (o) => <span className="font-medium">{o.supplier.name}</span> },
    {
      key: "expected",
      header: "Expected by",
      cell: (o) => <span className="tabular">{formatDay(o.expectedDate)}</span>,
    },
    { key: "lines", header: "Items", align: "right", cell: (o) => o.lineCount },
    {
      key: "value",
      header: "Estimated value",
      align: "right",
      cell: (o) => (Number(o.estimatedTotal) ? <span className="tabular">{formatINR(o.estimatedTotal)}</span> : "—"),
    },
    {
      key: "status",
      header: "Status",
      cell: (o) => {
        const b = orderBadge(o.status);
        return <Badge tone={b.tone}>{b.label}</Badge>;
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchases"
        description={`Orders sent to suppliers from ${branch?.name ?? "this branch"}. Goods are received with a purchase bill.`}
        actions={
          can("purchase.manage") && (
            <>
              <Button variant="outline" onClick={() => navigate("/inventory/order-list")}>
                From order list
              </Button>
              <Button icon={<Plus className="size-4" />} onClick={() => navigate("/purchases/orders/new")}>
                New purchase order
              </Button>
            </>
          )
        }
      />
      <PurchasesTabs />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          {FILTERS.map((f) => (
            <Chip
              key={f.label}
              selected={status === f.value}
              onClick={() =>
                setParams((p) => {
                  p.set("status", f.value ?? "ALL");
                  p.delete("page");
                  return p;
                })
              }
            >
              {f.label}
            </Chip>
          ))}
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(o) => o.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={(o) => navigate(`/purchases/orders/${o.id}`)}
          empty={
            raw ? (
              <NoResults hint="No orders with this status." onClear={() => setParams({})} />
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No orders waiting"
                description="Pick items on the order list and create a purchase order, or start one here."
                action={
                  can("purchase.manage") && (
                    <Button onClick={() => navigate("/purchases/orders/new")}>New purchase order</Button>
                  )
                }
              />
            )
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
    </>
  );
}
