import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Trash2 } from "lucide-react";
import { formatINR } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Field";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { ItemPicker } from "@/features/inventory/components/ItemPicker";
import { ApiError } from "@/lib/api-client";
import type { PurchaseOrderDetail, Supplier } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { usePurchaseOrder, useSavePurchaseOrder, useSuppliers } from "./api";
import { today } from "./format";

interface OrderLine {
  itemId: string;
  name: string;
  sku: string;
  unit: string;
  quantity: string;
  rate: string;
}

export function PurchaseOrderFormPage() {
  const { id } = useParams();
  const existing = usePurchaseOrder(id);
  const suppliers = useSuppliers({ page: 1, limit: 100, isActive: true, sort: "name" });
  if ((id && existing.isPending) || suppliers.isPending) return <Skeleton className="h-96 w-full rounded-card" />;
  const error = existing.error ?? suppliers.error;
  if (error) return <ErrorBanner title="Couldn't open the order" message={errorMessage(error)} />;
  return <OrderForm key={existing.data?.id ?? "new"} order={existing.data} suppliers={suppliers.data?.data ?? []} />;
}

function OrderForm({ order, suppliers }: { order?: PurchaseOrderDetail; suppliers: Supplier[] }) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSavePurchaseOrder(order?.id);
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? "");
  const [expectedDate, setExpectedDate] = useState(order?.expectedDate ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [lines, setLines] = useState<OrderLine[]>(
    () =>
      order?.lines.map((l) => ({
        itemId: l.itemId,
        name: l.name,
        sku: l.sku,
        unit: l.unit,
        quantity: String(Number(l.quantity)),
        rate: Number(l.rate) ? l.rate : "",
      })) ?? [],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const errs: Record<string, string> = {};
    if (!supplierId) errs.supplierId = "Choose the supplier";
    if (!lines.length) errs.lines = "Add at least one item";
    lines.forEach((l, i) => {
      if (!(Number(l.quantity) > 0)) errs[`lines.${i}.quantity`] = "Enter the quantity";
    });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      const po = await save.mutateAsync({
        supplierId,
        expectedDate: expectedDate || null,
        note: note.trim() || null,
        lines: lines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity), rate: Number(l.rate) || 0 })),
      });
      toast({ message: order ? `${po.number} saved` : `${po.number} created` });
      navigate(`/purchases/orders/${po.id}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/orders" className="hover:text-navy-700">
              Purchase orders
            </Link>{" "}
            / {order ? order.number : "New"}
          </>
        }
        title={order ? `Edit ${order.number}` : "New purchase order"}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader
            title="Items"
            subtitle="Expected rate before GST is optional; it fills the bill when goods arrive."
          />
          <CardBody className="space-y-4">
            <ItemPicker
              exclude={lines.map((l) => l.itemId)}
              onSelect={(item) =>
                setLines((ls) => [
                  ...ls,
                  { itemId: item.id, name: item.name, sku: item.sku, unit: item.unit, quantity: "1", rate: "" },
                ])
              }
            />
            {errors.lines && <p className="text-helper text-danger">{errors.lines}</p>}
            {lines.length > 0 && (
              <div className="overflow-x-auto rounded-card border border-border">
                <table className="w-full text-body">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="eyebrow h-10 px-4 text-left font-semibold text-slate">Item</th>
                      <th className="eyebrow h-10 w-36 px-4 text-right font-semibold text-slate">Quantity</th>
                      <th className="eyebrow h-10 w-36 px-4 text-right font-semibold text-slate">Expected rate</th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={l.itemId} className="border-b border-border align-top last:border-0">
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-ink">{l.name}</p>
                          <p className="font-mono text-helper text-slate">{l.sku}</p>
                          {errors[`lines.${i}.quantity`] && (
                            <p className="text-helper text-danger">{errors[`lines.${i}.quantity`]}</p>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label={`Quantity of ${l.name}`}
                            inputMode="decimal"
                            align="right"
                            suffix={l.unit}
                            value={l.quantity}
                            onChange={(e) =>
                              setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label={`Expected rate of ${l.name}`}
                            inputMode="decimal"
                            align="right"
                            placeholder="—"
                            value={l.rate}
                            onChange={(e) =>
                              setLines((ls) => ls.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))
                            }
                          />
                        </td>
                        <td className="px-1 py-2">
                          <button
                            type="button"
                            aria-label={`Remove ${l.name}`}
                            onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                            className="inline-flex size-8 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {total > 0 && (
              <p className="text-right text-body text-slate">
                Estimated value before GST: {formatINR(total, { exact: true })}
              </p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Order" />
          <CardBody>
            <FormGrid className="sm:grid-cols-1">
              <Field label="Supplier" required error={errors.supplierId}>
                {(p) => (
                  <Select {...p} autoFocus={!order} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Choose a supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Expected by" error={errors.expectedDate}>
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
              <Field label="Note for the supplier" error={errors.note}>
                {(p) => (
                  <Textarea {...p} rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                )}
              </Field>
            </FormGrid>
          </CardBody>
        </Card>
      </div>
      <div className="mt-6 flex justify-end gap-3 border-t border-border pt-5">
        <Button variant="ghost" onClick={() => navigate(order ? `/purchases/orders/${order.id}` : "/purchases/orders")}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending} loadingText="Saving…">
          {order ? "Save order" : "Create order"}
        </Button>
      </div>
    </form>
  );
}
