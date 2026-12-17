import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PurchaseBillStatus, PurchaseOrderStatus } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { api } from "@/lib/api-client";
import type {
  DebitNote,
  OpenPurchaseBill,
  PurchaseBill,
  PurchaseBillDetail,
  PurchaseOrder,
  PurchaseOrderDetail,
  Supplier,
  SupplierDetail,
  SupplierLedger,
  SupplierPayment,
} from "@/lib/types";

// Bills, returns, payments and orders belong to the selected branch (x-branch-id); suppliers are
// business-wide but their balances cover the user's branches. Every purchase write invalidates
// ["purchases"] and ["inventory"] (stock and the order list move with bills).
const useBranchId = () => useAuth().branch?.id ?? "none";

export const purchaseKeys = {
  all: ["purchases"] as const,
  suppliers: (f: object) => ["purchases", "suppliers", f] as const,
  supplier: (id: string) => ["purchases", "supplier", id] as const,
  ledger: (id: string, f: object) => ["purchases", "ledger", id, f] as const,
  openBills: (branchId: string, supplierId: string) => ["purchases", "open-bills", branchId, supplierId] as const,
  bills: (branchId: string, f: object) => ["purchases", "bills", branchId, f] as const,
  bill: (id: string) => ["purchases", "bill", id] as const,
  debitNotes: (branchId: string, f: object) => ["purchases", "debit-notes", branchId, f] as const,
  payments: (branchId: string, f: object) => ["purchases", "payments", branchId, f] as const,
  orders: (branchId: string, f: object) => ["purchases", "orders", branchId, f] as const,
  order: (id: string) => ["purchases", "order", id] as const,
};

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: purchaseKeys.all });
    void qc.invalidateQueries({ queryKey: ["inventory"] });
  };
}

// ---------- Suppliers ----------

export interface SupplierFilters {
  page: number;
  search?: string;
  withDues?: boolean;
  isActive?: boolean;
  sort?: "name" | "recent" | "balance";
  limit?: number;
}

export function useSuppliers(filters: SupplierFilters) {
  return useQuery({
    queryKey: purchaseKeys.suppliers(filters),
    queryFn: ({ signal }) => api.list<Supplier>("/suppliers", { limit: 20, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useSupplier(id: string | undefined) {
  return useQuery({
    queryKey: purchaseKeys.supplier(id ?? ""),
    queryFn: ({ signal }) => api.get<SupplierDetail>(`/suppliers/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

export function useSaveSupplier(id?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) =>
      id ? api.patch<SupplierDetail>(`/suppliers/${id}`, body) : api.post<SupplierDetail>("/suppliers", body),
    onSuccess: invalidate,
  });
}

export function useDeleteSupplier() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/suppliers/${id}`), onSuccess: invalidate });
}

export interface LedgerFilters {
  from?: string;
  to?: string;
  // A branch id or "all"; default the selected branch.
  branchId?: string;
}

export function useSupplierLedger(id: string | undefined, filters: LedgerFilters) {
  return useQuery({
    queryKey: purchaseKeys.ledger(id ?? "", filters),
    queryFn: ({ signal }) => api.get<SupplierLedger>(`/suppliers/${id}/ledger`, { ...filters }, signal),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });
}

export const downloadSupplierLedger = (id: string, filters: LedgerFilters, format: "csv" | "xlsx") =>
  api.download(`/suppliers/${id}/ledger`, { ...filters, format });

export function useOpenBills(supplierId: string | undefined) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: purchaseKeys.openBills(branchId, supplierId ?? ""),
    queryFn: ({ signal }) => api.get<OpenPurchaseBill[]>(`/suppliers/${supplierId}/open-bills`, undefined, signal),
    enabled: Boolean(supplierId),
  });
}

export function useSupplierOldDues(supplierId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) => api.post<PurchaseBillDetail>(`/suppliers/${supplierId}/opening-balance`, body),
    onSuccess: invalidate,
  });
}

// ---------- Purchase bills ----------

