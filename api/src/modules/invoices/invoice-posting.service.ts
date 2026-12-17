import { createHash, randomUUID } from "node:crypto";
import { inject, injectable } from "inversify";
import bcrypt from "bcryptjs";
import {
  formatINR,
  milliToDecimal,
  paymentSummary,
  toMilli,
  type ExchangeInput,
  type ManagerOverride,
  type Permission,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { env } from "../../config/env";
import { endOfDayAfter } from "../../utils/time";
import { hasPermission, type AuthContext } from "../../common/auth-context";
import { badRequest, conflict, fieldErrors, HttpError } from "../../common/http-error";
import { isUniqueViolation } from "../../common/prisma-types";
import type { IUnitOfWork } from "../../common/unit-of-work";
import { ACCOUNT_LOCK, assertNotLocked, type IAttemptLimiter } from "../../common/attempt-limiter";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { IHeldCartRepository } from "../pos/interfaces/iheld-cart.repository";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import type { IShiftService } from "../shifts/interfaces/ishift.service";
import type { IStockService } from "../stock/interfaces/istock.service";
import type { IUserRepository } from "../users/interfaces/iuser.repository";
import type { IWarrantyService } from "../warranty/interfaces/iwarranty.service";
import { todayIn } from "../../common/date-only";
import type { IInvoiceRepository } from "./interfaces/iinvoice.repository";
import type {
  ICartPricer,
  IInvoiceMailer,
  IInvoicePostingService,
  IInvoiceService,
} from "./interfaces/iinvoice.service";
import { deriveStatus } from "./invoice.rules";
import type { CreateInvoiceDto, InvoiceDetailDto } from "./invoice.types";

const SCOPE = "invoice.charge";
const rupees = (paise: number) => (paise / 100).toFixed(2);

// 403 the POS answers with a manager-override dialog; details.approvals lists what needs approving.
export const approvalRequired = (message: string, approvals: ("discount" | "credit")[]) =>
  new HttpError(403, "APPROVAL_REQUIRED", message, { approvals });

// POS charge (Unit of Work): number → invoice + lines → stock → payments → outbox, in one transaction.
@injectable()
export class InvoicePostingService implements IInvoicePostingService {
  constructor(
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.CartPricer) private readonly pricer: ICartPricer,
    @inject(TYPES.InvoiceRepository) private readonly invoices: IInvoiceRepository,
    @inject(TYPES.InvoiceService) private readonly invoiceService: IInvoiceService,
    @inject(TYPES.StockService) private readonly stock: IStockService,
    @inject(TYPES.ShiftService) private readonly shifts: IShiftService,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.HeldCartRepository) private readonly heldCarts: IHeldCartRepository,
    @inject(TYPES.UserRepository) private readonly users: IUserRepository,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
    @inject(TYPES.InvoiceMailer) private readonly mailer: IInvoiceMailer,
    @inject(TYPES.AttemptLimiter) private readonly limiter: IAttemptLimiter,
    @inject(TYPES.WarrantyService) private readonly warranty: IWarrantyService,
  ) {}

  async charge(auth: AuthContext, branchId: string, input: CreateInvoiceDto, idempotencyKey?: string) {
    // The manager's password never takes part in the request fingerprint.
    const { override, ...fingerprinted } = input;
    const requestHash = createHash("sha256")
      .update(JSON.stringify({ branchId, ...fingerprinted }))
      .digest("hex");

    if (idempotencyKey) {
      const replay = await this.replay(auth, idempotencyKey, requestHash);
      if (replay) return replay;
    }

    const shiftId = await this.shifts.findOpenId(branchId, auth.userId);
    if (!shiftId) throw conflict("Open a shift before billing");

    const priced = await this.pricer.price(auth, branchId, input);
    // A tax invoice needs the seller's GSTIN (CGST Rule 46); shops add it in Settings.
    if (!priced.sellerGstin) {
      throw new HttpError(
        422,
        "GSTIN_REQUIRED",
        "Add your GSTIN in Settings → Business profile (or on this branch) before billing",
      );
    }
    if (priced.quote.issues.length) {
      throw fieldErrors(
        priced.quote.issues.map((i) => ({
          path: i.line === undefined ? "billDiscount" : `lines.${i.line}.discount`,
          message: i.message,
        })),
      );
    }
    const totalPaise = priced.totals.totalPaise;
    if (input.expectedTotal !== undefined && Math.round(input.expectedTotal * 100) !== totalPaise) {
      throw conflict(
        `Prices changed: the total is now ${formatINR(totalPaise / 100, { exact: true })}. Check the cart and charge again.`,
      );
    }

    // Items that track serials need one serial per unit sold.
    const missingSerials = priced.lines.flatMap((l, i) =>
      l.trackSerials && l.serials.length !== l.quantity
        ? [{ path: `lines.${i}.serials`, message: `Enter the serial number of each ${l.description}` }]
        : [],
    );
    if (missingSerials.length) throw fieldErrors(missingSerials);

    // Old parts taken back: scrap items of this shop; their value counts as paid.
    const exchanges = await this.resolveExchanges(auth.businessId, branchId, input.exchanges ?? []);
    const exchangePaise = exchanges.reduce((s, e) => s + e.valuePaise, 0);

    // Money in: payments may not exceed the total; anything unpaid is a credit sale.
    const { paidPaise: moneyPaise } = paymentSummary(totalPaise, input.payments);
    const paidPaise = moneyPaise + exchangePaise;
    if (paidPaise > totalPaise) {
      throw fieldErrors([
        { path: exchangePaise ? "exchanges" : "payments", message: "Payments and exchange are more than the total" },
      ]);
    }
    const unpaidPaise = totalPaise - paidPaise;
    // Every bill belongs to a customer (found by mobile or email at the counter): no walk-in bills.
    const customer = priced.customer;
    if (!customer) {
      throw fieldErrors([
        { path: "customerId", message: "Enter the customer's mobile number or email before billing" },
      ]);
    }

    // The mechanic who sent the customer: a MECHANIC customer of this business, not the buyer.
    let referral: { id: string; commissionPercent: string } | null = null;
    if (input.referredById) {
      const mechanic = await this.pricer.customerCredit(auth, input.referredById).catch(() => null);
      if (!mechanic || mechanic.type !== "MECHANIC") {
        throw fieldErrors([{ path: "referredById", message: "Pick a mechanic / garage customer" }]);
      }
      if (mechanic.id === customer.id) {
        throw fieldErrors([{ path: "referredById", message: "The customer can't refer their own bill" }]);
      }
      referral = { id: mechanic.id, commissionPercent: mechanic.commissionPercent };
    }

    // Approvals: discount above the role limit, credit above the customer's limit.
    const approvals: ("discount" | "credit")[] = [];
    if (priced.quote.needsDiscountApproval) approvals.push("discount");
    const creditExceeded =
      customer &&
      unpaidPaise > 0 &&
      Math.round(Number(customer.outstanding) * 100) + unpaidPaise > Math.round(Number(customer.creditLimit) * 100);
    if (creditExceeded && !hasPermission(auth, "credit.override")) approvals.push("credit");
    const approverId = approvals.length ? await this.verifyOverride(auth, branchId, override, approvals) : null;

    const { allowNegativeStock } = await this.settings.get(auth.businessId, "pos");
    const dueDate = unpaidPaise > 0 ? endOfDayAfter(new Date(), customer?.creditDays ?? 0, env.APP_TIMEZONE) : null;

    let invoiceId: string;
    try {
      invoiceId = await this.uow.run(async (tx) => {
        // Selling on credit within the limit: re-check the limit under a lock on the customer, since
        // another counter may have sold to them on credit after the check above.
        if (unpaidPaise > 0 && !creditExceeded && !hasPermission(auth, "credit.override")) {
          const owed = await this.invoices.lockCustomerOutstanding(tx, customer.id);
          if (owed + unpaidPaise > Math.round(Number(customer.creditLimit) * 100)) {
            throw approvalRequired("A manager must approve dues above the customer's limit", ["credit"]);
          }
        }
        if (!(await this.shifts.holdOpen(tx, shiftId))) {
          throw conflict("Your shift was closed while charging. Open a new shift and charge again.");
        }
        const newId = randomUUID();
        // The idempotency row goes in first: an identical retry running at the same time then waits
        // on its primary key and is answered with this invoice, instead of racing for the same stock
        // and failing with "not enough stock".
        if (idempotencyKey) {
          await this.invoices.saveIdempotency(tx, {
            userId: auth.userId,
            key: idempotencyKey,
            scope: SCOPE,
            requestHash,
            resourceId: newId,
          });
        }
        const { number } = await this.sequences.next(tx, branchId, "INVOICE");
        const { id } = await this.invoices.create(tx, {
          id: newId,
          number,
          branchId,
          shiftId,
          customerId: customer?.id ?? null,
          customerName: customer?.name ?? null,
          customerMobile: customer?.mobile ?? null,
          customerGstin: customer?.gstin ?? null,
          customerAddress: customer?.address ?? null,
          placeOfSupply: priced.placeOfSupply,
          supplyType: priced.supplyType,
          dueDate,
          status: deriveStatus(totalPaise, 0, paidPaise),
          grossTotal: rupees(priced.totals.grossPaise),
          discountTotal: rupees(priced.totals.discountPaise),
          billDiscountType: input.billDiscount?.value ? input.billDiscount.type : null,
          billDiscountValue: input.billDiscount?.value ? input.billDiscount.value.toFixed(2) : null,
          taxableTotal: rupees(priced.totals.taxablePaise),
          cgstTotal: rupees(priced.totals.cgstPaise),
          sgstTotal: rupees(priced.totals.sgstPaise),
          igstTotal: rupees(priced.totals.igstPaise),
          roundOff: rupees(priced.totals.roundOffPaise),
          grandTotal: rupees(totalPaise),
          paidTotal: rupees(paidPaise),
          notes: input.notes ?? null,
          vehicleNumber: input.vehicleNumber ?? null,
          referredById: referral?.id ?? null,
          referralCommissionPercent: referral?.commissionPercent ?? null,
          discountApprovedById: approvals.includes("discount") ? approverId : null,
          creditApprovedById: approvals.includes("credit") ? approverId : null,
          createdById: auth.userId,
          lines: priced.lines.map((l, i) => ({
            lineNo: i + 1,
            kind: l.kind,
            itemId: l.itemId,
            labourServiceId: l.labourServiceId,
            description: l.description,
            sku: l.sku,
            hsnSac: l.hsnSac,
            unit: l.unit,
            quantity: milliToDecimal(toMilli(l.quantity)),
            rate: l.rate.toFixed(2),
            taxInclusive: l.taxInclusive,
            gstRate: l.gstRate.toFixed(2),
            lineDiscount: rupees(l.lineDiscountPaise),
            billDiscount: rupees(l.billDiscountPaise),
            taxable: rupees(l.taxablePaise),
            cgst: rupees(l.cgstPaise),
            sgst: rupees(l.sgstPaise),
            igst: rupees(l.igstPaise),
            total: rupees(l.totalPaise),
            unitCost: l.unitCost == null ? null : l.unitCost.toFixed(2),
            stockUnit: l.stockUnit === l.unit ? null : l.stockUnit,
          })),
        });

        await this.stock.post(
          tx,
          auth,
          [
            ...priced.lines
              .filter((l) => l.kind === "ITEM")
              .map((l) => ({
                branchId,
                itemId: l.itemId!,
                type: "SALE" as const,
                quantity: -l.stockQuantity,
                unitCost: l.stockUnitCost,
                refType: "Invoice",
                refId: id,
                refNo: number,
              })),
            // The old parts come into scrap stock at the value given for them.
            ...exchanges.map((e) => ({
              branchId,
              itemId: e.itemId,
              type: "EXCHANGE_IN" as const,
              quantity: e.quantity,
              unitCost: Math.round(e.valuePaise / e.quantity) / 100,
              refType: "Invoice",
              refId: id,
              refNo: number,
            })),
          ],
          { allowNegative: allowNegativeStock },
        );

        const sold = priced.lines.flatMap((l, i) => (l.trackSerials ? l.serials.map((serial) => ({ i, l, serial })) : []));
        if (sold.length) {
          const lineIds = await this.invoices.lineIds(tx, id);
          await this.warranty.recordSale(tx, auth, {
            invoiceId: id,
            branchId,
            customerId: customer.id,
            soldOn: todayIn(env.APP_TIMEZONE),
            serials: sold.map(({ i, l, serial }) => ({
              itemId: l.itemId!,
              serial,
              invoiceLineId: lineIds[i]!.id,
              warrantyMonths: l.warrantyMonths,
            })),
          });
        }

        if (exchanges.length) {
          await this.invoices.createExchanges(
            tx,
            exchanges.map((e) => ({
              invoiceId: id,
              itemId: e.itemId,
              description: e.name,
              quantity: milliToDecimal(toMilli(e.quantity)),
              value: rupees(e.valuePaise),
            })),
          );
          await this.invoices.createPayment(tx, {
            invoiceId: id,
            branchId,
            shiftId,
            mode: "EXCHANGE",
            amount: rupees(exchangePaise),
            tendered: null,
            reference: null,
            note: exchanges.map((e) => `${e.name} × ${e.quantity}`).join(", ").slice(0, 200),
            createdById: auth.userId,
          });
        }

        for (const p of input.payments) {
          await this.invoices.createPayment(tx, {
            invoiceId: id,
            branchId,
            shiftId,
            mode: p.mode,
            amount: p.amount.toFixed(2),
            tendered: p.tendered == null ? null : p.tendered.toFixed(2),
            reference: p.reference ?? null,
            createdById: auth.userId,
          });
        }

        await this.invoices.addOutboxEvent(tx, auth.businessId, "InvoicePosted", { invoiceId: id, number, branchId });
        // Scoped to the charging branch (already access-checked), so a cart id from elsewhere does nothing.
        if (input.heldCartId) await this.heldCarts.softDelete(input.heldCartId, branchId, tx);
        if (approverId) {
          await this.audit.record(
            auth,
            {
              action: "invoice.override",
              entity: "Invoice",
              entityId: id,
              branchId,
              after: {
                number,
                approvals,
                approvedById: approverId,
                discount: priced.quote.discount,
                discountPercent: priced.quote.discountPercent,
                unpaid: rupees(unpaidPaise),
                creditLimit: customer?.creditLimit ?? null,
              },
            },
            tx,
          );
        }
        return id;
      });
    } catch (err) {
      // Lost a race with an identical retry: answer with the invoice that won.
      if (idempotencyKey && isUniqueViolation(err)) {
        const replay = await this.replay(auth, idempotencyKey, requestHash);
        if (replay) return replay;
      }
      throw err;
    }

    // The customer gets the bill by email when we have their address. Never delays the counter.
    if (customer?.email) this.mailer.emailInBackground(auth, invoiceId, customer.email);

    return { invoice: await this.invoiceService.getById(auth, invoiceId), replayed: false };
  }

  private async resolveExchanges(businessId: string, branchId: string, input: ExchangeInput[]) {
    if (!input.length) return [];
    const items = new Map(
      (await this.invoices.findSaleItems(businessId, [...new Set(input.map((e) => e.itemId))], branchId)).map((i) => [i.id, i]),
    );
    const issues: { path: string; message: string }[] = [];
    const out = input.map((e, i) => {
      const item = items.get(e.itemId);
      if (!item || !item.isActive) issues.push({ path: `exchanges.${i}.itemId`, message: "Item not found" });
      else if (!item.isScrap)
        issues.push({ path: `exchanges.${i}.itemId`, message: `${item.name} is not a scrap item (old part)` });
      return { itemId: e.itemId, name: item?.name ?? "", quantity: e.quantity, valuePaise: Math.round(e.value * 100) };
    });
    if (issues.length) throw fieldErrors(issues);
    return out;
  }

  private async replay(
    auth: AuthContext,
    key: string,
    requestHash: string,
  ): Promise<{ invoice: InvoiceDetailDto; replayed: true } | null> {
    const stored = await this.invoices.findIdempotency(auth.userId, key);
    if (!stored) return null;
    if (stored.scope !== SCOPE || stored.requestHash !== requestHash) {
      throw conflict(
        "This bill was already sent with different details and may be saved. Check Invoices before charging again.",
      );
    }
    return { invoice: await this.invoiceService.getById(auth, stored.resourceId), replayed: true };
  }

  // A manager signs in at the counter to approve. Their account must hold the permissions and the branch.
  private async verifyOverride(
    auth: AuthContext,
    branchId: string,
    override: ManagerOverride | undefined,
    approvals: ("discount" | "credit")[],
  ): Promise<string> {
    const needed: Permission[] = approvals.map((a) => (a === "discount" ? "discount.override" : "credit.override"));
    const what = approvals
      .map((a) => (a === "discount" ? "the discount" : "dues above the customer's limit"))
      .join(" and ");
    if (!override) throw approvalRequired(`A manager must approve ${what}`, approvals);

    // The counter can't use this box to guess passwords: wrong tries are counted per manager account and
    // per cashier, and every failure gives the same answer, so a right password with no rights isn't revealed.
    const accountKey = `override:${override.identifier.trim().toLowerCase()}`;
    const cashierKey = `override-by:${auth.userId}`;
    await assertNotLocked(this.limiter, accountKey);
    await assertNotLocked(this.limiter, cashierKey);

    const creds = await this.users.findCredentialsByIdentifier(override.identifier);
    const valid =
      creds &&
      creds.status === "ACTIVE" &&
      // Only a manager of this shop can approve.
      creds.businessId === auth.businessId &&
      (await bcrypt.compare(override.password, creds.passwordHash));
    const manager = valid ? await this.users.findAuthUser(creds.id) : null;
    const isOwner = manager?.role.key === "OWNER";
    const allowed =
      manager &&
      (isOwner || (needed.every((p) => manager.role.permissions.includes(p)) && manager.branchIds.includes(branchId)));
    if (!valid || !allowed) {
      // Only tries from the manager's own shop count against their account, so a counter in another
      // shop can't lock this shop's managers out of approving.
      if (creds && creds.businessId === auth.businessId) await this.limiter.hit(accountKey, ACCOUNT_LOCK.windowMs);
      await this.limiter.hit(cashierKey, ACCOUNT_LOCK.windowMs);
      throw approvalRequired(
        `Wrong mobile number or password, or that account can't approve ${what} in this branch`,
        approvals,
      );
    }
    await this.limiter.reset(accountKey);
    if (creds.id === auth.userId) throw badRequest("Ask another manager to approve");
    return creds.id;
  }
}
