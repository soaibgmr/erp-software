import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IDebitNoteService, IPurchaseBillService, ISupplierPaymentService } from "./interfaces/ipurchase.service";

// res.locals.branchId is the x-branch-id header, resolved and access-checked by AuthMiddleware.
@injectable()
export class PurchaseController {
  constructor(
    @inject(TYPES.PurchaseBillService) private readonly bills: IPurchaseBillService,
    @inject(TYPES.DebitNoteService) private readonly debitNotes: IDebitNoteService,
    @inject(TYPES.SupplierPaymentService) private readonly payments: ISupplierPaymentService,
  ) {}

  // ---------- Bills ----------

  listBills = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.bills.list(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  getBill = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.bills.getById(res.locals.auth, res.locals.params.id));
  };

  createBill = async (_req: Request, res: Response) => {
    const bill = await this.bills.create(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, bill, bill.status === "DRAFT" ? "Draft saved" : `${bill.number} posted; stock added`);
  };

  updateBill = async (_req: Request, res: Response) => {
    const bill = await this.bills.update(res.locals.auth, res.locals.branchId, res.locals.params.id, res.locals.body);
    sendSuccess(res, bill, { message: "Draft saved" });
  };

  postBill = async (_req: Request, res: Response) => {
    const bill = await this.bills.post(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, bill, { message: `${bill.number} posted; stock added` });
  };

  deleteBill = async (_req: Request, res: Response) => {
    await this.bills.deleteDraft(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, null, { message: "Draft deleted" });
  };

  cancelBill = async (_req: Request, res: Response) => {
    const bill = await this.bills.cancel(
      res.locals.auth,
      res.locals.branchId,
      res.locals.params.id,
      res.locals.body.reason,
    );
    sendSuccess(res, bill, { message: `${bill.number} cancelled; stock taken back out` });
  };

  openBills = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.bills.openBills(res.locals.auth, res.locals.branchId, res.locals.params.supplierId));
  };

  // ---------- Debit notes ----------

  createDebitNote = async (_req: Request, res: Response) => {
    const dn = await this.debitNotes.create(
      res.locals.auth,
      res.locals.branchId,
      res.locals.params.id,
      res.locals.body,
    );
    sendCreated(res, dn, `${dn.number} saved; stock reduced`);
  };

  listDebitNotes = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.debitNotes.list(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  getDebitNote = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.debitNotes.getById(res.locals.auth, res.locals.params.id));
  };

  // ---------- Payments ----------

  listPayments = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.payments.list(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  getPayment = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.payments.getById(res.locals.auth, res.locals.params.id));
  };

  createPayment = async (_req: Request, res: Response) => {
    sendCreated(
      res,
      await this.payments.create(res.locals.auth, res.locals.branchId, res.locals.body),
      "Payment recorded",
    );
  };

  reversePayment = async (_req: Request, res: Response) => {
    const p = await this.payments.reverse(
      res.locals.auth,
      res.locals.branchId,
      res.locals.params.id,
      res.locals.body.reason,
    );
    sendSuccess(res, p, { message: "Payment reversed" });
  };
}
