import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { OPEN_PURCHASE_ORDER_STATUSES, toMilli, type PurchaseOrderStatus } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { fromDateOnly, toDateOnly } from "../../common/date-only";
import type { Paginated } from "../../common/pagination";
import type { Db } from "../../common/prisma-types";
import { loadUserNames } from "../../common/user-names";
import type { IPurchaseOrderRepository } from "./interfaces/ipurchase-order.repository";
import type {
  ListPurchaseOrdersQuery,
  LockedOrderLine,
  OrderLineData,
  PurchaseOrderDetailDto,
  PurchaseOrderDto,
} from "./purchase-order.types";

const listInclude = {
  supplier: { select: { id: true, name: true } },
  lines: { select: { quantity: true, rate: true } },
} satisfies Prisma.PurchaseOrderInclude;

type ListRow = Prisma.PurchaseOrderGetPayload<{ include: typeof listInclude }>;

function toDto(o: ListRow): PurchaseOrderDto {
  const total = o.lines.reduce((s, l) => s.plus(l.quantity.times(l.rate)), new Prisma.Decimal(0));
  return {
    id: o.id,
    branchId: o.branchId,
    number: o.number,
    status: o.status,
    supplier: o.supplier,
    orderDate: toDateOnly(o.orderDate)!,
    expectedDate: toDateOnly(o.expectedDate),
    lineCount: o.lines.length,
    estimatedTotal: total.toFixed(2),
    sentAt: o.sentAt,
    createdAt: o.createdAt,
  };
}

@injectable()
export class PurchaseOrderRepository implements IPurchaseOrderRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async list(branchId: string, q: ListPurchaseOrdersQuery): Promise<Paginated<PurchaseOrderDto>> {
    const where: Prisma.PurchaseOrderWhereInput = {
      branchId,
      supplierId: q.supplierId,
      status: q.status === "OPEN" ? { in: [...OPEN_PURCHASE_ORDER_STATUSES] } : q.status,
      ...(q.search && {
        OR: [
          { number: { contains: q.search, mode: "insensitive" } },
          { supplier: { name: { contains: q.search, mode: "insensitive" } } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: listInclude,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { data: rows.map(toDto), page: q.page, limit: q.limit, total };
  }

  async findById(id: string): Promise<PurchaseOrderDetailDto | null> {
    const o = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: {
          select: { id: true, name: true, gstin: true, stateCode: true, address: true, city: true, mobile: true },
        },
        lines: {
          orderBy: { lineNo: "asc" },
          include: {
            item: {
              select: {
                sku: true,
                name: true,
                oemPartNo: true,
                unit: true,
                hsnCode: true,
                gstRate: true,
                brand: { select: { name: true } },
              },
            },
          },
        },
        bills: {
          where: { status: { not: "CANCELLED" } },
          select: { id: true, number: true, supplierBillNo: true, billDate: true, status: true },
          orderBy: { billDate: "asc" },
        },
      },
    });
    if (!o) return null;
    const names = await loadUserNames(this.prisma, [o.createdById]);
    return {
      ...toDto({ ...o, supplier: { id: o.supplier.id, name: o.supplier.name } }),
      note: o.note,
      supplierGstin: o.supplier.gstin,
      supplierStateCode: o.supplier.stateCode,
      supplierAddress: [o.supplier.address, o.supplier.city].filter(Boolean).join(", ") || null,
      supplierMobile: o.supplier.mobile,
      lines: o.lines.map((l) => ({
        id: l.id,
        lineNo: l.lineNo,
        itemId: l.itemId,
        sku: l.item.sku,
        name: l.item.name,
        oemPartNo: l.item.oemPartNo,
        brandName: l.item.brand?.name ?? null,
        unit: l.item.unit,
        hsnCode: l.item.hsnCode,
        gstRate: l.item.gstRate.toFixed(2),
        quantity: l.quantity.toFixed(3),
        rate: l.rate.toFixed(2),
        receivedQty: l.receivedQty.toFixed(3),
        pendingQty: Prisma.Decimal.max(l.quantity.minus(l.receivedQty), 0).toFixed(3),
      })),
      bills: o.bills.map((b) => ({ ...b, billDate: toDateOnly(b.billDate)! })),
      createdBy: o.createdById ? (names.get(o.createdById) ?? null) : null,
    };
  }

  async findItems(businessId: string, ids: string[]) {
    const rows = await this.prisma.item.findMany({
      where: { businessId, id: { in: ids }, deletedAt: null },
      select: { id: true, name: true, isActive: true, lastPurchaseRate: true, purchasePrice: true },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      lastRate: (r.lastPurchaseRate ?? r.purchasePrice).toFixed(2),
    }));
  }

