import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IPurchaseBillService } from "../purchases/interfaces/ipurchase.service";
import type { ISupplierService } from "./interfaces/isupplier.service";

@injectable()
export class SupplierController {
  constructor(
    @inject(TYPES.SupplierService) private readonly suppliers: ISupplierService,
    @inject(TYPES.PurchaseBillService) private readonly bills: IPurchaseBillService,
  ) {}

  list = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.suppliers.list(res.locals.auth, res.locals.query));
  };

  getById = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.suppliers.getById(res.locals.auth, res.locals.params.id));
  };

  create = async (_req: Request, res: Response) => {
    sendCreated(res, await this.suppliers.create(res.locals.auth, res.locals.body), "Supplier created");
  };

  update = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.suppliers.update(res.locals.auth, res.locals.params.id, res.locals.body), {
      message: "Supplier updated",
    });
  };

  remove = async (_req: Request, res: Response) => {
    await this.suppliers.remove(res.locals.auth, res.locals.params.id);
    sendSuccess(res, null, { message: "Supplier deleted" });
  };

  ledger = async (_req: Request, res: Response) => {
    const { auth, params, query, branchId } = res.locals;
    if (query.format !== "json") {
      // File downloads are the one exception to the JSON envelope; errors still use it.
      const file = await this.suppliers.ledgerFile(auth, params.id, branchId, query);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.status(200).send(file.body);
      return;
    }
    sendSuccess(res, await this.suppliers.ledger(auth, params.id, branchId, query));
  };

  openBills = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.bills.openBills(res.locals.auth, res.locals.branchId, res.locals.params.id));
  };

  openingBalance = async (_req: Request, res: Response) => {
    const bill = await this.bills.createOpeningBalance(
      res.locals.auth,
      res.locals.branchId,
      res.locals.params.id,
      res.locals.body,
    );
    sendCreated(res, bill, `Old dues of ${bill.supplier.name} saved as ${bill.number}`);
  };
}
