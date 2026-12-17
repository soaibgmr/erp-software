import { useState } from "react";
import { IRN_CANCEL_HOURS, IRN_CANCEL_REASONS, irnCancelSchema, type IrnCancelReason } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";
import { useCancelIrn } from "./api";

// Cancels the IRN on the GST portal (within 24 hours). The bill itself stays as it is.
export function CancelIrnDialog({
  invoice,
  onClose,
}: {
  invoice: { id: string; number: string } | null;
  onClose: () => void;
}) {
  return invoice ? <CancelIrnForm key={invoice.id} invoice={invoice} onClose={onClose} /> : null;
}

function CancelIrnForm({ invoice, onClose }: { invoice: { id: string; number: string }; onClose: () => void }) {
  const [reason, setReason] = useState<IrnCancelReason>("2");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string>();
  const cancel = useCancelIrn(invoice.id);
  const toast = useToast();

  const submit = async () => {
    const parsed = irnCancelSchema.safeParse({ reason, remark });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    try {
      await cancel.mutateAsync(parsed.data);
      toast({ message: `E-invoice of ${invoice.number} cancelled` });
      onClose();
    } catch (err) {
      const field = err instanceof ApiError ? err.fieldErrors.remark : undefined;
      if (field) setError(field);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Cancel e-invoice of ${invoice.number}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" loading={cancel.isPending} loadingText="Cancelling…" onClick={() => void submit()}>
            Cancel e-invoice
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-body text-slate">
          This cancels the IRN on the GST portal; it is allowed only within {IRN_CANCEL_HOURS} hours. The bill stays in
          the app: cancel it too, or issue a credit note. A new e-invoice can't be made for the same bill number.
        </p>
        <Field label="Reason">
          {(p) => (
            <Select {...p} value={reason} onChange={(e) => setReason(e.target.value as IrnCancelReason)}>
              {Object.entries(IRN_CANCEL_REASONS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Remark" required error={error} helper="A few words, sent to the GST portal.">
          {(p) => (
            <Input
              {...p}
              autoFocus
              value={remark}
              maxLength={100}
              onChange={(e) => {
                setRemark(e.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}
