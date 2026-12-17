import type { CustomerLedger } from "@/lib/types";

export const STATEMENT_KIND_LABELS: Record<CustomerLedger["entries"][number]["kind"], string> = {
  INVOICE: "Bill",
  OPENING_BALANCE: "Old dues",
  PAYMENT: "Payment",
  PAYMENT_REVERSAL: "Payment reversed",
  REFUND: "Refund",
  CREDIT_NOTE: "Credit note",
};

// Today and the start of the financial year (1 April), as YYYY-MM-DD in India.
export const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const financialYearStart = () => {
  const t = todayInIndia();
  const y = Number(t.slice(0, 4));
  return Number(t.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`;
};

// "DD-MM-YYYY" for date-only values (no time zone shift).
export const formatDay = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : "—";

export const statementPrintPath = (id: string, from: string, to: string, branchId?: string) =>
  `/print/customer-statement/${id}?${new URLSearchParams({ from, to, ...(branchId && { branchId }) })}`;