  // Order-list rows of this branch, with the item's business checked.
  async findOrderListRows(businessId: string, branchId: string, ids: string[]) {
    const rows = await this.prisma.orderListItem.findMany({
      where: { id: { in: ids }, branchId, item: { businessId, deletedAt: null } },
      select: {
        id: true,
        itemId: true,
        quantity: true,
        item: { select: { lastPurchaseRate: true, purchasePrice: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      itemId: r.itemId,
      quantity: r.quantity.toFixed(3),
      rate: (r.item.lastPurchaseRate ?? r.item.purchasePrice).toFixed(2),
    }));
  }

  async deleteOrderListRows(db: Db, branchId: string, ids: string[]): Promise<void> {
    await db.orderListItem.deleteMany({ where: { id: { in: ids }, branchId } });
  }

  async create(
    db: Db,
    data: {
      branchId: string;
      supplierId: string;
      number: string;
      orderDate: string;
      expectedDate: string | null;
      note: string | null;
      createdById: string;
    },
    lines: OrderLineData[],
  ): Promise<string> {
    const o = await db.purchaseOrder.create({
      data: {
        ...data,
        orderDate: fromDateOnly(data.orderDate)!,
        expectedDate: fromDateOnly(data.expectedDate),
        lines: { create: lines },
      },
      select: { id: true },
    });
    return o.id;
  }

  async lock(db: Db, id: string) {
    const rows = await db.$queryRaw<
      { id: string; number: string; branchId: string; supplierId: string; status: PurchaseOrderStatus }[]
    >`
      SELECT id, number, branch_id AS "branchId", supplier_id AS "supplierId", status::text AS status
      FROM purchase_orders WHERE id = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  }

  async hasReceipts(db: Db, id: string): Promise<boolean> {
    return (await db.purchaseOrderLine.count({ where: { purchaseOrderId: id, receivedQty: { gt: 0 } } })) > 0;
  }

  async update(
    db: Db,
    id: string,
    data: { supplierId?: string; expectedDate?: string | null; note?: string | null },
    lines: OrderLineData[] | undefined,
  ): Promise<void> {
    if (lines) await db.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id } });
    await db.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: data.supplierId,
        note: data.note,
        expectedDate: data.expectedDate === undefined ? undefined : fromDateOnly(data.expectedDate),
        ...(lines && { lines: { create: lines } }),
      },
    });
  }

  async setStatus(db: Db, id: string, status: PurchaseOrderStatus, sentAt?: Date): Promise<void> {
    await db.purchaseOrder.update({ where: { id }, data: { status, ...(sentAt && { sentAt }) } });
  }

  async lockLines(db: Db, lineIds: string[]): Promise<LockedOrderLine[]> {
    if (!lineIds.length) return [];
    const rows = await db.$queryRaw<
      { id: string; purchaseOrderId: string; itemId: string; quantity: string; receivedQty: string }[]
    >`
      SELECT id, purchase_order_id AS "purchaseOrderId", item_id AS "itemId",
             quantity::text AS quantity, received_qty::text AS "receivedQty"
      FROM purchase_order_lines WHERE id = ANY(${lineIds}::uuid[]) ORDER BY id FOR UPDATE`;
    return rows.map((r) => ({
      id: r.id,
      purchaseOrderId: r.purchaseOrderId,
      itemId: r.itemId,
      quantityMilli: toMilli(r.quantity),
      receivedMilli: toMilli(r.receivedQty),
    }));
  }

  async addReceived(db: Db, rows: { lineId: string; quantity: string }[]): Promise<void> {
    for (const r of rows) {
      await db.purchaseOrderLine.update({ where: { id: r.lineId }, data: { receivedQty: { increment: r.quantity } } });
    }
  }

  // RECEIVED when every line is in, PARTLY_RECEIVED when something is; closed and cancelled orders stay.
  async recomputeStatus(db: Db, id: string): Promise<void> {
    await db.$executeRaw`
      UPDATE purchase_orders o SET status = CASE
          WHEN NOT EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.purchase_order_id = o.id AND l.received_qty < l.quantity)
            THEN 'RECEIVED'::purchase_order_status
          WHEN EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.purchase_order_id = o.id AND l.received_qty > 0)
            THEN 'PARTLY_RECEIVED'::purchase_order_status
          WHEN o.sent_at IS NOT NULL THEN 'SENT'::purchase_order_status
          ELSE 'DRAFT'::purchase_order_status END
      WHERE o.id = ${id}::uuid AND o.status NOT IN ('CLOSED', 'CANCELLED')`;
  }
}
