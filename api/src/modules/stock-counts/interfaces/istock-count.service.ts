import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type {
  CreateStockCountDto,
  ListStockCountsQuery,
  SetCountLinesDto,
  StockCountDetailDto,
  StockCountDto,
} from "../stock-count.types";

export interface IStockCountService {
  list(auth: AuthContext, branchId: string, query: ListStockCountsQuery): Promise<Paginated<StockCountDto>>;
  get(auth: AuthContext, id: string): Promise<StockCountDetailDto>;
  // Snapshots on hand for the chosen items (whole branch, a category and/or a rack).
  create(auth: AuthContext, branchId: string, input: CreateStockCountDto): Promise<StockCountDetailDto>;
  setLines(auth: AuthContext, id: string, input: SetCountLinesDto): Promise<StockCountDetailDto>;
  // Posts counted − expected of every counted line as one stock adjustment (reason: count correction).
  post(auth: AuthContext, id: string): Promise<StockCountDetailDto>;
  cancel(auth: AuthContext, id: string): Promise<StockCountDetailDto>;
}
