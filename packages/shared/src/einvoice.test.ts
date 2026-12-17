import { describe, expect, it } from "vitest";
import { buildEinvoicePayload, einvoiceIssues, type EinvoiceInput } from "./einvoice.js";
import { ewayBillSchema } from "./schemas/einvoice.js";

const input: EinvoiceInput = {
  documentType: "INV",
  number: "INV-26-00012",
  date: "2026-12-16",
  supplyType: "INTER_STATE",
  seller: {
    gstin: "32AAAAA0000A1ZB",
    legalName: "Auto Parts",
    address: "MG Road",
    city: "Kochi",
    pincode: "682001",
    stateCode: "32",
  },
  buyer: {
    gstin: "29AAAAA0000A1ZY",
    legalName: "Fleet Co",
    address: "Hosur Rd",
    city: "Bengaluru",
    pincode: "560001",
    stateCode: "29",
  },
  placeOfSupply: "29",
  lines: [
    {
      description: "Brake pad",
      hsnSac: "87083000",
      isService: false,
      unit: "PCS",
      quantity: "2.000",
      rate: "500.00",
      gross: "1000.00",
      discount: "100.00",
      taxable: "900.00",
      gstRate: 28,
      cgst: "0.00",
      sgst: "0.00",
      igst: "252.00",
      total: "1152.00",
    },
  ],
  totals: {
    taxable: "900.00",
    cgst: "0.00",
    sgst: "0.00",
    igst: "252.00",
    roundOff: "0.00",
    total: "1152.00",
    discount: "100.00",
  },
};

describe("e-invoice payload", () => {
  it("builds the NIC 1.1 JSON with IGST for an inter-state bill", () => {
    const p = buildEinvoicePayload({
      ...input,
      transport: { mode: "ROAD", distanceKm: 540, vehicleNumber: "KL 07 CB 4412" },
    });
    expect(p.DocDtls).toEqual({ Typ: "INV", No: "INV-26-00012", Dt: "16/12/2026" });
    expect(p.BuyerDtls).toMatchObject({ Gstin: "29AAAAA0000A1ZY", Pos: "29", Pin: 560001, Stcd: "29" });
    expect(p.ItemList[0]).toMatchObject({
      Unit: "NOS",
      Qty: 2,
      AssAmt: 900,
      IgstAmt: 252,
      CgstAmt: 0,
      TotItemVal: 1152,
    });
    expect(p.ValDtls).toMatchObject({ AssVal: 900, IgstVal: 252, TotInvVal: 1152 });
    expect(p.EwbDtls).toMatchObject({ Distance: 540, TransMode: "1", VehNo: "KL07CB4412" });
  });

  it("lists what is missing before sending", () => {
    const issues = einvoiceIssues({
      ...input,
      buyer: { ...input.buyer, pincode: null },
      lines: [{ ...input.lines[0]!, hsnSac: null }],
    });
    expect(issues.map((i) => i.path)).toEqual(["buyer.pincode", "lines.0.hsnSac"]);
    expect(einvoiceIssues(input)).toEqual([]);
  });

  it("needs a vehicle or transporter for road transport", () => {
    expect(ewayBillSchema.safeParse({ mode: "ROAD", distanceKm: 10 }).success).toBe(false);
    expect(ewayBillSchema.parse({ mode: "ROAD", distanceKm: 10, vehicleNumber: "kl-07-cb-4412" }).vehicleNumber).toBe(
      "KL07CB4412",
    );
  });
});
