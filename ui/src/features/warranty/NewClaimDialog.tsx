import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { SerialUnit } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useCreateClaim } from "./api";
import { formatDay } from "./format";

// Open a warranty claim for a unit the customer brought back.
export function NewClaimDialog({
  unit,
  onClose,
  onCreated,
}: {
  unit: SerialUnit | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  return (
    <Modal open={Boolean(unit)} onClose={onClose} title={unit ? `Warranty claim: ${unit.serial}` : ""} size="md">
      {unit && <ClaimForm unit={unit} onCancel={onClose} onCreated={onCreated} />}
    </Modal>
  );
}

function ClaimForm({
  unit,
  onCancel,
  onCreated,
}: {
  unit: SerialUnit;
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const toast = useToast();
  const create = useCreateClaim();
  const [complaint, setComplaint] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ended = unit.inWarranty !== true;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!complaint.trim()) return setErrors({ complaint: "Write what is wrong" });
        if (ended && !reason.trim()) return setErrors({ outOfWarrantyReason: "Give a reason to claim anyway" });
        try {
          const claim = await create.mutateAsync({
            serial: unit.serial,
            itemId: unit.item.id,
            complaint: complaint.trim(),
            outOfWarrantyReason: ended ? reason.trim() : null,
          });
          toast({ message: `Warranty claim ${claim.number} opened` });
          onCreated(claim.id);
        } catch (err) {
          toast({ message: errorMessage(err), tone: "error" });
        }
      }}
    >
      <p className="text-body text-slate">
        {unit.item.name} sold to {unit.customer?.name ?? "the customer"}
        {unit.invoice && ` on ${formatDay(unit.invoice.invoiceDate)} (${unit.invoice.number})`}.{" "}
        {unit.warrantyUntil
          ? `Warranty ${ended ? "ended" : "runs till"} ${formatDay(unit.warrantyUntil)}.`
          : "This unit has no warranty."}
      </p>
      <Field label="Complaint" required error={errors.complaint}>
        {(p) => (
          <Textarea
            {...p}
            autoFocus
            rows={3}
            maxLength={300}
            placeholder="Not holding charge, swollen, no backup…"
            value={complaint}
            onChange={(e) => setComplaint(e.target.value)}
          />
        )}
      </Field>
      {ended && (
        <Field label="Why claim after the warranty?" required error={errors.outOfWarrantyReason}>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={200}
              placeholder="Goodwill for a regular customer, supplier agreed…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Open claim
        </Button>
      </div>
    </form>
  );
}
