import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import { sendSuccess } from "../../common/api-response";
import type { IEdocService } from "./interfaces/iedoc.service";

@injectable()
export class EdocController {
  constructor(@inject(TYPES.EdocService) private readonly edocs: IEdocService) {}

  status = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.edocs.status(res.locals.auth));
  };

  checkGstin = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.edocs.checkGstin(res.locals.params.gstin));
  };

  generateIrn = async (_req: Request, res: Response) => {
    const edoc = await this.edocs.generateIrn(res.locals.auth, res.locals.params.id);
    sendSuccess(res, edoc, {
      message: edoc.test
        ? "TEST e-invoice made (sandbox): not valid for GST"
        : `E-invoice generated: Ack no. ${edoc.ackNo}`,
    });
  };

  cancelIrn = async (_req: Request, res: Response) => {
    sendSuccess(res, await this.edocs.cancelIrn(res.locals.auth, res.locals.params.id, res.locals.body), {
      message: "E-invoice cancelled",
    });
  };

  saveEwayBill = async (_req: Request, res: Response) => {
    const edoc = await this.edocs.saveEwayBill(res.locals.auth, res.locals.params.id, res.locals.body);
    sendSuccess(res, edoc, {
      message: edoc.ewbNo ? `E-way bill ${edoc.ewbNo} saved` : "Transport details saved",
    });
  };
}
