import { describe, expect, it } from "vitest";
import { defaultSettings, type SettingsGroup } from "@erp-software/shared";
import { authFor, FakeAudit, ids, stub } from "../test/fakes";
import type { ICustomerRepository } from "./customers/interfaces/icustomer.repository";
import type { CustomerResponseDto } from "./customers/customer.types";
import { EdocService } from "./e-invoice/edoc.service";
import type { EdocRow, EdocWrite } from "./e-invoice/edoc.types";
import { SandboxGspProvider } from "./e-invoice/gsp/sandbox.provider";
import { DisabledGspProvider } from "./e-invoice/gsp/disabled.provider";
import type { IEdocRepository } from "./e-invoice/interfaces/iedoc.repository";
import type { IInvoiceService } from "./invoices/interfaces/iinvoice.service";
import type { InvoiceDetailDto, InvoicePrintDto } from "./invoices/invoice.types";
import type { ISettingsService } from "./settings/interfaces/isettings.service";

const SELLER = "32AAAAA0000A1ZB";
const BUYER = "29AAAAA0000A1ZY";

const invoice = (over: Partial<InvoiceDetailDto> = {}) =>
  ({
    id: "inv1",
    number: "INV-26-00012",
    kind: "SALE",
    status: "PAID",
    branch: { id: ids.branchA, code: "MAIN", name: "Main" },
    invoiceDate: new Date("2026-12-16T05:00:00Z"),
    customerId: "c1",
    customerName: "Fleet Co",
    customerGstin: BUYER,
    customerAddress: "Hosur Road",
    placeOfSupply: "29",
    supplyType: "INTER_STATE",
    taxableTotal: "900.00",
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    igstTotal: "252.00",
    roundOff: "0.00",
    grandTotal: "1152.00",
    discountTotal: "100.00",
    lines: [
      {
        kind: "ITEM",
        description: "Brake pad",
        hsnSac: "87083000",
        unit: "PCS",
        quantity: "2.000",
        discount: "100.00",
        taxable: "900.00",
        gstRate: 28,
        cgst: "0.00",
        sgst: "0.00",
        igst: "252.00",
        total: "1152.00",
      },
    ],
    edoc: null,
    ...over,
  }) as unknown as InvoiceDetailDto;

function harness(
  opts: {
    enabled?: boolean;
    sandbox?: boolean;
    inv?: InvoiceDetailDto;
    pincode?: string | null;
    edoc?: Partial<EdocRow>;
  } = {},
) {
  let row: EdocRow | null = opts.edoc ? ({ invoiceId: "inv1", ...opts.edoc } as EdocRow) : null;
  const writes: EdocWrite[] = [];
  const repo = stub<IEdocRepository>({
    find: async () => row,
    canGenerate: async () => !row?.einvoiceStatus,
    upsert: async (invoiceId, data) => {
      writes.push(data);
      row = { ...(row ?? ({ invoiceId } as EdocRow)), ...data } as EdocRow;
      return row;
    },
    markIrnCancelled: async () => {
      if (row?.einvoiceStatus !== "GENERATED") return false;
      row = { ...row, einvoiceStatus: "CANCELLED" };
      return true;
    },
  });
  const svc = new EdocService(
    repo,
    opts.sandbox === false ? new DisabledGspProvider() : new SandboxGspProvider(),
    stub<IInvoiceService>({
      print: async () =>
        ({
          invoice: opts.inv ?? invoice(),
          business: {
            legalName: "Auto Parts",
            gstin: SELLER,
            address: "MG Road",
            city: "Kochi",
            pincode: "682001",
            stateCode: "32",
          },
          branch: { stateCode: "32" },
        }) as unknown as InvoicePrintDto,
    }),
    stub<ICustomerRepository>({
      findById: async () =>
        ({
          id: "c1",
          name: "Fleet Co",
          city: "Bengaluru",
          pincode: opts.pincode === undefined ? "560001" : opts.pincode,
          address: "Hosur Road",
          gstin: BUYER,
          email: null,
        }) as unknown as CustomerResponseDto,
    }),
    stub<ISettingsService>({
      get: async <G extends SettingsGroup>(_b: string, group: G) =>
        ({ ...defaultSettings(group), ...(group === "tax" && { einvoiceEnabled: opts.enabled ?? true }) }) as never,
    }),
    new FakeAudit(),
  );
  return { svc, writes, row: () => row };
}

