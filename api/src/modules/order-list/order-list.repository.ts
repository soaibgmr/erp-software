import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import type { OrderListSource } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { Paginated } from "../../common/pagination";
import type { Db } from "../../common/prisma-types";
import { loadUserNames } from "../../common/user-names";
import type { IOrderListRepository } from "./interfaces/iorder-list.repository";
import type { ListOrderListQuery, OrderListAutoRow, OrderListItemDto } from "./order-list.types";

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

interface Raw {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  unit: string;
  available: string;
  minLevel: string;
  quantity: string;
  source: OrderListSource;
  note: string | null;
  addedById: string | null;
  createdAt: Date;
  updatedAt: Date;
  total: bigint;
}

@injectable()
export class OrderListRepository implements IOrderListRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async list(businessId: string, branchId: string, q: ListOrderListQuery): Promise<Paginated<OrderListItemDto>> {
    return this.query(businessId, branchId, { search: q.search, page: q.page, limit: q.limit });
  }

  async findById(businessId: string, branchId: string, id: string): Promise<OrderListItemDto | null> {
    const { data } = await this.query(businessId, branchId, { id, page: 1, limit: 1 });
    return data[0] ?? null;
  }

  findItem(businessId: string, itemId: string) {
    return this.prisma.item.findFirst({
      where: { id: itemId, businessId, deletedAt: null, isActive: true },
      select: { id: true, name: true },
    });
  }

  async upsertManual(
    branchId: string,
    itemId: string,
    data: { quantity: number; note: string | null },
    userId: string,
  ): Promise<string> {
    const row = await this.prisma.orderListItem.upsert({
      where: { branchId_itemId: { branchId, itemId } },
      create: { branchId, itemId, quantity: data.quantity, note: data.note, source: "MANUAL", addedById: userId },
      update: { quantity: data.quantity, note: data.note, source: "MANUAL", addedById: userId },
      select: { id: true },
    });
    return row.id;
  }

  async update(branchId: string, id: string, data: { quantity?: number; note?: string | null }): Promise<boolean> {
    const { count } = await this.prisma.orderListItem.updateMany({ where: { id, branchId }, data });
    return count > 0;
  }

  async remove(branchId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.orderListItem.deleteMany({ where: { id, branchId } });
    return count > 0;
  }

  async autoAdd(db: Db, rows: OrderListAutoRow[]): Promise<void> {
    if (!rows.length) return;
    await db.orderListItem.createMany({
      data: rows.map((r) => ({ branchId: r.branchId, itemId: r.itemId, quantity: r.quantity, source: "AUTO" })),
      skipDuplicates: true,
    });
  }

  async autoRemove(db: Db, pairs: { branchId: string; itemId: string }[]): Promise<void> {
    if (!pairs.length) return;
    await db.orderListItem.deleteMany({
      where: { source: "AUTO", OR: pairs.map((p) => ({ branchId: p.branchId, itemId: p.itemId })) },
    });
  }

  private async query(
    businessId: string,
    branchId: string,
    f: { id?: string; search?: string; page: number; limit: number },
  ): Promise<Paginated<OrderListItemDto>> {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`o.branch_id = ${branchId}::uuid`,
      Prisma.sql`i.business_id = ${businessId}::uuid`,
      Prisma.sql`i.deleted_at IS NULL`,
    ];
    if (f.id) conditions.push(Prisma.sql`o.id = ${f.id}::uuid`);
    for (const word of f.search?.split(/\s+/).filter(Boolean).slice(0, 6) ?? []) {
      const like = `%${likeEscape(word)}%`;
      conditions.push(
        Prisma.sql`(i.name ILIKE ${like} OR i.sku ILIKE ${like} OR i.oem_part_no ILIKE ${like} OR br.name ILIKE ${like})`,
      );
    }

    const rows = await this.prisma.$queryRaw<Raw[]>`
      SELECT o.id, o.item_id AS "itemId", i.sku, i.name, i.oem_part_no AS "oemPartNo", br.name AS "brandName",
             i.unit::text AS unit,
             (COALESCE(bs.on_hand, 0) - COALESCE(bs.reserved, 0))::text AS available,
             COALESCE(bs.min_level, 0)::text AS "minLevel",
             o.quantity::text AS quantity, o.source::text AS source, o.note, o.added_by_id AS "addedById",
             o.created_at AS "createdAt", o.updated_at AS "updatedAt",
             COUNT(*) OVER () AS total
        FROM order_list_items o
        JOIN items i ON i.id = o.item_id
        LEFT JOIN branch_stock bs ON bs.branch_id = o.branch_id AND bs.item_id = o.item_id
        LEFT JOIN brands br ON br.id = i.brand_id
       WHERE ${Prisma.join(conditions, " AND ")}
       ORDER BY br.name NULLS LAST, i.name
       LIMIT ${f.limit} OFFSET ${(f.page - 1) * f.limit}`;

    const users = await loadUserNames(
      this.prisma,
      rows.map((r) => r.addedById),
    );
    const data = rows.map(
      ({ total: _total, addedById, ...r }): OrderListItemDto => ({
        ...r,
        available: Number(r.available).toFixed(3),
        minLevel: Number(r.minLevel).toFixed(3),
        quantity: Number(r.quantity).toFixed(3),
        addedBy: (addedById && users.get(addedById)) || null,
      }),
    );
    return { data, page: f.page, limit: f.limit, total: Number(rows[0]?.total ?? 0) };
  }
}
