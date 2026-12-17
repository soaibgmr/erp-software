import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { partNumberKey } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { Paginated } from "../../common/pagination";
import type { Db } from "../../common/prisma-types";
import { toStockDto } from "../stock/stock.mapper";
import type { IItemRepository } from "./interfaces/iitem.repository";
import type { ItemResponseDto, ItemSearchResultDto, ItemWriteData, ListItemsQuery } from "./item.types";

// Prisma needs a concrete uuid in the stock filter; this one never matches a branch.
const NO_BRANCH = "00000000-0000-0000-0000-000000000000";

const stockSelect = {
  branchId: true,
  onHand: true,
  reserved: true,
  inTransit: true,
  minLevel: true,
  reorderQty: true,
  binLocation: true,
} satisfies Prisma.BranchStockSelect;

// Mechanic / dealer / wholesale prices and quantity prices (POS and bill pricing).
const pricingSelect = {
  levelPrices: { select: { level: true, price: true } },
  qtyBreaks: { select: { minQty: true, price: true }, orderBy: { minQty: "asc" } },
} satisfies Prisma.ItemSelect;

type PricingRow = Prisma.ItemGetPayload<{ select: typeof pricingSelect }>;

const toPricing = (r: PricingRow) => ({
  levelPrices: Object.fromEntries(r.levelPrices.map((p) => [p.level, p.price.toFixed(2)])),
  qtyBreaks: r.qtyBreaks.map((b) => ({ minQty: b.minQty.toFixed(3), price: b.price.toFixed(2) })),
});

const itemSelect = (branchId: string | undefined) =>
  ({
    id: true,
    sku: true,
    name: true,
    oemPartNo: true,
    description: true,
    hsnCode: true,
    gstRate: true,
    unit: true,
    mrp: true,
    salePrice: true,
    purchasePrice: true,
    avgCost: true,
    lastPurchaseRate: true,
    lastPurchasedAt: true,
    taxInclusive: true,
    isActive: true,
    trackSerials: true,
    warrantyMonths: true,
    isScrap: true,
    createdAt: true,
    updatedAt: true,
    ...pricingSelect,
    category: { select: { id: true, name: true } },
    brand: { select: { id: true, name: true } },
    barcodes: { select: { code: true }, orderBy: { createdAt: "asc" } },
    compatibility: {
      where: { vehicleModel: { deletedAt: null } },
      select: {
        vehicleModel: {
          select: { id: true, name: true, variant: true, yearFrom: true, yearTo: true, make: { select: { name: true } } },
        },
      },
    },
    partNumbers: { select: { kind: true, number: true, brandName: true }, orderBy: { createdAt: "asc" } },
    alternates: {
      where: { alternate: { deletedAt: null } },
      select: {
        alternate: {
          select: {
            id: true,
            sku: true,
            name: true,
            salePrice: true,
            isActive: true,
            brand: { select: { name: true } },
            stock: { where: { branchId: branchId ?? NO_BRANCH }, select: stockSelect },
          },
        },
      },
    },
    stock: { where: { branchId: branchId ?? NO_BRANCH }, select: stockSelect },
  }) satisfies Prisma.ItemSelect;

// Margin on the sale price before GST, against the average cost (else the typed purchase price).
const marginOf = (sale: Prisma.Decimal, inclusive: boolean, gstRate: Prisma.Decimal, cost: Prisma.Decimal): string | null => {
  const net = inclusive ? Number(sale) / (1 + Number(gstRate) / 100) : Number(sale);
  if (net <= 0 || Number(cost) <= 0) return null;
  return (((net - Number(cost)) * 100) / net).toFixed(2);
};

type ItemRow = Prisma.ItemGetPayload<{ select: ReturnType<typeof itemSelect> }>;

