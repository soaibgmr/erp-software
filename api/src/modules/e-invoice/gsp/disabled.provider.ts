import { HttpError } from "../../../common/http-error";
import type { IGspProvider } from "./igsp.provider";

const notConnected = () =>
  new HttpError(
    422,
    "GSP_NOT_CONNECTED",
    "E-invoicing isn't connected to a GST provider (GSP) yet. Make e-invoices on the GST portal for now, or ask your software provider to connect one.",
  );

export class DisabledGspProvider implements IGspProvider {
  readonly name = "none";
  readonly connected = false;
  generateIrn(): never {
    throw notConnected();
  }
  cancelIrn(): never {
    throw notConnected();
  }
  generateEwbByIrn(): never {
    throw notConnected();
  }
  async lookupGstin() {
    return null;
  }
}
