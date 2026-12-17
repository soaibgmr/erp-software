import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { FileText, Plus, Search } from "lucide-react";
import { formatINR, type PurchaseBillStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Field";
import { EmptyState, NoResults } from "@/components/ui/States";
import { useDebounced } from "@/lib/hooks";
import type { PurchaseBill } from "@/lib/types";
import { usePurchaseBills } from "./api";
import { billBadge, formatDay } from "./format";
import { PurchasesTabs } from "./PurchasesTabs";

type StatusFilter = PurchaseBillStatus | "OPEN" | "OVERDUE";

const FILTERS: { value: StatusFilter | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "OPEN", label: "To pay" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "PAID", label: "Paid" },
  { value: "DRAFT", label: "Drafts" },
  { value: "CANCELLED", label: "Cancelled" },
];

export function PurchaseBillsPage() {
  const navigate = useNavigate();
  const { can, branch } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const status = (params.get("status") as StatusFilter | null) ?? undefined;
  const [search, setSearch] = useState(() => params.get("search") ?? "");
  const debounced = useDebounced(search.trim());

  useEffect(() => {
    setParams(
      (p) => {
        if (debounced !== (p.get("search") ?? "")) p.delete("page");
        if (debounced) p.set("search", debounced);
        else p.delete("search");
        return p;
      },
      { replace: true },
    );
  }, [debounced, setParams]);

  const query = usePurchaseBills({ page, status, search: debounced || undefined });

  const setParam = (key: string, value: string | undefined) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      if (key !== "page") p.delete("page");
      return p;
    });

  const columns: Column<PurchaseBill>[] = [
    {
      key: "number",
      header: "Bill",
      cell: (b) => (
        <div>
          <p className="font-mono text-helper font-medium text-navy-700">{b.number ?? "Draft"}</p>
          <p className="text-helper text-slate">
            {b.kind === "OPENING_BALANCE" ? "Old dues" : `Their no. ${b.supplierBillNo}`}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Bill date",
      cell: (b) => <span className="whitespace-nowrap tabular">{formatDay(b.billDate)}</span>,
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (b) => <span className="font-medium text-ink">{b.supplier.name}</span>,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (b) => <span className="tabular">{formatINR(b.grandTotal, { exact: true })}</span>,
    },
    {
      key: "due",
      header: "To pay",
      align: "right",
      cell: (b) =>
        Number(b.outstanding) > 0 && b.status !== "DRAFT" ? (
          <div className="tabular">
            <p className="font-semibold">{formatINR(b.outstanding, { exact: true })}</p>
            <p className="text-helper text-slate">by {formatDay(b.dueDate)}</p>
          </div>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      cell: (b) => {
        const badge = billBadge(b);
        return <Badge tone={badge.tone}>{badge.label}</Badge>;
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchases"
        description={`Supplier bills for ${branch?.name ?? "this branch"}. Posting a bill adds its goods to stock.`}
        actions={
          can("purchase.manage") && (
            <Button icon={<Plus className="size-4" />} onClick={() => navigate("/purchases/bills/new")}>
              New purchase bill
            </Button>
          )
        }
      />
      <PurchasesTabs />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
            <Input
              aria-label="Search bills"
              className="pl-9"
              placeholder="Search by our no., their bill no. or supplier"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Chip key={f.label} selected={status === f.value} onClick={() => setParam("status", f.value)}>
                {f.label}
              </Chip>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(b) => b.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={(b) => navigate(`/purchases/bills/${b.id}`)}
          empty={
            status || debounced ? (
              <NoResults
                query={debounced}
                onClear={() => {
                  setSearch("");
                  setParams({});
                }}
              />
            ) : (
              <EmptyState
                icon={FileText}
                title="No purchase bills yet"
                description="Enter each supplier bill when the goods arrive. Stock, average cost and what you owe update when you post it."
                action={
                  can("purchase.manage") && (
                    <Button onClick={() => navigate("/purchases/bills/new")}>New purchase bill</Button>
                  )
                }
              />
            )
          }
        />
        <Pagination meta={query.data?.meta} onPage={(p) => setParam("page", String(p))} />
      </Card>
    </>
  );
}
