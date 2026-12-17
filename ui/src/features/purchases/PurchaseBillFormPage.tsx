import { useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { formatINR, fromPaise, GST_RATES } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { useHotkey } from "@/app/hotkeys";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Field";
import { Kbd } from "@/components/ui/Kbd";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { ItemPicker } from "@/features/inventory/components/ItemPicker";
import { api, ApiError } from "@/lib/api-client";
import type { ItemDetail, PurchaseBillDetail, PurchaseOrderDetail, Supplier } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";
import { usePurchaseBill, usePurchaseOrder, useSavePurchaseBill, useSuppliers } from "./api";
import {
  billBody,
  linesFromDraft,
  linesFromOrder,
  newKey,
  priceBill,
  rateJumped,
  type BillCharge,
  type BillLine,
} from "./bill-form";
import { today } from "./format";

// New purchase bill, a draft being edited (/purchases/bills/:id/edit), or goods received against
// a purchase order (?poId=). F7 supplier · F3 add item · Ctrl+S save draft · Ctrl+Enter post.
export function PurchaseBillFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const draft = usePurchaseBill(id);
  const order = usePurchaseOrder(id ? undefined : (params.get("poId") ?? undefined));
  const suppliers = useSuppliers({ page: 1, limit: 100, isActive: true, sort: "name" });

  if ((id && draft.isPending) || order.isLoading || suppliers.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  const error = draft.error ?? order.error ?? suppliers.error;
  if (error) return <ErrorBanner title="Couldn't open the bill" message={errorMessage(error)} />;
  if (draft.data && draft.data.status !== "DRAFT")
    return (
      <ErrorBanner
        title="This bill is already posted"
        message="Posted bills can't be changed. Cancel it or return goods instead."
      />
    );

  return (
    <BillForm
      key={draft.data?.id ?? order.data?.id ?? "new"}
      draft={draft.data}
      order={order.data}
      suppliers={suppliers.data?.data ?? []}
      presetSupplierId={params.get("supplierId") ?? undefined}
    />
  );
}

function BillForm({
  draft,
  order,
  suppliers,
  presetSupplierId,
}: {
  draft?: PurchaseBillDetail;
  order?: PurchaseOrderDetail;
  suppliers: Supplier[];
  presetSupplierId?: string;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const { branch, can } = useAuth();
  const save = useSavePurchaseBill(draft?.id);
  const supplierRef = useRef<HTMLSelectElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const [supplierId, setSupplierId] = useState(draft?.supplier.id ?? order?.supplier.id ?? presetSupplierId ?? "");
  const [supplierBillNo, setSupplierBillNo] = useState(draft?.supplierBillNo ?? "");
  const [billDate, setBillDate] = useState(draft?.billDate ?? today());
  const [dueDate, setDueDate] = useState(draft?.dueDate ?? "");
  const [billTotal, setBillTotal] = useState(draft ? draft.grandTotal : "");
  const [itcEligible, setItcEligible] = useState(draft?.itcEligible ?? true);
  const [note, setNote] = useState(draft?.note ?? "");
  const poId = draft?.purchaseOrder?.id ?? order?.id ?? null;
  const [lines, setLines] = useState<BillLine[]>(() =>
    draft ? linesFromDraft(draft) : order ? linesFromOrder(order) : [],
  );
  const [charges, setCharges] = useState<BillCharge[]>(() =>
    draft?.charges.length
      ? draft.charges.map((c) => ({
          key: newKey(),
          label: c.label,
          amount: c.amount,
          gstRate: String(Number(c.gstRate)),
        }))
      : [],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const supplier =
    suppliers.find((s) => s.id === supplierId) ??
    (draft && { ...draft.supplier, gstType: draft.supplierGstType, stateCode: draft.supplierState });
  const { priced, supplyType, chargesGst } = priceBill({
    lines,
    charges,
    supplier: supplier && "gstType" in supplier ? supplier : undefined,
    branchStateCode: branch?.stateCode ?? "",
    itcEligible,
    billTotal,
  });
  const p = (paise: number) => formatINR(fromPaise(paise), { exact: true });
  const interState = supplyType === "INTER_STATE";

  const addItem = async (item: Parameters<NonNullable<Parameters<typeof ItemPicker>[0]["onSelect"]>>[0]) => {
    const key = newKey();
    setLines((ls) => [
      ...ls,
      {
        key,
        item,
        quantity: "1",
        rate: "",
        discountPercent: "",
        gstRate: chargesGst ? String(item.gstRate) : "0",
        poLineId: null,
        lastRate: null,
      },
    ]);
    // The last purchase rate fills the rate (cost fields come only with cost.view).
    if (!can("cost.view")) return;
    try {
      const d = await api.get<ItemDetail>(`/items/${item.id}`);
      const last = d.lastPurchaseRate ? Number(d.lastPurchaseRate) : null;
      const fallback = last ?? (d.purchasePrice && Number(d.purchasePrice) > 0 ? Number(d.purchasePrice) : null);
      setLines((ls) =>
        ls.map((l) =>
          l.key === key ? { ...l, lastRate: last, rate: l.rate || (fallback ? fallback.toFixed(2) : "") } : l,
        ),
      );
    } catch {
      // The rate stays empty; the user types it.
    }
  };

  const setLine = (key: string, patch: Partial<BillLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const setCharge = (key: string, patch: Partial<BillCharge>) =>
    setCharges((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  async function submit(post: boolean) {
    if (save.isPending) return;
    const errs: Record<string, string> = {};
    if (!supplierId) errs.supplierId = "Choose the supplier";
    if (!supplierBillNo.trim()) errs.supplierBillNo = "Enter the supplier's bill number";
    if (!billDate) errs.billDate = "Enter the bill date";
    if (!lines.length) errs.lines = "Add at least one item";
    lines.forEach((l, i) => {
      if (!(Number(l.quantity) > 0)) errs[`lines.${i}.quantity`] = "Enter the quantity";
      if (l.rate === "" || !(Number(l.rate) >= 0)) errs[`lines.${i}.rate`] = "Enter the rate";
    });
    for (const issue of priced.issues)
      errs[issue.line == null ? "billTotal" : `lines.${issue.line}.discount`] = issue.message;
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast({ message: "Check the highlighted fields", tone: "error" });
      return;
    }
    try {
      const bill = await save.mutateAsync({
        ...billBody({
          supplierId,
          supplierBillNo,
          billDate,
          dueDate,
          billTotal,
          itcEligible,
          poId,
          note,
          lines,
          charges,
        }),
        post,
      });
      if (draft && post) {
        const posted = await api.post<PurchaseBillDetail>(`/purchase-bills/${draft.id}/post`, {});
        toast({ message: `${posted.number} posted; stock added` });
      } else {
        toast({ message: post ? `${bill.number} posted; stock added` : "Draft saved" });
      }
      navigate(`/purchases/bills/${bill.id}`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
        setErrors(err.fieldErrors);
        toast({ message: "Check the highlighted fields", tone: "error" });
      } else toast({ message: errorMessage(err), tone: "error" });
    }
  }

  useHotkey("f7", () => supplierRef.current?.focus());
  useHotkey("f3", () => pickerRef.current?.querySelector("input")?.focus());
  useHotkey("mod+s", () => void submit(false), { allowInInputs: true, skipInDialogs: true });
  useHotkey("mod+enter", () => void submit(true), { allowInInputs: true, skipInDialogs: true });

  const th = "eyebrow h-10 px-3 font-semibold text-slate";
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit(true);
      }}
    >
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/bills" className="hover:text-navy-700">
              Purchase bills
            </Link>{" "}
            / {draft ? "Edit draft" : "New"}
          </>
        }
        title={order ? `Receive goods: ${order.number}` : draft ? "Edit draft bill" : "New purchase bill"}
        description={`Goods come into ${branch?.name ?? "this branch"} when you post the bill.`}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Supplier's bill" />
            <CardBody>
              <FormGrid className="lg:grid-cols-4">
                <Field label="Supplier (F7)" required error={errors.supplierId} className="lg:col-span-2">
                  {(fp) => (
                    <Select
                      {...fp}
                      ref={supplierRef}
                      autoFocus={!supplierId}
                      disabled={Boolean(order)}
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                    >
                      <option value="">Choose a supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.gstin ? ` · ${s.gstin}` : ""}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label="Their bill no." required error={errors.supplierBillNo}>
                  {(fp) => (
                    <Input
                      {...fp}
                      autoFocus={Boolean(supplierId)}
                      maxLength={40}
                      value={supplierBillNo}
                      onChange={(e) => setSupplierBillNo(e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Bill date" required error={errors.billDate}>
                  {(fp) => (
                    <Input
                      {...fp}
                      type="date"
                      max={today()}
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                    />
                  )}
                </Field>
              </FormGrid>
              {supplier && (
                <p className="mt-3 text-helper text-slate">
                  {!chargesGst
                    ? "This supplier doesn't charge GST: the amount is the cost."
                    : interState
                      ? "Supplier from another state: IGST."
                      : "Supplier from your state: CGST + SGST."}
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Items"
              subtitle="Rates before GST, as printed on the supplier's bill."
              actions={
                <span className="text-helper text-slate">
                  <Kbd>F3</Kbd> add item
                </span>
              }
            />
            <CardBody className="space-y-4">
              {!order && (
                <div ref={pickerRef}>
                  <ItemPicker
                    exclude={lines.map((l) => l.item.id)}
                    onSelect={(item) => void addItem(item)}
                    autoFocus={Boolean(draft)}
                  />
                </div>
              )}
              {errors.lines && <p className="text-helper text-danger">{errors.lines}</p>}
              {lines.length > 0 && (
                <div className="overflow-x-auto rounded-card border border-border">
                  <table className="w-full min-w-[860px] text-body">
                    <thead>
                      <tr className="border-b border-border">
                        <th className={cn(th, "text-left")}>Item</th>
                        <th className={cn(th, "w-28 text-right")}>Qty</th>
                        <th className={cn(th, "w-32 text-right")}>Rate</th>
                        <th className={cn(th, "w-24 text-right")}>Disc %</th>
                        <th className={cn(th, "w-24 text-right")}>GST %</th>
                        <th className={cn(th, "text-right")}>Taxable</th>
                        <th className={cn(th, "text-right")}>Total</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l, i) => {
                        const r = priced.lines[i];
                        const err = (f: string) => errors[`lines.${i}.${f}`];
                        const lineErr =
                          err("quantity") ?? err("rate") ?? err("discount") ?? err("itemId") ?? err("poLineId");
                        return (
                          <tr key={l.key} className="border-b border-border align-top last:border-0">
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-ink">{l.item.name}</p>
                              <p className="text-helper text-slate">
                                <span className="font-mono">{l.item.sku}</span>
                                {l.lastRate != null && ` · last ${formatINR(l.lastRate, { exact: true })}`}
                                {l.poLineId && " · on order"}
                              </p>
                              {rateJumped(l) && (
                                <p className="mt-0.5 flex items-center gap-1 text-helper text-warning">
                                  <AlertTriangle className="size-3.5" /> More than 10% above the last rate
                                </p>
                              )}
                              {lineErr && <p className="mt-0.5 text-helper text-danger">{lineErr}</p>}
                            </td>
                            <td className="px-2 py-2">
                              <Input
                                aria-label={`Quantity of ${l.item.name}`}
                                aria-invalid={err("quantity") ? true : undefined}
                                inputMode="decimal"
                                align="right"
                                suffix={l.item.unit}
                                value={l.quantity}
                                onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <Input
                                aria-label={`Rate of ${l.item.name}`}
                                aria-invalid={err("rate") ? true : undefined}
                                inputMode="decimal"
                                align="right"
                                value={l.rate}
                                onChange={(e) => setLine(l.key, { rate: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <Input
                                aria-label={`Discount percent on ${l.item.name}`}
                                inputMode="decimal"
                                align="right"
                                placeholder="0"
                                value={l.discountPercent}
                                onChange={(e) => setLine(l.key, { discountPercent: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <Select
                                aria-label={`GST rate of ${l.item.name}`}
                                disabled={!chargesGst}
                                value={chargesGst ? l.gstRate : "0"}
                                onChange={(e) => setLine(l.key, { gstRate: e.target.value })}
                              >
                                {GST_RATES.map((g) => (
                                  <option key={g} value={String(g)}>
                                    {g}%
                                  </option>
                                ))}
                              </Select>
                            </td>
                            <td className="px-3 py-3 text-right tabular">{r ? p(r.taxablePaise) : "—"}</td>
                            <td className="px-3 py-3 text-right font-medium tabular">{r ? p(r.totalPaise) : "—"}</td>
                            <td className="px-1 py-2">
                              <button
                                type="button"
                                aria-label={`Remove ${l.item.name}`}
                                onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                                className="inline-flex size-8 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Freight and other charges"
              subtitle="Spread over the items by value, so they count in each part's cost."
              actions={
                charges.length < 5 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Plus className="size-4" />}
                    onClick={() =>
                      setCharges((cs) => [
                        ...cs,
                        {
                          key: newKey(),
                          label: cs.length ? "Other" : "Freight",
                          amount: "",
                          gstRate: chargesGst ? "18" : "0",
                        },
                      ])
                    }
                  >
                    Add charge
                  </Button>
                )
              }
            />
            {charges.length > 0 && (
              <CardBody className="space-y-3">
                {charges.map((c, i) => (
                  <div key={c.key} className="grid grid-cols-[1fr_140px_110px_40px] items-start gap-3">
                    <Input
                      aria-label="Charge"
                      maxLength={40}
                      value={c.label}
                      onChange={(e) => setCharge(c.key, { label: e.target.value })}
                    />
                    <Input
                      aria-label={`Amount of ${c.label}`}
                      aria-invalid={errors[`charges.${i}.amount`] ? true : undefined}
                      inputMode="decimal"
                      align="right"
                      suffix="₹"
                      value={c.amount}
                      onChange={(e) => setCharge(c.key, { amount: e.target.value })}
                    />
                    <Select
                      aria-label={`GST on ${c.label}`}
                      disabled={!chargesGst}
                      value={chargesGst ? c.gstRate : "0"}
                      onChange={(e) => setCharge(c.key, { gstRate: e.target.value })}
                    >
                      {GST_RATES.map((g) => (
                        <option key={g} value={String(g)}>
                          GST {g}%
                        </option>
                      ))}
                    </Select>
                    <button
                      type="button"
                      aria-label={`Remove ${c.label}`}
                      onClick={() => setCharges((cs) => cs.filter((x) => x.key !== c.key))}
                      className="inline-flex size-10 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </CardBody>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="xl:sticky xl:top-4">
            <CardHeader title="Totals" />
            <CardBody className="space-y-4">
              <dl className="space-y-1.5 text-body">
                <Row label="Items (after discount)" value={p(priced.itemsTaxablePaise)} />
                {priced.chargesPaise > 0 && <Row label="Charges" value={p(priced.chargesPaise)} />}
                {interState ? (
                  <Row label="IGST" value={p(priced.igstPaise)} />
                ) : (
                  <>
                    <Row label="CGST" value={p(priced.cgstPaise)} />
                    <Row label="SGST" value={p(priced.sgstPaise)} />
                  </>
                )}
                <Row label="Round off" value={p(priced.roundOffPaise)} />
                <div className="border-t border-border pt-2">
                  <Row label="Bill total" value={p(priced.totalPaise)} strong />
                </div>
              </dl>
              <Field
                label="Total on the supplier's bill"
                error={errors.billTotal}
                helper="Optional. Up to ₹10 difference goes into round off."
              >
                {(fp) => (
                  <Input
                    {...fp}
                    inputMode="decimal"
                    align="right"
                    suffix="₹"
                    value={billTotal}
                    onChange={(e) => setBillTotal(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Due date" error={errors.dueDate} helper="Empty = bill date + the supplier's payment days.">
                {(fp) => (
                  <Input
                    {...fp}
                    type="date"
                    min={billDate}
                    value={dueDate ?? ""}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                )}
              </Field>
              {chargesGst && (
                <Checkbox
                  label="GST can be claimed (ITC)"
                  description="Untick for goods you can't claim GST on; their GST is then part of the cost."
                  checked={itcEligible}
                  onChange={(e) => setItcEligible(e.target.checked)}
                />
              )}
              <Field label="Note" error={errors.note}>
                {(fp) => (
                  <Textarea {...fp} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                )}
              </Field>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
        <Button variant="ghost" onClick={() => navigate(draft ? `/purchases/bills/${draft.id}` : "/purchases/bills")}>
          Cancel
        </Button>
        <Button variant="outline" loading={save.isPending} onClick={() => void submit(false)}>
          Save draft <Kbd className="ml-1">Ctrl S</Kbd>
        </Button>
        <Button type="submit" loading={save.isPending} loadingText="Posting…">
          Post bill and add stock{" "}
          <Kbd dark className="ml-1">
            Ctrl ↵
          </Kbd>
        </Button>
      </div>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong ? "text-section font-bold text-ink" : "text-slate")}>
      <dt>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}
