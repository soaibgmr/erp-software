import { inject, injectable } from "inversify";
import {
  buildEinvoicePayload,
  checkGstin,
  einvoiceIssues,
  IRN_CANCEL_HOURS,
  IRN_CANCEL_REASONS,
  stateName,
  type EinvoiceInput,
  type TransportDetails,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { AuthContext } from "../../common/auth-context";
import { conflict, fieldErrors } from "../../common/http-error";
import { fromDateOnly, toDateOnly, todayIn } from "../../common/date-only";
import { env } from "../../config/env";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { ICustomerRepository } from "../customers/interfaces/icustomer.repository";
import type { IInvoiceService } from "../invoices/interfaces/iinvoice.service";
import type { InvoiceDetailDto } from "../invoices/invoice.types";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import { toEdocDto } from "./edoc.mapper";
import type { CancelIrnDto, EdocDto, EdocRow, GstinCheckDto, SaveEwayBillDto } from "./edoc.types";
import type { IGspProvider } from "./gsp/igsp.provider";
import type { IEdocRepository } from "./interfaces/iedoc.repository";
import type { IEdocService } from "./interfaces/iedoc.service";

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

const transportOf = (r: EdocRow | null): TransportDetails | null =>
  r?.transportMode
    ? {
        mode: r.transportMode as TransportDetails["mode"],
        distanceKm: r.distanceKm ?? 0,
        transporterId: r.transporterId,
        transporterName: r.transporterName,
        vehicleNumber: r.vehicleNumber,
        transportDocNo: r.transportDocNo,
        transportDocDate: r.transportDocDate ? toDateOnly(r.transportDocDate) : null,
      }
    : null;

@injectable()
export class EdocService implements IEdocService {
  constructor(
    @inject(TYPES.EdocRepository) private readonly edocs: IEdocRepository,
    @inject(TYPES.GspProvider) private readonly gsp: IGspProvider,
    @inject(TYPES.InvoiceService) private readonly invoices: IInvoiceService,
    @inject(TYPES.CustomerRepository) private readonly customers: ICustomerRepository,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  async status(auth: AuthContext) {
    const { einvoiceEnabled } = await this.settings.get(auth.businessId, "tax");
    return {
      provider: this.gsp.name,
      connected: this.gsp.connected,
      test: this.gsp.name === "sandbox",
      enabled: einvoiceEnabled,
    };
  }

  // A posted B2B tax invoice (not cancelled); print() also checks the user's branch.
  private async taxInvoice(auth: AuthContext, invoiceId: string) {
    const data = await this.invoices.print(auth, invoiceId);
    const inv = data.invoice;
    if (inv.status === "CANCELLED") throw conflict(`${inv.number} is cancelled`);
    return data;
  }

  private async einvoiceInput(
    auth: AuthContext,
    inv: InvoiceDetailDto,
    business: Rec,
    branch: Rec,
    transport: TransportDetails | null,
  ): Promise<EinvoiceInput> {
    const customer = inv.customerId ? await this.customers.findById(auth.businessId, inv.customerId) : null;
    const buyerGstin = inv.customerGstin ?? customer?.gstin ?? "";
    return {
      documentType: "INV",
      number: inv.number,
      date: todayIn(env.APP_TIMEZONE, new Date(inv.invoiceDate)),
      supplyType: inv.supplyType,
      seller: {
        gstin: str(branch.gstin) ?? str(business.gstin) ?? "",
        legalName: str(business.legalName) ?? "",
        tradeName: str(business.tradeName),
        address: str(branch.address) ?? str(business.address),
        city: str(branch.city) ?? str(business.city),
        pincode: str(branch.pincode) ?? str(business.pincode),
        stateCode: str(branch.stateCode) ?? str(business.stateCode) ?? "",
        phone: str(branch.phone) ?? str(business.phone),
        email: str(business.email),
      },
      buyer: {
        gstin: buyerGstin,
        legalName: inv.customerName ?? customer?.name ?? "",
        address: inv.customerAddress ?? customer?.address ?? null,
        city: customer?.city ?? null,
        pincode: customer?.pincode ?? null,
        stateCode: buyerGstin.slice(0, 2),
        email: customer?.email ?? null,
      },
      placeOfSupply: inv.placeOfSupply,
      lines: inv.lines.map((l) => {
        const gross = (Number(l.taxable) + Number(l.discount)).toFixed(2);
        const qty = Number(l.quantity);
        return {
          description: l.description,
          hsnSac: l.hsnSac,
          isService: l.kind === "LABOUR",
          unit: l.unit,
          quantity: l.quantity,
          rate: qty ? (Number(gross) / qty).toFixed(3) : "0",
          gross,
          discount: l.discount,
          taxable: l.taxable,
          gstRate: l.gstRate,
          cgst: l.cgst,
          sgst: l.sgst,
          igst: l.igst,
          total: l.total,
        };
      }),
      totals: {
        taxable: inv.taxableTotal,
        cgst: inv.cgstTotal,
        sgst: inv.sgstTotal,
        igst: inv.igstTotal,
        roundOff: inv.roundOff,
        total: inv.grandTotal,
        discount: inv.discountTotal,
      },
      transport,
    };
  }

  async generateIrn(auth: AuthContext, invoiceId: string): Promise<EdocDto> {
    const { einvoiceEnabled } = await this.settings.get(auth.businessId, "tax");
    if (!einvoiceEnabled) throw conflict("Turn on e-invoicing in Settings → Tax first");
    const { invoice: inv, business, branch } = await this.taxInvoice(auth, invoiceId);
    if (inv.kind !== "SALE") throw conflict(`${inv.number} is not a tax invoice`);
    if (!inv.customerGstin) throw conflict("E-invoices are only for bills to customers with a GSTIN (B2B)");
    if (!(await this.edocs.canGenerate(invoiceId)))
      throw conflict(
        `${inv.number} already has an e-invoice, or had one cancelled (GST rules don't allow a second IRN for the same bill number)`,
      );

    const existing = await this.edocs.find(invoiceId);
    const input = await this.einvoiceInput(auth, inv, business, branch, transportOf(existing));
    const issues = einvoiceIssues(input);
    if (issues.length) throw fieldErrors(issues);

    const result = await this.gsp.generateIrn(input.seller.gstin, buildEinvoicePayload(input));
    const row = await this.edocs.upsert(invoiceId, {
      provider: this.gsp.name,
      einvoiceStatus: "GENERATED",
      irn: result.irn,
      ackNo: result.ackNo,
      ackDate: result.ackDate,
      signedQr: result.signedQr,
      irnCancelledAt: null,
      irnCancelReason: null,
      ...(result.ewb && {
        ewbNo: result.ewb.ewbNo,
        ewbDate: result.ewb.ewbDate,
        ewbValidUntil: result.ewb.ewbValidUntil,
      }),
      updatedById: auth.userId,
    });
    await this.audit.record(auth, {
      action: "einvoice.generate",
      entity: "Invoice",
      entityId: invoiceId,
      branchId: inv.branch.id,
      after: {
        number: inv.number,
        irn: result.irn,
        ackNo: result.ackNo,
        provider: this.gsp.name,
        ewbNo: result.ewb?.ewbNo ?? null,
      },
    });
    return toEdocDto(row)!;
  }

  async cancelIrn(auth: AuthContext, invoiceId: string, input: CancelIrnDto): Promise<EdocDto> {
    const { invoice: inv, business, branch } = await this.invoices.print(auth, invoiceId);
    const edoc = await this.edocs.find(invoiceId);
    if (edoc?.einvoiceStatus !== "GENERATED" || !edoc.irn) throw conflict(`${inv.number} has no e-invoice to cancel`);
    if (edoc.ackDate && Date.now() - edoc.ackDate.getTime() > IRN_CANCEL_HOURS * 3_600_000)
      throw conflict(
        `An e-invoice can only be cancelled within ${IRN_CANCEL_HOURS} hours. Issue a credit note for ${inv.number} instead.`,
      );
    const sellerGstin = str(branch.gstin) ?? str(business.gstin) ?? "";
    const { cancelledAt } = await this.gsp.cancelIrn(sellerGstin, edoc.irn, input.reason, input.remark);
    const reason = `${IRN_CANCEL_REASONS[input.reason]}: ${input.remark}`.slice(0, 120);
    if (!(await this.edocs.markIrnCancelled(invoiceId, { cancelledAt, reason, updatedById: auth.userId })))
      throw conflict(`${inv.number}'s e-invoice is already cancelled`);
    await this.audit.record(auth, {
      action: "einvoice.cancel",
      entity: "Invoice",
      entityId: invoiceId,
      branchId: inv.branch.id,
      before: { irn: edoc.irn },
      after: { reason },
    });
    return toEdocDto(await this.edocs.find(invoiceId))!;
  }

  async saveEwayBill(auth: AuthContext, invoiceId: string, input: SaveEwayBillDto): Promise<EdocDto> {
    const { invoice: inv, business, branch } = await this.taxInvoice(auth, invoiceId);
    if (inv.kind !== "SALE") throw conflict(`${inv.number} is not a tax invoice`);
    const transport: TransportDetails = {
      mode: input.mode,
      distanceKm: input.distanceKm,
      transporterId: input.transporterId ?? null,
      transporterName: input.transporterName ?? null,
      vehicleNumber: input.vehicleNumber ?? null,
      transportDocNo: input.transportDocNo ?? null,
      transportDocDate: input.transportDocDate ?? null,
    };
    const existing = await this.edocs.find(invoiceId);
    let ewb: { ewbNo: string | null; ewbDate: Date | null; ewbValidUntil: Date | null } | null = null;
    if (input.generate) {
      if (existing?.einvoiceStatus !== "GENERATED" || !existing.irn)
        throw conflict(
          "Generate the e-invoice first, or make the e-way bill on the e-way bill portal and type its number",
        );
      ewb = await this.gsp.generateEwbByIrn(str(branch.gstin) ?? str(business.gstin) ?? "", existing.irn, transport);
    } else if (input.ewbNo !== undefined) {
      ewb = { ewbNo: input.ewbNo ?? null, ewbDate: input.ewbNo ? new Date() : null, ewbValidUntil: null };
    }
    const row = await this.edocs.upsert(invoiceId, {
      transportMode: transport.mode,
      distanceKm: transport.distanceKm,
      transporterId: transport.transporterId,
      transporterName: transport.transporterName,
      vehicleNumber: transport.vehicleNumber,
      transportDocNo: transport.transportDocNo,
      transportDocDate: transport.transportDocDate ? fromDateOnly(transport.transportDocDate) : null,
      ...(ewb ?? {}),
      ...(input.generate && { provider: this.gsp.name }),
      updatedById: auth.userId,
    });
    await this.audit.record(auth, {
      action: input.generate ? "ewaybill.generate" : "ewaybill.update",
      entity: "Invoice",
      entityId: invoiceId,
      branchId: inv.branch.id,
      after: { number: inv.number, ...transport, ewbNo: row.ewbNo },
    });
    return toEdocDto(row)!;
  }

  async checkGstin(gstin: string): Promise<GstinCheckDto> {
    const value = gstin.trim().toUpperCase();
    const check = checkGstin(value);
    const portal = check.valid ? await this.gsp.lookupGstin(value).catch(() => null) : null;
    return {
      gstin: value,
      valid: check.valid,
      reason: check.valid ? null : check.reason,
      stateCode: check.valid ? check.stateCode : null,
      stateName: check.valid ? (stateName(check.stateCode) ?? null) : null,
      portal,
    };
  }
}
