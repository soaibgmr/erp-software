import { fromZod, operation, pathParam, type Paths, ref, type SchemaObject, success } from "../../docs/openapi.helpers";
import { cancelIrnSchema, saveEwayBillSchema } from "./edoc.schema";

const nullableString = { type: ["string", "null"] } as const;
const nullableDate = { type: ["string", "null"], format: "date-time" } as const;

export const edocSchemas: Record<string, SchemaObject> = {
  InvoiceEdoc: {
    type: "object",
    description: "A bill's GST e-invoice (IRN) and e-way bill.",
    properties: {
      provider: nullableString,
      test: { type: "boolean", description: "Made with the sandbox provider: not valid for GST." },
      einvoiceStatus: { type: ["string", "null"], enum: ["GENERATED", "CANCELLED", null] },
      irn: nullableString,
      ackNo: nullableString,
      ackDate: nullableDate,
      signedQr: { type: ["string", "null"], description: "Signed QR code data (print it as a QR code)." },
      irnCancelledAt: nullableDate,
      irnCancelReason: nullableString,
      transport: {
        type: ["object", "null"],
        properties: {
          mode: { type: "string", enum: ["ROAD", "RAIL", "AIR", "SHIP"] },
          distanceKm: { type: "integer" },
          transporterId: nullableString,
          transporterName: nullableString,
          vehicleNumber: nullableString,
          transportDocNo: nullableString,
          transportDocDate: { type: ["string", "null"], format: "date" },
        },
      },
      ewbNo: nullableString,
      ewbDate: nullableDate,
      ewbValidUntil: nullableDate,
    },
  },
  GstinCheck: {
    type: "object",
    properties: {
      gstin: { type: "string" },
      valid: { type: "boolean" },
      reason: nullableString,
      stateCode: nullableString,
      stateName: nullableString,
      portal: {
        type: ["object", "null"],
        properties: { legalName: { type: "string" }, tradeName: nullableString, status: { type: "string" } },
      },
    },
  },
};

const tag = "E-invoice";

export const edocPaths: Paths = {
  "/api/v1/e-invoice/status": {
    get: operation({
      tag,
      summary: "Is a GST provider connected and e-invoicing on",
      responses: {
        200: success("Status", {
          type: "object",
          properties: {
            provider: { type: "string", enum: ["none", "sandbox"] },
            connected: { type: "boolean" },
            test: { type: "boolean" },
            enabled: { type: "boolean", description: "Settings → Tax → e-invoicing" },
          },
        }),
      },
    }),
  },
  "/api/v1/gstin/{gstin}/check": {
    get: operation({
      tag,
      summary: "Check a GSTIN (format, state, check digit, and the GST portal record when connected)",
      parameters: [pathParam("gstin")],
      responses: { 200: success("Result", ref("GstinCheck")) },
    }),
  },
  "/api/v1/invoices/{id}/e-invoice": {
    post: operation({
      tag,
      summary: "Generate the e-invoice (IRN) of a B2B bill",
      description:
        "Requires `einvoice.manage` and e-invoicing turned on in tax settings. Builds the NIC 1.1 JSON and sends it " +
        "through the GST provider. Saved transport details are sent too, so the e-way bill comes with the IRN. " +
        "400 with field errors lists missing data (PIN codes, HSN codes…); 422 `GSP_NOT_CONNECTED` without a provider.",
      parameters: [pathParam("id")],
      responses: { 200: success("Generated", ref("InvoiceEdoc")) },
    }),
  },
  "/api/v1/invoices/{id}/e-invoice/cancel": {
    post: operation({
      tag,
      summary: "Cancel the e-invoice (within 24 hours)",
      description:
        "Requires `einvoice.manage`. Reason codes: 1 duplicate, 2 data entry mistake, 3 order cancelled, 4 other.",
      parameters: [pathParam("id")],
      body: fromZod(cancelIrnSchema),
      responses: { 200: success("Cancelled", ref("InvoiceEdoc")) },
    }),
  },
  "/api/v1/invoices/{id}/e-way-bill": {
    patch: operation({
      tag,
      summary: "Save transport details (e-way bill part B)",
      description:
        "Requires `einvoice.manage`. Type an e-way bill number made on the portal (`ewbNo`), or `generate: true` to " +
        "make one through the GST provider (the bill needs an IRN first).",
      parameters: [pathParam("id")],
      body: fromZod(saveEwayBillSchema),
      responses: { 200: success("Saved", ref("InvoiceEdoc")) },
    }),
  },
};