describe("EdocService", () => {
  it("generates a (sandbox) IRN: the SHA-256 of GSTIN, year, type and number", async () => {
    const h = harness();
    const edoc = await h.svc.generateIrn(authFor("owner"), "inv1");
    expect(edoc).toMatchObject({ einvoiceStatus: "GENERATED", test: true });
    expect(edoc.irn).toMatch(/^[0-9a-f]{64}$/);
    expect(edoc.ackNo).toMatch(/^\d{15}$/);
  });

  it("refuses when e-invoicing is off, or for a bill without a customer GSTIN", async () => {
    await expect(harness({ enabled: false }).svc.generateIrn(authFor("owner"), "inv1")).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      harness({ inv: invoice({ customerGstin: null }) }).svc.generateIrn(authFor("owner"), "inv1"),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("lists missing data as field errors before calling the provider", async () => {
    await expect(harness({ pincode: null }).svc.generateIrn(authFor("owner"), "inv1")).rejects.toMatchObject({
      status: 400,
      details: { fieldErrors: { "buyer.pincode": [expect.any(String)] } },
    });
  });

  it("says no provider is connected", async () => {
    await expect(harness({ sandbox: false }).svc.generateIrn(authFor("owner"), "inv1")).rejects.toMatchObject({
      status: 422,
      code: "GSP_NOT_CONNECTED",
    });
  });

  it("never makes a second IRN for the same bill, and cancels only within 24 hours", async () => {
    const cancelled = harness({ edoc: { einvoiceStatus: "CANCELLED" } });
    await expect(cancelled.svc.generateIrn(authFor("owner"), "inv1")).rejects.toMatchObject({ status: 409 });

    const old = harness({
      edoc: { einvoiceStatus: "GENERATED", irn: "x", ackDate: new Date(Date.now() - 25 * 3_600_000) },
    });
    await expect(
      old.svc.cancelIrn(authFor("owner"), "inv1", { reason: "2", remark: "wrong rate" }),
    ).rejects.toMatchObject({
      status: 409,
    });

    const fresh = harness({ edoc: { einvoiceStatus: "GENERATED", irn: "x", ackDate: new Date() } });
    const edoc = await fresh.svc.cancelIrn(authFor("owner"), "inv1", { reason: "2", remark: "wrong rate" });
    expect(edoc.einvoiceStatus).toBe("CANCELLED");
  });

  it("saves transport details, and makes the e-way bill only after the IRN", async () => {
    const h = harness();
    const input = { mode: "ROAD" as const, distanceKm: 450, vehicleNumber: "KL07CB4412", generate: false };
    const saved = await h.svc.saveEwayBill(authFor("owner"), "inv1", input);
    expect(saved.transport).toMatchObject({ mode: "ROAD", distanceKm: 450, vehicleNumber: "KL07CB4412" });
    expect(saved.ewbNo ?? null).toBeNull();
    await expect(h.svc.saveEwayBill(authFor("owner"), "inv1", { ...input, generate: true })).rejects.toMatchObject({
      status: 409,
    });
    await h.svc.generateIrn(authFor("owner"), "inv1");
    const withEwb = h.row();
    // Transport was saved first, so the e-way bill came with the IRN: valid 3 days for 450 km.
    expect(withEwb?.ewbNo).toMatch(/^\d{12}$/);
    expect(withEwb!.ewbValidUntil!.getTime() - withEwb!.ewbDate!.getTime()).toBe(3 * 86_400_000);
  });

  it("checks a GSTIN offline", async () => {
    const h = harness();
    expect(await h.svc.checkGstin(BUYER.toLowerCase())).toMatchObject({
      valid: true,
      stateCode: "29",
      stateName: "Karnataka",
    });
    expect(await h.svc.checkGstin("29AAAAA0000A1Z3")).toMatchObject({
      valid: false,
      reason: "GSTIN check digit is wrong",
    });
  });
});
