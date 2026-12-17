import { useState } from "react";
import { Link } from "react-router";
import { Plus } from "lucide-react";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Field, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cleanSerial } from "@/features/pos/serials";
import { errorMessage } from "@/lib/utils";
import { useItemSerials, useSerialStockIn } from "./api";
import { formatDay, serialBadge } from "./format";

// Item detail: units in stock and sold, by serial number.
export function ItemSerialsCard({ itemId, itemName }: { itemId: string; itemName: string }) {
  const { can } = useAuth();
  const serials = useItemSerials(itemId);
  const [adding, setAdding] = useState(false);
  const units = serials.data ?? [];
  const inStock = units.filter((u) => u.status === "IN_STOCK").length;

  return (
    <Card>
      <CardHeader
        title="Serial numbers"
        subtitle={`${inStock} in stock · ${units.length} recorded`}
        actions={
          (can("warranty.manage") || can("inventory.manage")) && (
            <Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              Add
            </Button>
          )
        }
      />
      {units.length === 0 ? (
        <p className="px-6 pb-5 text-body text-slate">
          No serial numbers yet. They are recorded when a unit is sold, or add the ones on the shelf.
        </p>
      ) : (
        <ul className="max-h-80 overflow-y-auto">
          {units.slice(0, 100).map((u) => {
            const b = serialBadge(u.status);
            return (
              <li key={u.id} className="flex items-center gap-3 border-b border-border px-6 py-2.5 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-body text-ink">{u.serial}</span>
                  {u.invoice && (
                    <Link to={`/invoices/${u.invoice.id}`} className="text-helper text-navy-700 hover:underline">
                      {u.invoice.number}
                      {u.customer && ` · ${u.customer.name}`}
                      {u.warrantyUntil && ` · warranty till ${formatDay(u.warrantyUntil)}`}
                    </Link>
                  )}
                </span>
                <Badge tone={b.tone}>{b.label}</Badge>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title={`Add serial numbers: ${itemName}`} size="md">
        {adding && <StockInForm itemId={itemId} onDone={() => setAdding(false)} />}
      </Modal>
    </Card>
  );
}

function StockInForm({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const toast = useToast();
  const stockIn = useSerialStockIn(itemId);
  const [text, setText] = useState("");
  const list = [
    ...new Set(
      text
        .split(/[\n,]+/)
        .map(cleanSerial)
        .filter(Boolean),
    ),
  ];

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!list.length) return;
        try {
          await stockIn.mutateAsync(list);
          toast({ message: `${list.length} serial number(s) added to stock` });
          onDone();
        } catch (err) {
          toast({ message: errorMessage(err), tone: "error" });
        }
      }}
    >
      <Field
        label="Serial numbers"
        helper="One per line (a scanner adds a new line after each scan). For units already on the shelf; stock quantity doesn't change."
      >
        {(p) => (
          <Textarea
            {...p}
            autoFocus
            rows={8}
            className="font-mono uppercase"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!list.length} loading={stockIn.isPending}>
          Add {list.length || ""}
        </Button>
      </div>
    </form>
  );
}
