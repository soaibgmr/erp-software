import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CustomerType } from "@erp-software/shared";
import { api } from "@/lib/api-client";
import type { Customer, CustomerLedger } from "@/lib/types";

export interface CustomerFilters {
  page: number;
  search?: string;
  type?: CustomerType;
}

export const customerKeys = {
  all: ["customers"] as const,
  list: (f: CustomerFilters) => [...customerKeys.all, "list", f] as const,
  detail: (id: string) => [...customerKeys.all, "detail", id] as const,
};

export function useCustomers(filters: CustomerFilters) {
  return useQuery({
    queryKey: customerKeys.list(filters),
    queryFn: ({ signal }) => api.list<Customer>("/customers", { ...filters, limit: 20 }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: customerKeys.detail(id ?? ""),
    queryFn: ({ signal }) => api.get<Customer>(`/customers/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

export function useSaveCustomer(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: unknown) =>
      id ? api.patch<Customer>(`/customers/${id}`, body) : api.post<Customer>("/customers", body),
    onSuccess: (customer) => {
      qc.setQueryData(customerKeys.detail(customer.id), customer);
      qc.invalidateQueries({ queryKey: [...customerKeys.all, "list"] });
    },
  });
}

export function useDeleteCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/customers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: customerKeys.all }),
  });
}

export interface StatementFilters {
  from?: string;
  to?: string;
  // A branch id or "all" (default: every branch you can see).
  branchId?: string;
}

export function useCustomerLedger(id: string | undefined, filters: StatementFilters) {
  return useQuery({
    queryKey: [...customerKeys.all, "ledger", id ?? "", filters] as const,
    queryFn: ({ signal }) => api.get<CustomerLedger>(`/customers/${id}/ledger`, { ...filters }, signal),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });
}

export const downloadCustomerLedger = (id: string, filters: StatementFilters, format: "csv" | "xlsx") =>
  api.download(`/customers/${id}/ledger`, { ...filters, format });
