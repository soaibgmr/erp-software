import { inject, injectable } from "inversify";
import type { Request, Response } from "express";
import { TYPES } from "../../config/ioc.types";
import type { IDataExportService } from "./interfaces/idata-export.service";

@injectable()
export class DataExportController {
  constructor(@inject(TYPES.DataExportService) private readonly exports: IDataExportService) {}

  // A file download: no envelope.
  download = async (_req: Request, res: Response) => {
    const file = await this.exports.download(res.locals.auth, res.locals.params.dataset, res.locals.query);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.send(file.body);
  };
}
