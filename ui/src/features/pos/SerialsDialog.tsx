import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { cleanSerial } from "./serials";

// Serial numbers of the units on one cart line: scan or type each one and press Enter.
export function SerialsDialog({
  open,
  name,
  quantity,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  name: string;
  quantity: number;
  value: string[];
  onClose: () => void;
  onSave: (serials: string[]) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={`Serial numbers: ${name}`} size="md">
      {open && <SerialsForm quantity={quantity} initial={value} onCancel={onClose} onSave={onSave} />}
    </Modal>
  );
}

function SerialsForm({
  quantity,
  initial,
  onCancel,
  onSave,
}: {
  quantity: number;
  initial: string[];
  onCancel: () => void;
  onSave: (serials: string[]) => void;
}) {
  const [serials, setSerials] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const full = serials.length >= quantity;

  const add = () => {
    const s = cleanSerial(draft);
    if (!s) return;
    if (!/^[A-Z0-9][A-Z0-9\-/]*$/.test(s)) return setError("Use letters, digits, - or / only");
    if (serials.includes(s)) return setError(`${s} is already in the list`);
    if (full) return setError(`Only ${quantity} serial number(s) needed`);
    setSerials([...serials, s]);
    setDraft("");
    setError(null);
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) return add();
        onSave(serials);
      }}
    >
      <Field
        label={`Serial number ${Math.min(serials.length + 1, quantity)} of ${quantity}`}
        helper="Scan the barcode on the unit or type it, then press Enter."
        error={error ?? undefined}
      >
        {(p) => (
          <Input
            {...p}
            autoFocus
            value={draft}
            disabled={full}
            autoComplete="off"
            className="font-mono uppercase"
            onChange={(e) => setDraft(e.target.value)}
          />
        )}
      </Field>
      {serials.length > 0 && (
        <ul className="divide-y divide-border rounded-input border border-border">
          {serials.map((s) => (
            <li key={s} className="flex items-center justify-between px-3 py-1.5">
              <span className="font-mono text-body">{s}</span>
              <button
                type="button"
                className="text-helper text-danger hover:underline"
                onClick={() => setSerials(serials.filter((x) => x !== s))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">{full ? "Done" : `Save ${serials.length} of ${quantity}`}</Button>
      </div>
    </form>
  );
}
