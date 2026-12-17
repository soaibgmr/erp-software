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
  createPurchaseOrderSchema,
  fromOrderListSchema,
  listPurchaseOrdersQuerySchema,
  updatePurchaseOrderSchema,
} from "./purchase-order.schema";

export const purchaseOrderSchemas: Record<string, SchemaObject> = {
  PurchaseOrder: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      number: { type: "string", example: "PO-26-00007" },
      status: { type: "string", enum: ["DRAFT", "SENT", "PARTLY_RECEIVED", "RECEIVED", "CLOSED", "CANCELLED"] },
      orderDate: { type: "string", format: "date" },
      expectedDate: { type: ["string", "null"], format: "date" },
      supplier: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } } },
      estimatedTotal: { type: "string", example: "24500.00", description: "Quantity × expected rate, before GST." },
      lines: {
        type: "array",
        description: "Detail only.",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            itemId: { type: "string", format: "uuid" },
            quantity: { type: "string", example: "10.000" },
            receivedQty: { type: "string", example: "4.000" },
            pendingQty: { type: "string", example: "6.000" },
            rate: { type: "string", example: "450.00" },
          },
        },
      },
    },
  },
};

const tag = "Purchase orders";

export const purchaseOrderPaths: Paths = {
  "/api/v1/purchase-orders": {
    get: operation({
      tag,
      summary: "List purchase orders of the current branch",
      description: "Requires `purchase.view` or `purchase.manage`. `status=OPEN` = draft, sent or partly received.",
      parameters: queryParams(listPurchaseOrdersQuerySchema),
      responses: { 200: success("Orders", { type: "array", items: ref("PurchaseOrder") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Create a purchase order",
      description: "Requires `purchase.manage` and `x-branch-id`. Moves no stock or money.",
      body: fromZod(createPurchaseOrderSchema),
      responses: { 201: success("Created", ref("PurchaseOrder")) },
    }),
  },
  "/api/v1/purchase-orders/from-order-list": {
    post: operation({
      tag,
      summary: "Order picked order-list items from a supplier",
      description: "Requires `purchase.manage`. The picked rows become the order's lines (rate = last purchase rate) and leave the order list.",
      body: fromZod(fromOrderListSchema),
      responses: { 201: success("Created", ref("PurchaseOrder")) },
    }),
  },
  "/api/v1/purchase-orders/{id}": {
    get: operation({ tag, summary: "Purchase order with lines and received quantities", parameters: [pathParam("id")], responses: { 200: success("Order", ref("PurchaseOrder")) } }),
    patch: operation({
      tag,
      summary: "Change a draft or sent order",
      description: "Requires `purchase.manage`. Refused once goods have arrived against it.",
      parameters: [pathParam("id")],
      body: fromZod(updatePurchaseOrderSchema),
      responses: { 200: success("Saved", ref("PurchaseOrder")) },
    }),
  },
  "/api/v1/purchase-orders/{id}/export": {
    get: operation({ tag, summary: "Download the order as Excel", parameters: [pathParam("id")], responses: { 200: { description: "XLSX file" } } }),
  },
  "/api/v1/purchase-orders/{id}/send": {
    post: operation({ tag, summary: "Mark as sent to the supplier", parameters: [pathParam("id")], responses: { 200: success("Sent", ref("PurchaseOrder")) } }),
  },
  "/api/v1/purchase-orders/{id}/close": {
    post: operation({ tag, summary: "Stop waiting for the rest", parameters: [pathParam("id")], responses: { 200: success("Closed", ref("PurchaseOrder")) } }),
  },
  "/api/v1/purchase-orders/{id}/cancel": {
    post: operation({ tag, summary: "Cancel (only before anything arrived)", parameters: [pathParam("id")], responses: { 200: success("Cancelled", ref("PurchaseOrder")) } }),
  },
};
