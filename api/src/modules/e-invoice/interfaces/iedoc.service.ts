import type { AuthContext } from "../../../common/auth-context";
import type { CancelIrnDto, EdocDto, GstinCheckDto, SaveEwayBillDto } from "../edoc.types";

export interface IEdocService {
  // Is a provider connected, and is e-invoicing on for this shop.
  status(auth: AuthContext): Promise<{ provider: string; connected: boolean; test: boolean; enabled: boolean }>;
  generateIrn(auth: AuthContext, invoiceId: string): Promise<EdocDto>;
  cancelIrn(auth: AuthContext, invoiceId: string, input: CancelIrnDto): Promise<EdocDto>;
  saveEwayBill(auth: AuthContext, invoiceId: string, input: SaveEwayBillDto): Promise<EdocDto>;
  // Offline check (format, state, check digit) plus the GST portal's record when a provider is connected.
  checkGstin(gstin: string): Promise<GstinCheckDto>;
}
