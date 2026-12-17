import { useState } from "react";
import { Trash2 } from "lucide-react";
import { formatINR } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useScrapItems } from "@/features/inventory/api";
import type { CartExchange } from "./cart";

// Old battery (or other old part) the customer hands over: its value comes off what they pay.
export function ExchangeDialog({
  open,
  value,
  maxValue,
  onClose,
  onSave,
}: {
  open: boolean;
  value: CartExchange[];
  // The bill total: an exchange can't be worth more.
  maxValue: number;
  onClose: () => void;
  onSave: (exchanges: CartExchange[]) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Old part exchange" size="md">
      {open && <ExchangeForm initial={value} maxValue={maxValue} onCancel={onClose} onSave={onSave} />}
    </Modal>
  );
}

function ExchangeForm({
  initial,
  maxValue,
  onCancel,
  onSave,
}: {
  initial: CartExchange[];
  maxValue: number;
  onCancel: () => void;
  onSave: (exchanges: CartExchange[]) => void;
}) {
  const scrap = useScrapItems(true);
  const items = scrap.data?.data ?? [];
  const [rows, setRows] = useState(initial);
  const [itemId, setItemId] = useState("");
  const [qty, setQty] = useState("1");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const total = rows.reduce((s, r) => s + r.value, 0);

  const add = () => {
    const item = items.find((i) => i.id === itemId);
    const quantity = Math.floor(Number(qty));
    const value = Math.round(Number(amount) * 100) / 100;
    if (!item) return setError("Choose the old part");
    if (!(quantity > 0)) return setError("Enter how many");
    if (!(value > 0)) return setError("Enter the value given for it");
    if (total + value > maxValue) return setError(`The exchange can't be more than the bill (${formatINR(maxValue)})`);
    setRows([...rows.filter((r) => r.itemId !== item.id), { itemId: item.id, name: item.name, quantity, value }]);
    setItemId("");
    setQty("1");
    setAmount("");
    setError(null);
  };

  if (!scrap.isLoading && items.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-body text-slate">
          No scrap item yet. Add an item such as "Old battery (scrap)" in Inventory → Items and tick{" "}
          <strong>Scrap item (old part taken back)</strong>.
        </p>
        <div className="flex justify-end">
          <Button variant="outline" onClick={onCancel}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (itemId || amount) return add();
        onSave(rows);
      }}
    >
      <div className="grid grid-cols-[1fr_5rem_7rem] gap-2">
        <Field label="Old part">
          {(p) => (
            <Select {...p} autoFocus value={itemId} onChange={(e) => setItemId(e.target.value)}>
              <option value="">Choose…</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="How many">
          {(p) => (
            <Input {...p} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
          )}
        </Field>
        <Field label="Value (₹)">
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            />
          )}
        </Field>
      </div>
      {error && <p className="text-helper text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={add}>
          Add
        </Button>
      </div>
      {rows.length > 0 && (
        <ul className="divide-y divide-border rounded-input border border-border">
          {rows.map((r) => (
            <li key={r.itemId} className="flex items-center gap-3 px-3 py-2 text-body">
              <span className="flex-1">
                {r.name} × {r.quantity}
              </span>
              <span className="tabular">{formatINR(r.value, { exact: true })}</span>
              <button
                type="button"
                aria-label={`Remove ${r.name}`}
                className="text-slate hover:text-danger"
                onClick={() => setRows(rows.filter((x) => x.itemId !== r.itemId))}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-helper text-slate">
        The value is taken off what the customer pays; the old part goes into scrap stock. GST stays on the full bill.
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save {total > 0 ? formatINR(total, { exact: true }) : ""}</Button>
      </div>
    </form>
  );
}
