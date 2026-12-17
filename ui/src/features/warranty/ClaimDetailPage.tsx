import { useState } from "react";
import { Link, useParams } from "react-router";
import { formatMobile } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DescriptionList, PageHeader } from "@/components/ui/Controls";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { errorMessage, formatDateTime } from "@/lib/utils";
import { useClaim } from "./api";
import { ClaimActionDialog, type ClaimDialogKind } from "./ClaimActionDialog";
import { claimBadge, formatDay, OPEN_CLAIM_STATUSES } from "./format";

export function ClaimDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const query = useClaim(id);
  const [dialog, setDialog] = useState<ClaimDialogKind | null>(null);

  if (query.isPending) return <Skeleton className="h-96 w-full rounded-card" />;
  if (query.error || !query.data)
    return (
      <ErrorBanner
        title="Couldn't load this claim"
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const c = query.data;
  const badge = claimBadge(c.status);
  const open = OPEN_CLAIM_STATUSES.includes(c.status);
  const manage = can("warranty.manage");

  return (
    <>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/warranty" className="hover:text-navy-700">
              Warranty
            </Link>{" "}
            / {c.number}
          </>
        }
        title={`Warranty claim ${c.number}`}
        badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
        description={`${c.item.name} · serial ${c.serial.serial}`}
        actions={
          manage && (
            <>
              {c.status === "OPEN" && (
                <Button variant="outline" onClick={() => setDialog("send")}>
                  Sent to supplier
                </Button>
              )}
              {open && (
                <>
                  <Button variant="danger-outline" onClick={() => setDialog("reject")}>
                    Reject
                  </Button>
                  <Button onClick={() => setDialog("replace")}>Give replacement</Button>
                </>
              )}
              {(c.status === "REPLACED" || c.status === "REJECTED") && (
                <Button variant="outline" onClick={() => setDialog("close")}>
                  Close claim
                </Button>
              )}
            </>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Unit and customer" />
          <CardBody>
            <DescriptionList
              items={[
                { label: "Item", value: `${c.item.name} (${c.item.sku})` },
                { label: "Serial number", value: <span className="font-mono">{c.serial.serial}</span> },
                {
                  label: "Warranty",
                  value: c.warrantyUntil
                    ? `${c.inWarranty ? "In warranty" : "Ended"} · till ${formatDay(c.warrantyUntil)}`
                    : "No warranty",
                },
                {
                  label: "Customer",
                  value: c.customer ? (
                    <Link to={`/customers/${c.customer.id}`} className="text-navy-700 hover:underline">
                      {c.customer.name} · {formatMobile(c.customer.mobile)}
                    </Link>
                  ) : (
                    "—"
                  ),
                },
                {
                  label: "Bill",
                  value: c.invoice ? (
                    <Link to={`/invoices/${c.invoice.id}`} className="text-navy-700 hover:underline">
                      {c.invoice.number} · {formatDay(c.invoice.invoiceDate)}
                    </Link>
                  ) : (
                    "—"
                  ),
                },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Claim" />
          <CardBody>
            <DescriptionList
              items={[
                { label: "Complaint", value: c.complaint },
                ...(c.outOfWarrantyReason ? [{ label: "Claimed after warranty", value: c.outOfWarrantyReason }] : []),
                {
                  label: "Opened",
                  value: `${formatDateTime(c.createdAt)}${c.createdBy ? ` by ${c.createdBy.name}` : ""}`,
                },
                { label: "Branch", value: c.branch.name },
                ...(c.sentAt
                  ? [
                      {
                        label: "Sent to supplier",
                        value: `${c.supplier?.name ?? "Supplier"} · ${formatDateTime(c.sentAt)}`,
                      },
                    ]
                  : []),
                ...(c.replacementSerial
                  ? [{ label: "Replacement serial", value: <span className="font-mono">{c.replacementSerial}</span> }]
                  : []),
                ...(c.resolution ? [{ label: "Note", value: c.resolution }] : []),
                ...(c.resolvedAt ? [{ label: "Settled", value: formatDateTime(c.resolvedAt) }] : []),
                ...(c.closedAt ? [{ label: "Closed", value: formatDateTime(c.closedAt) }] : []),
              ]}
            />
          </CardBody>
        </Card>
      </div>
      <ClaimActionDialog claim={c} kind={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
