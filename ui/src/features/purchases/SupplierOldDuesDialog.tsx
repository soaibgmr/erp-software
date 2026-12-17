import { useState } from "react";
import { formatINR } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, FormGrid, Input, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import type { SupplierDetail } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useSupplierOldDues } from "./api";
import { today } from "./format";

// What the shop already owed this supplier before it started using the software (from the old books).
export function SupplierOldDuesDialog({
  supplier,
  open,
  onClose,
}: {
  supplier: SupplierDetail;
  open: boolean;
  onClose: () => void;
}) {
  return open ? <OldDuesForm supplier={supplier} onClose={onClose} /> : null;
}

function OldDuesForm({ supplier, onClose }: { supplier: SupplierDetail; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [asOfDate, setAsOfDate] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const add = useSupplierOldDues(supplier.id);
  const toast = useToast();
  const value = Number(amount);

  const submit = async () => {
    if (!Number.isFinite(value) || value <= 0) return setErrors({ amount: "Enter the amount you owe" });
    if (!asOfDate || asOfDate > today()) return setErrors({ asOfDate: "Choose a date up to today" });
    try {
      const bill = await add.mutateAsync({ amount: value, asOfDate, note: note.trim() || null });
      toast({ message: `Old dues of ${formatINR(value, { exact: true })} added (${bill.number})` });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Old dues to ${supplier.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={add.isPending} loadingText="Saving…" onClick={() => void submit()}>
            Add {value > 0 ? formatINR(value, { exact: true }) : "old dues"}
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
          Money this branch already owed the supplier before you started using this software. It is added to what you
          owe them and can be paid like any bill. It adds no stock and no GST.
        </p>
        <FormGrid>
          <Field label="Amount you owe" required error={errors.amount}>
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
          <Field
            label="Owed since"
            required
            error={errors.asOfDate}
            helper={`Due ${supplier.paymentTermsDays} days after this date`}
          >
            {(p) => (
              <Input {...p} type="date" max={today()} value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
            )}
          </Field>
          <Field label="Note" error={errors.note} className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