export interface BillFilters {
  page: number;
  search?: string;
  supplierId?: string;
  status?: PurchaseBillStatus | "OPEN" | "OVERDUE";
  from?: string;
  to?: string;
}

export function usePurchaseBills(filters: BillFilters) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: purchaseKeys.bills(branchId, filters),
    queryFn: ({ signal }) => api.list<PurchaseBill>("/purchase-bills", { limit: 20, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function usePurchaseBill(id: string | undefined) {
  return useQuery({
    queryKey: purchaseKeys.bill(id ?? ""),
    queryFn: ({ signal }) => api.get<PurchaseBillDetail>(`/purchase-bills/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

// Create (draft or posted) or replace a draft.
export function useSavePurchaseBill(draftId?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => {
      if (!draftId) return api.post<PurchaseBillDetail>("/purchase-bills", body);
      const { post: _post, ...rest } = body;
      return api.patch<PurchaseBillDetail>(`/purchase-bills/${draftId}`, rest);
    },
    onSuccess: invalidate,
  });
}

export function usePurchaseBillAction(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (a: { action: "post" } | { action: "cancel"; reason: string } | { action: "delete" }) =>
      a.action === "delete"
        ? api.delete(`/purchase-bills/${id}`)
        : api.post<PurchaseBillDetail>(
            `/purchase-bills/${id}/${a.action}`,
            a.action === "cancel" ? { reason: a.reason } : {},
          ),
    onSuccess: invalidate,
  });
}

export function useCreateDebitNote(billId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) => api.post<DebitNote>(`/purchase-bills/${billId}/debit-notes`, body),
    onSuccess: invalidate,
  });
}

export function useDebitNotes(filters: { page: number; supplierId?: string }) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: purchaseKeys.debitNotes(branchId, filters),
    queryFn: ({ signal }) => api.list<DebitNote>("/debit-notes", { limit: 20, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

// ---------- Supplier payments ----------

export function useSupplierPayments(filters: { page: number; supplierId?: string }) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: purchaseKeys.payments(branchId, filters),
    queryFn: ({ signal }) => api.list<SupplierPayment>("/supplier-payments", { limit: 20, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCreateSupplierPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) => api.post<SupplierPayment>("/supplier-payments", body),
    onSuccess: invalidate,
  });
}

export function useReverseSupplierPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<SupplierPayment>(`/supplier-payments/${id}/reverse`, { reason }),
    onSuccess: invalidate,
  });
}

// ---------- Purchase orders ----------

export interface OrderFilters {
  page: number;
  search?: string;
  supplierId?: string;
  status?: PurchaseOrderStatus | "OPEN";
}

export function usePurchaseOrders(filters: OrderFilters) {
  const branchId = useBranchId();
  return useQuery({
    queryKey: purchaseKeys.orders(branchId, filters),
    queryFn: ({ signal }) => api.list<PurchaseOrder>("/purchase-orders", { limit: 20, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function usePurchaseOrder(id: string | undefined) {
  return useQuery({
    queryKey: purchaseKeys.order(id ?? ""),
    queryFn: ({ signal }) => api.get<PurchaseOrderDetail>(`/purchase-orders/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

export function useSavePurchaseOrder(id?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) =>
      id
        ? api.patch<PurchaseOrderDetail>(`/purchase-orders/${id}`, body)
        : api.post<PurchaseOrderDetail>("/purchase-orders", body),
    onSuccess: invalidate,
  });
}

export function usePurchaseOrderFromOrderList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) => api.post<PurchaseOrderDetail>("/purchase-orders/from-order-list", body),
    onSuccess: invalidate,
  });
}

export function usePurchaseOrderAction(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (action: "send" | "close" | "cancel") =>
      api.post<PurchaseOrderDetail>(`/purchase-orders/${id}/${action}`, {}),
    onSuccess: invalidate,
  });
}

export const downloadPurchaseOrder = (id: string) => api.download(`/purchase-orders/${id}/export`);
