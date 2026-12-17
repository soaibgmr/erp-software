import { supplierCreateSchema, supplierOpeningBalanceSchema, supplierUpdateSchema } from "@erp-software/shared";
import {
  fromZod,
  operation,
  pathParam,
  type Paths,
  queryParams,
  ref,
  type SchemaObject,
  success,
} from "../../docs/openapi.helpers";
import { ledgerQuerySchema, listSuppliersQuerySchema } from "./supplier.schema";

const balance = {
  type: "object",
  properties: {
    balance: { type: "string", example: "12500.00", description: "Owed to the supplier in the user's branches." },
    overdue: { type: "string", example: "4000.00" },
    openBills: { type: "integer" },
  },
} satisfies SchemaObject;

export const supplierSchemas: Record<string, SchemaObject> = {
  Supplier: {
    type: "object",
    required: ["id", "name", "gstType", "stateCode", "paymentTermsDays", "isActive"],
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "Sri Balaji Auto Distributors" },
      gstin: { type: ["string", "null"], example: "33AABCS1234F1Z5" },
      gstType: { type: "string", enum: ["REGULAR", "COMPOSITION", "UNREGISTERED"] },
      stateCode: { type: "string", example: "33", description: "Must match the GSTIN's first two digits." },
      mobile: { type: ["string", "null"], example: "9876543210" },
      email: { type: ["string", "null"] },
      contactPerson: { type: ["string", "null"] },
      address: { type: ["string", "null"] },
      city: { type: ["string", "null"] },
      pincode: { type: ["string", "null"] },
      paymentTermsDays: { type: "integer", example: 30 },
      notes: { type: ["string", "null"] },
      isActive: { type: "boolean" },
      balance,
    },
  },
  SupplierLedger: {
    type: "object",
    properties: {
      from: { type: "string", format: "date" },
      to: { type: "string", format: "date" },
      opening: { type: "string", example: "0.00" },
      closing: { type: "string", example: "12500.00" },
      entries: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string", format: "date" },
            kind: { type: "string", enum: ["OPENING_BALANCE", "BILL", "DEBIT_NOTE", "PAYMENT", "PAYMENT_REVERSAL"] },
            number: { type: ["string", "null"], description: "Our number (PB-…, DN-…)." },
            reference: { type: ["string", "null"], description: "Supplier's bill no., UTR or cheque no." },
            description: { type: "string" },
            debit: { type: "string", description: "Paid or returned (lowers what is owed)." },
            credit: { type: "string", description: "Billed (raises what is owed)." },
            balance: { type: "string" },
          },
        },
      },
    },
  },
};

const tag = "Suppliers";

export const supplierPaths: Paths = {
  "/api/v1/suppliers": {
    get: operation({
      tag,
      summary: "List suppliers with what is owed to each",
      description: "Requires `supplier.view` or `supplier.manage`. Balances cover the branches the user can access.",
      parameters: queryParams(listSuppliersQuerySchema),
      responses: { 200: success("Suppliers", { type: "array", items: ref("Supplier") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Create a supplier",
      description:
        "Requires `supplier.manage`. GSTIN is required unless the supplier is unregistered, its check digit is verified, " +
        "and one GSTIN can belong to one active supplier only (409).",
      body: fromZod(supplierCreateSchema),
      responses: { 201: success("Created", ref("Supplier")) },
    }),
  },
  "/api/v1/suppliers/{id}": {
    get: operation({
      tag,
      summary: "Supplier with balance and advance",
      parameters: [pathParam("id")],
      responses: { 200: success("Supplier", ref("Supplier")) },
    }),
    patch: operation({
      tag,
      summary: "Update a supplier",
      description: "Requires `supplier.manage`.",
      parameters: [pathParam("id")],
      body: fromZod(supplierUpdateSchema),
      responses: { 200: success("Updated", ref("Supplier")) },
    }),
    delete: operation({
      tag,
      summary: "Delete a supplier",
      description: "Requires `supplier.manage`. Refused (409) while bills are due or orders are open; otherwise soft-deleted.",
      parameters: [pathParam("id")],
      responses: { 200: success("Deleted", { type: "null" }) },
    }),
  },
  "/api/v1/suppliers/{id}/ledger": {
    get: operation({
      tag,
      summary: "Supplier ledger with running balance",
      description:
        "Bills, old dues, debit notes and payments between `from` and `to`, with the opening balance before `from`. " +
        "`branchId` = a branch or `all`; default the `x-branch-id` branch. `format=csv|xlsx` downloads a file.",
      parameters: [pathParam("id"), ...queryParams(ledgerQuerySchema)],
      responses: { 200: success("Ledger", ref("SupplierLedger")) },
    }),
  },
  "/api/v1/suppliers/{id}/open-bills": {
    get: operation({
      tag,
      summary: "Bills still due in the current branch, oldest first",
      description: "Requires `supplier.view` or `supplier.pay` and `x-branch-id`. Used by the payment screen.",
      parameters: [pathParam("id")],
      responses: { 200: success("Open bills", { type: "array", items: { type: "object" } }) },
    }),
  },
  "/api/v1/suppliers/{id}/opening-balance": {
    post: operation({
      tag,
      summary: "Record old dues owed to the supplier",
      description:
        "Requires `supplier.manage` and `x-branch-id`. Saved as a purchase bill of kind OPENING_BALANCE (no stock, no GST), " +
        "due after the supplier's payment terms.",
      parameters: [pathParam("id")],
      body: fromZod(supplierOpeningBalanceSchema),
      responses: { 201: success("Saved", ref("PurchaseBill")) },
    }),
  },
};
