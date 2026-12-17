import { useCallback, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api-client";
import type { InvoiceDetail } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { listPendingBills, removePendingBill, savePendingBill, type PendingBill } from "./offline-store";

const RETRY_MS = 30_000;

// Bills charged without internet are sent, oldest first, as soon as the connection is back (and every 30 s).
// Each keeps its Idempotency-Key, so a bill the server already saved comes back as the same invoice.
export function useOfflineBills(branchId: string | undefined) {
  const toast = useToast();
  const qc = useQueryClient();
  const busy = useRef(false);
  const key = ["offline-bills", branchId ?? "none"] as const;
  const bills =
    useQuery({
      queryKey: key,
      queryFn: () => (branchId ? listPendingBills(branchId) : Promise.resolve([])),
      staleTime: Infinity,
      retry: false,
    }).data ?? [];

  const refresh = useCallback(
    () => qc.invalidateQueries({ queryKey: ["offline-bills", branchId ?? "none"] }),
    [qc, branchId],
  );

  const sync = useCallback(async () => {
    if (!branchId || busy.current || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    busy.current = true;
    let sent = 0;
    try {
      // One at a time, oldest first: stop at the first network error so bills keep their order.
      for (const bill of await listPendingBills(branchId)) {
        if (bill.error) continue; // waits for "Try again"
        try {
          // react-doctor-disable-next-line async-await-in-loop -- sequential on purpose (see above)
          const invoice = await api.post<InvoiceDetail>("/invoices", bill.body, {
            headers: { "Idempotency-Key": bill.key },
            timeoutMs: 30_000,
          });
          await removePendingBill(bill.key);
          sent++;
          toast({
            message: `Offline bill for ${bill.customerName} saved as ${invoice.number}. Print it from Invoices.`,
          });
        } catch (err) {
          if (err instanceof ApiError && err.code === "NETWORK") break;
          await savePendingBill({ ...bill, error: errorMessage(err) });
        }
      }
    } finally {
      busy.current = false;
      await refresh();
      if (sent)
        for (const key of ["invoices", "shifts", "inventory", "customer-credit"])
          qc.invalidateQueries({ queryKey: [key] });
    }
  }, [branchId, qc, refresh, toast]);

  useEffect(() => {
    const first = window.setTimeout(() => void sync(), 0);
    const onOnline = () => void sync();
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => void sync(), RETRY_MS);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [sync]);

  const queue = useCallback(
    async (bill: PendingBill) => {
      const ok = await savePendingBill(bill);
      await refresh();
      return ok;
    },
    [refresh],
  );

  const retry = useCallback(
    async (bill: PendingBill) => {
      await savePendingBill({ ...bill, error: undefined });
      await sync();
    },
    [sync],
  );

  const discard = useCallback(
    async (key: string) => {
      await removePendingBill(key);
      await refresh();
    },
    [refresh],
  );

  return { bills, queue, sync, retry, discard };
}
