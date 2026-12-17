import { useState } from "react";
import { formatINR, formatQty } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import type { PurchaseBillDetail } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useCreateDebitNote } from "./api";

// Goods sent back to the supplier from this bill. GST is reversed in proportion; stock goes out.
export function DebitNoteDialog({
  bill,
  open,
  onClose,
}: {
  bill: PurchaseBillDetail;
  open: boolean;
  onClose: () => void;
}) {
  return open ? <ReturnForm bill={bill} onClose={onClose} /> : null;
}

function ReturnForm({ bill, onClose }: { bill: PurchaseBillDetail; onClose: () => void }) {
  const create = useCreateDebitNote(bill.id);
  const toast = useToast();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const lines = bill.lines.filter((l) => Number(l.stockQty) > Number(l.returnedQty));

  // Rough value for the button; the server works out the exact share of tax.
  const estimate = lines.reduce((s, l) => {
    const q = Number(qty[l.id] ?? 0);
    return q > 0 ? s + (Number(l.total) * q) / Number(l.stockQty) : s;
  }, 0);

  const submit = async () => {
    const picked = lines
      .filter((l) => Number(qty[l.id]) > 0)
      .map((l) => ({ billLineId: l.id, quantity: Number(qty[l.id]) }));
    const errs: Record<string, string> = {};
    if (!picked.length) errs.lines = "Enter the quantity going back for at least one item";
    if (!reason.trim()) errs.reason = "Why is it going back? E.g. damaged, wrong part";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      const dn = await create.mutateAsync({ reason: reason.trim(), lines: picked });
      toast({ message: `${dn.number} saved: ${formatINR(dn.total, { exact: true })}; stock reduced` });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(err.fieldErrors)) {
          const m = /^lines\.(\d+)/.exec(k);
          mapped[m ? picked[Number(m[1])]!.billLineId : k] = v;
        }
        setErrors(mapped);
      } else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={`Return goods from ${bill.number}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending} loadingText="Saving…" onClick={() => void submit()}>
            Save return {estimate > 0 ? `(about ${formatINR(estimate)})` : ""}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-body text-slate">
          A debit note to {bill.supplier.name}. The amount lowers what you owe on this bill; if it is already paid, it
          stays with the supplier as an advance.
        </p>
        <div className="overflow-x-auto rounded-card border border-border">
          <table className="w-full text-body">
            <thead>
              <tr className="border-b border-border">
                <th className="eyebrow h-9 px-4 text-left font-semibold text-slate">Item</th>
                <th className="eyebrow h-9 px-4 text-right font-semibold text-slate">Bought</th>
                <th className="eyebrow h-9 px-4 text-right font-semibold text-slate">Can return</th>
                <th className="eyebrow h-9 w-40 px-4 text-right font-semibold text-slate">Return</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const left = Number(l.stockQty) - Number(l.returnedQty);
                return (
                  <tr key={l.id} className="border-b border-border align-top last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-ink">{l.name}</p>
                      <p className="text-helper text-slate">
                        <span className="font-mono">{l.sku}</span> · {formatINR(l.rate, { exact: true })} +{" "}
                        {Number(l.gstRate)}% GST
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">
                      {formatQty(l.stockQty)} {l.stockUnit}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">
                      {formatQty(left)} {l.stockUnit}
                    </td>
                    <td className="px-4 py-2">
                      <Input
                        aria-label={`Quantity of ${l.name} to return`}
                        autoFocus={i === 0}
                        inputMode="decimal"
                        align="right"
                        placeholder="0"
                        suffix={l.stockUnit}
                        value={qty[l.id] ?? ""}
                        onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                      />
                      {errors[l.id] && <p className="mt-1 text-right text-helper text-danger">{errors[l.id]}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {errors.lines && <p className="text-helper text-danger">{errors.lines}</p>}
        <Field label="Reason" required error={errors.reason}>
          {(p) => <Input {...p} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}
