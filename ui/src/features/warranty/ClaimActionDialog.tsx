import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useSuppliers } from "@/features/purchases/api";
import { cleanSerial } from "@/features/pos/serials";
import type { WarrantyClaim } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useClaimAction } from "./api";

export type ClaimDialogKind = "send" | "replace" | "reject" | "close";

const TITLES: Record<ClaimDialogKind, string> = {
  send: "Sent to supplier",
  replace: "Give a replacement unit",
  reject: "Reject the claim",
  close: "Close the claim",
};

export function ClaimActionDialog({
  claim,
  kind,
  onClose,
}: {
  claim: WarrantyClaim;
  kind: ClaimDialogKind | null;
  onClose: () => void;
}) {
  return (
    <Modal open={Boolean(kind)} onClose={onClose} title={kind ? TITLES[kind] : ""} size="md">
      {kind && <ActionForm claim={claim} kind={kind} onDone={onClose} />}
    </Modal>
  );
}

function ActionForm({ claim, kind, onDone }: { claim: WarrantyClaim; kind: ClaimDialogKind; onDone: () => void }) {
  const toast = useToast();
  const action = useClaimAction(claim.id);
  const suppliers = useSuppliers({ page: 1, limit: 100, isActive: true, sort: "name" });
  const [supplierId, setSupplierId] = useState("");
  const [serial, setSerial] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const note = text.trim() || null;
    try {
      if (kind === "send") await action.mutateAsync({ action: "send", body: { supplierId: supplierId || null, note } });
      if (kind === "replace") {
        const replacementSerial = cleanSerial(serial);
        if (!replacementSerial) return setError("Scan or type the new unit's serial number");
        await action.mutateAsync({ action: "replace", body: { replacementSerial, note } });
      }
      if (kind === "reject") {
        if (!note) return setError("Give the reason, for the customer");
        await action.mutateAsync({ action: "reject", body: { reason: note } });
      }
      if (kind === "close") await action.mutateAsync({ action: "close", body: { note } });
      toast({ message: `${claim.number}: ${TITLES[kind].toLowerCase()} saved` });
      onDone();
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {kind === "send" && (
        <Field label="Supplier" helper="Who the unit went to for testing or replacement.">
          {(p) => (
            <Select {...p} autoFocus value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">Not recorded</option>
              {suppliers.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {kind === "replace" && (
        <>
          <p className="text-body text-slate">
            One {claim.item.name} leaves stock and goes to {claim.customer?.name ?? "the customer"}. It keeps the old
            unit's warranty end date.
          </p>
          <Field label="New unit's serial number" required error={error ?? undefined}>
            {(p) => (
              <Input
                {...p}
                autoFocus
                className="font-mono uppercase"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
              />
            )}
          </Field>
        </>
      )}
      <Field
        label={kind === "reject" ? "Reason" : "Note"}
        required={kind === "reject"}
        error={kind === "reject" ? (error ?? undefined) : undefined}
      >
        {(p) => (
          <Textarea
            {...p}
            autoFocus={kind === "reject" || kind === "close"}
            rows={2}
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant={kind === "reject" ? "danger" : "primary"} loading={action.isPending}>
          {TITLES[kind]}
        </Button>
      </div>
    </form>
  );
}
