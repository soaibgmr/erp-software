import { useState } from "react";
import { Link } from "react-router";
import { Check, Plus, Printer, ShieldCheck, Trash2 } from "lucide-react";
import {
  formatINR,
  formatQty,
  cashNotesTotalPaise,
  PAYMENT_METHOD_LABELS,
  POS_PAYMENT_METHODS,
  type PaymentMethod,
} from "@erp-software/shared";
import { CashNotesCounter } from "./CashNotesCounter";
import { useAuth } from "@/app/auth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, PasswordInput, Select, Textarea } from "@/components/ui/Field";
import { UpiQr } from "@/components/common/UpiQr";
import { useBusiness } from "@/features/settings/api";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useCloseShift, useDiscardHeldCart, useHeldCarts, useOpenShift } from "@/features/invoices/api";
import type { CustomerCredit, HeldCart, ShiftReport } from "@/lib/types";
import { cn, errorMessage, formatDateTime } from "@/lib/utils";
import type { PosMode } from "./modes";
import { summarisePayments, toPaise, toPaymentRows, type PaymentDraft } from "./payment-summary";

export interface PaymentRow {
  mode: PaymentMethod;
  amount: number;
  tendered?: number | null;
  reference?: string | null;
}

const inr = (paise: number) => formatINR(paise / 100, { exact: true });

// ---------- Payment (split, cash received, pay-later balance) ----------

let nextRowId = 0;

interface DraftRow extends PaymentDraft {
  id: number;
}

export function PaymentDialog({
  open,
  totalPaise,
  mode,
  customer,
  vehicleNumber,
  itemCount,
  unitCount,
  busy,
  onClose,
  onConfirm,
  exchangePaise = 0,
}: {
  open: boolean;
  totalPaise: number;
  // Value of old parts taken back; already taken off totalPaise.
  exchangePaise?: number;
  mode: PosMode;
  customer: CustomerCredit | null;
  vehicleNumber: string | null;
  itemCount: number;
  unitCount: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: (payments: PaymentRow[]) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={`Collect ${formatINR(totalPaise / 100)}`} size="md">
      {open && exchangePaise > 0 && (
        <p className="mb-3 rounded-input bg-success-50 px-3 py-2 text-helper text-success">
          Old part exchange of {formatINR(exchangePaise / 100, { exact: true })} is already taken off.
        </p>
      )}
      {open && (
        <PaymentForm
          totalPaise={totalPaise}
          mode={mode}
          customer={customer}
          vehicleNumber={vehicleNumber}
          itemCount={itemCount}
          unitCount={unitCount}
          busy={busy}
          onCancel={onClose}
          onConfirm={onConfirm}
        />
      )}
    </Modal>
  );
}

