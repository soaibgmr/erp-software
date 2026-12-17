import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IStockCountService } from "./interfaces/istock-count.service";

@injectable()
export class StockCountController {
  constructor(@inject(TYPES.StockCountService) private readonly counts: IStockCountService) {}

  list = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.counts.list(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  get = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.counts.get(res.locals.auth, res.locals.params.id));
  };

  create = async (_req: Request, res: Response) => {
    const count = await this.counts.create(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, count, `Stock count ${count.number} started with ${count.lineCount} items`);
  };

  setLines = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.counts.setLines(res.locals.auth, res.locals.params.id, res.locals.body), {
      message: "Counts saved",
    });
  };

  post = async (_req: Request, res: Response) => {
    const count = await this.counts.post(res.locals.auth, res.locals.params.id);
    sendSuccess(res, count, {
      message: count.adjustment
        ? `Stock corrected through adjustment ${count.adjustment.number}`
        : "Count finished: no differences",
    });
  };

  cancel = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.counts.cancel(res.locals.auth, res.locals.params.id), { message: "Count cancelled" });
  };
}
