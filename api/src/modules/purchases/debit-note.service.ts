import { inject, injectable } from "inversify";
import { divRound, formatQty, toMilli, toPaise } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { todayIn } from "../../common/date-only";
import { conflict, fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import type { IUnitOfWork } from "../../common/unit-of-work";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import type { IStockService } from "../stock/interfaces/istock.service";
import type { IPurchaseRepository } from "./interfaces/ipurchase.repository";
import type { IDebitNoteService } from "./interfaces/ipurchase.service";
import type { CreateDebitNoteDto, DebitNoteDetailDto, DebitNoteDto, ListDebitNotesQuery } from "./purchase.types";
import { money, settleSupplier } from "./supplier-settlement";

const REF = "DebitNote";

// Goods sent back to the supplier against one posted bill. Each returned unit takes its share of the
// line's taxable value and GST; the last units take exactly what is left, so a full return nets to zero.
// Freight and other charges are not reversed.
@injectable()
export class DebitNoteService implements IDebitNoteService {
  constructor(
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.PurchaseRepository) private readonly repo: IPurchaseRepository,
    @inject(TYPES.StockService) private readonly stock: IStockService,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  list(auth: AuthContext, branchId: string, query: ListDebitNotesQuery): Promise<Paginated<DebitNoteDto>> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    return this.repo.listDebitNotes(branchId, query);
  }

  async getById(auth: AuthContext, id: string): Promise<DebitNoteDetailDto> {
    const dn = await this.repo.findDebitNote(id);
    if (!dn || !canAccessBranch(auth, dn.branchId)) throw notFound("Debit note not found");
    return dn;
  }

  async create(
    auth: AuthContext,
    branchId: string,
    billId: string,
    input: CreateDebitNoteDto,
  ): Promise<DebitNoteDetailDto> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    const today = todayIn(env.APP_TIMEZONE);
    const noteDate = input.noteDate ?? today;
    if (noteDate > today) throw fieldErrors([{ path: "noteDate", message: "Can't be in the future" }]);
    const { allowNegativeStock } = await this.settings.get(auth.businessId, "pos");

    const id = await this.uow.run(async (tx) => {
      const bill = await this.repo.lockBill(tx, billId);
      if (!bill || bill.branchId !== branchId) throw notFound("Purchase bill not found");
      if (bill.kind !== "BILL") throw conflict("Old dues have no goods to return");
      if (bill.status === "DRAFT" || bill.status === "CANCELLED")
        throw conflict(`Only a posted bill can have returns; this one is ${bill.status.toLowerCase()}`);
      if (!(await this.repo.lockSupplier(tx, auth.businessId, bill.supplierId))) throw notFound("Supplier not found");

      const lines = await this.repo.billLines(tx, billId);
      const byId = new Map(lines.map((l) => [l.id, l]));
      const issues: { path: string; message: string }[] = [];
      input.lines.forEach((r, i) => {
        const l = byId.get(r.billLineId);
        if (!l) return issues.push({ path: `lines.${i}.billLineId`, message: "Not a line of this bill" });
        const left = l.stockQtyMilli - l.returnedMilli;
        if (toMilli(r.quantity) > left)
          issues.push({
            path: `lines.${i}.quantity`,
            message: left > 0 ? `Only ${formatQty(left / 1000)} ${l.stockUnit} left to return` : "Already fully returned",
          });
      });
      if (issues.length) throw fieldErrors(issues);

      const before = await this.repo.returnedAmounts(
        tx,
        input.lines.map((r) => r.billLineId),
      );
      const priced = input.lines.map((r) => {
        const l = byId.get(r.billLineId)!;
        const qty = toMilli(r.quantity);
        const last = l.returnedMilli + qty === l.stockQtyMilli;
        const done = before.get(l.id) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
        const share = (paise: number, taken: number) =>
          last ? paise - taken : divRound(paise * qty, l.stockQtyMilli);
        const taxable = share(l.taxablePaise, done.taxable);
        const cgst = share(l.cgstPaise, done.cgst);
        const sgst = share(l.sgstPaise, done.sgst);
        const igst = share(l.igstPaise, done.igst);
        return { l, qty, taxable, cgst, sgst, igst, total: taxable + cgst + sgst + igst };
      });
      const sum = (k: "taxable" | "cgst" | "sgst" | "igst" | "total") => priced.reduce((s, p) => s + p[k], 0);

      const { number } = await this.sequences.next(tx, branchId, "DEBIT_NOTE");
      const dnId = await this.repo.createDebitNote(
        tx,
        {
          branchId,
          billId,
          supplierId: bill.supplierId,
          number,
          noteDate,
          reason: input.reason,
          taxable: money(sum("taxable")),
          cgst: money(sum("cgst")),
          sgst: money(sum("sgst")),
          igst: money(sum("igst")),
          total: money(sum("total")),
          createdById: auth.userId,
        },
        priced.map((p) => ({
          billLineId: p.l.id,
          itemId: p.l.itemId,
          quantity: (p.qty / 1000).toFixed(3),
          unitCost: p.l.landedUnitCost.toFixed(4),
          gstRate: p.l.gstRate.toFixed(2),
          taxable: money(p.taxable),
          cgst: money(p.cgst),
          sgst: money(p.sgst),
          igst: money(p.igst),
          total: money(p.total),
        })),
      );
      await this.repo.addReturnedQty(
        tx,
        priced.map((p) => ({ billLineId: p.l.id, quantity: (p.qty / 1000).toFixed(3) })),
      );
      await this.stock.post(
        tx,
        auth,
        priced.map((p) => ({
          branchId,
          itemId: p.l.itemId,
          type: "PURCHASE_RETURN" as const,
          quantity: -(p.qty / 1000),
          unitCost: Math.round(p.l.landedUnitCost * 100) / 100,
          refType: REF,
          refId: dnId,
          refNo: number,
          note: input.reason,
        })),
        { allowNegative: allowNegativeStock },
      );

      // The return first lowers what is still due on this bill; anything more is an advance.
      const now = new Date();
      const outstanding = toPaise(bill.grandTotal) - toPaise(bill.paidTotal) - toPaise(bill.debitedTotal);
      const onBill = Math.min(sum("total"), Math.max(outstanding, 0));
      if (onBill > 0) {
        await this.repo.insertAllocations(tx, [
          {
            branchId,
            supplierId: bill.supplierId,
            billId,
            paymentId: null,
            debitNoteId: dnId,
            amount: money(onBill),
            createdById: auth.userId,
          },
        ]);
        await this.repo.recomputeBills(tx, [billId], now);
      }
      await settleSupplier(this.repo, tx, { supplierId: bill.supplierId, branchId, userId: auth.userId, now });
      await this.audit.record(
        auth,
        {
          action: "purchase.return",
          entity: REF,
          entityId: dnId,
          branchId,
          after: {
            number,
            billId,
            billNumber: bill.number,
            total: money(sum("total")),
            lines: priced.map((p) => ({ itemId: p.l.itemId, quantity: (p.qty / 1000).toFixed(3) })),
          },
        },
        tx,
      );
      return dnId;
    });
    return this.getById(auth, id);
  }
}
