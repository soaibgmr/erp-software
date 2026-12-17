import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ScanLine } from "lucide-react";
import { formatQty } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { Input } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Modal";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api-client";
import type { ItemSearchResult, StockCountDetail, StockCountLine } from "@/lib/types";
import { cn, errorMessage, formatDateTime } from "@/lib/utils";
import { useFinishStockCount, useSaveCounts, useStockCount } from "../api";
import { SignedQty } from "../components/common";
import { stockCountStatusBadge } from "../components/format";
import { findCountLine, lineMatches, type CountFilter } from "../stock-count-utils";

const FILTERS: { value: CountFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Not counted" },
  { value: "diff", label: "Differences" },
];

export function StockCountDetailPage() {
  const { id } = useParams();
  const query = useStockCount(id);
  if (query.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <ErrorBanner
        title="Couldn't load the stock count"
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  }
  return <CountSheet count={query.data} />;
}

function CountSheet({ count }: { count: StockCountDetail }) {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const save = useSaveCounts(count.id);
  const finish = useFinishStockCount(count.id);
  const [filter, setFilter] = useState<CountFilter>("all");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<"post" | "cancel" | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const editable = count.status === "COUNTING" && can("inventory.manage");

  const saveLine = async (itemId: string, countedQty: number | null) => {
    try {
      await save.mutateAsync([{ itemId, countedQty }]);
      setDrafts((d) => {
        const { [itemId]: _done, ...rest } = d;
        return rest;
      });
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    }
  };

  const commit = (line: StockCountLine) => {
    const raw = drafts[line.itemId];
    if (raw === undefined) return;
    const value = raw.trim() === "" ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      toast({ message: `Enter a quantity of 0 or more for ${line.name}`, tone: "error" });
      return;
    }
    if (value === (line.countedQty == null ? null : Number(line.countedQty))) {
      setDrafts(({ [line.itemId]: _same, ...rest }) => rest);
      return;
    }
    void saveLine(line.itemId, value);
  };

  // A scan adds one piece to the item's count (count each piece as you pick it up); an item not yet
  // in the count is added.
  const onScan = async (code: string) => {
    const line = findCountLine(count.lines, code);
    if (line) {
      await saveLine(line.itemId, Number(line.countedQty ?? 0) + 1);
      setSearch("");
      inputs.current.get(line.itemId)?.scrollIntoView({ block: "center" });
      return;
    }
    try {
      const item = await api.get<ItemSearchResult>(`/items/by-barcode/${encodeURIComponent(code)}`);
      await saveLine(item.id, 1);
      toast({ message: `${item.name} was not in this count: added with 1 counted` });
      setSearch("");
    } catch (err) {
      const message = err instanceof ApiError && err.status === 404 ? `No item has barcode ${code}` : errorMessage(err);
      toast({ message, tone: "error" });
    }
  };

  const rows = count.lines.filter((l) => lineMatches(l, filter, search));
  const badge = stockCountStatusBadge[count.status];

  return (
    <>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/inventory" className="hover:text-navy-700">
              Inventory
            </Link>{" "}
            /{" "}
            <Link to="/inventory/stock-counts" className="hover:text-navy-700">
              Stock count
            </Link>{" "}
            / {count.number}
          </>
        }
        title={`Stock count ${count.number}`}
        badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
        description={
          [
            count.category?.name ?? "All categories",
            count.binPrefix ? `racks ${count.binPrefix}…` : "all racks",
            `started ${formatDateTime(count.createdAt)}`,
          ].join(" · ") + (count.note ? ` · ${count.note}` : "")
        }
        actions={
          editable && (
            <div className="flex gap-2">
              <Button variant="danger-outline" onClick={() => setConfirm("cancel")}>
                Cancel count
              </Button>
              <Button onClick={() => setConfirm("post")} disabled={!count.countedCount}>
                Finish and correct stock
              </Button>
            </div>
          )
        }
      />

      {count.adjustment && (
        <p className="mb-4 text-body text-slate">
          Stock corrected through adjustment{" "}
          <Link
            to={`/inventory/adjustments/${count.adjustment.id}`}
            className="font-medium text-navy-600 hover:underline"
          >
            {count.adjustment.number}
          </Link>
          {count.adjustment.status === "PENDING" && " (waiting for a manager's approval)"}.
        </p>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          {editable && (
            <div className="w-full sm:w-80">
              <Input
                aria-label="Scan or search"
                placeholder="Scan a barcode, or type to search"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && search.trim()) {
                    e.preventDefault();
                    void onScan(search.trim());
                  }
                }}
              />
            </div>
          )}
          {!editable && (
            <div className="w-full sm:w-80">
              <Input
                aria-label="Search"
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
          <div className="flex gap-2">
            {FILTERS.map((f) => (
              <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
                {f.label}
              </Chip>
            ))}
          </div>
          <span className="ml-auto text-helper text-slate tabular">
            {count.countedCount} of {count.lineCount} counted · {count.differenceCount} differ
          </span>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={ScanLine} title="Nothing to show" description="No items match this filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead>
                <tr className="border-b border-border text-left text-helper text-slate">
                  <th className="px-4 py-2 font-medium">Rack</th>
                  <th className="px-4 py-2 font-medium">Item</th>
                  <th className="px-4 py-2 text-right font-medium">In system</th>
                  <th className="w-36 px-4 py-2 text-right font-medium">Counted</th>
                  <th className="px-4 py-2 text-right font-medium">Difference</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr
                    key={l.itemId}
                    className={cn("border-b border-border last:border-0", l.countedQty == null && "bg-canvas")}
                  >
                    <td className="px-4 py-2 text-slate">{l.binLocation ?? "—"}</td>
                    <td className="px-4 py-2">
                      <p className="font-medium text-ink">{l.name}</p>
                      <p className="font-mono text-helper text-slate">{l.sku}</p>
                    </td>
                    <td className="px-4 py-2 text-right tabular">
                      {formatQty(l.expectedQty)} {l.unit.toLowerCase()}
                    </td>
                    <td className="px-4 py-2">
                      {editable ? (
                        <Input
                          ref={(el) => {
                            if (el) inputs.current.set(l.itemId, el);
                            else inputs.current.delete(l.itemId);
                          }}
                          aria-label={`Counted ${l.name}`}
                          inputMode="decimal"
                          align="right"
                          placeholder="—"
                          value={drafts[l.itemId] ?? (l.countedQty == null ? "" : formatQty(l.countedQty))}
                          onChange={(e) => setDrafts((d) => ({ ...d, [l.itemId]: e.target.value }))}
                          onBlur={() => commit(l)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commit(l);
                              const next = rows[rows.indexOf(l) + 1];
                              if (next) inputs.current.get(next.itemId)?.focus();
                            }
                          }}
                        />
                      ) : (
                        <span className="block text-right tabular">
                          {l.countedQty == null ? "—" : formatQty(l.countedQty)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {l.differenceQty == null ? (
                        <span className="text-slate">—</span>
                      ) : (
                        <SignedQty value={l.differenceQty} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirm === "post"}
        title="Finish the count?"
        body={
          <>
            {count.differenceCount
              ? `${count.differenceCount} item(s) differ from the system. They are corrected through one stock adjustment.`
              : "Everything counted matches the system; no stock changes."}{" "}
            {count.lineCount - count.countedCount > 0 &&
              `${count.lineCount - count.countedCount} item(s) not counted are left as they are.`}
          </>
        }
        confirmLabel="Finish and correct stock"
        destructive={false}
        loading={finish.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            const done = await finish.mutateAsync("post");
            setConfirm(null);
            toast({
              message: done.adjustment
                ? `Stock corrected through adjustment ${done.adjustment.number}`
                : "Count finished: no differences",
            });
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
        }}
      />
      <ConfirmDialog
        open={confirm === "cancel"}
        title="Cancel this count?"
        body="The counts are kept for reference, but no stock is changed."
        confirmLabel="Cancel count"
        loading={finish.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await finish.mutateAsync("cancel");
            setConfirm(null);
            navigate("/inventory/stock-counts");
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
        }}
      />
    </>
  );
}
