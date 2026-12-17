import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SerialStatus, WarrantyClaimStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { api } from "@/lib/api-client";
import type { SerialUnit, WarrantyClaim } from "@/lib/types";

const useBranchId = () => useAuth().branch?.id ?? "none";

export const warrantyKeys = {
  all: ["warranty"] as const,
  lookup: (q: string) => ["warranty", "lookup", q] as const,
  claims: (branchId: string, f: ClaimFilters) => ["warranty", "claims", branchId, f] as const,
  claim: (id: string) => ["warranty", "claim", id] as const,
  itemSerials: (itemId: string, status?: SerialStatus) => ["warranty", "item", itemId, status ?? "all"] as const,
};

export interface ClaimFilters {
  page: number;
  status?: WarrantyClaimStatus;
  search?: string;
}

// Warranty check: every unit with this serial number.
export function useSerialLookup(q: string) {
  return useQuery({
    queryKey: warrantyKeys.lookup(q),
    queryFn: ({ signal }) => api.get<SerialUnit[]>("/serials/lookup", { q }, signal),
    enabled: q.length >= 2,
  });
}

export function useClaims(f: ClaimFilters) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: warrantyKeys.claims(branchId, f),
    queryFn: ({ signal }) => api.list<WarrantyClaim>("/warranty-claims", { ...f, limit: 20 }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useClaim(id: string | undefined) {
  return useQuery({
    queryKey: warrantyKeys.claim(id ?? ""),
    queryFn: ({ signal }) => api.get<WarrantyClaim>(`/warranty-claims/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

export function useCreateClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { serial: string; complaint: string; outOfWarrantyReason?: string | null; itemId?: string }) =>
      api.post<WarrantyClaim>("/warranty-claims", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: warrantyKeys.all }),
  });
}

export type ClaimAction =
  | { action: "send"; body: { supplierId?: string | null; note?: string | null } }
  | { action: "replace"; body: { replacementSerial: string; note?: string | null } }
  | { action: "reject"; body: { reason: string } }
  | { action: "close"; body: { note?: string | null } };

export function useClaimAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body }: ClaimAction) => api.post<WarrantyClaim>(`/warranty-claims/${id}/${action}`, body),
    onSuccess: () => {
      // A replacement takes a unit out of stock.
      for (const key of [warrantyKeys.all, ["inventory"]]) qc.invalidateQueries({ queryKey: key });
    },
  });
}

export function useItemSerials(itemId: string, status?: SerialStatus) {
  return useQuery({
    queryKey: warrantyKeys.itemSerials(itemId, status),
    queryFn: ({ signal }) => api.get<SerialUnit[]>(`/items/${itemId}/serials`, { status }, signal),
  });
}

export function useSerialStockIn(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (serials: string[]) => api.post<SerialUnit[]>(`/items/${itemId}/serials`, { serials }),
    onSuccess: () => qc.invalidateQueries({ queryKey: warrantyKeys.all }),
  });
}
