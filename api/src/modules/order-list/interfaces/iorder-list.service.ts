import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type {
  AddOrderListDto,
  ListOrderListQuery,
  OrderListFile,
  OrderListItemDto,
  UpdateOrderListDto,
} from "../order-list.types";

export interface IOrderListService {
  list(auth: AuthContext, branchId: string, query: ListOrderListQuery): Promise<Paginated<OrderListItemDto>>;
  // The whole list as a CSV or Excel file.
  exportFile(auth: AuthContext, branchId: string, query: ListOrderListQuery): Promise<OrderListFile>;
  add(auth: AuthContext, branchId: string, input: AddOrderListDto): Promise<OrderListItemDto>;
  update(auth: AuthContext, branchId: string, id: string, input: UpdateOrderListDto): Promise<OrderListItemDto>;
  remove(auth: AuthContext, branchId: string, id: string): Promise<void>;
}
