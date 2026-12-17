import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type {
  CreateSupplierDto,
  LedgerQuery,
  ListSuppliersQuery,
  SupplierDetailDto,
  SupplierFile,
  SupplierLedgerDto,
  SupplierListRowDto,
  UpdateSupplierDto,
} from "../supplier.types";

export interface ISupplierService {
  list(auth: AuthContext, query: ListSuppliersQuery): Promise<Paginated<SupplierListRowDto>>;
  getById(auth: AuthContext, id: string): Promise<SupplierDetailDto>;
  create(auth: AuthContext, input: CreateSupplierDto): Promise<SupplierDetailDto>;
  update(auth: AuthContext, id: string, input: UpdateSupplierDto): Promise<SupplierDetailDto>;
  // Refused while anything is still open with the supplier.
  remove(auth: AuthContext, id: string): Promise<void>;
  // Running balance over a period; branch = ?branchId (an id or "all"), else the x-branch-id header.
  ledger(auth: AuthContext, id: string, currentBranchId: string | undefined, query: LedgerQuery): Promise<SupplierLedgerDto>;
  ledgerFile(auth: AuthContext, id: string, currentBranchId: string | undefined, query: LedgerQuery): Promise<SupplierFile>;
}
