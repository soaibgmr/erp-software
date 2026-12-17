import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ClipboardCheck, Plus } from "lucide-react";
import type { StockCountStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { EmptyState, NoResults } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import type { StockCount } from "@/lib/types";
import { errorMessage, formatDateTime } from "@/lib/utils";
import { useCatalog, useStartStockCount, useStockCounts } from "../api";
import { InventoryTabs } from "../components/common";
import { stockCountStatusBadge } from "../components/format";

const STATUS_FILTERS: { value: StockCountStatus | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "COUNTING", label: "Counting" },
  { value: "POSTED", label: "Posted" },
  { value: "CANCELLED", label: "Cancelled" },
];

const scopeText = (c: StockCount) =>
  [c.category?.name, c.binPrefix && `Rack ${c.binPrefix}…`].filter(Boolean).join(" · ") || "Whole branch";

// Stock audit: count the shelf (whole branch, a category or a rack) and correct the system's stock.
export function StockCountsPage() {
  const navigate = useNavigate();
  const { can, branch } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const status = (params.get("status") as StockCountStatus | null) ?? undefined;
  const query = useStockCounts({ page, status });
  const [starting, setStarting] = useState(false);

  const setParam = (key: string, value: string | undefined) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      if (key !== "page") p.delete("page");
      return p;
    });

  const columns: Column<StockCount>[] = [
    {
      key: "number",
      header: "Number",
      cell: (c) => <span className="font-mono text-helper font-medium text-navy-700">{c.number}</span>,
    },
    {
      key: "date",
      header: "Started",
      cell: (c) => <span className="whitespace-nowrap text-slate">{formatDateTime(c.createdAt)}</span>,
    },
    { key: "scope", header: "What is counted", cell: (c) => scopeText(c) },
    {
      key: "progress",
      header: "Counted",
      align: "right",
      cell: (c) => (
        <span className="tabular">
          {c.countedCount} / {c.lineCount}
        </span>
      ),
    },
    {
      key: "diff",
      header: "Differences",
      align: "right",
      cell: (c) => <span className={c.differenceCount ? "text-danger tabular" : "tabular"}>{c.differenceCount}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => <Badge tone={stockCountStatusBadge[c.status].tone}>{stockCountStatusBadge[c.status].label}</Badge>,
    },
    { key: "by", header: "Started by", cell: (c) => <span className="text-slate">{c.createdBy?.name ?? "—"}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Inventory"
        description={branch ? `Parts, stock and labour for ${branch.name}.` : "Parts, stock and labour services."}
        actions={
          can("inventory.manage") && (
            <Button icon={<Plus className="size-4" />} onClick={() => setStarting(true)}>
              Start stock count
            </Button>
          )
        }
      />
      <InventoryTabs />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          {STATUS_FILTERS.map((f) => (
            <Chip key={f.label} selected={status === f.value} onClick={() => setParam("status", f.value)}>
              {f.label}
            </Chip>
          ))}
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(c) => c.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={(c) => navigate(`/inventory/stock-counts/${c.id}`)}
          empty={
            status ? (
              <NoResults hint="No stock counts have this status." onClear={() => setParams({})} />
            ) : (
              <EmptyState
                icon={ClipboardCheck}
                title="No stock counts yet"
                description="Count one rack or category at a time. The differences you find correct the stock in one go."
                action={can("inventory.manage") && <Button onClick={() => setStarting(true)}>Start stock count</Button>}
              />
            )
          }
        />
        <Pagination meta={query.data?.meta} onPage={(p) => setParam("page", String(p))} />
      </Card>
      {starting && <StartCountDialog onClose={() => setStarting(false)} />}
    </>
  );
}

function StartCountDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const categories = useCatalog("categories");
  const start = useStartStockCount();
  const [categoryId, setCategoryId] = useState("");
  const [binPrefix, setBinPrefix] = useState("");
  const [includeZero, setIncludeZero] = useState(false);
  const [note, setNote] = useState("");

  return (
    <Modal open onClose={onClose} title="Start stock count" size="md">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const count = await start.mutateAsync({
              categoryId: categoryId || null,
              binPrefix: binPrefix.trim() || null,
              includeZero,
              note: note.trim() || null,
            });
            toast({ message: `Stock count ${count.number} started with ${count.lineCount} items` });
            navigate(`/inventory/stock-counts/${count.id}`);
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
        }}
      >
        <p className="text-body text-slate">
          Leave both empty to count the whole branch. Today&apos;s stock is noted now; sales made while you count are
          kept.
        </p>
        <Field label="Category">
          {(p) => (
            <Select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Rack" helper="Racks starting with this, e.g. R2 counts R2-A, R2-B…">
          {(p) => <Input {...p} maxLength={40} value={binPrefix} onChange={(e) => setBinPrefix(e.target.value)} />}
        </Field>
        <Checkbox
          label="Also list items with no stock"
          description="To find parts on the shelf that the system shows as zero."
          checked={includeZero}
          onChange={(e) => setIncludeZero(e.target.checked)}
        />
        <Field label="Note">
          {(p) => <Textarea {...p} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={start.isPending}>
            Start count
          </Button>
        </div>
      </form>
    </Modal>
  );
}
