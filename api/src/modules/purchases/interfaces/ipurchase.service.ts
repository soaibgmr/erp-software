import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type {
  CreateDebitNoteDto,
  CreatePurchaseBillDto,
  CreateSupplierPaymentDto,
  DebitNoteDetailDto,
  DebitNoteDto,
  ListDebitNotesQuery,
  ListPurchaseBillsQuery,
  ListSupplierPaymentsQuery,
  OpenBillRow,
  PurchaseBillDetailDto,
  PurchaseBillDto,
  SupplierOpeningBalanceDto,
  SupplierPaymentDto,
  UpdatePurchaseBillDto,
} from "../purchase.types";

export interface IPurchaseBillService {
  list(auth: AuthContext, branchId: string, query: ListPurchaseBillsQuery): Promise<PaginatedBills>;
  getById(auth: AuthContext, id: string): Promise<PurchaseBillDetailDto>;
  // Saves a draft (post=false) or posts at once: stock comes in, costs update, advances are used.
  create(auth: AuthContext, branchId: string, input: CreatePurchaseBillDto): Promise<PurchaseBillDetailDto>;
  // Drafts only; replaces the whole bill.
  update(auth: AuthContext, branchId: string, id: string, input: UpdatePurchaseBillDto): Promise<PurchaseBillDetailDto>;
  post(auth: AuthContext, branchId: string, id: string): Promise<PurchaseBillDetailDto>;
  deleteDraft(auth: AuthContext, branchId: string, id: string): Promise<void>;
  // Stock goes back out; payments set against it become an advance. Refused once goods were returned.
  cancel(auth: AuthContext, branchId: string, id: string, reason: string): Promise<PurchaseBillDetailDto>;
  // What the shop already owed the supplier before using the software.
  createOpeningBalance(
    auth: AuthContext,
    branchId: string,
    supplierId: string,
    input: SupplierOpeningBalanceDto,
  ): Promise<PurchaseBillDetailDto>;
  openBills(auth: AuthContext, branchId: string, supplierId: string): Promise<OpenBillDto[]>;
}

export type PaginatedBills = Paginated<PurchaseBillDto>;

export interface OpenBillDto extends Omit<OpenBillRow, "outstandingPaise"> {
  outstanding: string;
}

export interface IDebitNoteService {
  list(auth: AuthContext, branchId: string, query: ListDebitNotesQuery): Promise<Paginated<DebitNoteDto>>;
  getById(auth: AuthContext, id: string): Promise<DebitNoteDetailDto>;
  create(auth: AuthContext, branchId: string, billId: string, input: CreateDebitNoteDto): Promise<DebitNoteDetailDto>;
}

export interface ISupplierPaymentService {
  list(auth: AuthContext, branchId: string, query: ListSupplierPaymentsQuery): Promise<Paginated<SupplierPaymentDto>>;
  getById(auth: AuthContext, id: string): Promise<SupplierPaymentDto>;
  create(auth: AuthContext, branchId: string, input: CreateSupplierPaymentDto): Promise<SupplierPaymentDto>;
  reverse(auth: AuthContext, branchId: string, id: string, reason: string): Promise<SupplierPaymentDto>;
}
