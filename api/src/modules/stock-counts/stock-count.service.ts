import { inject, injectable } from "inversify";
import { milliToDecimal } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { conflict, fieldErrors, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import type { IUnitOfWork } from "../../common/unit-of-work";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { IStockAdjustmentService } from "../stock/interfaces/istock.service";
import type { IStockCountRepository } from "./interfaces/istock-count.repository";
import type { IStockCountService } from "./interfaces/istock-count.service";
import type {
  CreateStockCountDto,
  ListStockCountsQuery,
  SetCountLinesDto,
  StockCountDetailDto,
  StockCountDto,
  StockCountRow,
} from "./stock-count.types";

@injectable()
export class StockCountService implements IStockCountService {
  constructor(
    @inject(TYPES.StockCountRepository) private readonly counts: IStockCountRepository,
    @inject(TYPES.StockAdjustmentService) private readonly adjustments: IStockAdjustmentService,
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  list(auth: AuthContext, branchId: string, query: ListStockCountsQuery): Promise<Paginated<StockCountDto>> {
    return this.counts.list(auth.businessId, branchId, query);
  }

  private async load(auth: AuthContext, id: string): Promise<StockCountRow> {
    const row = await this.counts.find(auth.businessId, id);
    if (!row || !canAccessBranch(auth, row.branchId)) throw notFound("Stock count not found");
    return row;
  }

  private async detail(auth: AuthContext, row: StockCountRow): Promise<StockCountDetailDto> {
    const [dto, lines] = await Promise.all([this.counts.toDto(auth.businessId, row), this.counts.lines(row.id)]);
    return { ...dto, lines };
  }

  async get(auth: AuthContext, id: string) {
    return this.detail(auth, await this.load(auth, id));
  }

  async create(auth: AuthContext, branchId: string, input: CreateStockCountDto) {
    const { id, lineCount, number } = await this.uow.run(async (tx) => {
      const { number } = await this.sequences.next(tx, branchId, "STOCK_COUNT");
      const created = await this.counts.create(tx, {
        businessId: auth.businessId,
        branchId,
        number,
        categoryId: input.categoryId ?? null,
        binPrefix: input.binPrefix ?? null,
        includeZero: input.includeZero,
        note: input.note ?? null,
        createdById: auth.userId,
      });
      return { ...created, number };
    });
    await this.audit.record(auth, {
      action: "stock.count.start",
      entity: "StockCount",
      entityId: id,
      branchId,
      after: { number, categoryId: input.categoryId ?? null, binPrefix: input.binPrefix ?? null, lineCount },
    });
    return this.get(auth, id);
  }

  async setLines(auth: AuthContext, id: string, input: SetCountLinesDto) {
    const row = await this.load(auth, id);
    if (row.status !== "COUNTING") throw conflict("This count is already finished");
    const { unknownItemIds } = await this.counts.setCounted(auth.businessId, row, input.lines);
    const bad = input.lines.findIndex((l) => unknownItemIds.includes(l.itemId));
    if (bad >= 0) throw fieldErrors([{ path: `lines.${bad}.itemId`, message: "Item not found" }]);
    return this.detail(auth, row);
  }

  async post(auth: AuthContext, id: string) {
    const row = await this.load(auth, id);
    if (row.status !== "COUNTING") throw conflict("This count is already finished");
    const diffs = await this.counts.differences(id);
    // Claimed first, so two people pressing Post can't both adjust the stock.
    if (!(await this.counts.setStatus(id, "COUNTING", "POSTED", { postedById: auth.userId })))
      throw conflict("This count is already finished");

    let adjustmentId: string | null = null;
    if (diffs.length) {
      try {
        const adj = await this.adjustments.create(auth, row.branchId, {
          reason: "COUNT_CORRECTION",
          note: `Stock count ${row.number}`,
          lines: diffs.map((d) => ({ itemId: d.itemId, quantity: Number(milliToDecimal(d.diffMilli)) })),
        });
        adjustmentId = adj.id;
        await this.counts.setStatus(id, "POSTED", "POSTED", { postedById: auth.userId, adjustmentId });
      } catch (err) {
        await this.counts.setStatus(id, "POSTED", "COUNTING");
        throw err;
      }
    }
    await this.audit.record(auth, {
      action: "stock.count.post",
      entity: "StockCount",
      entityId: id,
      branchId: row.branchId,
      after: { number: row.number, differences: diffs.length, adjustmentId },
    });
    return this.get(auth, id);
  }

  async cancel(auth: AuthContext, id: string) {
    const row = await this.load(auth, id);
    if (!(await this.counts.setStatus(id, "COUNTING", "CANCELLED"))) throw conflict("This count is already finished");
    await this.audit.record(auth, {
      action: "stock.count.cancel",
      entity: "StockCount",
      entityId: id,
      branchId: row.branchId,
      after: { number: row.number },
    });
    return this.get(auth, id);
  }
}
