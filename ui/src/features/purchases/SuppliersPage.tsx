import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Plus, Search, Truck } from "lucide-react";
import { formatINR, formatMobile } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Field";
import { EmptyState, NoResults } from "@/components/ui/States";
import { useDebounced } from "@/lib/hooks";
import type { Supplier } from "@/lib/types";
import { useSuppliers } from "./api";
import { PurchasesTabs } from "./PurchasesTabs";

export function SuppliersPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const withDues = params.get("dues") === "1";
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

  const query = useSuppliers({
    page,
    search: debounced || undefined,
    withDues: withDues || undefined,
    sort: withDues ? "balance" : "name",
  });

  const columns: Column<Supplier>[] = [
    {
      key: "name",
      header: "Supplier",
      cell: (s) => (
        <div className="min-w-0">
          <p className="font-medium text-navy-700">
            {s.name}
            {!s.isActive && (
              <Badge tone="neutral" className="ml-2">
                Inactive
              </Badge>
            )}
          </p>
          <p className="text-helper text-slate">{[s.city, s.gstin ?? "Not registered"].filter(Boolean).join(" · ")}</p>
        </div>
      ),
    },
    {
      key: "mobile",
      header: "Mobile",
      cell: (s) => <span className="tabular whitespace-nowrap">{s.mobile ? formatMobile(s.mobile) : "—"}</span>,
    },
    { key: "terms", header: "Pay within", align: "right", cell: (s) => `${s.paymentTermsDays} days` },
    { key: "bills", header: "Bills due", align: "right", cell: (s) => s.openBills || "—" },
    {
      key: "balance",
      header: "We owe",
      align: "right",
      cell: (s) => {
        const b = Number(s.balance);
        if (b === 0) return <span className="text-muted">—</span>;
        if (b < 0) return <span className="text-success tabular">Advance {formatINR(-b)}</span>;
        return (
          <div className="tabular">
            <p className="font-semibold text-ink">{formatINR(b)}</p>
            {Number(s.overdue) > 0 && <p className="text-helper text-danger">{formatINR(s.overdue)} overdue</p>}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Suppliers, their bills and what you owe them."
        actions={
          can("supplier.manage") && (
            <Button icon={<Plus className="size-4" />} onClick={() => navigate("/purchases/suppliers/new")}>
              New supplier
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
              aria-label="Search suppliers"
              className="pl-9"
              placeholder="Search by name, GSTIN, mobile or city"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Chip
            selected={withDues}
            onClick={() =>
              setParams((p) => {
                if (withDues) p.delete("dues");
                else p.set("dues", "1");
                p.delete("page");
                return p;
              })
            }
          >
            Only with dues
          </Chip>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(s) => s.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={(s) => navigate(`/purchases/suppliers/${s.id}`)}
          empty={
            debounced || withDues ? (
              <NoResults
                query={debounced}
                onClear={() => {
                  setSearch("");
                  setParams({});
                }}
              />
            ) : (
              <EmptyState
                icon={Truck}
                title="No suppliers yet"
                description="Add the distributors and dealers you buy parts from. Their GSTIN decides CGST + SGST or IGST on purchase bills."
                action={
                  can("supplier.manage") && (
                    <Button onClick={() => navigate("/purchases/suppliers/new")}>New supplier</Button>
                  )
                }
              />
            )
          }
        />
        <Pagination
          meta={query.data?.meta}
          onPage={(p) =>
            setParams((x) => {
              x.set("page", String(p));
              return x;
            })
          }
        />
      </Card>
    </>
  );
}
