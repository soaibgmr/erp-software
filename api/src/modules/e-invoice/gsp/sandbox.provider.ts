import { createHash, randomInt } from "node:crypto";
import type { EinvoicePayload, TransportDetails } from "@erp-software/shared";
import type { EwbResult, IrnResult } from "../edoc.types";
import { SANDBOX_PROVIDER } from "../edoc.mapper";
import type { IGspProvider } from "./igsp.provider";

const digits = (n: number) =>
  Array.from({ length: n }, (_, i) => (i === 0 ? randomInt(1, 10) : randomInt(0, 10))).join("");
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

// Financial year of a DD/MM/YYYY date, as "2026-27".
function fyOf(dt: string) {
  const [, m, y] = dt.split("/").map(Number);
  const start = m! >= 4 ? y! : y! - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

// E-way bill validity for regular cargo: 1 day per 200 km (or part).
export function ewbValidUntil(from: Date, distanceKm: number) {
  const days = Math.max(1, Math.ceil(distanceKm / 200));
  return new Date(from.getTime() + days * 86_400_000);
}

// Makes TEST e-invoices locally, shaped like the real ones (IRN = SHA-256 of GSTIN + year + type + number,
// as NIC computes it), so the whole flow can be tried. Nothing is sent anywhere; never valid for filing.
export class SandboxGspProvider implements IGspProvider {
  readonly name = SANDBOX_PROVIDER;
  readonly connected = true;

  async generateIrn(sellerGstin: string, payload: EinvoicePayload): Promise<IrnResult> {
    const { Typ, No, Dt } = payload.DocDtls;
    const irn = createHash("sha256")
      .update(`${sellerGstin}${fyOf(Dt)}${Typ}${No}`)
      .digest("hex");
    const ackDate = new Date();
    const signedQr = [
      b64url({ alg: "none", typ: "JWT", test: true }),
      b64url({
        data: JSON.stringify({
          SellerGstin: sellerGstin,
          BuyerGstin: payload.BuyerDtls.Gstin,
          DocNo: No,
          DocTyp: Typ,
          DocDt: Dt,
          TotInvVal: payload.ValDtls.TotInvVal,
          ItemCnt: payload.ItemList.length,
          MainHsnCode: payload.ItemList[0]?.HsnCd ?? "",
          Irn: irn,
          IrnDt: ackDate.toISOString(),
        }),
        iss: "SANDBOX (TEST ONLY)",
      }),
      "",
    ].join(".");
    const ewb = payload.EwbDtls
      ? { ewbNo: digits(12), ewbDate: ackDate, ewbValidUntil: ewbValidUntil(ackDate, payload.EwbDtls.Distance) }
      : null;
    return { irn, ackNo: digits(15), ackDate, signedQr, ewb };
  }

  async cancelIrn() {
    return { cancelledAt: new Date() };
  }

  async generateEwbByIrn(_gstin: string, _irn: string, transport: TransportDetails): Promise<EwbResult> {
    const now = new Date();
    return { ewbNo: digits(12), ewbDate: now, ewbValidUntil: ewbValidUntil(now, transport.distanceKm) };
  }

  async lookupGstin() {
    // The sandbox can't reach the GST portal.
    return null;
  }
}
