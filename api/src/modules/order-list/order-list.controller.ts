import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IOrderListService } from "./interfaces/iorder-list.service";

// res.locals.branchId is the x-branch-id header, resolved and access-checked by AuthMiddleware.
@injectable()
export class OrderListController {
  constructor(@inject(TYPES.OrderListService) private readonly orders: IOrderListService) {}

  list = async (_req: Request, res: Response) => {
    const { auth, branchId, query } = res.locals;
    if (query.format) {
      // File downloads are the one exception to the JSON envelope; errors still use it.
      const file = await this.orders.exportFile(auth, branchId, query);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.status(200).send(file.body);
      return;
    }
    sendPaginated(res, await this.orders.list(auth, branchId, query));
  };

  add = async (_req: Request, res: Response) => {
    const row = await this.orders.add(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, row, `${row.name} added to the order list`);
  };

  update = async (_req: Request, res: Response) => {
    const row = await this.orders.update(res.locals.auth, res.locals.branchId, res.locals.params.id, res.locals.body);
    sendSuccess(res, row, { message: "Order list updated" });
  };

  remove = async (_req: Request, res: Response) => {
    await this.orders.remove(res.locals.auth, res.locals.branchId, res.locals.params.id);
    sendSuccess(res, null, { message: "Removed from the order list" });
  };
}
