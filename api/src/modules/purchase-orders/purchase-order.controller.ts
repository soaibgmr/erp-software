import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IPurchaseOrderService } from "./interfaces/ipurchase-order.service";

@injectable()
export class PurchaseOrderController {
  constructor(@inject(TYPES.PurchaseOrderService) private readonly orders: IPurchaseOrderService) {}

  list = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.orders.list(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  getById = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.orders.getById(res.locals.auth, res.locals.params.id));
  };

  create = async (_req: Request, res: Response) => {
    const po = await this.orders.create(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, po, `${po.number} created`);
  };

  fromOrderList = async (_req: Request, res: Response) => {
    const po = await this.orders.fromOrderList(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, po, `${po.number} created from the order list`);
  };

  update = async (_req: Request, res: Response) => {
    const po = await this.orders.update(res.locals.auth, res.locals.branchId, res.locals.params.id, res.locals.body);
    sendSuccess(res, po, { message: `${po.number} saved` });
  };

  send = async (_req: Request, res: Response) => {
    const po = await this.orders.send(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, po, { message: `${po.number} marked as sent` });
  };

  close = async (_req: Request, res: Response) => {
    const po = await this.orders.close(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, po, { message: `${po.number} closed` });
  };

  cancel = async (_req: Request, res: Response) => {
    const po = await this.orders.cancel(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, po, { message: `${po.number} cancelled` });
  };

  // File downloads are the one exception to the JSON envelope; errors still use it.
  exportFile = async (_req: Request, res: Response) => {
    const file = await this.orders.exportFile(res.locals.auth, res.locals.params.id);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.status(200).send(file.body);
  };
}
