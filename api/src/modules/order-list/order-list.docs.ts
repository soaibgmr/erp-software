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
import { addOrderListSchema, listOrderListQuerySchema, updateOrderListSchema } from "./order-list.schema";

export const orderListSchemas: Record<string, SchemaObject> = {
  OrderListItem: {
    type: "object",
    required: ["id", "itemId", "sku", "name", "unit", "available", "minLevel", "quantity", "source"],
    properties: {
      id: { type: "string", format: "uuid" },
      itemId: { type: "string", format: "uuid" },
      sku: { type: "string", example: "BRK-PAD-0042" },
      name: { type: "string", example: "Brake pad set, front" },
      oemPartNo: { type: ["string", "null"] },
      brandName: { type: ["string", "null"] },
      unit: { type: "string", example: "SET" },
      available: { type: "string", example: "0.000", description: "On hand − reserved in this branch." },
      minLevel: { type: "string", example: "2.000" },
      quantity: { type: "string", example: "10.000", description: "Quantity to order." },
      source: { type: "string", enum: ["AUTO", "MANUAL"] },
      note: { type: ["string", "null"] },
      addedBy: {
        type: ["object", "null"],
        properties: { id: { type: "string", format: "uuid" }, name: { type: "string" } },
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
};

const tag = "Order list";

export const orderListPaths: Paths = {
  "/api/v1/order-list": {
    get: operation({
      tag,
      summary: "List items to order in the current branch",
      description:
        "Requires `inventory.view` or `inventory.manage` and `x-branch-id`. Items are added automatically (AUTO) when a " +
        "stock movement takes their available stock to the minimum (0 = out of stock) or below, and removed when stock " +
        "climbs back above it. `format=csv|xlsx` downloads the whole list as a file instead of the envelope.",
      parameters: queryParams(listOrderListQuerySchema),
      responses: {
        200: success("Order list", { type: "array", items: ref("OrderListItem") }, { paginated: true }),
      },
    }),
    post: operation({
      tag,
      summary: "Add an item to the order list",
      description: "Requires `inventory.manage`. An item already on the list is updated and counts as added by hand.",
      body: fromZod(addOrderListSchema),
      responses: { 201: success("Added", ref("OrderListItem")) },
    }),
  },
  "/api/v1/order-list/{id}": {
    patch: operation({
      tag,
      summary: "Change the quantity or note",
      description: "Requires `inventory.manage`.",
      parameters: [pathParam("id")],
      body: fromZod(updateOrderListSchema),
      responses: { 200: success("Updated", ref("OrderListItem")) },
    }),
    delete: operation({
      tag,
      summary: "Remove an item from the order list",
      description: "Requires `inventory.manage`.",
      parameters: [pathParam("id")],
      responses: { 200: success("Removed", { type: "null" }) },
    }),
  },
};
