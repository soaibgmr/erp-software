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
  closeClaimSchema,
  createClaimSchema,
  itemSerialsQuerySchema,
  listClaimsQuerySchema,
  rejectClaimSchema,
  replaceClaimSchema,
  sendClaimSchema,
  serialLookupQuerySchema,
  serialStockInSchema,
} from "./warranty.schema";

const party = (extra: Record<string, SchemaObject> = {}): SchemaObject => ({
  type: ["object", "null"],
  properties: { id: { type: "string", format: "uuid" }, name: { type: "string" }, ...extra },
});
const doc = (): SchemaObject => ({
  type: ["object", "null"],
  properties: {
    id: { type: "string", format: "uuid" },
    number: { type: "string" },
    invoiceDate: { type: "string", format: "date-time" },
  },
});
const item: SchemaObject = {
  type: "object",
  properties: { id: { type: "string", format: "uuid" }, sku: { type: "string" }, name: { type: "string" } },
};

export const warrantySchemas: Record<string, SchemaObject> = {
  Serial: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      serial: { type: "string", example: "EXD45L8812" },
      status: { type: "string", enum: ["IN_STOCK", "SOLD", "IN_CLAIM", "REPLACED", "RETURNED", "SCRAPPED"] },
      item,
      branchId: { type: ["string", "null"], format: "uuid" },
      invoice: doc(),
      customer: party({ mobile: { type: "string" } }),
      soldAt: { type: ["string", "null"], format: "date-time" },
      warrantyUntil: { type: ["string", "null"], format: "date", description: "Last day of warranty." },
      inWarranty: { type: ["boolean", "null"] },
      replacesSerial: { type: ["string", "null"], description: "For a replacement unit: the serial it replaced." },
      claims: { type: "array", items: { type: "object" } },
    },
  },
  WarrantyClaim: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      number: { type: "string", example: "WC-26-00012" },
      status: { type: "string", enum: ["OPEN", "SENT_TO_SUPPLIER", "REPLACED", "REJECTED", "CLOSED"] },
      branch: { type: "object" },
      serial: { type: "object", properties: { id: { type: "string" }, serial: { type: "string" } } },
      item,
      customer: party({ mobile: { type: "string" } }),
      invoice: doc(),
      complaint: { type: "string" },
      inWarranty: { type: "boolean" },
      outOfWarrantyReason: { type: ["string", "null"] },
      warrantyUntil: { type: ["string", "null"], format: "date" },
      supplier: party(),
      sentAt: { type: ["string", "null"], format: "date-time" },
      replacementSerial: { type: ["string", "null"] },
      resolution: { type: ["string", "null"] },
      resolvedAt: { type: ["string", "null"], format: "date-time" },
      closedAt: { type: ["string", "null"], format: "date-time" },
      createdBy: party(),
      createdAt: { type: "string", format: "date-time" },
    },
  },
};

const tag = "Warranty";
const claim = (summary: string, description: string, body: SchemaObject) =>
  operation({
    tag,
    summary,
    description,
    parameters: [pathParam("id")],
    body,
    responses: { 200: success("The claim", ref("WarrantyClaim")) },
  });

export const warrantyPaths: Paths = {
  "/api/v1/serials/lookup": {
    get: operation({
      tag,
      summary: "Warranty check by serial number",
      description: "Requires `warranty.view`. Every unit with this serial in the business, with buyer, bill and warranty end.",
      parameters: queryParams(serialLookupQuerySchema),
      responses: { 200: success("Units", { type: "array", items: ref("Serial") }) },
    }),
  },
  "/api/v1/items/{itemId}/serials": {
    get: operation({
      tag,
      summary: "Serial numbers of an item",
      description: "Requires `warranty.view` or `inventory.view`. Only for items that track serials.",
      parameters: [pathParam("itemId"), ...queryParams(itemSerialsQuerySchema)],
      responses: { 200: success("Units", { type: "array", items: ref("Serial") }) },
    }),
    post: operation({
      tag,
      summary: "Add serial numbers of units already on the shelf",
      description:
        "Requires `warranty.manage` or `inventory.manage` and `x-branch-id`. Records the serials as IN_STOCK at the branch; " +
        "the stock quantity is not changed (receive goods with a purchase bill). A serial already recorded gives 409.",
      parameters: [pathParam("itemId")],
      body: fromZod(serialStockInSchema),
      responses: { 201: success("Units in stock", { type: "array", items: ref("Serial") }) },
    }),
  },
  "/api/v1/warranty-claims": {
    get: operation({
      tag,
      summary: "List warranty claims",
      description: "Requires `warranty.view`. `branchId` is a branch id or `all`; default the `x-branch-id` branch.",
      parameters: queryParams(listClaimsQuerySchema),
      responses: { 200: success("Claims", { type: "array", items: ref("WarrantyClaim") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Open a warranty claim",
      description:
        "Requires `warranty.manage` and `x-branch-id`. The unit must be SOLD; it becomes IN_CLAIM. Out of warranty " +
        "needs `outOfWarrantyReason`. Several items with the same serial need `itemId`.",
      body: fromZod(createClaimSchema),
      responses: { 201: success("The claim", ref("WarrantyClaim")) },
    }),
  },
  "/api/v1/warranty-claims/{id}": {
    get: operation({
      tag,
      summary: "Warranty claim",
      parameters: [pathParam("id")],
      responses: { 200: success("The claim", ref("WarrantyClaim")) },
    }),
  },
  "/api/v1/warranty-claims/{id}/send": {
    post: claim("Mark as sent to the supplier", "Requires `warranty.manage`.", fromZod(sendClaimSchema)),
  },
  "/api/v1/warranty-claims/{id}/replace": {
    post: claim(
      "Give a replacement unit",
      "Requires `warranty.manage`. Takes one unit out of stock (WARRANTY_REPLACEMENT); the new serial is SOLD to the " +
        "customer with the old unit's warranty end; the old serial becomes REPLACED.",
      fromZod(replaceClaimSchema),
    ),
  },
  "/api/v1/warranty-claims/{id}/reject": {
    post: claim("Reject the claim", "Requires `warranty.manage`. The unit goes back to the customer (SOLD).", fromZod(rejectClaimSchema)),
  },
  "/api/v1/warranty-claims/{id}/close": {
    post: claim("Close a settled claim", "Requires `warranty.manage`. Only after replace or reject.", fromZod(closeClaimSchema)),
  },
};
