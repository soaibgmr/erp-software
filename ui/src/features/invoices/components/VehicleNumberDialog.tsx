import { useState } from "react";
import { cleanVehicleNumber, VEHICLE_NUMBER_MAX, VEHICLE_NUMBER_PATTERN } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";
import { useSetVehicleNumber } from "../api";

// Corrects the optional vehicle number after billing (e.g. the cashier forgot to type it).
export function VehicleNumberDialog({
  invoice,
  onClose,
}: {
  invoice: { id: string; number: string; vehicleNumber: string | null } | null;
  onClose: () => void;
}) {
  return invoice ? <VehicleNumberForm key={invoice.id} invoice={invoice} onClose={onClose} /> : null;
}

function VehicleNumberForm({
  invoice,
  onClose,
}: {
  invoice: { id: string; number: string; vehicleNumber: string | null };
  onClose: () => void;
}) {
  const [value, setValue] = useState(invoice.vehicleNumber ?? "");
  const [error, setError] = useState<string>();
  const save = useSetVehicleNumber();
  const toast = useToast();

  const submit = async () => {
    const cleaned = cleanVehicleNumber(value);
    if (cleaned !== null && (cleaned.length > VEHICLE_NUMBER_MAX || !VEHICLE_NUMBER_PATTERN.test(cleaned))) {
      setError(`Letters and digits only, up to ${VEHICLE_NUMBER_MAX}`);
      return;
    }
    try {
      await save.mutateAsync({ id: invoice.id, vehicleNumber: cleaned });
      toast({ message: cleaned ? `Vehicle number saved on ${invoice.number}` : `Vehicle number removed` });
      onClose();
    } catch (err) {
      const field = err instanceof ApiError ? err.fieldErrors.vehicleNumber : undefined;
      if (field) setError(field);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Vehicle number on ${invoice.number}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} loadingText="Saving…" onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <Field
        label="Vehicle no."
        helper="The full number (KL 07 AB 1234) or just the last digits. Leave empty to remove it."
        error={error}
      >
        {(p) => (
          <Input
            {...p}
            autoFocus
            value={value}
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
            className="uppercase"
            onChange={(e) => {
              setValue(e.target.value.toUpperCase());
              setError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
        )}
      </Field>
    </Modal>
  );
}
