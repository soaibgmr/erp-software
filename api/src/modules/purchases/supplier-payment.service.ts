import { inject, injectable } from "inversify";
import { toPaise } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { todayIn } from "../../common/date-only";
import { conflict, fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Paginated } from "../../common/pagination";
import type { IUnitOfWork } from "../../common/unit-of-work";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IPurchaseRepository } from "./interfaces/ipurchase.repository";
import type { ISupplierPaymentService } from "./interfaces/ipurchase.service";
import type { CreateSupplierPaymentDto, ListSupplierPaymentsQuery, SupplierPaymentDto } from "./purchase.types";
import { money, settleSupplier } from "./supplier-settlement";

const REF = "SupplierPayment";

// Money paid to a supplier from a branch. Set against the bills the user picks, else the oldest open
// bills first; what is left stays as an advance and settles the next bill. Payments are never edited:
// a wrong one is reversed with a negative row, and the bills it settled open up again.
@injectable()
export class SupplierPaymentService implements ISupplierPaymentService {
  constructor(
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.PurchaseRepository) private readonly repo: IPurchaseRepository,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  list(auth: AuthContext, branchId: string, query: ListSupplierPaymentsQuery): Promise<Paginated<SupplierPaymentDto>> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    return this.repo.listPayments(branchId, query);
  }

  async getById(auth: AuthContext, id: string): Promise<SupplierPaymentDto> {
    const p = await this.repo.findPayment(id);
    if (!p || !canAccessBranch(auth, p.branchId)) throw notFound("Payment not found");
    return p;
  }

  async create(auth: AuthContext, branchId: string, input: CreateSupplierPaymentDto): Promise<SupplierPaymentDto> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    if (input.paidOn > todayIn(env.APP_TIMEZONE))
      throw fieldErrors([{ path: "paidOn", message: "Can't be in the future" }]);

    const id = await this.uow.run(async (tx) => {
      const supplier = await this.repo.lockSupplier(tx, auth.businessId, input.supplierId);
      if (!supplier) throw fieldErrors([{ path: "supplierId", message: "Supplier not found" }]);
      const now = new Date();

      const paymentId = await this.repo.createPayment(tx, {
        branchId,
        supplierId: supplier.id,
        mode: input.mode,
        amount: input.amount.toFixed(2),
        paidOn: input.paidOn,
        reference: input.reference ?? null,
        chequeDate: input.chequeDate ?? null,
        note: input.note ?? null,
        kind: null,
        reversesPaymentId: null,
        createdById: auth.userId,
      });

      if (input.allocations) {
        const open = new Map(
          (await this.repo.openBills(tx, supplier.id, branchId)).map((b) => [b.id, b]),
        );
        const issues: { path: string; message: string }[] = [];
        input.allocations.forEach((a, i) => {
          const bill = open.get(a.billId);
          if (!bill) issues.push({ path: `allocations.${i}.billId`, message: "Not an open bill of this supplier" });
          else if (toPaise(a.amount) > bill.outstandingPaise)
            issues.push({
              path: `allocations.${i}.amount`,
              message: `Only ${money(bill.outstandingPaise)} is due on ${bill.number ?? bill.supplierBillNo}`,
            });
        });
        if (issues.length) throw fieldErrors(issues);
        await this.repo.insertAllocations(
          tx,
          input.allocations.map((a) => ({
            branchId,
            supplierId: supplier.id,
            billId: a.billId,
            paymentId,
            debitNoteId: null,
            amount: a.amount.toFixed(2),
            createdById: auth.userId,
          })),
        );
        await this.repo.recomputeBills(
          tx,
          input.allocations.map((a) => a.billId),
          now,
        );
      } else {
        await settleSupplier(this.repo, tx, { supplierId: supplier.id, branchId, userId: auth.userId, now });
      }

      await this.audit.record(
        auth,
        {
          action: "supplier.payment",
          entity: REF,
          entityId: paymentId,
          branchId,
          after: {
            supplierId: supplier.id,
            mode: input.mode,
            amount: input.amount.toFixed(2),
            paidOn: input.paidOn,
            reference: input.reference ?? null,
            allocations: input.allocations ?? "oldest first",
          },
        },
        tx,
      );
      return paymentId;
    });
    return this.getById(auth, id);
  }

  async reverse(auth: AuthContext, branchId: string, id: string, reason: string): Promise<SupplierPaymentDto> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    const today = todayIn(env.APP_TIMEZONE);

    await this.uow.run(async (tx) => {
      const payment = await this.repo.lockPayment(tx, id);
      if (!payment || payment.branchId !== branchId) throw notFound("Payment not found");
      if (payment.kind === "REVERSAL") throw conflict("A reversal can't be reversed");
      if (!(await this.repo.lockSupplier(tx, auth.businessId, payment.supplierId))) throw notFound("Supplier not found");
      if (await this.repo.isReversed(tx, id)) throw conflict("This payment is already reversed");

      const now = new Date();
      const reversalId = await this.repo.createPayment(tx, {
        branchId,
        supplierId: payment.supplierId,
        mode: payment.mode,
        amount: money(-toPaise(payment.amount)),
        paidOn: today,
        reference: null,
        chequeDate: null,
        note: reason,
        kind: "REVERSAL",
        reversesPaymentId: id,
        createdById: auth.userId,
      });
      // Undo what the payment settled; the rows stay with the original payment so it nets to zero.
      const settled = await this.repo.paymentAllocationsByBill(tx, id);
      await this.repo.insertAllocations(
        tx,
        settled.map((s) => ({
          branchId,
          supplierId: payment.supplierId,
          billId: s.billId,
          paymentId: id,
          debitNoteId: null,
          amount: money(-s.amountPaise),
          createdById: auth.userId,
        })),
      );
      await this.repo.recomputeBills(
        tx,
        settled.map((s) => s.billId),
        now,
      );
      await this.audit.record(
        auth,
        {
          action: "supplier.payment.reverse",
          entity: REF,
          entityId: id,
          branchId,
          before: { amount: payment.amount, mode: payment.mode },
          after: { reversalId, reason, billsReopened: settled.map((s) => s.billId) },
        },
        tx,
      );
    });
    return this.getById(auth, id);
  }
}
