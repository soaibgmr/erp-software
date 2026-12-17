import { inject, injectable } from "inversify";
import { PURCHASE_ORDER_STATUS_LABELS, stateName } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { todayIn } from "../../common/date-only";
import { conflict, fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import type { IUnitOfWork } from "../../common/unit-of-work";
import { buildXlsx, type XlsxCell } from "../../common/xlsx";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { ISupplierRepository } from "../suppliers/interfaces/isupplier.repository";
import type { IPurchaseOrderRepository } from "./interfaces/ipurchase-order.repository";
import type { IPurchaseOrderService } from "./interfaces/ipurchase-order.service";
import type {
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQuery,
  PurchaseOrderDetailDto,
  PurchaseOrderDto,
  PurchaseOrderFile,
  PurchaseOrderFromOrderListDto,
  UpdatePurchaseOrderDto,
} from "./purchase-order.types";

const REF = "PurchaseOrder";

// What the branch asks a supplier for. DRAFT → SENT → PARTLY_RECEIVED → RECEIVED as purchase bills
// that refer to it are posted; CLOSED stops waiting for the rest; CANCELLED only before anything arrived.
// An order moves no stock and no money.
@injectable()
export class PurchaseOrderService implements IPurchaseOrderService {
  constructor(
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.PurchaseOrderRepository) private readonly orders: IPurchaseOrderRepository,
    @inject(TYPES.SupplierRepository) private readonly suppliers: ISupplierRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  list(auth: AuthContext, branchId: string, query: ListPurchaseOrdersQuery): Promise<Paginated<PurchaseOrderDto>> {
    this.assertBranch(auth, branchId);
    return this.orders.list(branchId, query);
  }

  async getById(auth: AuthContext, id: string): Promise<PurchaseOrderDetailDto> {
    const po = await this.orders.findById(id);
    if (!po || !canAccessBranch(auth, po.branchId)) throw notFound("Purchase order not found");
    return po;
  }

  async create(auth: AuthContext, branchId: string, input: CreatePurchaseOrderDto): Promise<PurchaseOrderDetailDto> {
    this.assertBranch(auth, branchId);
    await this.assertSupplier(auth, input.supplierId);
    await this.assertItems(
      auth,
      input.lines.map((l) => l.itemId),
    );
    const id = await this.uow.run(async (tx) => {
      const { number } = await this.sequences.next(tx, branchId, "PURCHASE_ORDER");
      const poId = await this.orders.create(
        tx,
        {
          branchId,
          supplierId: input.supplierId,
          number,
          orderDate: todayIn(env.APP_TIMEZONE),
          expectedDate: input.expectedDate ?? null,
          note: input.note ?? null,
          createdById: auth.userId,
        },
        input.lines.map((l, i) => ({
          lineNo: i + 1,
          itemId: l.itemId,
          quantity: l.quantity.toFixed(3),
          rate: l.rate.toFixed(2),
        })),
      );
      await this.audit.record(
        auth,
        { action: "purchase_order.create", entity: REF, entityId: poId, branchId, after: { number, ...input } },
        tx,
      );
      return poId;
    });
    return this.getById(auth, id);
  }

  async fromOrderList(
    auth: AuthContext,
    branchId: string,
    input: PurchaseOrderFromOrderListDto,
  ): Promise<PurchaseOrderDetailDto> {
    this.assertBranch(auth, branchId);
    await this.assertSupplier(auth, input.supplierId);
    const rows = await this.orders.findOrderListRows(auth.businessId, branchId, input.orderListItemIds);
    if (rows.length !== new Set(input.orderListItemIds).size)
      throw fieldErrors([{ path: "orderListItemIds", message: "Some items are no longer on the order list" }]);

    const id = await this.uow.run(async (tx) => {
      const { number } = await this.sequences.next(tx, branchId, "PURCHASE_ORDER");
      const poId = await this.orders.create(
        tx,
        {
          branchId,
          supplierId: input.supplierId,
          number,
          orderDate: todayIn(env.APP_TIMEZONE),
          expectedDate: input.expectedDate ?? null,
          note: input.note ?? null,
          createdById: auth.userId,
        },
        rows.map((r, i) => ({ lineNo: i + 1, itemId: r.itemId, quantity: r.quantity, rate: r.rate })),
      );
      // Ordered now: the rows leave the list.
      await this.orders.deleteOrderListRows(
        tx,
        branchId,
        rows.map((r) => r.id),
      );
      await this.audit.record(
        auth,
        {
          action: "purchase_order.create",
          entity: REF,
          entityId: poId,
          branchId,
          after: { number, supplierId: input.supplierId, fromOrderList: rows.map((r) => r.itemId) },
        },
        tx,
      );
      return poId;
    });
    return this.getById(auth, id);
  }

  async update(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: UpdatePurchaseOrderDto,
  ): Promise<PurchaseOrderDetailDto> {
    this.assertBranch(auth, branchId);
    if (input.supplierId) await this.assertSupplier(auth, input.supplierId);
    if (input.lines)
      await this.assertItems(
        auth,
        input.lines.map((l) => l.itemId),
      );
    await this.uow.run(async (tx) => {
      const po = await this.orders.lock(tx, id);
      if (!po || po.branchId !== branchId) throw notFound("Purchase order not found");
      if (po.status !== "DRAFT" && po.status !== "SENT")
        throw conflict(`${po.number} is ${PURCHASE_ORDER_STATUS_LABELS[po.status].toLowerCase()}; it can't be changed`);
      if (await this.orders.hasReceipts(tx, id)) throw conflict(`Goods already arrived against ${po.number}`);
      await this.orders.update(
        tx,
        id,
        { supplierId: input.supplierId, expectedDate: input.expectedDate, note: input.note },
        input.lines?.map((l, i) => ({
          lineNo: i + 1,
          itemId: l.itemId,
          quantity: l.quantity.toFixed(3),
          rate: l.rate.toFixed(2),
        })),
      );
      await this.audit.record(
        auth,
        { action: "purchase_order.update", entity: REF, entityId: id, branchId, after: input },
        tx,
      );
    });
    return this.getById(auth, id);
  }

  async send(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto> {
    return this.setStatus(auth, branchId, id, "send");
  }

  async close(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto> {
    return this.setStatus(auth, branchId, id, "close");
  }

  async cancel(auth: AuthContext, branchId: string, id: string): Promise<PurchaseOrderDetailDto> {
    return this.setStatus(auth, branchId, id, "cancel");
  }

  async exportFile(auth: AuthContext, id: string): Promise<PurchaseOrderFile> {
    const po = await this.getById(auth, id);
    const branch = await this.branches.findById(auth.businessId, po.branchId);
    const rows: XlsxCell[][] = [
      ["Purchase order", po.number],
      ["Date", po.orderDate],
      ["Expected by", po.expectedDate ?? ""],
      ["From", branch?.name ?? ""],
      ["Supplier", po.supplier.name],
      ["Supplier GSTIN", po.supplierGstin ?? ""],
      ["Supplier state", stateName(po.supplierStateCode) ?? po.supplierStateCode],
      [],
      ["#", "SKU", "Item", "Part no.", "Brand", "HSN", "Unit", "Quantity", "Rate (before GST)", "Amount"],
      ...po.lines.map((l) => [
        l.lineNo,
        l.sku,
        l.name,
        l.oemPartNo,
        l.brandName,
        l.hsnCode,
        l.unit,
        Number(l.quantity),
        Number(l.rate) || null,
        Number(l.rate) ? Math.round(Number(l.quantity) * Number(l.rate) * 100) / 100 : null,
      ]),
      [],
      ["", "", "Estimated total (before GST)", "", "", "", "", "", "", Number(po.estimatedTotal)],
      ...(po.note ? [[], ["Note", po.note]] : []),
    ];
    return {
      fileName: `${po.number}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildXlsx([{ name: po.number, widths: [6, 16, 36, 16, 16, 10, 8, 12, 16, 14], rows }]),
    };
  }

  private async setStatus(
    auth: AuthContext,
    branchId: string,
    id: string,
    action: "send" | "close" | "cancel",
  ): Promise<PurchaseOrderDetailDto> {
    this.assertBranch(auth, branchId);
    await this.uow.run(async (tx) => {
      const po = await this.orders.lock(tx, id);
      if (!po || po.branchId !== branchId) throw notFound("Purchase order not found");
      const label = PURCHASE_ORDER_STATUS_LABELS[po.status].toLowerCase();
      if (action === "send") {
        if (po.status !== "DRAFT" && po.status !== "SENT") throw conflict(`${po.number} is ${label}`);
        await this.orders.setStatus(tx, id, "SENT", new Date());
      } else if (action === "close") {
        if (po.status === "CLOSED" || po.status === "CANCELLED" || po.status === "RECEIVED")
          throw conflict(`${po.number} is already ${label}`);
        await this.orders.setStatus(tx, id, "CLOSED");
      } else {
        if (po.status !== "DRAFT" && po.status !== "SENT") throw conflict(`${po.number} is ${label}; close it instead`);
        if (await this.orders.hasReceipts(tx, id)) throw conflict(`Goods already arrived against ${po.number}; close it instead`);
        await this.orders.setStatus(tx, id, "CANCELLED");
      }
      await this.audit.record(
        auth,
        { action: `purchase_order.${action}`, entity: REF, entityId: id, branchId, before: { status: po.status } },
        tx,
      );
    });
    return this.getById(auth, id);
  }

  private async assertSupplier(auth: AuthContext, supplierId: string) {
    const s = await this.suppliers.findById(auth.businessId, supplierId);
    if (!s) throw fieldErrors([{ path: "supplierId", message: "Supplier not found" }]);
    if (!s.isActive) throw fieldErrors([{ path: "supplierId", message: `${s.name} is marked inactive` }]);
  }

  private async assertItems(auth: AuthContext, ids: string[]) {
    const items = await this.orders.findItems(auth.businessId, ids);
    const byId = new Map(items.map((i) => [i.id, i]));
    const issues = ids.flatMap((id, i) => {
      const item = byId.get(id);
      if (!item) return [{ path: `lines.${i}.itemId`, message: "Item not found" }];
      if (!item.isActive) return [{ path: `lines.${i}.itemId`, message: `${item.name} is inactive` }];
      return [];
    });
    if (issues.length) throw fieldErrors(issues);
  }

  private assertBranch(auth: AuthContext, branchId: string) {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
  }
}
