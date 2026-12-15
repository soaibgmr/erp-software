import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { formatQty, orderListAddSchema, type OrderListAddInput } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, FormGrid, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { OrderListItem } from "@/lib/types";
import { applyServerErrors } from "@/lib/utils";
import { useAddToOrderList, useUpdateOrderListItem } from "../api";
import type { OrderListTarget } from "./order-list";
import { ItemPicker } from "./ItemPicker";

// Add an item to the order list (picked here, or passed in from the Stock page), or change a row's
// quantity and note. Keyed by what it opened for, so the form starts fresh each time.
export function OrderListDialog({ target, onClose }: { target: OrderListTarget | null; onClose: () => void }) {
  if (!target) return null;
  const key = "row" in target ? target.row.id : (target.item?.id ?? "new");
  return <OrderListModal key={key} target={target} onClose={onClose} />;
}

function OrderListModal({ target, onClose }: { target: OrderListTarget; onClose: () => void }) {
  const toast = useToast();
  const add = useAddToOrderList();
  const update = useUpdateOrderListItem();
  const editing: OrderListItem | null = "row" in target ? target.row : null;
  const [picked, setPicked] = useState<{ id: string; name: string; sku: string } | null>(() =>
    "row" in target
      ? { id: target.row.itemId, name: target.row.name, sku: target.row.sku }
      : (target.item ?? null),
  );
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<OrderListAddInput>({
    resolver: zodResolver(orderListAddSchema),
    defaultValues:
      "row" in target
        ? { itemId: target.row.itemId, quantity: target.row.quantity, note: target.row.note ?? "" }
        : { itemId: target.item?.id ?? "", quantity: target.quantity ?? "1", note: "" },
  });

  const saving = add.isPending || update.isPending;
  const submit = handleSubmit(async (values) => {
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: { quantity: values.quantity, note: values.note } });
        toast({ message: `${editing.name} updated` });
      } else {
        const row = await add.mutateAsync(values);
        toast({ message: `${row.name} added to the order list` });
      }
      onClose();
    } catch (err) {
      const message = applyServerErrors(err, setError);
      if (message) toast({ message, tone: "error" });
    }
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={editing ? `Edit ${editing.name}` : "Add to order list"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving} loadingText="Saving…">
            {editing ? "Save" : "Add to list"}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <FormGrid>
          <div className="sm:col-span-2">
            {picked ? (
              <div className="flex items-center gap-3 rounded-input border border-border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{picked.name}</p>
                  <p className="font-mono text-helper text-slate">{picked.sku}</p>
                </div>
                {!editing && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Choose another item"
                    icon={<X className="size-4" />}
                    onClick={() => {
                      setPicked(null);
                      setValue("itemId", "");
                    }}
                  />
                )}
              </div>
            ) : (
              <>
                <ItemPicker
                  autoFocus
                  placeholder="Search parts by name, SKU, OEM no. or scan a barcode"
                  onSelect={(item) => {
                    setPicked({ id: item.id, name: item.name, sku: item.sku });
                    setValue("itemId", item.id, { shouldValidate: true });
                  }}
                />
                {errors.itemId?.message && <p className="mt-1 text-helper text-danger">{errors.itemId.message}</p>}
              </>
            )}
          </div>
          <Field
            label="Quantity to order"
            required
            error={errors.quantity?.message}
            helper={editing ? `Available now: ${formatQty(editing.available)}` : undefined}
          >
            {(p) => <Input {...p} type="number" min={0} step="any" align="right" {...register("quantity")} />}
          </Field>
          <Field label="Note" error={errors.note?.message} helper="Optional, e.g. the shop to buy from.">
            {(p) => <Input {...p} maxLength={200} {...register("note")} />}
          </Field>
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
