import { inject, injectable } from "inversify";
import {
  canSellIn,
  convertQuantity,
  fromPaise,
  movingAverageCost,
  OPEN_PURCHASE_ORDER_STATUSES,
  pricePurchase,
  supplierChargesGst,
  supplyTypeFor,
  toMilli,
  type ItemUnit,
  type PricedPurchase,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { addDays, todayIn } from "../../common/date-only";
import { conflict, fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Db } from "../../common/prisma-types";
import type { IUnitOfWork } from "../../common/unit-of-work";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { IPurchaseOrderRepository } from "../purchase-orders/interfaces/ipurchase-order.repository";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import type { IStockService } from "../stock/interfaces/istock.service";
import type { ISupplierRepository } from "../suppliers/interfaces/isupplier.repository";
import type { IPurchaseRepository, LockedSupplier } from "./interfaces/ipurchase.repository";
import type { IPurchaseBillService, OpenBillDto, PaginatedBills } from "./interfaces/ipurchase.service";
import type {
  BillChargeData,
  BillHeaderData,
  BillLineData,
  CreatePurchaseBillDto,
  ListPurchaseBillsQuery,
  PurchaseBillDetailDto,
  SupplierOpeningBalanceDto,
  UpdatePurchaseBillDto,
} from "./purchase.types";
import { financialYearOf, money, settleSupplier } from "./supplier-settlement";

const REF = "PurchaseBill";
const m4 = (n: number) => n.toFixed(4);

// A bill priced and checked, ready to be written.
interface PreparedBill {
  header: Omit<BillHeaderData, "status" | "number" | "postedAt" | "postedById" | "createdById">;
  lines: BillLineData[];
  charges: BillChargeData[];
  priced: PricedPurchase;
}

@injectable()
export class PurchaseBillService implements IPurchaseBillService {
  constructor(
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.PurchaseRepository) private readonly repo: IPurchaseRepository,
    @inject(TYPES.SupplierRepository) private readonly suppliers: ISupplierRepository,
    @inject(TYPES.PurchaseOrderRepository) private readonly orders: IPurchaseOrderRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
    @inject(TYPES.StockService) private readonly stock: IStockService,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  private today() {
    return todayIn(env.APP_TIMEZONE);
  }

  list(auth: AuthContext, branchId: string, query: ListPurchaseBillsQuery): Promise<PaginatedBills> {
    this.assertBranch(auth, branchId);
    return this.repo.listBills(branchId, this.today(), query);
  }

  async getById(auth: AuthContext, id: string): Promise<PurchaseBillDetailDto> {
    const bill = await this.repo.findBill(id, this.today());
    if (!bill || !canAccessBranch(auth, bill.branchId)) throw notFound("Purchase bill not found");
    return bill;
  }

  async openBills(auth: AuthContext, branchId: string, supplierId: string): Promise<OpenBillDto[]> {
    this.assertBranch(auth, branchId);
    if (!(await this.suppliers.findById(auth.businessId, supplierId))) throw notFound("Supplier not found");
    const rows = await this.uow.run((tx) => this.repo.openBills(tx, supplierId, branchId));
    return rows.map(({ outstandingPaise, ...r }) => ({ ...r, outstanding: money(outstandingPaise) }));
  }

  create(auth: AuthContext, branchId: string, input: CreatePurchaseBillDto): Promise<PurchaseBillDetailDto> {
    return this.save(auth, branchId, input, { post: input.post });
  }

  async update(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: UpdatePurchaseBillDto,
  ): Promise<PurchaseBillDetailDto> {
    return this.save(auth, branchId, input, { post: false, draftId: id });
  }

  async post(auth: AuthContext, branchId: string, id: string): Promise<PurchaseBillDetailDto> {
    const draft = await this.getById(auth, id);
    if (draft.status !== "DRAFT") throw conflict(`Bill ${draft.number ?? draft.supplierBillNo} is already posted`);
    // Re-priced from what the draft holds; its grand total is the supplier's printed total.
    const input: UpdatePurchaseBillDto = {
      supplierId: draft.supplier.id,
      supplierBillNo: draft.supplierBillNo,
      billDate: draft.billDate,
      dueDate: draft.dueDate,
      billTotal: Number(draft.grandTotal),
      itcEligible: draft.itcEligible,
      poId: draft.purchaseOrder?.id ?? null,
      note: draft.note,
      charges: draft.charges.map((c) => ({ label: c.label, amount: Number(c.amount), gstRate: Number(c.gstRate) })),
      lines: draft.lines.map((l) => ({
        itemId: l.itemId,
        quantity: Number(l.quantity),
        unit: l.unit as ItemUnit,
        rate: Number(l.rate),
        discountPercent: Number(l.discountPercent),
        discount: Number(l.discountPercent) > 0 ? 0 : Number(l.discount),
        gstRate: Number(l.gstRate),
        hsnCode: l.hsnCode,
        poLineId: l.purchaseOrderLineId,
      })),
    };
    return this.save(auth, branchId, input, { post: true, draftId: id });
  }

  async deleteDraft(auth: AuthContext, branchId: string, id: string): Promise<void> {
    this.assertBranch(auth, branchId);
    await this.uow.run(async (tx) => {
      const bill = await this.repo.lockBill(tx, id);
      if (!bill || bill.branchId !== branchId) throw notFound("Purchase bill not found");
      if (bill.status !== "DRAFT") throw conflict("Only a draft can be deleted; cancel a posted bill instead");
      await this.repo.deleteDraft(tx, id);
    });
  }

  async cancel(auth: AuthContext, branchId: string, id: string, reason: string): Promise<PurchaseBillDetailDto> {
    this.assertBranch(auth, branchId);
    const { allowNegativeStock } = await this.settings.get(auth.businessId, "pos");
    await this.uow.run(async (tx) => {
      const bill = await this.repo.lockBill(tx, id);
      if (!bill || bill.branchId !== branchId) throw notFound("Purchase bill not found");
      if (bill.status === "DRAFT") throw conflict("A draft isn't posted; delete it instead");
      if (bill.status === "CANCELLED") throw conflict(`Bill ${bill.number} is already cancelled`);
      if (!(await this.repo.lockSupplier(tx, auth.businessId, bill.supplierId))) throw notFound("Supplier not found");
      if (await this.repo.billHasDebitNotes(tx, id))
        throw conflict(`Goods were already returned against ${bill.number}; it can't be cancelled`);

      const now = new Date();
      // Payments and returns set against the bill become an advance with the supplier.
      const settled = await this.repo.billAllocationsBySource(tx, id);
      await this.repo.insertAllocations(
        tx,
        settled.map((s) => ({
          branchId,
          supplierId: bill.supplierId,
          billId: id,
          paymentId: s.paymentId,
          debitNoteId: s.debitNoteId,
          amount: money(-s.amountPaise),
          createdById: auth.userId,
        })),
      );
      await this.repo.cancelBill(tx, id, auth.userId, reason, now);
      await this.repo.recomputeBills(tx, [id], now);

      const lines = await this.repo.billLines(tx, id);
      if (lines.length) {
        await this.stock.post(
          tx,
          auth,
          lines.map((l) => ({
            branchId,
            itemId: l.itemId,
            type: "PURCHASE_CANCEL" as const,
            quantity: -(l.stockQtyMilli / 1000),
            unitCost: Number(l.landedUnitCost.toFixed(2)),
            refType: REF,
            refId: id,
            refNo: bill.number ?? undefined,
            note: `Cancelled: ${reason}`,
          })),
          { allowNegative: allowNegativeStock },
        );
      }
      await this.updateOrderReceipts(
        tx,
        lines.filter((l) => l.purchaseOrderLineId).map((l) => ({ lineId: l.purchaseOrderLineId!, milli: -l.stockQtyMilli })),
      );
      // The released money may settle other open bills.
      await settleSupplier(this.repo, tx, { supplierId: bill.supplierId, branchId, userId: auth.userId, now });
      await this.audit.record(
        auth,
        {
          action: "purchase.cancel",
          entity: REF,
          entityId: id,
          branchId,
          before: { number: bill.number, status: bill.status, grandTotal: bill.grandTotal },
          after: { status: "CANCELLED", reason },
        },
        tx,
      );
    });
    return this.getById(auth, id);
  }

  async createOpeningBalance(
    auth: AuthContext,
    branchId: string,
    supplierId: string,
    input: SupplierOpeningBalanceDto,
  ): Promise<PurchaseBillDetailDto> {
    this.assertBranch(auth, branchId);
    if (input.asOfDate > this.today()) throw fieldErrors([{ path: "asOfDate", message: "Can't be in the future" }]);
    const branch = await this.branches.findById(auth.businessId, branchId);
    if (!branch) throw notFound("Branch not found");

    const id = await this.uow.run(async (tx) => {
      const supplier = await this.repo.lockSupplier(tx, auth.businessId, supplierId);
      if (!supplier) throw notFound("Supplier not found");
      const now = new Date();
      const { number } = await this.sequences.next(tx, branchId, "PURCHASE_BILL");
      const amount = input.amount.toFixed(2);
      const billId = await this.repo.createBill(
        tx,
        {
          branchId,
          supplierId,
          kind: "OPENING_BALANCE",
          status: "UNPAID",
          number,
          supplierBillNo: "Old dues",
          billDate: input.asOfDate,
          dueDate: addDays(input.asOfDate, supplier.paymentTermsDays),
          financialYear: financialYearOf(input.asOfDate, env.APP_TIMEZONE),
          supplierName: supplier.name,
          supplierGstin: supplier.gstin,
          supplierState: supplier.stateCode,
          supplierGstType: supplier.gstType,
          supplyType: supplyTypeFor(supplier.stateCode, branch.stateCode),
          itcEligible: false,
          grossTotal: "0.00",
          discountTotal: "0.00",
          itemsTaxable: "0.00",
          chargesTaxable: "0.00",
          taxableTotal: "0.00",
          cgstTotal: "0.00",
          sgstTotal: "0.00",
          igstTotal: "0.00",
          roundOff: "0.00",
          grandTotal: amount,
          purchaseOrderId: null,
          note: input.note ?? null,
          createdById: auth.userId,
          postedAt: now,
          postedById: auth.userId,
        },
        [],
        [],
      );
      await settleSupplier(this.repo, tx, { supplierId, branchId, userId: auth.userId, now });
      await this.audit.record(
        auth,
        {
          action: "supplier.opening_balance",
          entity: REF,
          entityId: billId,
          branchId,
          after: { number, supplierId, amount, asOfDate: input.asOfDate },
        },
        tx,
      );
      return billId;
    });
    return this.getById(auth, id);
  }

  // ---------- Save / post ----------

  private async save(
    auth: AuthContext,
    branchId: string,
    input: UpdatePurchaseBillDto,
    opts: { post: boolean; draftId?: string },
  ): Promise<PurchaseBillDetailDto> {
    this.assertBranch(auth, branchId);
    const prepared = await this.prepare(auth, branchId, input, opts.draftId);

    const id = await this.uow.run(async (tx) => {
      const supplier = await this.repo.lockSupplier(tx, auth.businessId, input.supplierId);
      if (!supplier) throw fieldErrors([{ path: "supplierId", message: "Supplier not found" }]);
      if (opts.draftId) {
        const draft = await this.repo.lockBill(tx, opts.draftId);
        if (!draft || draft.branchId !== branchId) throw notFound("Purchase bill not found");
        if (draft.status !== "DRAFT") throw conflict("This bill is already posted; it can't be changed");
      }

      const now = new Date();
      const number = opts.post ? (await this.sequences.next(tx, branchId, "PURCHASE_BILL")).number : null;
      const header: BillHeaderData = {
        ...prepared.header,
        ...this.supplierCopy(supplier),
        status: opts.post ? "UNPAID" : "DRAFT",
        number,
        createdById: auth.userId,
        postedAt: opts.post ? now : null,
        postedById: opts.post ? auth.userId : null,
      };
      let billId: string;
      if (opts.draftId) {
        billId = opts.draftId;
        await this.repo.replaceDraft(tx, billId, header, prepared.lines, prepared.charges);
      } else {
        billId = await this.repo.createBill(tx, header, prepared.lines, prepared.charges);
      }
      if (opts.post) await this.postEffects(tx, auth, billId, number!, header, prepared, now);
      return billId;
    });
    return this.getById(auth, id);
  }

  // Stock in, item costs, order receipts, advances, audit. Inside the posting transaction, after lockSupplier.
  private async postEffects(
    tx: Db,
    auth: AuthContext,
    billId: string,
    number: string,
    header: BillHeaderData,
    prepared: PreparedBill,
    now: Date,
  ) {
    const branchId = header.branchId;

    // Moving average cost, from the stock on hand in every branch before these goods arrive.
    const costs = await this.repo.lockItemsForCost(
      tx,
      auth.businessId,
      prepared.lines.map((l) => l.itemId),
    );
    const updates = new Map<string, { itemId: string; avgCost: number; lastRate: number }>();
    for (const l of prepared.lines) {
      const c = costs.get(l.itemId) ?? { avgCost: null, onHandMilli: 0 };
      const addedMilli = toMilli(l.stockQty);
      const landed = Number(l.landedUnitCost);
      const avg = movingAverageCost(c.onHandMilli, c.avgCost, addedMilli, landed);
      costs.set(l.itemId, { avgCost: avg, onHandMilli: Math.max(c.onHandMilli, 0) + addedMilli });
      // Rate per stock unit after discount, before GST.
      const lastRate = addedMilli > 0 ? Number(l.taxable) / (addedMilli / 1000) : Number(l.rate);
      updates.set(l.itemId, { itemId: l.itemId, avgCost: avg, lastRate: Math.round(lastRate * 100) / 100 });
    }

    await this.stock.post(
      tx,
      auth,
      prepared.lines.map((l) => ({
        branchId,
        itemId: l.itemId,
        type: "PURCHASE" as const,
        quantity: Number(l.stockQty),
        unitCost: Math.round(Number(l.landedUnitCost) * 100) / 100,
        refType: REF,
        refId: billId,
        refNo: number,
        note: `${header.supplierName} bill ${header.supplierBillNo}`,
      })),
      { allowNegative: true },
    );
    await this.repo.setItemCosts(tx, [...updates.values()], now);

    await this.updateOrderReceipts(
      tx,
      prepared.lines
        .filter((l) => l.purchaseOrderLineId)
        .map((l) => ({ lineId: l.purchaseOrderLineId!, milli: toMilli(l.stockQty) })),
    );

    await settleSupplier(this.repo, tx, { supplierId: header.supplierId, branchId, userId: auth.userId, now });
    await this.audit.record(
      auth,
      {
        action: "purchase.post",
        entity: REF,
        entityId: billId,
        branchId,
        after: {
          number,
          supplierId: header.supplierId,
          supplierBillNo: header.supplierBillNo,
          billDate: header.billDate,
          grandTotal: header.grandTotal,
          lines: prepared.lines.map((l) => ({ itemId: l.itemId, stockQty: l.stockQty, landedUnitCost: l.landedUnitCost })),
        },
      },
      tx,
    );
  }

  private async updateOrderReceipts(tx: Db, rows: { lineId: string; milli: number }[]) {
    if (!rows.length) return;
    const lines = await this.orders.lockLines(
      tx,
      rows.map((r) => r.lineId),
    );
    await this.orders.addReceived(
      tx,
      rows.map((r) => ({ lineId: r.lineId, quantity: (r.milli / 1000).toFixed(3) })),
    );
    for (const poId of new Set(lines.map((l) => l.purchaseOrderId))) await this.orders.recomputeStatus(tx, poId);
  }

  // Validates and prices the bill (outside the transaction).
  private async prepare(
    auth: AuthContext,
    branchId: string,
    input: UpdatePurchaseBillDto,
    draftId: string | undefined,
  ): Promise<PreparedBill> {
    const today = this.today();
    const issues: { path: string; message: string }[] = [];

    const [branch, supplier, items] = await Promise.all([
      this.branches.findById(auth.businessId, branchId),
      this.suppliers.findById(auth.businessId, input.supplierId),
      this.repo.findItems(
        auth.businessId,
        input.lines.map((l) => l.itemId),
      ),
    ]);
    if (!branch) throw notFound("Branch not found");
    if (!supplier) throw fieldErrors([{ path: "supplierId", message: "Supplier not found" }]);
    if (!supplier.isActive) issues.push({ path: "supplierId", message: `${supplier.name} is marked inactive` });

    if (input.billDate > today) issues.push({ path: "billDate", message: "Bill date can't be in the future" });
    const dueDate = input.dueDate ?? addDays(input.billDate, supplier.paymentTermsDays);
    if (dueDate < input.billDate) issues.push({ path: "dueDate", message: "Due date is before the bill date" });
    const financialYear = financialYearOf(input.billDate, env.APP_TIMEZONE);

    const dup = await this.repo.findDuplicateBill(supplier.id, input.supplierBillNo, financialYear, draftId);
    if (dup)
      throw conflict(
        `Bill ${input.supplierBillNo} from ${supplier.name} is already entered${dup.number ? ` as ${dup.number}` : " (draft)"}`,
      );

    const byId = new Map(items.map((i) => [i.id, i]));
    input.lines.forEach((l, i) => {
      const item = byId.get(l.itemId);
      if (!item) issues.push({ path: `lines.${i}.itemId`, message: "Item not found" });
      else if (!item.isActive) issues.push({ path: `lines.${i}.itemId`, message: `${item.name} is inactive` });
      else if (l.unit && !canSellIn(item.unit, l.unit))
        issues.push({ path: `lines.${i}.unit`, message: `${item.name} is stocked in ${item.unit}` });
    });

    // Purchase order: same supplier and branch, still open; its lines must be for the same items.
    if (input.poId) {
      const po = await this.orders.findById(input.poId);
      if (!po || po.branchId !== branchId) issues.push({ path: "poId", message: "Purchase order not found" });
      else {
        if (po.supplier.id !== supplier.id)
          issues.push({ path: "poId", message: `${po.number} is for ${po.supplier.name}` });
        if (!OPEN_PURCHASE_ORDER_STATUSES.includes(po.status))
          issues.push({ path: "poId", message: `${po.number} is ${po.status.toLowerCase().replace("_", " ")}` });
        const poLines = new Map(po.lines.map((l) => [l.id, l]));
        input.lines.forEach((l, i) => {
          if (!l.poLineId) return;
          const pl = poLines.get(l.poLineId);
          if (!pl || pl.itemId !== l.itemId)
            issues.push({ path: `lines.${i}.poLineId`, message: "Not a line of this purchase order" });
        });
      }
    } else if (input.lines.some((l) => l.poLineId)) {
      issues.push({ path: "poId", message: "Choose the purchase order" });
    }
    if (issues.length) throw fieldErrors(issues);

    const chargesGst = supplierChargesGst(supplier.gstType);
    const itcEligible = chargesGst && (input.itcEligible ?? true);
    const supplyType = supplyTypeFor(supplier.stateCode, branch.stateCode);
    const lineInputs = input.lines.map((l) => {
      const item = byId.get(l.itemId)!;
      const unit = l.unit ?? item.unit;
      return { l, item, unit, stockQuantity: convertQuantity(l.quantity, unit, item.unit) };
    });
    const priced = pricePurchase({
      lines: lineInputs.map(({ l, stockQuantity }) => ({
        quantity: l.quantity,
        rate: l.rate,
        gstRate: l.gstRate,
        discountPercent: l.discountPercent,
        discount: l.discount,
        stockQuantity,
      })),
      charges: input.charges,
      supplyType,
      chargesGst,
      itcEligible,
      billTotal: input.billTotal ?? null,
    });
    if (priced.issues.length)
      throw fieldErrors(
        priced.issues.map((p) => ({ path: p.line == null ? "billTotal" : `lines.${p.line}.discount`, message: p.message })),
      );
    lineInputs.forEach(({ stockQuantity }, i) => {
      if (stockQuantity <= 0) issues.push({ path: `lines.${i}.quantity`, message: "Quantity is too small" });
    });
    if (issues.length) throw fieldErrors(issues);

    const p = (paise: number) => fromPaise(paise).toFixed(2);
    return {
      header: {
        branchId,
        supplierId: supplier.id,
        kind: "BILL",
        supplierBillNo: input.supplierBillNo,
        billDate: input.billDate,
        dueDate,
        financialYear,
        supplierName: supplier.name,
        supplierGstin: supplier.gstin,
        supplierState: supplier.stateCode,
        supplierGstType: supplier.gstType,
        supplyType,
        itcEligible,
        grossTotal: p(priced.grossPaise),
        discountTotal: p(priced.discountPaise),
        itemsTaxable: p(priced.itemsTaxablePaise),
        chargesTaxable: p(priced.chargesPaise),
        taxableTotal: p(priced.taxablePaise),
        cgstTotal: p(priced.cgstPaise),
        sgstTotal: p(priced.sgstPaise),
        igstTotal: p(priced.igstPaise),
        roundOff: p(priced.roundOffPaise),
        grandTotal: p(priced.totalPaise),
        purchaseOrderId: input.poId ?? null,
        note: input.note ?? null,
      },
      lines: lineInputs.map(({ l, item, unit, stockQuantity }, i) => {
        const r = priced.lines[i]!;
        return {
          lineNo: i + 1,
          itemId: item.id,
          sku: item.sku,
          name: item.name,
          hsnCode: l.hsnCode ?? item.hsnCode,
          unit,
          stockUnit: item.unit,
          quantity: l.quantity.toFixed(3),
          stockQty: stockQuantity.toFixed(3),
          rate: l.rate.toFixed(2),
          discountPercent: l.discountPercent.toFixed(2),
          discount: p(r.discountPaise),
          gstRate: (chargesGst ? l.gstRate : 0).toFixed(2),
          taxable: p(r.taxablePaise),
          cgst: p(r.cgstPaise),
          sgst: p(r.sgstPaise),
          igst: p(r.igstPaise),
          total: p(r.totalPaise),
          landedUnitCost: m4(r.landedUnitCost),
          purchaseOrderLineId: l.poLineId ?? null,
        };
      }),
      charges: input.charges.map((c, i) => {
        const r = priced.charges[i]!;
        return {
          label: c.label,
          amount: p(r.taxablePaise),
          gstRate: (chargesGst ? c.gstRate : 0).toFixed(2),
          cgst: p(r.cgstPaise),
          sgst: p(r.sgstPaise),
          igst: p(r.igstPaise),
          total: p(r.totalPaise),
        };
      }),
      priced,
    };
  }

  // Supplier details as they are when the bill is saved (the locked row is the latest).
  private supplierCopy(s: LockedSupplier) {
    return { supplierName: s.name, supplierGstin: s.gstin, supplierState: s.stateCode, supplierGstType: s.gstType };
  }

  private assertBranch(auth: AuthContext, branchId: string) {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
  }
}
