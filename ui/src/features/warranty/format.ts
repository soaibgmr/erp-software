import {
  SERIAL_STATUS_LABELS,
  WARRANTY_CLAIM_STATUS_LABELS,
  type SerialStatus,
  type WarrantyClaimStatus,
} from "@erp-software/shared";
import type { Tone } from "@/components/ui/Badge";

export { formatDay } from "@/features/purchases/format";

const claimTones: Record<WarrantyClaimStatus, Tone> = {
  OPEN: "warning",
  SENT_TO_SUPPLIER: "info",
  REPLACED: "success",
  REJECTED: "danger",
  CLOSED: "neutral",
};

export const claimBadge = (s: WarrantyClaimStatus) => ({ tone: claimTones[s], label: WARRANTY_CLAIM_STATUS_LABELS[s] });

const serialTones: Record<SerialStatus, Tone> = {
  IN_STOCK: "info",
  SOLD: "success",
  IN_CLAIM: "warning",
  REPLACED: "neutral",
  RETURNED: "info",
  SCRAPPED: "neutral",
};

export const serialBadge = (s: SerialStatus) => ({ tone: serialTones[s], label: SERIAL_STATUS_LABELS[s] });

export const OPEN_CLAIM_STATUSES: readonly WarrantyClaimStatus[] = ["OPEN", "SENT_TO_SUPPLIER"];
