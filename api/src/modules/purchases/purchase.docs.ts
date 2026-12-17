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
import {
  cancelPurchaseBillSchema,
  createDebitNoteSchema,
  createPurchaseBillSchema,
  createSupplierPaymentSchema,
  listDebitNotesQuerySchema,
  listPurchaseBillsQuerySchema,
  listSupplierPaymentsQuerySchema,
  reverseSupplierPaymentSchema,
  updatePurchaseBillSchema,
} from "./purchase.schema";

const money = (example = "0.00") => ({ type: "string", example }) as const;

export const purchaseSchemas: Record<string, SchemaObject> = {
  PurchaseBill: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      kind: { type: "string", enum: ["BILL", "OPENING_BALANCE"] },
      status: { type: "string", enum: ["DRAFT", "UNPAID", "PARTIALLY_PAID", "PAID", "CANCELLED"] },
      number: { type: ["string", "null"], example: "PB-26-00012", description: "Given when posted." },
      supplierBillNo: { type: "string", example: "SBA/1043" },
      billDate: { type: "string", format: "date" },
      dueDate: { type: "string", format: "date" },
      supplier: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } } },
      supplyType: { type: "string", enum: ["INTRA_STATE", "INTER_STATE"] },
      itcEligible: { type: "boolean" },
      taxableTotal: money("10000.00"),
      cgstTotal: money("900.00"),
      sgstTotal: money("900.00"),
      igstTotal: money(),
      roundOff: money(),
      grandTotal: money("11800.00"),
      paidTotal: money(),
      debitedTotal: money(),
      balance: money("11800.00"),
      lines: { type: "array", items: { type: "object" }, description: "Detail only." },
      charges: { type: "array", items: { type: "object" }, description: "Detail only." },
    },
  },
  DebitNote: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      number: { type: "string", example: "DN-26-00003" },
      noteDate: { type: "string", format: "date" },
      billId: { type: "string", format: "uuid" },
      reason: { type: "string" },
      taxable: money(),
      cgst: money(),
      sgst: money(),
      igst: money(),
      total: money("1180.00"),
      lines: { type: "array", items: { type: "object" } },
    },
  },
  SupplierPayment: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      supplierId: { type: "string", format: "uuid" },
      mode: { type: "string", enum: ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"] },
      amount: money("5000.00"),
      paidOn: { type: "string", format: "date" },
      reference: { type: ["string", "null"] },
      kind: { type: ["string", "null"], enum: [null, "REVERSAL"] },
      allocated: money("5000.00"),
      advance: money(),
      reversed: { type: "boolean" },
    },
  },
};

const tag = "Purchases";
const branchNote = "Needs `x-branch-id`; documents belong to that branch.";

