import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type {
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQuery,
  PurchaseOrderDetailDto,
  PurchaseOrderDto,
  PurchaseOrderFile,
  PurchaseOrderFromOrderListDto,
  UpdatePurchaseOrderDto,
} from "../purchase-order.types";

export interface IPurchaseOrderService {
  list(auth: AuthContext, branchId: string, query: ListPurchaseOrdersQuery): Promise<Paginated<PurchaseOrderDto>>;
  getById(auth: AuthContext, id: string): Promise<PurchaseOrderDetailDto>;
  create(auth: AuthContext, branchId: string, input: CreatePurchaseOrderDto): Promise<PurchaseOrderDetailDto>;
  // Picked order-list rows become the order's lines and leave the list.
  fromOrderList(
    auth: AuthContext,
    branchId: string,
    input: PurchaseOrderFromOrderListDto,
  ): Promise<PurchaseOrderDetailDto>;
  // Draft or sent orders with nothing received yet.
  update(auth: AuthContext, branchId: string, id: string, input: UpdatePurchaseOrderDto): Promise<PurchaseOrderDetailDto>;
  send(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto>;
  close(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto>;
  cancel(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto>;
  exportFile(auth: AuthContext, id: string): Promise<PurchaseOrderFile>;
}
