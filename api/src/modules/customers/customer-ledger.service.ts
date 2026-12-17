import { inject, injectable } from "inversify";
import { fromPaise, toCsv } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import type { AuthContext } from "../../common/auth-context";
import { resolveBranchScope } from "../../common/branch-scope";
import { todayIn } from "../../common/date-only";
import { notFound } from "../../common/http-error";
import { buildXlsx, type XlsxCell } from "../../common/xlsx";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { ICustomerLedgerService } from "./interfaces/icustomer-ledger.service";
import type { ICustomerRepository } from "./interfaces/icustomer.repository";
import type { CustomerFile, CustomerLedgerDto, CustomerLedgerKind, CustomerLedgerQuery } from "./customer.types";

const money = (paise: number) => fromPaise(paise).toFixed(2);

const KIND_LABELS: Record<CustomerLedgerKind, string> = {
  INVOICE: "Bill",
  OPENING_BALANCE: "Old dues",
  PAYMENT: "Payment",
  PAYMENT_REVERSAL: "Payment reversed",
  REFUND: "Refund",
  CREDIT_NOTE: "Credit note",
};

// The customer's account: bills, payments, refunds and credit notes with a running balance (statement).
@injectable()
export class CustomerLedgerService implements ICustomerLedgerService {
  constructor(
    @inject(TYPES.CustomerRepository) private readonly customers: ICustomerRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
  ) {}

  async ledger(
    auth: AuthContext,
    id: string,
    currentBranchId: string | undefined,
    query: CustomerLedgerQuery,
  ): Promise<CustomerLedgerDto> {
    const customer = await this.customers.findById(auth.businessId, id);
    if (!customer) throw notFound("Customer not found");
    // Statements cover every branch the user can see unless one is asked for.
    const scope = await resolveBranchScope(this.branches, auth, query.branchId ?? "all", currentBranchId);
    const to = query.to ?? todayIn(env.APP_TIMEZONE);
    const from = query.from ?? null;
    const movements = await this.customers.ledger(scope.branchIds, id, to, env.APP_TIMEZONE);

    let opening = 0;
    let running = 0;
    let debit = 0;
    let credit = 0;
    const entries: CustomerLedgerDto["entries"] = [];
    for (const m of movements) {
      if (from && m.date < from) {
        opening += m.amountPaise;
        continue;
      }
      if (!entries.length) running = opening;
      running += m.amountPaise;
      if (m.amountPaise >= 0) debit += m.amountPaise;
      else credit -= m.amountPaise;
      entries.push({
        ...m,
        debit: money(Math.max(m.amountPaise, 0)),
        credit: money(Math.max(-m.amountPaise, 0)),
        balance: money(running),
      });
    }
    if (!entries.length) running = opening;

    return {
      customer: {
        id: customer.id,
        name: customer.name,
        mobile: customer.mobile,
        gstin: customer.gstin,
        address: [customer.address, customer.city, customer.pincode].filter(Boolean).join(", ") || null,
      },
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
    query: CustomerLedgerQuery,
  ): Promise<CustomerFile> {
    const l = await this.ledger(auth, id, currentBranchId, query);
    const rows: XlsxCell[][] = [
      ["Date", "Type", "Number", "Reference", "Details", "Bill amount", "Paid / credited", "Balance"],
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
    const safeName = l.customer.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "customer";
    const fileName = `customer-statement_${safeName}_${l.to.replace(/-/g, "")}`;
    if (query.format === "csv")
      return { fileName: `${fileName}.csv`, contentType: "text/csv; charset=utf-8", body: "﻿" + toCsv(rows) };
    return {
      fileName: `${fileName}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildXlsx([{ name: "Statement", widths: [12, 16, 16, 16, 40, 16, 16, 16], rows }]),
    };
  }
}
