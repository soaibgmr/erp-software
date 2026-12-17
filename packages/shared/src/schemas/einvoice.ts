import { z } from "zod";
import { IRN_CANCEL_REASONS, TRANSPORT_MODES } from "../einvoice.js";
import { optionalText } from "./common.js";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const irnCancelSchema = z.strictObject({
  reason: z.enum(
    Object.keys(IRN_CANCEL_REASONS) as [keyof typeof IRN_CANCEL_REASONS, ...(keyof typeof IRN_CANCEL_REASONS)[]],
  ),
  remark: z.string().trim().min(3, "Say why, in a few words").max(100),
});
export type IrnCancel = z.output<typeof irnCancelSchema>;

// E-way bill part B (transport). Vehicle number is needed for road, unless a transporter ID is given.
export const ewayBillSchema = z
  .strictObject({
    mode: z.enum(TRANSPORT_MODES).default("ROAD"),
    distanceKm: z.coerce.number().int("Whole kilometres").min(0).max(4000),
    transporterId: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || null : v),
      z
        .string()
        .regex(/^[0-9A-Z]{15}$/, "Transporter ID is 15 characters (the transporter's GSTIN or TRANSIN)")
        .nullable()
        .optional(),
    ),
    transporterName: optionalText(100),
    vehicleNumber: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "").toUpperCase() || null : v),
      z
        .string()
        .regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$|^TM[A-Z0-9]{6,}$/, "Vehicle number like KL07CB4412")
        .nullable()
        .optional(),
    ),
    transportDocNo: optionalText(15),
    transportDocDate: day.nullable().optional(),
    // E-way bill number made on the e-way bill portal, typed in; or set generate to ask the GST provider.
    ewbNo: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\s/g, "") || null : v),
      z
        .string()
        .regex(/^\d{12}$/, "E-way bill number is 12 digits")
        .nullable()
        .optional(),
    ),
    generate: z.boolean().default(false),
  })
  .refine((e) => e.mode !== "ROAD" || e.vehicleNumber || e.transporterId, {
    message: "Enter the vehicle number, or the transporter ID",
    path: ["vehicleNumber"],
  })
  .refine((e) => e.mode === "ROAD" || e.transportDocNo, {
    message: "Enter the RR / airway bill / bill of lading number",
    path: ["transportDocNo"],
  });
export type EwayBillInput = z.output<typeof ewayBillSchema>;
