import { useState, type ReactNode } from "react";
import { EWAY_BILL_THRESHOLD, IRN_CANCEL_HOURS, TRANSPORT_MODE_LABELS } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import type { InvoiceDetail } from "@/lib/types";
import { errorMessage, formatDate, formatDateTime } from "@/lib/utils";
import { useEinvoiceStatus, useGenerateIrn } from "./api";
import { CancelIrnDialog } from "./CancelIrnDialog";
import { fieldWords, irnCancellable } from "./edoc-utils";
import { EwayBillDialog } from "./EwayBillDialog";

// GST e-invoice (IRN + QR) and e-way bill of one bill. Render only when needsEdocCard(invoice).
export function EdocCard({ invoice: inv }: { invoice: InvoiceDetail }) {
  const { can } = useAuth();
  const manage = can("einvoice.manage");
  const status = useEinvoiceStatus(manage);
  const generate = useGenerateIrn(inv.id);
  const toast = useToast();
  const [issues, setIssues] = useState<string[]>([]);
  const [cancelling, setCancelling] = useState(false);
  const [editingEwb, setEditingEwb] = useState(false);

  const edoc = inv.edoc ?? null;
  const cancelled = inv.status === "CANCELLED";
  const generated = edoc?.einvoiceStatus === "GENERATED";
  const b2b = Boolean(inv.customerGstin);
  const s = status.data;
  const canGenerateIrn = manage && !cancelled && b2b && !edoc?.einvoiceStatus && s?.enabled && s.connected;
  const ewbNeeded = Number(inv.grandTotal) > EWAY_BILL_THRESHOLD;

  const runGenerate = async () => {
    setIssues([]);
    try {
      const out = await generate.mutateAsync();
      toast({ message: `E-invoice made for ${inv.number}${out.ackNo ? ` · Ack ${out.ackNo}` : ""}` });
    } catch (err) {
      const fields = err instanceof ApiError ? Object.entries(err.fieldErrors) : [];
      if (fields.length) setIssues(fields.map(([path, msg]) => `${fieldWords(path)}: ${msg}`));
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Card>
      <CardHeader
        title="E-invoice & e-way bill"
        actions={
          edoc?.test ? (
            <Badge tone="warning" className="whitespace-nowrap">
              Test only
            </Badge>
          ) : undefined
        }
      />
      <CardBody className="space-y-4 text-body">
        {/* E-invoice (IRN) */}
        {edoc?.einvoiceStatus ? (
          <dl className="space-y-2">
            <Line label="E-invoice">
              <Badge tone={generated ? "success" : "danger"}>{generated ? "Generated" : "Cancelled"}</Badge>
            </Line>
            {edoc.ackNo && <Line label="Ack no.">{edoc.ackNo}</Line>}
            {edoc.ackDate && <Line label="Ack date">{formatDateTime(edoc.ackDate)}</Line>}
            {edoc.irn && (
              <div>
                <dt className="text-helper text-slate">IRN</dt>
                <dd className="font-mono text-helper break-all text-ink">{edoc.irn}</dd>
              </div>
            )}
            {edoc.irnCancelledAt && (
              <Line label="Cancelled">
                {formatDateTime(edoc.irnCancelledAt)}
                {edoc.irnCancelReason && <span className="block text-helper text-slate">{edoc.irnCancelReason}</span>}
              </Line>
            )}
            {edoc.test && (
              <p className="text-helper text-warning">
                Made with the test provider: not registered on the GST portal, not valid for filing.
              </p>
            )}
          </dl>
        ) : b2b && !cancelled ? (
          <div className="space-y-2">
            <p className="text-slate">
              No e-invoice yet. Bills to a customer with a GSTIN need one when e-invoicing applies to your shop.
            </p>
            {manage && s && !s.enabled && (
              <p className="text-helper text-slate">
                Turn on E-invoicing in Settings → Billing &amp; tax to make one here.
              </p>
            )}
            {manage && s?.enabled && !s.connected && (
              <p className="text-helper text-slate">
                No GST provider is connected yet. Ask your software support to connect one.
              </p>
            )}
          </div>
        ) : null}

        {issues.length > 0 && (
          <div className="rounded-input border border-danger/30 bg-danger-50 p-3 text-helper text-danger">
            <p className="font-semibold">Fix these, then try again:</p>
            <ul className="mt-1 list-disc pl-5">
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        )}

        {(canGenerateIrn || (manage && irnCancellable(edoc))) && (
          <div className="flex flex-wrap gap-2">
            {canGenerateIrn && (
              <Button
                size="sm"
                loading={generate.isPending}
                loadingText="Generating…"
                onClick={() => void runGenerate()}
              >
                Generate e-invoice
              </Button>
            )}
            {manage && irnCancellable(edoc) && (
              <Button
                size="sm"
                variant="danger-outline"
                title={`Allowed within ${IRN_CANCEL_HOURS} hours of the e-invoice`}
                onClick={() => setCancelling(true)}
              >
                Cancel e-invoice
              </Button>
            )}
          </div>
        )}

        {/* E-way bill */}
        <div className="space-y-2 border-t border-border pt-4">
          {edoc?.ewbNo ? (
            <dl className="space-y-2">
              <Line label="E-way bill no.">
                <span className="font-mono">{edoc.ewbNo}</span>
              </Line>
              {edoc.ewbDate && <Line label="Date">{formatDateTime(edoc.ewbDate)}</Line>}
              {edoc.ewbValidUntil && <Line label="Valid until">{formatDateTime(edoc.ewbValidUntil)}</Line>}
            </dl>
          ) : (
            <p className="text-slate">
              {ewbNeeded
                ? "No e-way bill yet. Goods worth more than ₹50,000 need one when they are sent by vehicle."
                : "No e-way bill. Needed only when goods worth more than ₹50,000 are sent by vehicle."}
            </p>
          )}
          {edoc?.transport && (
            <dl className="space-y-2">
              <Line label="Transport">
                {TRANSPORT_MODE_LABELS[edoc.transport.mode]} · {edoc.transport.distanceKm} km
              </Line>
              {edoc.transport.vehicleNumber && <Line label="Vehicle no.">{edoc.transport.vehicleNumber}</Line>}
              {(edoc.transport.transporterName || edoc.transport.transporterId) && (
                <Line label="Transporter">
                  {[edoc.transport.transporterName, edoc.transport.transporterId].filter(Boolean).join(" · ")}
                </Line>
              )}
              {edoc.transport.transportDocNo && (
                <Line label="Document">
                  {edoc.transport.transportDocNo}
                  {edoc.transport.transportDocDate && ` · ${formatDate(edoc.transport.transportDocDate)}`}
                </Line>
              )}
            </dl>
          )}
          {manage && !cancelled && (
            <Button size="sm" variant="outline" onClick={() => setEditingEwb(true)}>
              {edoc?.ewbNo || edoc?.transport ? "Edit e-way bill" : "Add e-way bill"}
            </Button>
          )}
        </div>
      </CardBody>

      <CancelIrnDialog
        invoice={cancelling ? { id: inv.id, number: inv.number } : null}
        onClose={() => setCancelling(false)}
      />
      <EwayBillDialog
        invoice={
          editingEwb
            ? { id: inv.id, number: inv.number, edoc, canGenerate: Boolean(generated && s?.connected && !edoc?.ewbNo) }
            : null
        }
        onClose={() => setEditingEwb(false)}
      />
    </Card>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-slate">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}
