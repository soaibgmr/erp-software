import { inject, injectable } from "inversify";
import { Prisma, PrismaClient, type StockCountStatus } from "@prisma/client";
import { toMilli } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { Db } from "../../common/prisma-types";
import { loadUserNames } from "../../common/user-names";
import type { IStockCountRepository } from "./interfaces/istock-count.repository";
import type { ListStockCountsQuery, StockCountDto, StockCountLineDto, StockCountRow } from "./stock-count.types";

const select = {
  id: true,
  branchId: true,
  number: true,
  status: true,
  categoryId: true,
  binPrefix: true,
  note: true,
  adjustmentId: true,
  createdById: true,
  postedById: true,
  createdAt: true,
  postedAt: true,
  cancelledAt: true,
} satisfies Prisma.StockCountSelect;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

@injectable()
export class StockCountRepository implements IStockCountRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async create(
    tx: Db,
    data: Parameters<IStockCountRepository["create"]>[1],
  ): Promise<{ id: string; lineCount: number }> {
    const count = await tx.stockCount.create({
      data: {
        branchId: data.branchId,
        number: data.number,
        categoryId: data.categoryId,
        binPrefix: data.binPrefix,
        note: data.note,
        createdById: data.createdById,
      },
      select: { id: true },
    });
    const category = data.categoryId ? Prisma.sql`AND i.category_id = ${data.categoryId}::uuid` : Prisma.empty;
    const bin = data.binPrefix
      ? Prisma.sql`AND bs.bin_location ILIKE ${`${escapeLike(data.binPrefix)}%`}`
      : Prisma.empty;
    const stocked = data.includeZero ? Prisma.empty : Prisma.sql`AND COALESCE(bs.on_hand, 0) <> 0`;
    const lineCount = await tx.$executeRaw`
      INSERT INTO stock_count_lines (id, count_id, item_id, bin_location, expected_qty)
      SELECT gen_random_uuid(), ${count.id}::uuid, i.id, bs.bin_location, COALESCE(bs.on_hand, 0)
        FROM items i
        LEFT JOIN branch_stock bs ON bs.item_id = i.id AND bs.branch_id = ${data.branchId}::uuid
       WHERE i.business_id = ${data.businessId}::uuid AND i.deleted_at IS NULL AND i.is_active
         ${category} ${bin} ${stocked}`;
    return { id: count.id, lineCount };
  }

  async find(businessId: string, id: string): Promise<StockCountRow | null> {
    return this.prisma.stockCount.findFirst({ where: { id, branch: { businessId } }, select });
  }

  private async toDtos(businessId: string, rows: StockCountRow[]): Promise<StockCountDto[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [users, categories, adjustments, stats] = await Promise.all([
      loadUserNames(
        this.prisma,
        rows.flatMap((r) => [r.createdById, r.postedById]),
      ),
      this.prisma.itemCategory.findMany({
        where: { businessId, id: { in: rows.map((r) => r.categoryId).filter((c): c is string => Boolean(c)) } },
        select: { id: true, name: true },
      }),
      this.prisma.stockAdjustment.findMany({
        where: { id: { in: rows.map((r) => r.adjustmentId).filter((a): a is string => Boolean(a)) } },
        select: { id: true, number: true, status: true },
      }),
      this.prisma.$queryRaw<{ countId: string; lines: bigint; counted: bigint; differ: bigint }[]>`
        SELECT count_id AS "countId", COUNT(*) AS lines, COUNT(counted_qty) AS counted,
               COUNT(*) FILTER (WHERE counted_qty IS NOT NULL AND counted_qty <> expected_qty) AS differ
          FROM stock_count_lines WHERE count_id = ANY(${ids}::uuid[]) GROUP BY count_id`,
    ]);
    const cat = new Map(categories.map((c) => [c.id, c]));
    const adj = new Map(adjustments.map((a) => [a.id, a]));
    const stat = new Map(stats.map((s) => [s.countId, s]));
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      branchId: r.branchId,
      status: r.status,
      category: (r.categoryId && cat.get(r.categoryId)) || null,
      binPrefix: r.binPrefix,
      note: r.note,
      lineCount: Number(stat.get(r.id)?.lines ?? 0),
      countedCount: Number(stat.get(r.id)?.counted ?? 0),
      differenceCount: Number(stat.get(r.id)?.differ ?? 0),
      adjustment: (r.adjustmentId && adj.get(r.adjustmentId)) || null,
      createdBy: (r.createdById && users.get(r.createdById)) || null,
      postedBy: (r.postedById && users.get(r.postedById)) || null,
      createdAt: r.createdAt,
      postedAt: r.postedAt,
      cancelledAt: r.cancelledAt,
    }));
  }

  async toDto(businessId: string, row: StockCountRow): Promise<StockCountDto> {
    return (await this.toDtos(businessId, [row]))[0]!;
  }

  async list(businessId: string, branchId: string, query: ListStockCountsQuery) {
    const where: Prisma.StockCountWhereInput = {
      branchId,
      branch: { businessId },
      ...(query.status && { status: query.status }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.stockCount.findMany({
        where,
        select,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.stockCount.count({ where }),
    ]);
    return { data: await this.toDtos(businessId, rows), page: query.page, limit: query.limit, total };
  }

  async lines(countId: string): Promise<StockCountLineDto[]> {
    const rows = await this.prisma.stockCountLine.findMany({
      where: { countId },
      select: {
        itemId: true,
        binLocation: true,
        expectedQty: true,
        countedQty: true,
        countedAt: true,
        item: { select: { sku: true, name: true, unit: true, barcodes: { select: { code: true } } } },
      },
    });
    return rows
      .map((l) => ({
        itemId: l.itemId,
        sku: l.item.sku,
        name: l.item.name,
        unit: l.item.unit,
        barcodes: l.item.barcodes.map((b) => b.code),
        binLocation: l.binLocation,
        expectedQty: l.expectedQty.toFixed(3),
        countedQty: l.countedQty?.toFixed(3) ?? null,
        differenceQty: l.countedQty ? l.countedQty.minus(l.expectedQty).toFixed(3) : null,
        countedAt: l.countedAt,
      }))
      .sort((a, b) => (a.binLocation ?? "~").localeCompare(b.binLocation ?? "~") || a.name.localeCompare(b.name));
  }

  async setCounted(businessId: string, count: StockCountRow, lines: { itemId: string; countedQty: number | null }[]) {
    const items = await this.prisma.item.findMany({
      where: { businessId, deletedAt: null, id: { in: lines.map((l) => l.itemId) } },
      select: { id: true, stock: { where: { branchId: count.branchId }, select: { onHand: true, binLocation: true } } },
    });
    const known = new Map(items.map((i) => [i.id, i]));
    const now = new Date();
    await this.prisma.$transaction(
      lines
        .filter((l) => known.has(l.itemId))
        .map((l) => {
          const stock = known.get(l.itemId)!.stock[0];
          const counted = l.countedQty == null ? null : new Prisma.Decimal(l.countedQty.toFixed(3));
          return this.prisma.stockCountLine.upsert({
            where: { countId_itemId: { countId: count.id, itemId: l.itemId } },
            update: { countedQty: counted, countedAt: counted == null ? null : now },
            create: {
              countId: count.id,
              itemId: l.itemId,
              binLocation: stock?.binLocation ?? null,
              expectedQty: stock?.onHand ?? 0,
              countedQty: counted,
              countedAt: counted == null ? null : now,
            },
          });
        }),
    );
    return { unknownItemIds: lines.filter((l) => !known.has(l.itemId)).map((l) => l.itemId) };
  }

  async differences(countId: string) {
    const rows = await this.prisma.stockCountLine.findMany({
      where: { countId, countedQty: { not: null } },
      select: { itemId: true, expectedQty: true, countedQty: true },
    });
    return rows
      .map((r) => ({
        itemId: r.itemId,
        diffMilli: toMilli(r.countedQty!.toString()) - toMilli(r.expectedQty.toString()),
      }))
      .filter((r) => r.diffMilli !== 0);
  }

  async setStatus(
    id: string,
    from: StockCountStatus,
    to: StockCountStatus,
    data: { postedById?: string | null; adjustmentId?: string | null } = {},
  ) {
    const now = new Date();
    const { count } = await this.prisma.stockCount.updateMany({
      where: { id, status: from },
      data: {
        status: to,
        ...(to === "POSTED" && { postedAt: now, postedById: data.postedById ?? null }),
        ...(to === "CANCELLED" && { cancelledAt: now }),
        ...(to === "COUNTING" && { postedAt: null, postedById: null }),
        ...(data.adjustmentId !== undefined && { adjustmentId: data.adjustmentId }),
      },
    });
    return count > 0;
  }
}
