import type { Paginated } from "../../../common/pagination";
import type {
  CreateSupplierData,
  LedgerMovement,
  ListSuppliersQuery,
  SupplierBalanceDto,
  SupplierResponseDto,
  UpdateSupplierDto,
} from "../supplier.types";

// Suppliers belong to the business; their money (bills, payments) to branches, so balances take branch ids.
export interface ISupplierRepository {
  findById(businessId: string, id: string): Promise<SupplierResponseDto | null>;
  findByGstin(businessId: string, gstin: string, excludeId?: string): Promise<SupplierResponseDto | null>;
  list(
    businessId: string,
    branchIds: string[],
    today: string,
    query: ListSuppliersQuery,
  ): Promise<Paginated<SupplierResponseDto & SupplierBalanceDto>>;
  balances(branchIds: string[], supplierIds: string[], today: string): Promise<Map<string, SupplierBalanceDto>>;
  advance(branchIds: string[], supplierId: string): Promise<string>;
  ledger(branchIds: string[], supplierId: string, to: string): Promise<LedgerMovement[]>;
  create(businessId: string, data: CreateSupplierData): Promise<SupplierResponseDto>;
  update(businessId: string, id: string, data: UpdateSupplierDto): Promise<SupplierResponseDto | null>;
  softDelete(businessId: string, id: string): Promise<boolean>;
  hasOpenBusiness(supplierId: string): Promise<boolean>;
}
