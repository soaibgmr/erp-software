import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { ICustomerLedgerService } from "./interfaces/icustomer-ledger.service";
import type { ICustomerService } from "./interfaces/icustomer.service";

@injectable()
export class CustomerController {
  constructor(
    @inject(TYPES.CustomerService) private readonly customerService: ICustomerService,
    @inject(TYPES.CustomerLedgerService) private readonly ledgers: ICustomerLedgerService,
  ) {}

  // Statement: JSON, or a CSV / Excel download (no envelope).
  ledger = async (_req: Request, res: Response) => {
    const { auth, params, query, branchId } = res.locals;
    if (query.format !== "json") {
      const file = await this.ledgers.ledgerFile(auth, params.id, branchId, query);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.status(200).send(file.body);
      return;
    }
    sendSuccess(res, await this.ledgers.ledger(auth, params.id, branchId, query));
  };

  list = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.customerService.list(res.locals.auth, res.locals.query));
  };

  // 200 with data: null when nobody has this mobile, so the POS can offer "new customer".
  lookup = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.customerService.lookup(res.locals.auth, res.locals.query.q));
  };

  getById = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.customerService.getById(res.locals.auth, res.locals.params.id));
  };

  create = async (_req: Request, res: Response) => {
    sendCreated(res, await this.customerService.create(res.locals.auth, res.locals.body), "Customer created");
  };

  update = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.customerService.update(res.locals.auth, res.locals.params.id, res.locals.body), {
      message: "Customer updated",
    });
  };

  remove = async (_req: Request, res: Response) => {
    await this.customerService.remove(res.locals.auth, res.locals.params.id);
    sendSuccess(res, null, { message: "Customer deleted" });
  };
}
