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
import { createStockCountSchema, listStockCountsQuerySchema, setCountLinesSchema } from "./stock-count.schema";

const ref2 = { type: ["object", "null"], properties: { id: { type: "string" }, name: { type: "string" } } } as const;
const qty = { type: "string", example: "4.000" } as const;

export const stockCountSchemas: Record<string, SchemaObject> = {
  StockCount: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      number: { type: "string", example: "SC-26-00003" },
      branchId: { type: "string", format: "uuid" },
      status: { type: "string", enum: ["COUNTING", "POSTED", "CANCELLED"] },
      category: ref2,
      binPrefix: { type: ["string", "null"], example: "R2" },
      note: { type: ["string", "null"] },
      lineCount: { type: "integer" },
      countedCount: { type: "integer" },
      differenceCount: { type: "integer" },
      adjustment: {
        type: ["object", "null"],
        properties: { id: { type: "string" }, number: { type: "string" }, status: { type: "string" } },
      },
      createdBy: ref2,
      postedBy: ref2,
      createdAt: { type: "string", format: "date-time" },
      postedAt: { type: ["string", "null"], format: "date-time" },
      cancelledAt: { type: ["string", "null"], format: "date-time" },
    },
  },
  StockCountDetail: {
    allOf: [
      ref("StockCount"),
      {
        type: "object",
        properties: {
          lines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                itemId: { type: "string", format: "uuid" },
                sku: { type: "string" },
                name: { type: "string" },
                unit: { type: "string" },
                barcodes: { type: "array", items: { type: "string" } },
                binLocation: { type: ["string", "null"] },
                expectedQty: qty,
                countedQty: { type: ["string", "null"] },
                differenceQty: { type: ["string", "null"] },
                countedAt: { type: ["string", "null"], format: "date-time" },
              },
            },
          },
        },
      },
    ],
  },
};

const tag = "Stock counts";

export const stockCountPaths: Paths = {
  "/api/v1/stock-counts": {
    get: operation({
      tag,
      summary: "List stock counts of the current branch",
      description: "Requires `inventory.view` or `inventory.manage` and `x-branch-id`.",
      parameters: queryParams(listStockCountsQuerySchema),
      responses: { 200: success("Stock counts", { type: "array", items: ref("StockCount") }, { paginated: true }) },
    }),
    post: operation({
      tag,
      summary: "Start a stock count",
      description:
        "Requires `inventory.manage`. Lists the branch's items (optionally one category and/or racks starting with " +
        "`binPrefix`) with today's on hand as expected. Items with nothing on hand are left out unless `includeZero`.",
      body: fromZod(createStockCountSchema),
      responses: { 201: success("Started", ref("StockCountDetail")) },
    }),
  },
  "/api/v1/stock-counts/{id}": {
    get: operation({
      tag,
      summary: "A stock count with its lines",
      parameters: [pathParam("id")],
      responses: { 200: success("Stock count", ref("StockCountDetail")) },
    }),
  },
  "/api/v1/stock-counts/{id}/lines": {
    patch: operation({
      tag,
      summary: "Save counted quantities",
      description:
        "Requires `inventory.manage`. An item not yet in the count is added with today's on hand as expected; " +
        "`countedQty: null` clears a count.",
      parameters: [pathParam("id")],
      body: fromZod(setCountLinesSchema),
      responses: { 200: success("Saved", ref("StockCountDetail")) },
    }),
  },
  "/api/v1/stock-counts/{id}/post": {
    post: operation({
      tag,
      summary: "Finish the count and correct the stock",
      description:
        "Requires `inventory.manage`. Counted − expected of every counted line becomes one stock adjustment " +
        "(reason COUNT_CORRECTION), so sales made while counting are kept. Uncounted lines are left alone. The " +
        "adjustment waits for approval when its value is above the limit and the user lacks `stock.approve`.",
      parameters: [pathParam("id")],
      responses: { 200: success("Posted", ref("StockCountDetail")) },
    }),
  },
  "/api/v1/stock-counts/{id}/cancel": {
    post: operation({
      tag,
      summary: "Cancel a count that is still open",
      parameters: [pathParam("id")],
      responses: { 200: success("Cancelled", ref("StockCountDetail")) },
    }),
  },
};
