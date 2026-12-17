import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Plus, Search, ShieldCheck } from "lucide-react";
import { formatMobile, type WarrantyClaimStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Chip, PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Field";
import { EmptyState, NoResults } from "@/components/ui/States";
import { cleanSerial } from "@/features/pos/serials";
import { useDebounced } from "@/lib/hooks";
import type { SerialUnit, WarrantyClaim } from "@/lib/types";
import { useClaims, useSerialLookup } from "./api";
import { claimBadge, formatDay, serialBadge } from "./format";
import { NewClaimDialog } from "./NewClaimDialog";

const FILTERS: { value: WarrantyClaimStatus | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "SENT_TO_SUPPLIER", label: "Sent to supplier" },
  { value: "REPLACED", label: "Replaced" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CLOSED", label: "Closed" },
];

export function WarrantyPage() {
  const navigate = useNavigate();
  const { can, branch } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const status = (params.get("status") as WarrantyClaimStatus | null) ?? undefined;
  const [serial, setSerial] = useState("");
  const [claimFor, setClaimFor] = useState<SerialUnit | null>(null);
  const q = useDebounced(cleanSerial(serial), 300);
  const lookup = useSerialLookup(q);
  const claims = useClaims({ page, status });

  const columns: Column<WarrantyClaim>[] = [
    {
      key: "number",
      header: "Claim",
      cell: (c) => <span className="font-mono text-helper font-medium text-navy-700">{c.number}</span>,
    },
    {
      key: "date",
      header: "Date",
      cell: (c) => <span className="whitespace-nowrap tabular">{formatDay(c.createdAt)}</span>,
    },
    { key: "item", header: "Item", cell: (c) => <span className="font-medium">{c.item.name}</span> },
    { key: "serial", header: "Serial no.", cell: (c) => <span className="font-mono">{c.serial.serial}</span> },
    { key: "customer", header: "Customer", cell: (c) => c.customer?.name ?? "—" },
    {
      key: "warranty",
      header: "Warranty",
      cell: (c) => (c.inWarranty ? <Badge tone="success">In warranty</Badge> : <Badge tone="warning">Ended</Badge>),
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => {
        const b = claimBadge(c.status);
        return <Badge tone={b.tone}>{b.label}</Badge>;
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Warranty"
        description={`Check a battery's warranty by its serial number and track claims at ${branch?.name ?? "this branch"}.`}
      />

      <Card className="mb-6">
        <CardHeader title="Warranty check" subtitle="Scan or type the serial number printed on the unit." />
        <CardBody>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
            <Input
              aria-label="Serial number"
              autoFocus
              value={serial}
              placeholder="Serial number"
              className="pl-9 font-mono uppercase"
              onChange={(e) => setSerial(e.target.value)}
            />
          </div>
          {q.length >= 2 && lookup.data && lookup.data.length === 0 && (
            <p className="mt-3 text-body text-slate">No unit with serial number {q} was found.</p>
          )}
          {lookup.data?.map((u) => {
            const b = serialBadge(u.status);
            const open = u.claims.find((c) => c.status === "OPEN" || c.status === "SENT_TO_SUPPLIER");
            return (
              <div key={u.id} className="mt-4 rounded-card border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-card font-semibold text-ink">{u.serial}</span>
                  <Badge tone={b.tone}>{b.label}</Badge>
                  {u.inWarranty === true && <Badge tone="success">In warranty till {formatDay(u.warrantyUntil)}</Badge>}
                  {u.inWarranty === false && <Badge tone="danger">Warranty ended {formatDay(u.warrantyUntil)}</Badge>}
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-body sm:grid-cols-2">
                  <Info label="Item" value={`${u.item.name} (${u.item.sku})`} />
                  <Info
                    label="Customer"
                    value={u.customer ? `${u.customer.name} · ${formatMobile(u.customer.mobile)}` : "—"}
                  />
                  <Info
                    label="Bill"
                    value={
                      u.invoice ? (
                        <Link to={`/invoices/${u.invoice.id}`} className="text-navy-700 hover:underline">
                          {u.invoice.number} · {formatDay(u.invoice.invoiceDate)}
                        </Link>
                      ) : (
                        "—"
                      )
                    }
                  />
                  {u.replacesSerial && <Info label="Replacement for" value={u.replacesSerial} />}
                </dl>
                <div className="mt-3 flex gap-2">
                  {open ? (
                    <Button variant="outline" size="sm" onClick={() => navigate(`/warranty/claims/${open.id}`)}>
                      Open claim {open.number}
                    </Button>
                  ) : (
                    can("warranty.manage") &&
                    u.status === "SOLD" && (
                      <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setClaimFor(u)}>
                        New warranty claim
                      </Button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          {FILTERS.map((f) => (
            <Chip
              key={f.label}
              selected={status === f.value}
              onClick={() =>
                setParams((p) => {
                  if (f.value) p.set("status", f.value);
                  else p.delete("status");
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
          rows={claims.data?.data}
          rowKey={(c) => c.id}
          loading={claims.isPending}
          error={claims.error}
          onRetry={() => claims.refetch()}
          onRowClick={(c) => navigate(`/warranty/claims/${c.id}`)}
          empty={
            status ? (
              <NoResults hint="No claims with this status." onClear={() => setParams({})} />
            ) : (
              <EmptyState
                icon={ShieldCheck}
                title="No warranty claims yet"
                description="Check a serial number above and open a claim when a customer brings a unit back."
              />
            )
          }
        />
        <Pagination
          meta={claims.data?.meta}
          onPage={(n) =>
            setParams((x) => {
              x.set("page", String(n));
              return x;
            })
          }
        />
      </Card>

      <NewClaimDialog
        unit={claimFor}
        onClose={() => setClaimFor(null)}
        onCreated={(id) => {
          setClaimFor(null);
          navigate(`/warranty/claims/${id}`);
        }}
      />
    </>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-slate">{label}</dt>
      <dd className="min-w-0 text-ink">{value}</dd>
    </div>
  );
}
