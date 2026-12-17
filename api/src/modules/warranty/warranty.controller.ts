import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendCreated, sendPaginated, sendSuccess } from "../../common/api-response";
import type { IWarrantyService } from "./interfaces/iwarranty.service";

@injectable()
export class WarrantyController {
  constructor(@inject(TYPES.WarrantyService) private readonly warranty: IWarrantyService) {}

  lookup = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.warranty.lookup(res.locals.auth, res.locals.query.q));
  };

  itemSerials = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.warranty.itemSerials(res.locals.auth, res.locals.params.itemId, res.locals.query));
  };

  stockIn = async (_req: Request, res: Response) => {
    const { auth, branchId, params, body } = res.locals;
    const serials = await this.warranty.stockIn(auth, branchId, params.itemId, body);
    sendCreated(res, serials, `${body.serials.length} serial number(s) added to stock`);
  };

  listClaims = async (_req: Request, res: Response) => {
    sendPaginated(res, await this.warranty.listClaims(res.locals.auth, res.locals.branchId, res.locals.query));
  };

  getClaim = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.warranty.getClaim(res.locals.auth, res.locals.params.id));
  };

  createClaim = async (_req: Request, res: Response) => {
    const claim = await this.warranty.createClaim(res.locals.auth, res.locals.branchId, res.locals.body);
    sendCreated(res, claim, `Warranty claim ${claim.number} opened`);
  };

  sendClaim = async (_req: Request, res: Response) => {
    const claim = await this.warranty.sendClaim(res.locals.auth, res.locals.params.id, res.locals.body);
    sendSuccess(res, claim, { message: `${claim.number} marked as sent to the supplier` });
  };

  replaceClaim = async (_req: Request, res: Response) => {
    const claim = await this.warranty.replaceClaim(res.locals.auth, res.locals.params.id, res.locals.body);
    sendSuccess(res, claim, { message: `${claim.number}: replacement ${claim.replacementSerial} given` });
  };

  rejectClaim = async (_req: Request, res: Response) => {
    const claim = await this.warranty.rejectClaim(res.locals.auth, res.locals.params.id, res.locals.body.reason);
    sendSuccess(res, claim, { message: `${claim.number} rejected` });
  };

  closeClaim = async (_req: Request, res: Response) => {
    const claim = await this.warranty.closeClaim(res.locals.auth, res.locals.params.id, res.locals.body.note ?? null);
    sendSuccess(res, claim, { message: `${claim.number} closed` });
  };
}
