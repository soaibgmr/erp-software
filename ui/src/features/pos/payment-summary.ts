import type { PaymentMethod } from "@erp-software/shared";
import type { InvoiceDetail } from "@/lib/types";

// The bill just charged, kept for "Reprint".
export interface SavedBill {
  invoice: InvoiceDetail;
  changePaise: number;
}

// What the cashier typed in the payment box. For cash only "Cash received" is typed; the part that
// goes towards the bill is worked out from it (anything above what is still due is change).
export interface PaymentDraft {
  mode: PaymentMethod;
  // Cash: the cash received (notes handed over). UPI / card: the amount paid.
  amount: string;
  reference: string;
}

export interface PaymentRowResult {
  paidPaise: number;
  changePaise: number;
}

export interface PaymentSummary {
  rows: PaymentRowResult[];
  // Money that goes towards the bill.
  paidPaise: number;
  // Still owed after this payment: added to the customer's dues (pay later).
  balancePaise: number;
  // Cash to hand back.
  changePaise: number;
  // Non-cash payments above what is still due (can't be handed back as change).
  overpaidPaise: number;
  byMode: { mode: PaymentMethod; paidPaise: number }[];
  // A row with no amount typed.
  missing: number[];
}

export const toPaise = (s: string) => Math.round((Number(s) || 0) * 100);

// UPI / card first take what they were typed for; then cash fills what is left, and any extra cash is change.
export function summarisePayments(totalPaise: number, drafts: PaymentDraft[]): PaymentSummary {
  const nonCash = drafts.reduce((s, d) => s + (d.mode === "CASH" ? 0 : toPaise(d.amount)), 0);
  let due = Math.max(totalPaise - nonCash, 0);
  const rows = drafts.map((d) => {
    const typed = toPaise(d.amount);
    if (d.mode !== "CASH") return { paidPaise: typed, changePaise: 0 };
    const paidPaise = Math.min(typed, due);
    due -= paidPaise;
    return { paidPaise, changePaise: typed - paidPaise };
  });
  const paidPaise = rows.reduce((s, r) => s + r.paidPaise, 0);
  const byMode = new Map<PaymentMethod, number>();
  drafts.forEach((d, i) => byMode.set(d.mode, (byMode.get(d.mode) ?? 0) + rows[i]!.paidPaise));
  return {
    rows,
    paidPaise,
    balancePaise: Math.max(totalPaise - paidPaise, 0),
    changePaise: rows.reduce((s, r) => s + r.changePaise, 0),
    overpaidPaise: Math.max(nonCash - totalPaise, 0),
    byMode: [...byMode].filter(([, p]) => p > 0).map(([mode, p]) => ({ mode, paidPaise: p })),
    missing: drafts.flatMap((d, i) => (toPaise(d.amount) > 0 ? [] : [i])),
  };
}

// What the API gets: `amount` is the part towards the bill; for cash, `tendered` is the cash received.
// Cash that went entirely to change (nothing left to pay) is left out.
export function toPaymentRows(drafts: PaymentDraft[], summary: PaymentSummary) {
  return drafts.flatMap((d, i) => {
    const { paidPaise } = summary.rows[i]!;
    if (paidPaise <= 0) return [];
    return [
      {
        mode: d.mode,
        amount: paidPaise / 100,
        tendered: d.mode === "CASH" ? toPaise(d.amount) / 100 : null,
        reference: d.reference.trim() || null,
      },
    ];
  });
}
