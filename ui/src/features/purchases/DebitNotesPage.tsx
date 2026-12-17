import { useNavigate, useSearchParams } from "react-router";
import { Undo2 } from "lucide-react";
import { formatINR } from "@erp-software/shared";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { DataTable, Pagination, type Column } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/States";
import type { DebitNote } from "@/lib/types";
import { useDebitNotes } from "./api";
import { formatDay } from "./format";
import { PurchasesTabs } from "./PurchasesTabs";

// Goods returned to suppliers (debit notes). Each one opens its bill.
export function DebitNotesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = useDebitNotes({ page });

  const columns: Column<DebitNote>[] = [
    {
      key: "number",
      header: "Number",
      cell: (d) => <span className="font-mono text-helper font-medium text-navy-700">{d.number}</span>,
    },
    {
      key: "date",
      header: "Date",
      cell: (d) => <span className="whitespace-nowrap tabular">{formatDay(d.noteDate)}</span>,
    },
    { key: "supplier", header: "Supplier", cell: (d) => <span className="font-medium">{d.supplier.name}</span> },
    { key: "bill", header: "Against bill", cell: (d) => `${d.bill.number ?? ""} (their ${d.bill.supplierBillNo})` },
    { key: "reason", header: "Reason", cell: (d) => <span className="text-slate">{d.reason}</span> },
    {
      key: "total",
      header: "Amount",
      align: "right",
      cell: (d) => <span className="tabular">{formatINR(d.total, { exact: true })}</span>,
    },
  ];

  return (
    <>
      <PageHeader title="Purchases" description="Goods sent back to suppliers. Stock and what you owe go down." />
      <PurchasesTabs />
      <Card>
        <DataTable
          columns={columns}
          rows={query.data?.data}
          rowKey={(d) => d.id}
          loading={query.isPending}
          error={query.error}
          onRetry={() => query.refetch()}
          onRowClick={(d) => navigate(`/purchases/bills/${d.bill.id}`)}
          empty={
            <EmptyState
              icon={Undo2}
              title="No returns yet"
              description="To send goods back, open the purchase bill and choose Return goods."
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
    </>
  );
}