const toDto = (r: ItemRow, branchId: string | undefined): ItemResponseDto => ({
  id: r.id,
  sku: r.sku,
  name: r.name,
  oemPartNo: r.oemPartNo,
  description: r.description,
  category: r.category,
  brand: r.brand,
  hsnCode: r.hsnCode,
  gstRate: Number(r.gstRate),
  unit: r.unit,
  mrp: r.mrp?.toFixed(2) ?? null,
  salePrice: r.salePrice.toFixed(2),
  purchasePrice: r.purchasePrice.toFixed(2),
  avgCost: r.avgCost?.toFixed(2) ?? null,
  lastPurchaseRate: r.lastPurchaseRate?.toFixed(2) ?? null,
  lastPurchasedAt: r.lastPurchasedAt,
  marginPercent: marginOf(r.salePrice, r.taxInclusive, r.gstRate, r.avgCost ?? r.purchasePrice),
  taxInclusive: r.taxInclusive,
  isActive: r.isActive,
  trackSerials: r.trackSerials,
  warrantyMonths: r.warrantyMonths,
  isScrap: r.isScrap,
  barcodes: r.barcodes.map((b) => b.code),
  compatibleModels: r.compatibility
    .map((c) => ({
      id: c.vehicleModel.id,
      name: c.vehicleModel.name,
      makeName: c.vehicleModel.make.name,
      variant: c.vehicleModel.variant,
      yearFrom: c.vehicleModel.yearFrom,
      yearTo: c.vehicleModel.yearTo,
    }))
    .sort((a, b) => `${a.makeName} ${a.name}`.localeCompare(`${b.makeName} ${b.name}`)),
  partNumbers: r.partNumbers,
  ...toPricing(r),
  alternates: r.alternates
    .map(({ alternate: a }) => ({
      id: a.id,
      sku: a.sku,
      name: a.name,
      brandName: a.brand?.name ?? null,
      salePrice: a.salePrice.toFixed(2),
      isActive: a.isActive,
      available: branchId ? toStockDto(a.stock[0] ?? { ...emptyRow, branchId }).available : null,
    }))
    .sort((a, b) => Number(b.available ?? 0) - Number(a.available ?? 0) || a.name.localeCompare(b.name)),
  stock: branchId ? toStockDto(r.stock[0] ?? { ...emptyRow, branchId }) : null,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

// Only levels with a price get a row; a blank price means "pays the sale price".
const levelPriceRows = (prices: NonNullable<ItemWriteData["levelPrices"]>) =>
  Object.entries(prices).flatMap(([level, price]) =>
    price != null && price > 0 ? [{ level: level as "MECHANIC" | "DEALER" | "WHOLESALE", price }] : [],
  );

const emptyRow = { onHand: 0, reserved: 0, inTransit: 0, minLevel: 0, reorderQty: 0, binLocation: null };

const searchSelect = (branchId: string | undefined) =>
  ({
    id: true,
    sku: true,
    name: true,
    oemPartNo: true,
    hsnCode: true,
    gstRate: true,
    unit: true,
    mrp: true,
    salePrice: true,
    taxInclusive: true,
    trackSerials: true,
    isScrap: true,
    ...pricingSelect,
    brand: { select: { name: true } },
    barcodes: { select: { code: true } },
    partNumbers: { select: { numberKey: true } },
    stock: { where: { branchId: branchId ?? NO_BRANCH }, select: stockSelect },
  }) satisfies Prisma.ItemSelect;

type SearchRow = Prisma.ItemGetPayload<{ select: ReturnType<typeof searchSelect> }>;

function toSearchDto(r: SearchRow, branchId: string | undefined, term: string): ItemSearchResultDto {
  const upper = term.toUpperCase();
  const stock = branchId ? toStockDto(r.stock[0] ?? { ...emptyRow, branchId }) : null;
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    oemPartNo: r.oemPartNo,
    brandName: r.brand?.name ?? null,
    hsnCode: r.hsnCode,
    gstRate: Number(r.gstRate),
    unit: r.unit,
    mrp: r.mrp?.toFixed(2) ?? null,
    salePrice: r.salePrice.toFixed(2),
    taxInclusive: r.taxInclusive,
    trackSerials: r.trackSerials,
    isScrap: r.isScrap,
    ...toPricing(r),
    exact:
      r.sku === upper ||
      r.oemPartNo?.toUpperCase() === upper ||
      r.barcodes.some((b) => b.code === term) ||
      r.partNumbers.some((p) => p.numberKey === partNumberKey(term)),
    stock: stock && {
      onHand: stock.onHand,
      reserved: stock.reserved,
      available: stock.available,
      status: stock.status,
    },
  };
}

// Each word must match name, SKU, OEM number or brand: "oil filter swift" finds "Oil filter - Swift VXi".
// Part numbers (OEM, other brands', old numbers) also match, ignoring spaces and dashes.
function wordsWhere(search: string): Prisma.ItemWhereInput[] {
  return search
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((w) => {
      const key = partNumberKey(w);
      return {
        OR: [
          { name: { contains: w, mode: "insensitive" } },
          { sku: { contains: w, mode: "insensitive" } },
          { oemPartNo: { contains: w, mode: "insensitive" } },
          { brand: { name: { contains: w, mode: "insensitive" } } },
          ...(key.length >= 3 ? [{ partNumbers: { some: { numberKey: { contains: key } } } }] : []),
        ],
      };
    });
}

const exactWhere = (term: string): Prisma.ItemWhereInput => {
  const key = partNumberKey(term);
  return {
    OR: [
      { sku: { equals: term, mode: "insensitive" } },
      { oemPartNo: { equals: term, mode: "insensitive" } },
      { barcodes: { some: { code: term } } },
      ...(key ? [{ partNumbers: { some: { numberKey: key } } }] : []),
    ],
  };
};

@injectable()
export class ItemRepository implements IItemRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async findById(businessId: string, id: string, branchId?: string): Promise<ItemResponseDto | null> {
    const row = await this.prisma.item.findFirst({
      where: { id, businessId, deletedAt: null },
      select: itemSelect(branchId),
    });
    return row && toDto(row, branchId);
  }

  async list(businessId: string, q: ListItemsQuery, branchId?: string): Promise<Paginated<ItemResponseDto>> {
    const where: Prisma.ItemWhereInput = {
      businessId,
      deletedAt: null,
      categoryId: q.categoryId,
      brandId: q.brandId,
      isActive: q.isActive,
      ...(q.search && { OR: [exactWhere(q.search), { AND: wordsWhere(q.search) }] }),
      // "Fits this vehicle": the model itself, or any model of the make.
      ...(q.vehicleModelId && { compatibility: { some: { vehicleModelId: q.vehicleModelId } } }),
      ...(!q.vehicleModelId &&
        q.makeId && { compatibility: { some: { vehicleModel: { makeId: q.makeId, deletedAt: null } } } }),
      ...(q.inStock && branchId && { stock: { some: { branchId, onHand: { gt: 0 } } } }),
      ...(q.isScrap !== undefined && { isScrap: q.isScrap }),
    };
    const orderBy: Prisma.ItemOrderByWithRelationInput =
      q.sort === "sku" ? { sku: "asc" } : q.sort === "recent" ? { createdAt: "desc" } : { name: "asc" };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.item.findMany({
        where,
        select: itemSelect(branchId),
        orderBy,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.item.count({ where }),
    ]);
    return { data: rows.map((r) => toDto(r, branchId)), page: q.page, limit: q.limit, total };
  }

  async search(businessId: string, term: string, limit: number, branchId?: string): Promise<ItemSearchResultDto[]> {
    const base: Prisma.ItemWhereInput = { businessId, deletedAt: null, isActive: true };
    const select = searchSelect(branchId);
    // Exact SKU / OEM / barcode hits first, so a scanned or typed code is always on top.
    const [exact, fuzzy] = await Promise.all([
      this.prisma.item.findMany({ where: { ...base, ...exactWhere(term) }, select, take: 5 }),
      this.prisma.item.findMany({
        where: { ...base, AND: wordsWhere(term) },
        select,
        orderBy: { name: "asc" },
        take: limit,
      }),
    ]);
    const seen = new Set<string>();
    return [...exact, ...fuzzy]
      .filter((r) => !seen.has(r.id) && seen.add(r.id))
      .slice(0, limit)
      .map((r) => toSearchDto(r, branchId, term));
  }

  async findByCode(businessId: string, code: string, branchId?: string): Promise<ItemSearchResultDto | null> {
    const row = await this.prisma.item.findFirst({
      where: {
        businessId,
        deletedAt: null,
        OR: [{ barcodes: { some: { code } } }, { sku: { equals: code, mode: "insensitive" } }],
      },
      select: searchSelect(branchId),
    });
    return row && toSearchDto(row, branchId, code);
  }

  findSkuOwner(businessId: string, sku: string, excludeId?: string) {
    return this.prisma.item.findFirst({
      where: {
        businessId,
        deletedAt: null,
        sku: { equals: sku, mode: "insensitive" },
        ...(excludeId && { id: { not: excludeId } }),
      },
      select: { id: true, name: true },
    });
  }

  async findBarcodeOwners(businessId: string, codes: string[], excludeId?: string) {
    if (!codes.length) return [];
    const rows = await this.prisma.itemBarcode.findMany({
      where: {
        businessId,
        code: { in: codes },
        item: { deletedAt: null, ...(excludeId && { id: { not: excludeId } }) },
      },
      select: { code: true, itemId: true, item: { select: { name: true } } },
    });
    return rows.map((r) => ({ code: r.code, itemId: r.itemId, itemName: r.item.name }));
  }

  async countActiveItems(businessId: string, ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    return this.prisma.item.count({ where: { businessId, id: { in: ids }, deletedAt: null } });
  }

  async countActiveModels(businessId: string, ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    return this.prisma.vehicleModel.count({ where: { businessId, id: { in: ids }, deletedAt: null } });
  }

  async create(businessId: string, data: ItemWriteData, db: Db = this.prisma): Promise<{ id: string }> {
    const {
      barcodes = [],
      compatibleModelIds = [],
      partNumbers = [],
      alternateIds = [],
      levelPrices = {},
      qtyBreaks = [],
      ...scalars
    } = data;
    const work = async (tx: Db) => {
      const row = await tx.item.create({
        data: {
          ...(scalars as Prisma.ItemUncheckedCreateInput),
          businessId,
          barcodes: { create: barcodes.map((code) => ({ code, businessId })) },
          compatibility: { create: compatibleModelIds.map((vehicleModelId) => ({ vehicleModelId })) },
          partNumbers: { create: partNumbers.map((p) => ({ ...p, numberKey: partNumberKey(p.number), businessId })) },
          levelPrices: { create: levelPriceRows(levelPrices).map((p) => ({ ...p, businessId })) },
          qtyBreaks: { create: qtyBreaks.map((b) => ({ ...b, businessId })) },
        },
        select: { id: true },
      });
      await this.setAlternates(tx, businessId, row.id, alternateIds);
      return row;
    };
    return db === this.prisma ? this.prisma.$transaction((tx) => work(tx)) : work(db);
  }

  // Alternates are kept both ways: replacing A's set also adds/removes A on each partner.
  private async setAlternates(tx: Db, businessId: string, itemId: string, ids: string[]) {
    const unique = [...new Set(ids)].filter((id) => id !== itemId);
    await tx.itemAlternate.deleteMany({ where: { OR: [{ itemId }, { alternateItemId: itemId }] } });
    if (!unique.length) return;
    await tx.itemAlternate.createMany({
      data: unique.flatMap((other) => [
        { businessId, itemId, alternateItemId: other },
        { businessId, itemId: other, alternateItemId: itemId },
      ]),
      skipDuplicates: true,
    });
  }

  async update(businessId: string, id: string, data: ItemWriteData, db?: Db): Promise<boolean> {
    const { barcodes, compatibleModelIds, partNumbers, alternateIds, levelPrices, qtyBreaks, ...scalars } = data;
    const work = async (tx: Db) => {
      const { count } = await tx.item.updateMany({ where: { id, businessId, deletedAt: null }, data: scalars });
      if (!count) return false;
      if (barcodes) {
        await tx.itemBarcode.deleteMany({ where: { itemId: id } });
        await tx.itemBarcode.createMany({ data: barcodes.map((code) => ({ itemId: id, code, businessId })) });
      }
      if (compatibleModelIds) {
        await tx.itemCompatibility.deleteMany({ where: { itemId: id } });
        await tx.itemCompatibility.createMany({
          data: compatibleModelIds.map((vehicleModelId) => ({ itemId: id, vehicleModelId })),
        });
      }
      if (partNumbers) {
        await tx.itemPartNumber.deleteMany({ where: { itemId: id } });
        await tx.itemPartNumber.createMany({
          data: partNumbers.map((p) => ({ ...p, itemId: id, businessId, numberKey: partNumberKey(p.number) })),
        });
      }
      if (alternateIds) await this.setAlternates(tx, businessId, id, alternateIds);
      if (levelPrices) {
        await tx.itemLevelPrice.deleteMany({ where: { itemId: id } });
        await tx.itemLevelPrice.createMany({
          data: levelPriceRows(levelPrices).map((p) => ({ ...p, itemId: id, businessId })),
        });
      }
      if (qtyBreaks) {
        await tx.itemQtyBreak.deleteMany({ where: { itemId: id } });
        await tx.itemQtyBreak.createMany({ data: qtyBreaks.map((b) => ({ ...b, itemId: id, businessId })) });
      }
      return true;
    };
    return db ? work(db) : this.prisma.$transaction((tx) => work(tx));
  }

  // Barcodes are unique per business (item_barcodes_business_id_code_key), so a deleted
  // item gives its barcodes up for reuse.
  async softDelete(businessId: string, id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.item.updateMany({
        where: { id, businessId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (count > 0) await tx.itemBarcode.deleteMany({ where: { itemId: id, businessId } });
      return count > 0;
    });
  }

  async hasStock(id: string): Promise<boolean> {
    const n = await this.prisma.branchStock.count({
      where: { itemId: id, OR: [{ onHand: { not: 0 } }, { reserved: { not: 0 } }, { inTransit: { not: 0 } }] },
    });
    return n > 0;
  }

  async stockRows(itemId: string) {
    return this.prisma.branchStock.findMany({ where: { itemId }, select: stockSelect });
  }

  async findBySkus(businessId: string, skus: string[]) {
    if (!skus.length) return [];
    return this.prisma.item.findMany({
      // Case-insensitive, like findSkuOwner and the items_business_id_sku_active_key index.
      where: { businessId, deletedAt: null, sku: { in: skus, mode: "insensitive" } },
      select: { id: true, sku: true, name: true, purchasePrice: true },
    });
  }
}
