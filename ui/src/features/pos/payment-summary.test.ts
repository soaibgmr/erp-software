import { describe, expect, it } from "vitest";
import { summarisePayments, toPaymentRows, type PaymentDraft } from "./payment-summary";

const cash = (amount: string): PaymentDraft => ({ mode: "CASH", amount, reference: "" });
const upi = (amount: string): PaymentDraft => ({ mode: "UPI", amount, reference: "ref-1" });

describe("payment box", () => {
  it("more cash than the bill: fully paid, change to return", () => {
    const s = summarisePayments(87_300, [cash("1000")]);
    expect(s).toMatchObject({ paidPaise: 87_300, balancePaise: 0, changePaise: 12_700 });
    expect(toPaymentRows([cash("1000")], s)).toEqual([{ mode: "CASH", amount: 873, tendered: 1000, reference: null }]);
  });

  it("less cash than the bill: the rest is the pay-later balance", () => {
    const s = summarisePayments(87_300, [cash("500")]);
    expect(s).toMatchObject({ paidPaise: 50_000, balancePaise: 37_300, changePaise: 0 });
    expect(toPaymentRows([cash("500")], s)).toEqual([{ mode: "CASH", amount: 500, tendered: 500, reference: null }]);
  });

  it("UPI plus cash: UPI counts first, extra cash is change", () => {
    const drafts = [cash("1000"), upi("200")];
    const s = summarisePayments(87_300, drafts);
    expect(s).toMatchObject({ paidPaise: 87_300, balancePaise: 0, changePaise: 32_700 });
    expect(s.byMode).toEqual([
      { mode: "CASH", paidPaise: 67_300 },
      { mode: "UPI", paidPaise: 20_000 },
    ]);
  });

  it("flags an empty row and UPI above the bill", () => {
    expect(summarisePayments(87_300, [cash("")]).missing).toEqual([0]);
    expect(summarisePayments(87_300, [upi("900")]).overpaidPaise).toBe(2_700);
  });
});
