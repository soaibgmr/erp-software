import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EwayBillInput, IrnCancel } from "@erp-software/shared";
import { api } from "@/lib/api-client";
import type { GstinCheckResult, InvoiceEdoc } from "@/lib/types";
import { salesKeys } from "@/features/invoices/api";

export interface EinvoiceStatus {
  provider: "none" | "sandbox";
  connected: boolean;
  test: boolean;
  enabled: boolean;
}

export function useEinvoiceStatus(enabled = true) {
  return useQuery({
    queryKey: ["e-invoice", "status"],
    queryFn: ({ signal }) => api.get<EinvoiceStatus>("/e-invoice/status", undefined, signal),
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useGstinCheck(gstin: string | null | undefined) {
  return useQuery({
    queryKey: ["gstin-check", gstin],
    queryFn: ({ signal }) => api.get<GstinCheckResult>(`/gstin/${encodeURIComponent(gstin!)}/check`, undefined, signal),
    enabled: Boolean(gstin),
    staleTime: 60 * 60_000,
    retry: false,
  });
}

function useEdocMutation<B>(invoiceId: string, run: (body: B) => Promise<InvoiceEdoc>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: salesKeys.invoice(invoiceId) });
      void qc.invalidateQueries({ queryKey: salesKeys.print(invoiceId) });
    },
  });
}

export const useGenerateIrn = (invoiceId: string) =>
  useEdocMutation<void>(invoiceId, () => api.post<InvoiceEdoc>(`/invoices/${invoiceId}/e-invoice`));

export const useCancelIrn = (invoiceId: string) =>
  useEdocMutation<IrnCancel>(invoiceId, (body) =>
    api.post<InvoiceEdoc>(`/invoices/${invoiceId}/e-invoice/cancel`, body),
  );

export const useSaveEwayBill = (invoiceId: string) =>
  useEdocMutation<Partial<EwayBillInput>>(invoiceId, (body) =>
    api.patch<InvoiceEdoc>(`/invoices/${invoiceId}/e-way-bill`, body),
  );
