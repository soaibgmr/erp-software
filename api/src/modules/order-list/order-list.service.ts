import { inject, injectable } from "inversify";
import { toCsv } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { AuthContext } from "../../common/auth-context";
import { canAccessBranch } from "../../common/auth-context";
import { fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import { buildXlsx, type XlsxCell } from "../../common/xlsx";
import type { IOrderListRepository } from "./interfaces/iorder-list.repository";
import type { IOrderListService } from "./interfaces/iorder-list.service";
import type {
  AddOrderListDto,
  ListOrderListQuery,
  OrderListFile,
  OrderListItemDto,
  UpdateOrderListDto,
} from "./order-list.types";

// Big enough for any shop's list; the file is built in memory.
const EXPORT_LIMIT = 5000;

const HEADERS = ["SKU", "Item", "Part no.", "Brand", "Unit", "Available", "Minimum", "Order qty", "Note", "Added by"];

const toCells = (r: OrderListItemDto): XlsxCell[] => [
  r.sku,
  r.name,
  r.oemPartNo,
  r.brandName,
  r.unit,
  Number(r.available),
  Number(r.minLevel),
  Number(r.quantity),
  r.note,
  r.source === "AUTO" ? "Auto (ran out)" : (r.addedBy?.name ?? ""),
];

@injectable()
export class OrderListService implements IOrderListService {
  constructor(@inject(TYPES.OrderListRepository) private readonly orders: IOrderListRepository) {}

  async list(auth: AuthContext, branchId: string, query: ListOrderListQuery): Promise<Paginated<OrderListItemDto>> {
    this.assertBranch(auth, branchId);
    return this.orders.list(auth.businessId, branchId, query);
  }

  async exportFile(auth: AuthContext, branchId: string, query: ListOrderListQuery): Promise<OrderListFile> {
    this.assertBranch(auth, branchId);
    const { data } = await this.orders.list(auth.businessId, branchId, {
      ...query,
      page: 1,
      limit: EXPORT_LIMIT,
    });
    const rows = [HEADERS, ...data.map(toCells)];
    const fileName = `order-list_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
    if (query.format === "csv") {
      // BOM so Excel opens UTF-8 correctly.
      return { fileName: `${fileName}.csv`, contentType: "text/csv; charset=utf-8", body: "﻿" + toCsv(rows) };
    }
    return {
      fileName: `${fileName}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildXlsx([{ name: "Order list", widths: [16, 36, 16, 18, 8, 12, 12, 12, 30, 20], rows }]),
    };
  }

  async add(auth: AuthContext, branchId: string, input: AddOrderListDto): Promise<OrderListItemDto> {
    this.assertBranch(auth, branchId);
    if (!(await this.orders.findItem(auth.businessId, input.itemId)))
      throw fieldErrors([{ path: "itemId", message: "Item not found" }]);
    const id = await this.orders.upsertManual(
      branchId,
      input.itemId,
      { quantity: input.quantity, note: input.note ?? null },
      auth.userId,
    );
    return this.getOne(auth, branchId, id);
  }

  async update(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: UpdateOrderListDto,
  ): Promise<OrderListItemDto> {
    await this.getOne(auth, branchId, id);
    await this.orders.update(branchId, id, input);
    return this.getOne(auth, branchId, id);
  }

  async remove(auth: AuthContext, branchId: string, id: string): Promise<void> {
    await this.getOne(auth, branchId, id);
    await this.orders.remove(branchId, id);
  }

  private async getOne(auth: AuthContext, branchId: string, id: string): Promise<OrderListItemDto> {
    this.assertBranch(auth, branchId);
    const row = await this.orders.findById(auth.businessId, branchId, id);
    if (!row) throw notFound("Item is not on the order list");
    return row;
  }

  private assertBranch(auth: AuthContext, branchId: string) {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
  }
}
