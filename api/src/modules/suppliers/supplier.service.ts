import { inject, injectable } from "inversify";
import { fromPaise, supplierRuleIssues, toCsv, type SupplierGstType } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import type { AuthContext } from "../../common/auth-context";
import { resolveBranchScope } from "../../common/branch-scope";
import { todayIn } from "../../common/date-only";
import { conflict, fieldErrors, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import { buildXlsx, type XlsxCell } from "../../common/xlsx";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { ISupplierRepository } from "./interfaces/isupplier.repository";
import type { ISupplierService } from "./interfaces/isupplier.service";
import type {
  CreateSupplierDto,
  LedgerQuery,
  ListSuppliersQuery,
  SupplierDetailDto,
  SupplierFile,
  SupplierLedgerDto,
  SupplierListRowDto,
  SupplierResponseDto,
  UpdateSupplierDto,
} from "./supplier.types";

const money = (paise: number) => fromPaise(paise).toFixed(2);

@injectable()
export class SupplierService implements ISupplierService {
  constructor(
    @inject(TYPES.SupplierRepository) private readonly suppliers: ISupplierRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  private today() {
    return todayIn(env.APP_TIMEZONE);
  }

  list(auth: AuthContext, query: ListSuppliersQuery): Promise<Paginated<SupplierListRowDto>> {
    return this.suppliers.list(auth.businessId, auth.branchIds, this.today(), query);
  }

  async getById(auth: AuthContext, id: string): Promise<SupplierDetailDto> {
    return this.withBalance(auth, await this.find(auth, id));
  }

  async create(auth: AuthContext, input: CreateSupplierDto): Promise<SupplierDetailDto> {
    if (input.gstin) await this.assertGstinFree(auth, input.gstin);
    const created = await this.suppliers.create(auth.businessId, { ...input, createdById: auth.userId });
    await this.audit.record(auth, { action: "supplier.create", entity: "Supplier", entityId: created.id, after: created });
    return this.withBalance(auth, created);
  }

  async update(auth: AuthContext, id: string, input: UpdateSupplierDto): Promise<SupplierDetailDto> {
    const before = await this.find(auth, id);
    const merged = {
      gstType: (input.gstType ?? before.gstType) as SupplierGstType,
      gstin: input.gstin === undefined ? before.gstin : input.gstin,
      stateCode: input.stateCode ?? before.stateCode,
    };
    const issues = supplierRuleIssues(merged);
    if (issues.length) throw fieldErrors(issues);
    if (merged.gstin && merged.gstin !== before.gstin) await this.assertGstinFree(auth, merged.gstin, id);

    const after = await this.suppliers.update(auth.businessId, id, input);
    if (!after) throw notFound("Supplier not found");
    await this.audit.record(auth, { action: "supplier.update", entity: "Supplier", entityId: id, before, after });
    return this.withBalance(auth, after);
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    const before = await this.find(auth, id);
    if (await this.suppliers.hasOpenBusiness(id))
      throw conflict(
        `${before.name} still has unpaid bills, drafts, an advance or open orders. Mark the supplier inactive instead.`,
      );
    await this.suppliers.softDelete(auth.businessId, id);
    await this.audit.record(auth, { action: "supplier.delete", entity: "Supplier", entityId: id, before });
  }

  async ledger(
    auth: AuthContext,
    id: string,
    currentBranchId: string | undefined,
    query: LedgerQuery,
  ): Promise<SupplierLedgerDto> {
    const supplier = await this.find(auth, id);
    const scope = await resolveBranchScope(this.branches, auth, query.branchId, currentBranchId);
    const to = query.to ?? this.today();
    const from = query.from ?? null;
    const movements = await this.suppliers.ledger(scope.branchIds, id, to);

    let opening = 0;
    let running = 0;
    let debit = 0;
    let credit = 0;
    const entries: SupplierLedgerDto["entries"] = [];
    for (const m of movements) {
      if (from && m.date < from) {
        opening += m.amountPaise;
        continue;
      }
      if (!entries.length) running = opening;
      running += m.amountPaise;
      if (m.amountPaise >= 0) credit += m.amountPaise;
      else debit -= m.amountPaise;
      entries.push({
        date: m.date,
        kind: m.kind,
        id: m.id,
        number: m.number,
        reference: m.reference,
        branchId: m.branchId,
        description: m.description,
        debit: money(Math.max(-m.amountPaise, 0)),
        credit: money(Math.max(m.amountPaise, 0)),
        balance: money(running),
      });
    }
    if (!entries.length) running = opening;

    return {
      supplier: { id: supplier.id, name: supplier.name, gstin: supplier.gstin },
      from,
      to,
      scope: { branchIds: scope.branchIds, label: scope.label },
      opening: money(opening),
      entries,
      totals: { debit: money(debit), credit: money(credit) },
      closing: money(running),
    };
  }

  async ledgerFile(
    auth: AuthContext,
    id: string,
    currentBranchId: string | undefined,
    query: LedgerQuery,
  ): Promise<SupplierFile> {
    const l = await this.ledger(auth, id, currentBranchId, query);
    const header = ["Date", "Type", "Our no.", "Reference", "Details", "Paid / returned", "Bill amount", "Balance"];
    const rows: XlsxCell[][] = [
      header,
      [l.from ?? "", "Opening balance", "", "", "", "", "", Number(l.opening)],
      ...l.entries.map((e) => [
        e.date,
        KIND_LABELS[e.kind],
        e.number,
        e.reference,
        e.description,
        Number(e.debit) || null,
        Number(e.credit) || null,
        Number(e.balance),
      ]),
      ["", "Closing balance", "", "", "", Number(l.totals.debit), Number(l.totals.credit), Number(l.closing)],
    ];
    const safeName = l.supplier.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "supplier";
    const fileName = `supplier-ledger_${safeName}_${l.to.replace(/-/g, "")}`;
    if (query.format === "csv")
      return { fileName: `${fileName}.csv`, contentType: "text/csv; charset=utf-8", body: "﻿" + toCsv(rows) };
    return {
      fileName: `${fileName}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildXlsx([{ name: "Supplier ledger", widths: [12, 16, 16, 18, 40, 16, 16, 16], rows }]),
    };
  }

  private async find(auth: AuthContext, id: string): Promise<SupplierResponseDto> {
    const supplier = await this.suppliers.findById(auth.businessId, id);
    if (!supplier) throw notFound("Supplier not found");
    return supplier;
  }

  private async withBalance(auth: AuthContext, s: SupplierResponseDto): Promise<SupplierDetailDto> {
    const [balances, advance] = await Promise.all([
      this.suppliers.balances(auth.branchIds, [s.id], this.today()),
      this.suppliers.advance(auth.branchIds, s.id),
    ]);
    return { ...s, ...(balances.get(s.id) ?? { balance: "0.00", overdue: "0.00", openBills: 0 }), advance };
  }

  private async assertGstinFree(auth: AuthContext, gstin: string, excludeId?: string) {
    const existing = await this.suppliers.findByGstin(auth.businessId, gstin, excludeId);
    if (existing) throw conflict(`GSTIN ${gstin} already belongs to ${existing.name}`);
  }
}

const KIND_LABELS: Record<SupplierLedgerDto["entries"][number]["kind"], string> = {
  OPENING_BALANCE: "Old dues",
  BILL: "Purchase bill",
  DEBIT_NOTE: "Debit note",
  PAYMENT: "Payment",
  PAYMENT_REVERSAL: "Payment reversed",
};