export const purchasePaths: Paths = {
  "/api/v1/purchase-bills": {
    get: operation({
      tag,
      summary: "List purchase bills of the current branch",
      description: "Requires `purchase.view` or `purchase.manage`. `status=OPEN` = unpaid or partly paid; `OVERDUE` = open past the due date.",
      parameters: queryParams(listPurchaseBillsQuerySchema),
      responses: { 200: success("Bills", { type: "array", items: ref("PurchaseBill") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Enter a supplier bill (draft or posted)",
      description:
        `Requires \`purchase.manage\`. ${branchNote} CGST+SGST or IGST follows the supplier's state vs the branch's. ` +
        "Freight and other charges are spread over the lines into the landed cost. `billTotal` (the supplier's printed total) " +
        "may differ by up to ₹10 (round-off). Posting adds stock (PURCHASE), updates each item's average cost and last " +
        "purchase rate, marks purchase order lines received and uses any advance with the supplier. The same supplier bill " +
        "number in one financial year is refused (409).",
      body: fromZod(createPurchaseBillSchema),
      responses: { 201: success("Saved", ref("PurchaseBill")) },
    }),
  },
  "/api/v1/purchase-bills/{id}": {
    get: operation({ tag, summary: "Purchase bill with lines, charges, payments and returns", parameters: [pathParam("id")], responses: { 200: success("Bill", ref("PurchaseBill")) } }),
    patch: operation({
      tag,
      summary: "Replace a draft",
      description: `Requires \`purchase.manage\`. Drafts only. ${branchNote}`,
      parameters: [pathParam("id")],
      body: fromZod(updatePurchaseBillSchema),
      responses: { 200: success("Saved", ref("PurchaseBill")) },
    }),
    delete: operation({ tag, summary: "Delete a draft", description: "Requires `purchase.manage`.", parameters: [pathParam("id")], responses: { 200: success("Deleted", { type: "null" }) } }),
  },
  "/api/v1/purchase-bills/{id}/post": {
    post: operation({ tag, summary: "Post a draft: number, stock and cost", description: "Requires `purchase.manage`.", parameters: [pathParam("id")], responses: { 200: success("Posted", ref("PurchaseBill")) } }),
  },
  "/api/v1/purchase-bills/{id}/cancel": {
    post: operation({
      tag,
      summary: "Cancel a posted bill",
      description:
        "Requires `purchase.manage`. Takes the stock back out (PURCHASE_CANCEL), releases what was paid against it as an advance " +
        "and reduces the purchase order's received quantity. Refused once goods were returned against it.",
      parameters: [pathParam("id")],
      body: fromZod(cancelPurchaseBillSchema),
      responses: { 200: success("Cancelled", ref("PurchaseBill")) },
    }),
  },
  "/api/v1/purchase-bills/{id}/debit-notes": {
    post: operation({
      tag,
      summary: "Return goods to the supplier (debit note)",
      description:
        "Requires `purchase.manage`. Quantities are in the item's stock unit, up to what is left on each line. GST is reversed " +
        "in proportion; stock leaves at the line's landed cost (PURCHASE_RETURN). The amount lowers what is due on the bill; " +
        "anything beyond becomes an advance with the supplier.",
      parameters: [pathParam("id")],
      body: fromZod(createDebitNoteSchema),
      responses: { 201: success("Saved", ref("DebitNote")) },
    }),
  },
  "/api/v1/debit-notes": {
    get: operation({ tag, summary: "List debit notes of the current branch", parameters: queryParams(listDebitNotesQuerySchema), responses: { 200: success("Debit notes", { type: "array", items: ref("DebitNote") }, { paginated: true }) } }),
  },
  "/api/v1/debit-notes/{id}": {
    get: operation({ tag, summary: "Debit note with lines", parameters: [pathParam("id")], responses: { 200: success("Debit note", ref("DebitNote")) } }),
  },
  "/api/v1/supplier-payments": {
    get: operation({
      tag,
      summary: "List payments to suppliers from the current branch",
      description: "Requires `supplier.pay` or `supplier.view`.",
      parameters: queryParams(listSupplierPaymentsQuerySchema),
      responses: { 200: success("Payments", { type: "array", items: ref("SupplierPayment") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Record a payment to a supplier",
      description:
        `Requires \`supplier.pay\`. ${branchNote} With \`allocations\` the amount is set against those bills; without, against ` +
        "the oldest open bills first. What is left stays as an advance and settles the next bill.",
      body: fromZod(createSupplierPaymentSchema),
      responses: { 201: success("Recorded", ref("SupplierPayment")) },
    }),
  },
  "/api/v1/supplier-payments/{id}": {
    get: operation({ tag, summary: "One payment", parameters: [pathParam("id")], responses: { 200: success("Payment", ref("SupplierPayment")) } }),
  },
  "/api/v1/supplier-payments/{id}/reverse": {
    post: operation({
      tag,
      summary: "Reverse a wrong payment",
      description: "Requires `supplier.pay`. Adds a negative REVERSAL row; the bills it settled are due again.",
      parameters: [pathParam("id")],
      body: fromZod(reverseSupplierPaymentSchema),
      responses: { 200: success("Reversed", ref("SupplierPayment")) },
    }),
  },
};