function PaymentForm({
  totalPaise,
  mode,
  customer,
  vehicleNumber,
  itemCount,
  unitCount,
  busy,
  onCancel,
  onConfirm,
}: {
  totalPaise: number;
  mode: PosMode;
  customer: CustomerCredit | null;
  vehicleNumber: string | null;
  itemCount: number;
  unitCount: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (payments: PaymentRow[]) => void;
}) {
  const { can } = useAuth();
  const [rows, setRows] = useState<DraftRow[]>(() =>
    mode === "CREDIT" ? [] : [{ id: ++nextRowId, mode, amount: (totalPaise / 100).toFixed(2), reference: "" }],
  );
  const summary = summarisePayments(totalPaise, rows);
  const { data: business } = useBusiness();
  const shopName = business ? (business.tradeName ?? business.legalName) : "";
  // A QR code for the UPI part of the payment, when the shop has a UPI ID.
  const upiAmount = rows.filter((r) => r.mode === "UPI").reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const upiQr = business?.upiId && upiAmount > 0 ? { amount: Math.round(upiAmount * 100) / 100 } : null;
  const balance = summary.balancePaise;
  const overCredit =
    balance > 0 && customer ? balance > toPaise(customer.availableCredit) && !can("credit.override") : false;

  const error =
    summary.missing.length > 0
      ? rows[summary.missing[0]!]!.mode === "CASH"
        ? "Enter the cash received"
        : "Enter the amount paid"
      : summary.overpaidPaise > 0
        ? `UPI / card payments are ${inr(summary.overpaidPaise)} more than the bill. Lower the amount.`
        : balance > 0 && !customer
          ? `${inr(balance)} is still to pay. Add the customer to keep it as pay later.`
          : null;

  const update = (i: number, patch: Partial<DraftRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form
      className="space-y-4"
      onKeyDown={(e) => {
        // Enter completes from anywhere in the dialog (incl. the Mode select, which swallows Enter natively).
        // Buttons keep their own Enter behaviour (e.g. "Back to cart", "Remove payment").
        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
        const t = e.target as HTMLElement;
        if (t.tagName === "BUTTON" || t.tagName === "TEXTAREA") return;
        e.preventDefault();
        if (!error && !busy) e.currentTarget.requestSubmit();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (error || busy) return;
        onConfirm(toPaymentRows(rows, summary));
      }}
    >
      {rows.length === 0 && (
        <p className="rounded-input bg-navy-50 px-3 py-2.5 text-body text-ink">
          Nothing is paid now. The full {inr(totalPaise)} is added to {customer?.name ?? "the customer"}'s dues (pay
          later).
        </p>
      )}
      {rows.map((r, i) => (
        <div key={r.id} className="grid grid-cols-[120px_minmax(0,1fr)_minmax(0,1fr)_32px] items-end gap-3">
          <Field label={i === 0 ? "Mode" : ""}>
            {(p) => (
              <Select {...p} value={r.mode} onChange={(e) => update(i, { mode: e.target.value as PaymentMethod })}>
                {POS_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={r.mode === "CASH" ? "Cash received" : "Amount paid"}>
            {(p) => (
              <Input
                {...p}
                autoFocus={i === rows.length - 1}
                inputMode="decimal"
                align="right"
                suffix="₹"
                value={r.amount}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => update(i, { amount: e.target.value })}
              />
            )}
          </Field>
          {r.mode === "CASH" ? (
            <div aria-hidden className="mb-2.5 text-helper text-slate">
              {summary.rows[i]!.changePaise > 0
                ? `Return ${inr(summary.rows[i]!.changePaise)}`
                : summary.rows[i]!.paidPaise > 0
                  ? `${inr(summary.rows[i]!.paidPaise)} towards the bill`
                  : ""}
            </div>
          ) : (
            <Field label="Reference">
              {(p) => (
                <Input
                  {...p}
                  placeholder={r.mode === "CARD" ? "Last 4 / approval code" : "UPI ref no."}
                  value={r.reference}
                  onChange={(e) => update(i, { reference: e.target.value })}
                />
              )}
            </Field>
          )}
          <button
            type="button"
            aria-label="Remove payment"
            onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
            className="mb-1 inline-flex size-8 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}

      {upiQr && (
        <div className="flex items-center gap-4 rounded-card border border-border p-3">
          <UpiQr upiId={business?.upiId} payeeName={shopName} amount={upiQr.amount} size={112} caption={false} />
          <p className="text-helper text-slate">
            Customer scans this with any UPI app to pay {formatINR(upiQr.amount, { exact: true })} to{" "}
            <span className="font-medium text-ink">{business?.upiId}</span>. Check the payment on your phone, then type
            the UPI ref no.
          </p>
        </div>
      )}

      <Button
        variant="outline"
        size="sm"
        icon={<Plus className="size-4" />}
        disabled={balance <= 0}
        onClick={() => {
          const id = ++nextRowId;
          setRows((rs) => [
            ...rs,
            {
              id,
              mode: rs.some((r) => r.mode === "UPI") ? "CARD" : "UPI",
              amount: (balance / 100).toFixed(2),
              reference: "",
            },
          ]);
        }}
      >
        Split payment
      </Button>

      <dl className="divide-y divide-border rounded-card border border-border text-body">
        <div className="flex justify-between px-4 py-2.5">
          <dt className="text-slate">Items</dt>
          <dd className="tabular">
            {itemCount} {itemCount === 1 ? "item" : "items"} ({formatQty(unitCount)} pcs)
            {vehicleNumber && <span className="text-slate"> · Vehicle {vehicleNumber}</span>}
          </dd>
        </div>
        <div className="flex justify-between px-4 py-2.5">
          <dt className="text-slate">Bill total</dt>
          <dd className="font-semibold tabular">{inr(totalPaise)}</dd>
        </div>
        <div className="flex items-start justify-between px-4 py-2.5">
          <dt className="text-slate">Received</dt>
          <dd className="text-right tabular">
            <span className="font-semibold">{inr(summary.paidPaise)}</span>
            {summary.byMode.length > 1 && (
              <span className="block text-helper text-slate">
                {summary.byMode.map((m) => `${PAYMENT_METHOD_LABELS[m.mode]} ${inr(m.paidPaise)}`).join(" · ")}
              </span>
            )}
          </dd>
        </div>
        {balance > 0 ? (
          <div className="flex items-start justify-between bg-warning-50 px-4 py-3 text-card">
            <dt>
              <span className="font-semibold text-warning">Balance (pay later)</span>
              {customer && <span className="block text-helper text-slate">Added to {customer.name}'s dues</span>}
            </dt>
            <dd className="font-bold text-warning tabular">{inr(balance)}</dd>
          </div>
        ) : summary.changePaise > 0 ? (
          <div className="flex justify-between bg-navy-50 px-4 py-3 text-card">
            <dt className="font-semibold">Change to return</dt>
            <dd className="font-bold tabular">{inr(summary.changePaise)}</dd>
          </div>
        ) : (
          <div className="flex items-center justify-between px-4 py-3 text-card">
            <dt className="font-semibold text-success">Fully paid</dt>
            <dd className="text-success">
              <Check className="size-5" aria-hidden />
            </dd>
          </div>
        )}
      </dl>
      {overCredit && (
        <p className="rounded-input bg-warning-50 px-3 py-2 text-helper text-warning">
          This is more dues than {customer?.name} is allowed (
          {formatINR(customer?.availableCredit ?? 0, { exact: true })} left). A manager will approve it.
        </p>
      )}
      {error && <p className="text-helper text-danger">{error}</p>}

      <div className="flex items-center justify-end gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Back to cart
        </Button>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          icon={<Printer className="size-4" />}
          disabled={Boolean(error)}
          loading={busy}
          loadingText="Saving…"
        >
          Complete and print
        </Button>
      </div>
    </form>
  );
}

// ---------- Manager approval ----------

export function OverrideDialog({
  open,
  message,
  approvals,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  message: string;
  approvals: string[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (override: { identifier: string; password: string }) => void;
}) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const what = approvals
    .map((a) => (a === "discount" ? "the discount" : "dues above the customer's limit"))
    .join(" and ");
  return (
    <Modal open={open} onClose={onClose} title="Manager approval needed">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ identifier: identifier.trim(), password });
          setPassword("");
        }}
      >
        <p className="flex gap-2 text-body text-slate">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-navy-700" />
          <span>
            {message}. A manager signs in here to approve {what || "this sale"}; the approval is recorded on the
            invoice.
          </span>
        </p>
        <Field label="Manager's mobile number">
          {(p) => (
            <Input
              {...p}
              inputMode="tel"
              autoComplete="off"
              autoFocus
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password">
          {(p) => (
            <PasswordInput {...p} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!identifier || !password} loading={busy} loadingText="Checking…">
            Approve and charge
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Hold (F8) ----------

export function HoldDialog({
  open,
  busy,
  onClose,
  onHold,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onHold: (label: string) => void;
}) {
  const [label, setLabel] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Hold this cart?">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onHold(label.trim());
          setLabel("");
        }}
      >
        <Field label="Label" helper="Optional, e.g. the customer's name or vehicle. Resume it from Held carts.">
          {(p) => <Input {...p} autoFocus maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>
            Keep billing
          </Button>
          <Button type="submit" loading={busy}>
            Hold cart
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function HeldCartsDialog({
  open,
  resuming,
  onClose,
  onResume,
}: {
  open: boolean;
  resuming: string | null;
  onClose: () => void;
  onResume: (cart: HeldCart) => void;
}) {
  const held = useHeldCarts();
  const discard = useDiscardHeldCart();
  const toast = useToast();
  const [discarding, setDiscarding] = useState<HeldCart | null>(null);

  return (
    <Modal open={open} onClose={onClose} title="Held carts" size="md">
      {held.error ? (
        <ErrorBanner
          title="Couldn't load held carts"
          message={errorMessage(held.error)}
          onRetry={() => void held.refetch()}
        />
      ) : !held.data ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full rounded-card" />
          <Skeleton className="h-14 w-full rounded-card" />
        </div>
      ) : held.data.length === 0 ? (
        <EmptyState
          title="No held carts"
          description="Press F8 to park a sale and serve the next customer."
          className="py-8"
        />
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border">
          {held.data.map((h) => (
            <li key={h.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{h.label || h.customerName || "Unlabelled cart"}</p>
                <p className="text-helper text-slate">
                  {h.lineCount} {h.lineCount === 1 ? "line" : "lines"} · {formatDateTime(h.createdAt)}
                  {h.createdBy && ` · ${h.createdBy.name}`}
                </p>
              </div>
              <span className="font-semibold tabular">{formatINR(h.total)}</span>
              <Button size="sm" loading={resuming === h.id} onClick={() => onResume(h)}>
                Resume
              </Button>
              <Button size="sm" variant="danger-outline" onClick={() => setDiscarding(h)}>
                Discard
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(discarding)}
        title="Discard this held cart?"
        body="The cart is removed for everyone at this branch. Nothing was billed or taken from stock."
        cancelLabel="Keep it"
        confirmLabel="Discard cart"
        loading={discard.isPending}
        onClose={() => setDiscarding(null)}
        onConfirm={async () => {
          try {
            await discard.mutateAsync(discarding!.id);
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
          setDiscarding(null);
        }}
      />
    </Modal>
  );
}

// ---------- Shifts ----------

export function OpenShiftCard() {
  const { me, branch } = useAuth();
  const open = useOpenShift();
  const toast = useToast();
  const [counter, setCounter] = useState("Counter 1");
  const [cash, setCash] = useState("");
  const cashOk = cash === "" || (Number.isFinite(Number(cash)) && Number(cash) >= 0);

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-section font-semibold text-ink">Open a shift to start billing</h1>
        <p className="mt-1 text-body text-slate">
          {me?.user.firstName}, count the cash in the drawer at {branch?.name}. At close you'll count again and see any
          difference.
        </p>
        <form
          className="mt-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cashOk || !counter.trim()) return;
            try {
              await open.mutateAsync({ counter: counter.trim(), openingCash: Number(cash || 0) });
              toast({ message: "Shift opened" });
            } catch (err) {
              toast({ message: errorMessage(err), tone: "error" });
            }
          }}
        >
          <Field label="Counter" required>
            {(p) => <Input {...p} maxLength={30} value={counter} onChange={(e) => setCounter(e.target.value)} />}
          </Field>
          <Field label="Opening cash" error={cashOk ? undefined : "Enter an amount"}>
            {(p) => (
              <Input
                {...p}
                autoFocus
                inputMode="decimal"
                align="right"
                suffix="₹"
                placeholder="0"
                value={cash}
                onChange={(e) => setCash(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" className="w-full" loading={open.isPending} disabled={!cashOk || !counter.trim()}>
            Open shift
          </Button>
        </form>
      </Card>
    </div>
  );
}

const COUNTED: PaymentMethod[] = ["CASH", "UPI", "CARD"];

export function CloseShiftDialog({
  shift,
  open,
  onClose,
  onExit,
}: {
  shift: ShiftReport;
  open: boolean;
  onClose: () => void;
  onExit: () => void;
}) {
  const close = useCloseShift();
  const toast = useToast();
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [byNotes, setByNotes] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const notesTotal =
    cashNotesTotalPaise(Object.fromEntries(Object.entries(notes).map(([d, n]) => [d, Number(n || 0)]))) / 100;
  const [note, setNote] = useState("");
  const [result, setResult] = useState<ShiftReport | null>(null);
  const expected = (m: PaymentMethod) => shift.methods.find((x) => x.mode === m)?.expected ?? "0.00";

  if (result) {
    return (
      <Modal
        open={open}
        onClose={onExit}
        title={`Shift closed · ${result.counter}`}
        footer={
          <>
            <Link
              to={`/invoices/shifts/${result.id}`}
              className="inline-flex h-10 items-center rounded-input border border-border px-4 font-semibold text-navy-700 hover:bg-navy-50"
            >
              View report
            </Link>
            <Button onClick={onExit}>Exit POS</Button>
          </>
        }
      >
        <p className="mb-3 text-body text-slate">
          {result.invoiceCount} invoices · sales {formatINR(result.salesTotal, { exact: true })}
          {result.cancelledCount ? ` · ${result.cancelledCount} cancelled` : ""}
        </p>
        <VarianceTable report={result} />
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title="Close shift?" size="md">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (close.isPending) return;
          try {
            const body = {
              counted: Object.fromEntries(
                COUNTED.map((m) => [m, m === "CASH" && byNotes ? notesTotal : Number(counted[m] || 0)]),
              ),
              ...(byNotes && {
                cashNotes: Object.fromEntries(
                  Object.entries(notes)
                    .map(([d, n]) => [d, Number(n || 0)])
                    .filter(([, n]) => n),
                ),
              }),
              note: note.trim() || null,
            };
            setResult(await close.mutateAsync({ id: shift.id, body }));
          } catch (err) {
            toast({ message: errorMessage(err), tone: "error" });
          }
        }}
      >
        <p className="text-body text-slate">
          Count what you took per method. Expected includes the opening cash of{" "}
          {formatINR(shift.openingCash, { exact: true })}.
        </p>
        <div className="space-y-3">
          {COUNTED.map((m) => (
            <div key={m} className="grid grid-cols-[100px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
              <span className="font-medium text-ink">{PAYMENT_METHOD_LABELS[m]}</span>
              <span className="text-right text-helper text-slate tabular">
                Expected {formatINR(expected(m), { exact: true })}
              </span>
              <Input
                aria-label={`Counted ${PAYMENT_METHOD_LABELS[m]}`}
                inputMode="decimal"
                align="right"
                suffix="₹"
                placeholder="0"
                value={m === "CASH" && byNotes ? String(notesTotal) : (counted[m] ?? "")}
                readOnly={m === "CASH" && byNotes}
                onChange={(e) => setCounted((c) => ({ ...c, [m]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div>
          <button
            type="button"
            className="text-helper font-medium text-navy-600 hover:underline"
            onClick={() => setByNotes((b) => !b)}
          >
            {byNotes ? "Type the cash total instead" : "Count cash by notes"}
          </button>
          {byNotes && (
            <div className="mt-2">
              <CashNotesCounter notes={notes} onChange={setNotes} />
            </div>
          )}
        </div>
        <Field label="Note">
          {(p) => <Textarea {...p} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>
            Keep shift open
          </Button>
          <Button type="submit" loading={close.isPending}>
            Close shift
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function VarianceTable({ report }: { report: ShiftReport }) {
  const rows = report.methods.filter((m) => Number(m.expected) !== 0 || Number(m.counted ?? 0) !== 0);
  return (
    <table className="w-full text-body">
      <thead>
        <tr className="border-b border-border text-slate">
          <th className="py-2 text-left font-medium">Method</th>
          <th className="py-2 text-right font-medium">Expected</th>
          <th className="py-2 text-right font-medium">Counted</th>
          <th className="py-2 text-right font-medium">Difference</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => {
          const v = Number(m.variance ?? 0);
          return (
            <tr key={m.mode} className="border-b border-border last:border-0">
              <td className="py-2">{PAYMENT_METHOD_LABELS[m.mode]}</td>
              <td className="py-2 text-right tabular">{formatINR(m.expected, { exact: true })}</td>
              <td className="py-2 text-right tabular">{formatINR(m.counted ?? 0, { exact: true })}</td>
              <td
                className={cn(
                  "py-2 text-right font-semibold tabular",
                  v < 0 ? "text-danger" : v > 0 ? "text-warning" : "text-success",
                )}
              >
                {v === 0 ? "—" : `${v > 0 ? "+" : "−"}${formatINR(Math.abs(v), { exact: true })}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
