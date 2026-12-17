import { inject, injectable } from "inversify";
import type { PrismaClient } from "@prisma/client";
import { TYPES } from "../../config/ioc.types";
import type { IEdocRepository } from "./interfaces/iedoc.repository";
import type { EdocRow, EdocWrite } from "./edoc.types";

const select = {
  invoiceId: true,
  provider: true,
  einvoiceStatus: true,
  irn: true,
  ackNo: true,
  ackDate: true,
  signedQr: true,
  irnCancelledAt: true,
  irnCancelReason: true,
  transportMode: true,
  distanceKm: true,
  transporterId: true,
  transporterName: true,
  vehicleNumber: true,
  transportDocNo: true,
  transportDocDate: true,
  ewbNo: true,
  ewbDate: true,
  ewbValidUntil: true,
} as const;

@injectable()
export class EdocRepository implements IEdocRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  find(invoiceId: string): Promise<EdocRow | null> {
    return this.prisma.invoiceEdoc.findUnique({ where: { invoiceId }, select });
  }

  upsert(invoiceId: string, data: EdocWrite): Promise<EdocRow> {
    return this.prisma.invoiceEdoc.upsert({
      where: { invoiceId },
      create: { invoiceId, ...data },
      update: data,
      select,
    });
  }

  async markIrnCancelled(invoiceId: string, data: { cancelledAt: Date; reason: string; updatedById: string }) {
    const { count } = await this.prisma.invoiceEdoc.updateMany({
      where: { invoiceId, einvoiceStatus: "GENERATED" },
      data: {
        einvoiceStatus: "CANCELLED",
        irnCancelledAt: data.cancelledAt,
        irnCancelReason: data.reason,
        updatedById: data.updatedById,
        // A cancelled IRN's e-way bill lapses with it.
        ewbNo: null,
        ewbDate: null,
        ewbValidUntil: null,
      },
    });
    return count > 0;
  }

  async canGenerate(invoiceId: string) {
    const row = await this.prisma.invoiceEdoc.findUnique({ where: { invoiceId }, select: { einvoiceStatus: true } });
    // An IRN, once cancelled, can't be made again for the same bill number (NIC rule).
    return !row?.einvoiceStatus;
  }
}
