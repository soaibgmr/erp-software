import { useState } from "react";
import {
  allocateOldestFirst,
  formatINR,
  PAYMENT_METHOD_LABELS,
  SUPPLIER_PAYMENT_METHODS,
  toPaise,
  type SupplierPaymentMethod,
} from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";
import { useCreateSupplierPayment, useOpenBills } from "./api";
import { formatDay, today } from "./format";

// Money paid to a supplier from this branch. By default it settles the oldest bills first; "Choose bills"
// lets the user split it. Anything left over stays as an advance for the next bill.
export function SupplierPaymentDialog({
  supplier,
  open,
  onClose,
  billId,
}: {
  supplier: { id: string; name: string };
  open: boolean;
  onClose: () => void;
  // Opened from a bill: pre-select it.
  billId?: string;
}) {
  return open ? <PaymentForm supplier={supplier} onClose={onClose} billId={billId} /> : null;
}

function PaymentForm({
  supplier,
  onClose,
  billId,
}: {
  supplier: { id: string; name: string };
  onClose: () => void;
  billId?: string;
}) {
  const bills = useOpenBills(supplier.id);
  const create = useCreateSupplierPayment();
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<SupplierPaymentMethod>("UPI");
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [note, setNote] = useState("");
  const [choose, setChoose] = useState(Boolean(billId));
  const [split, setSplit] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const open = bills.data ?? [];
  const due = open.reduce((s, b) => s + toPaise(b.outstanding), 0);
  const value = Number(amount);
  const amountPaise = Number.isFinite(value) && value > 0 ? toPaise(value) : 0;

  // Without a manual split the server settles oldest first; show what that will do.
  const auto = allocateOldestFirst(
    amountPaise,
    open.map((b) => ({ id: b.id, outstandingPaise: toPaise(b.outstanding) })),
  );
  // Opened from a bill: that bill is picked until the user changes the split.
  const fromBill = billId ? open.find((b) => b.id === billId) : undefined;
  const effSplit: Record<string, string> =
    choose && fromBill && !Object.keys(split).length ? { [fromBill.id]: fromBill.outstanding } : split;
  const chosenPaise = Object.values(effSplit).reduce((s, v) => s + (Number(v) > 0 ? toPaise(Number(v)) : 0), 0);
  const leftPaise = choose ? amountPaise - chosenPaise : auto.leftPaise;

  const startChoosing = () => {
    setChoose(true);
    setSplit(Object.fromEntries(auto.allocations.map((a) => [a.id, (a.amountPaise / 100).toFixed(2)])));
  };

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!amountPaise) errs.amount = "Enter the amount paid";
    if (mode === "CHEQUE" && !reference.trim()) errs.reference = "Enter the cheque number";
    if (choose && chosenPaise > amountPaise) errs.allocations = "The bills add up to more than the amount paid";
    if (paidOn > today()) errs.paidOn = "Can't be a future date";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      const allocations = choose
        ? Object.entries(effSplit)
            .filter(([, v]) => Number(v) > 0)
            .map(([id, v]) => ({ billId: id, amount: Number(v) }))
        : undefined;
      await create.mutateAsync({
        supplierId: supplier.id,
        mode,
        amount: value,
        paidOn,
        reference: reference.trim() || null,
        chequeDate: mode === "CHEQUE" && chequeDate ? chequeDate : null,
        note: note.trim() || null,
        ...(allocations && { allocations }),
      });
      toast({ message: `${formatINR(value, { exact: true })} paid to ${supplier.name}` });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={`Pay ${supplier.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={create.isPending} loadingText="Saving…" onClick={() => void submit()}>
            Pay {amountPaise ? formatINR(value, { exact: true }) : ""}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="text-body text-slate">
          Due from this branch:{" "}
          <span className="font-semibold text-ink tabular">
            {bills.isPending ? "…" : formatINR(due / 100, { exact: true })}
          </span>
          {open.length > 0 && ` on ${open.length} ${open.length === 1 ? "bill" : "bills"}`}.
        </p>
        <FormGrid>
          <Field
            label="Amount paid"
            required
            error={errors.amount}
            helper={
              fromBill && (
                <button
                  type="button"
                  className="font-medium text-navy-700 hover:underline"
                  onClick={() => setAmount(fromBill.outstanding)}
                >
                  Pay this bill in full ({formatINR(fromBill.outstanding, { exact: true })})
                </button>
              )
            }
          >
            {(p) => (
              <Input
                {...p}
                autoFocus
                type="number"
                min={0}
                step="0.01"
                align="right"
                suffix="₹"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label="Paid by" error={errors.mode}>
            {(p) => (
              <Select {...p} value={mode} onChange={(e) => setMode(e.target.value as SupplierPaymentMethod)}>
                {SUPPLIER_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Paid on" required error={errors.paidOn}>
            {(p) => (
              <Input {...p} type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            )}
          </Field>
          <Field
            label={mode === "CHEQUE" ? "Cheque number" : "Reference"}
            required={mode === "CHEQUE"}
            error={errors.reference}
            helper={mode === "UPI" || mode === "BANK_TRANSFER" ? "UTR / transaction ID" : undefined}
          >
            {(p) => <Input {...p} maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />}
          </Field>
          {mode === "CHEQUE" && (
            <Field label="Cheque date" error={errors.chequeDate}>
              {(p) => <Input {...p} type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />}
            </Field>
          )}
          <Field label="Note" error={errors.note} className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        </FormGrid>

        {open.length > 0 && (
          <div className="rounded-card border border-border">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <Checkbox
                label="Choose which bills this pays"
                checked={choose}
                onChange={(e) => (e.target.checked ? startChoosing() : (setChoose(false), setSplit({})))}
              />
            </div>
            <table className="w-full text-body">
              <thead>
                <tr className="border-b border-border">
                  <th className="eyebrow h-9 px-4 text-left font-semibold text-slate">Bill</th>
                  <th className="eyebrow h-9 px-4 text-left font-semibold text-slate">Due date</th>
                  <th className="eyebrow h-9 px-4 text-right font-semibold text-slate">Due</th>
                  <th className="eyebrow h-9 w-40 px-4 text-right font-semibold text-slate">Pays</th>
                </tr>
              </thead>
              <tbody>
                {open.map((b) => {
                  const autoPays = auto.allocations.find((a) => a.id === b.id)?.amountPaise ?? 0;
                  return (
                    <tr key={b.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2">
                        <p className="font-medium text-ink">{b.number}</p>
                        <p className="text-helper text-slate">
                          Their no. {b.supplierBillNo} · {formatDay(b.billDate)}
                        </p>
                      </td>
                      <td className="px-4 py-2 text-slate tabular">{formatDay(b.dueDate)}</td>
                      <td className="px-4 py-2 text-right tabular">{formatINR(b.outstanding, { exact: true })}</td>
                      <td className="px-4 py-1.5 text-right">
                        {choose ? (
                          <Input
                            aria-label={`Amount for ${b.number}`}
                            type="number"
                            min={0}
                            step="0.01"
                            align="right"
                            value={effSplit[b.id] ?? ""}
                            onChange={(e) => setSplit({ ...effSplit, [b.id]: e.target.value })}
                          />
                        ) : (
                          <span className="tabular text-slate">
                            {autoPays ? formatINR(autoPays / 100, { exact: true }) : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {errors.allocations && <p className="text-helper text-danger">{errors.allocations}</p>}
        {leftPaise > 0 && (
          <p className="text-helper text-slate">
            {formatINR(leftPaise / 100, { exact: true })} stays with {supplier.name} as an advance and is used against
            the next bill.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
