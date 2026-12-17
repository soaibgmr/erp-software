import {
  PURCHASE_BILL_STATUS_LABELS,
  PURCHASE_ORDER_STATUS_LABELS,
  type PurchaseBillStatus,
  type PurchaseOrderStatus,
} from "@erp-software/shared";
import type { Tone } from "@/components/ui/Badge";
import type { PurchaseBill } from "@/lib/types";

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const billTones: Record<PurchaseBillStatus, Tone> = {
  DRAFT: "neutral",
  UNPAID: "warning",
  PARTIALLY_PAID: "info",
  PAID: "success",
  CANCELLED: "neutral",
};

// Overdue wins over unpaid / partly paid.
export const billBadge = (b: Pick<PurchaseBill, "status" | "overdue">): { tone: Tone; label: string } =>
  b.overdue
    ? { tone: "danger", label: PURCHASE_BILL_STATUS_LABELS.OVERDUE }
    : { tone: billTones[b.status], label: PURCHASE_BILL_STATUS_LABELS[b.status] };

const orderTones: Record<PurchaseOrderStatus, Tone> = {
  DRAFT: "neutral",
  SENT: "info",
  PARTLY_RECEIVED: "warning",
  RECEIVED: "success",
  CLOSED: "neutral",
  CANCELLED: "neutral",
};

export const orderBadge = (s: PurchaseOrderStatus) => ({ tone: orderTones[s], label: PURCHASE_ORDER_STATUS_LABELS[s] });

// "DD-MM-YYYY" for date-only values (no time zone shift).
export const formatDay = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : "—";
