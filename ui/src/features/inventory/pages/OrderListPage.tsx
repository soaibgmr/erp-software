import { useState } from "react";
import { useNavigate } from "react-router";
import { ClipboardList, Download, Plus, Printer, Search, ShoppingCart } from "lucide-react";
import { formatQty } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Field";
import { Menu } from "@/components/ui/Menu";
import { ConfirmDialog } from "@/components/ui/Modal";
import { EmptyState, NoResults } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { OrderFromListDialog } from "@/features/purchases/OrderFromListDialog";
import { api } from "@/lib/api-client";
import { useDebounced } from "@/lib/hooks";
import type { OrderListItem } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useOrderList, useRemoveFromOrderList } from "../api";
import { InventoryTabs } from "../components/common";
import { OrderListDialog } from "../components/OrderListDialog";
import type { OrderListTarget } from "../components/order-list";

// Items this branch needs to order: added automatically when they run out (or fall to their minimum),
// or by hand. Printable and downloadable to send to a supplier.
export function OrderListPage() {
  const navigate = useNavigate();
  const { can, branch } = useAuth();
  const toast = useToast();
  const manage = can("inventory.manage");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const query = useOrderList({ page, search: debounced || undefined });
  const remove = useRemoveFromOrderList();
  const [target, setTarget] = useState<OrderListTarget | null>(null);
  const [removing, setRemoving] = useState<OrderListItem | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const total = query.data?.meta?.total ?? 0;

  const downloadExcel = async () => {
    setDownloading(true);
    try {
      const file = await api.download("/order-list", { format: "xlsx", search: debounced || undefined });
      toast({ message: `${file} downloaded` });
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    } finally {
      setDownloading(false);
    }
  };

  const columns: Column<OrderListItem>[] = [
    {
      key: "item",
      header: "Item",
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-medium text-navy-700">{r.name}</p>
          <p className="text-helper text-slate">
            <span className="font-mono">{r.sku}</span>
            {r.brandName && ` · ${r.brandName}`}
            {r.oemPartNo && ` · ${r.oemPartNo}`}
          </p>
        </div>
      ),
    },
    {
      key: "available",
      header: "Available",
      align: "right",
      cell: (r) => (
        <span className={Number(r.available) <= 0 ? "font-semibold text-danger" : undefined}>
          {formatQty(r.available)}
        </span>
      ),
    },
    {
      key: "min",
      header: "Min",
      align: "right",
      cell: (r) => (Number(r.minLevel) ? formatQty(r.minLevel) : <span className="text-muted">—</span>),
    },
    {
      key: "qty",
      header: "Order qty",
      align: "right",
      cell: (r) => (
        <span className="font-semibold whitespace-nowrap text-ink">
          {formatQty(r.quantity)} <span className="font-normal text-slate">{r.unit}</span>
        </span>
      ),
    },
    { key: "note", header: "Note", cell: (r) => r.note ?? <span className="text-muted">—</span> },
    {
      key: "added",
      header: "Added",
      cell: (r) =>
        r.source === "AUTO" ? (
          <Badge tone="warning">Ran out</Badge>
        ) : (
          <span className="whitespace-nowrap">{r.addedBy?.name ?? "By hand"}</span>
        ),
    },
    ...(manage
      ? [
          {
            key: "actions",
            header: "",
            align: "right" as const,
            cell: (r: OrderListItem) => (
              <Menu
                items={[
                  { label: "Edit quantity or note", onSelect: () => setTarget({ row: r }) },
                  { label: "Open item", onSelect: () => navigate(`/inventory/items/${r.itemId}`) },
                  { label: "Remove from list", destructive: true, onSelect: () => setRemoving(r) },
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Inventory"
        description={`Items to order for ${branch?.name ?? "this branch"}.`}
        actions={
          <>
            <Button
              variant="outline"
              icon={<Printer className="size-4" />}
              disabled={!total}
              onClick={() => navigate("/print/order-list")}
            >
              Print
            </Button>
            <Button
              variant="outline"
              icon={<Download className="size-4" />}
              disabled={!total}
              loading={downloading}
              loadingText="Downloading…"
              onClick={() => void downloadExcel()}
            >
              Download Excel
            </Button>
            {manage && (
              <Button icon={<Plus className="size-4" />} onClick={() => setTarget({})}>
                Add item
              </Button>
            )}
            {can("purchase.manage") && (
              <Button
                variant="outline"
                icon={<ShoppingCart className="size-4" />}
                disabled={!total}
                onClick={() => setOrdering(true)}
              >
                Create purchase order
              </Button>
            )}
          </>
        }
      />
      <InventoryTabs />
      <Card>
        <div className="flex flex-wrap items-center gap-4 border-b border-border p-4">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
            <Input
              aria-label="Search the order list"
              placeholder="Search name, SKU, OEM no. or brand"
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {total > 0 && (
            <p className="text-helper text-slate">
              {total} item{total === 1 ? "" : "s"} to order
            </p>
          )}
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(r) => r.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={manage ? (r) => setTarget({ row: r }) : undefined}
          empty={
            debounced ? (
              <NoResults
                query={debounced}
                onClear={() => {
                  setSearch("");
                  setPage(1);
                }}
              />
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="Nothing to order"
                description="Items are added here when they run out or fall to their minimum stock. You can also add items by hand."
                action={manage && <Button onClick={() => setTarget({})}>Add item</Button>}
              />
            )
          }
        />
        <Pagination meta={query.data?.meta} onPage={setPage} />
      </Card>

      <OrderListDialog target={target} onClose={() => setTarget(null)} />
      <OrderFromListDialog open={ordering} onClose={() => setOrdering(false)} />

      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ${removing?.name}?`}
        body="Take it off the order list, for example once you have ordered it. If it runs out again, it comes back."
        cancelLabel="Keep it"
        confirmLabel="Remove"
        loading={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(removing!.id);
            toast({ message: `${removing!.name} removed from the order list` });
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
          setRemoving(null);
        }}
      />
    </>
  );
}
