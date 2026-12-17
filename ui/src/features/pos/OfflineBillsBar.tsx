import { useState } from "react";
import { CloudOff, RefreshCw } from "lucide-react";
import { formatINR } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { formatDateTime } from "@/lib/utils";
import type { PendingBill } from "./offline-store";

// Bills charged while the internet was down: how many are waiting, and any the server refused.
export function OfflineBillsBar({
  bills,
  onSync,
  onRetry,
  onDiscard,
}: {
  bills: PendingBill[];
  onSync: () => void;
  onRetry: (bill: PendingBill) => void;
  onDiscard: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [discarding, setDiscarding] = useState<PendingBill | null>(null);
  if (!bills.length) return null;
  const failed = bills.filter((b) => b.error).length;

  return (
    <>
      <div
        role="status"
        className={
          failed
            ? "flex items-center gap-3 bg-danger-50 px-4 py-2 text-helper text-danger"
            : "flex items-center gap-3 bg-warning-50 px-4 py-2 text-helper text-warning"
        }
      >
        <CloudOff className="size-4 shrink-0" />
        <span className="flex-1">
          {bills.length} {bills.length === 1 ? "bill" : "bills"} saved on this computer
          {failed ? `, ${failed} not accepted by the server` : ", waiting for the internet"}.
        </span>
        <button type="button" className="font-medium underline" onClick={() => setOpen(true)}>
          See bills
        </button>
        <button type="button" className="inline-flex items-center gap-1 font-medium underline" onClick={onSync}>
          <RefreshCw className="size-3.5" /> Send now
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Bills saved offline" size="md">
        <ul className="divide-y divide-border">
          {bills.map((b) => (
            <li key={b.key} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-ink">{b.customerName}</span>
                <span className="tabular">{formatINR(b.totalPaise / 100, { exact: true })}</span>
              </div>
              <p className="text-helper text-slate">Charged {formatDateTime(b.createdAt)}</p>
              {b.error && (
                <>
                  <p className="mt-1 text-helper text-danger">{b.error}</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => onRetry(b)}>
                      Try again
                    </Button>
                    <Button size="sm" variant="danger-outline" onClick={() => setDiscarding(b)}>
                      Discard
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </Modal>
      <ConfirmDialog
        open={Boolean(discarding)}
        title="Discard this bill?"
        body={`The bill for ${discarding?.customerName ?? ""} was never saved on the server. Bill it again from the POS if the customer took the goods.`}
        confirmLabel="Discard"
        onClose={() => setDiscarding(null)}
        onConfirm={() => {
          if (discarding) onDiscard(discarding.key);
          setDiscarding(null);
        }}
      />
    </>
  );
}
