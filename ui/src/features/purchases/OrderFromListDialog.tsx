import { useState } from "react";
import { useNavigate } from "react-router";
import { formatQty } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, FormGrid, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useOrderList } from "@/features/inventory/api";
import { ApiError } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";
import { usePurchaseOrderFromOrderList, useSuppliers } from "./api";
import { today } from "./format";

// Order list → purchase order: tick the rows to buy from one supplier. They leave the list.
export function OrderFromListDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <OrderFromList onClose={onClose} /> : null;
}

function OrderFromList({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const rows = useOrderList({ page: 1, limit: 500 });
  const suppliers = useSuppliers({ page: 1, limit: 100, isActive: true, sort: "name" });
  const create = usePurchaseOrderFromOrderList();
  const [supplierId, setSupplierId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  // Unticked rows (everything starts ticked).
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const list = rows.data?.data ?? [];
  const picked = list.filter((r) => !skipped.has(r.id));

  const submit = async () => {
    if (!supplierId) return setError("Choose the supplier");
    if (!picked.length) return setError("Tick at least one item");
    try {
      const po = await create.mutateAsync({
        supplierId,
        orderListItemIds: picked.map((r) => r.id),
        expectedDate: expectedDate || null,
      });
      toast({ message: `${po.number} created; ${picked.length} items left the order list` });
      navigate(`/purchases/orders/${po.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : errorMessage(err));
    }
  };

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title="Create a purchase order"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending} loadingText="Creating…" onClick={() => void submit()}>
            Order {picked.length} {picked.length === 1 ? "item" : "items"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormGrid>
          <Field label="Supplier" required>
            {(p) => (
              <Select {...p} autoFocus value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">Choose a supplier</option>
                {suppliers.data?.data.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Expected by">
            {(p) => (
              <Input
                {...p}
                type="date"
                min={today()}
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            )}
          </Field>
        </FormGrid>
        {rows.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-card border border-border">
            {list.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-4 border-b border-border px-4 py-2 last:border-0"
              >
                <Checkbox
                  label={r.name}
                  description={`${r.sku}${r.brandName ? ` · ${r.brandName}` : ""}`}
                  checked={!skipped.has(r.id)}
                  onChange={(e) =>
                    setSkipped((s) => {
                      const next = new Set(s);
                      if (e.target.checked) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                />
                <span className="shrink-0 font-semibold tabular">
                  {formatQty(r.quantity)} {r.unit}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="text-helper text-slate">
          Rates are filled from the last purchase. You can change quantities and rates on the order before sending it.
        </p>
        {error && <p className="text-helper text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
