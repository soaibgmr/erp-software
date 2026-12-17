import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { defaultSettings, type SettingsGroup } from "@erp-software/shared";
import { HttpError } from "../common/http-error";
import { authFor, ids, stub } from "../test/fakes";
import type { IBranchRepository } from "./branches/interfaces/ibranch.repository";
import type { BranchResponseDto } from "./branches/branch.types";
import type { IBusinessRepository } from "./business/interfaces/ibusiness.repository";
import { CustomerLedgerService } from "./customers/customer-ledger.service";
import type { CustomerLedgerMovement, CustomerResponseDto } from "./customers/customer.types";
import type { ICustomerRepository } from "./customers/interfaces/icustomer.repository";
import { CartPricer } from "./invoices/cart-pricer.service";
import type { IInvoiceRepository } from "./invoices/interfaces/iinvoice.repository";
import type { ISettingsService } from "./settings/interfaces/isettings.service";

const batteryId = "40000000-0000-4000-8000-000000000201";
const customerId = "50000000-0000-4000-8000-000000000201";

const customer = (over: Partial<CustomerResponseDto> = {}): CustomerResponseDto => ({
  id: customerId,
  type: "MECHANIC",
  name: "Babu Garage",
  mobile: "9847012345",
  alternatePhone: null,
  email: null,
  address: "MG Road",
  city: "Kochi",
  pincode: null,
  stateCode: null,
  gstin: null,
  creditLimit: "0.00",
  creditDays: 0,
  priceLevel: "MECHANIC",
  commissionPercent: "2.50",
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

function pricer(opts: { mrp?: number | null; blockAboveMrp?: boolean; who?: CustomerResponseDto } = {}) {
  const invoices = stub<IInvoiceRepository>({
    findSaleItems: async () =>
      [
        {
          id: batteryId,
          sku: "BAT1",
          name: "Battery 35Ah",
          unit: "PCS",
          hsnCode: "8507",
          gstRate: 18,
          salePrice: 4000,
          purchasePrice: 3000,
          taxInclusive: false,
          isActive: true,
          mrp: opts.mrp === undefined ? 5000 : opts.mrp,
          levelPrices: { MECHANIC: 3800, DEALER: 3600 },
          qtyBreaks: [{ minQty: 5, price: 3700 }],
          available: 20,
        },
      ] as never,
    findSaleLabour: async () => [],
    customerOutstanding: async () => 0,
  });
  return new CartPricer(
    invoices,
    stub<ICustomerRepository>({ findById: async () => opts.who ?? customer() }),
    stub<IBranchRepository>({
      findById: async () => ({ id: ids.branchA, stateCode: "32", gstin: "32AAACA1234A1Z5" }) as BranchResponseDto,
    }),
    stub<ISettingsService>({
      get: async (_b: string, g: SettingsGroup) =>
        ({ ...defaultSettings(g), ...(g === "pos" && opts.blockAboveMrp !== undefined && { blockAboveMrp: opts.blockAboveMrp }) }) as never,
    }),
    stub<IBusinessRepository>({}),
  );
}

const line = (quantity: number) => ({ kind: "ITEM" as const, itemId: batteryId, quantity, discount: 0 });

describe("price levels on the bill", () => {
  const counter = authFor("counter");

  it("a mechanic pays the mechanic price", async () => {
    const { lines } = await pricer().price(counter, ids.branchA, { customerId, lines: [line(1)] });
    expect(lines[0]).toMatchObject({ rate: 3800, taxablePaise: 380_000 });
  });

  it("a retail customer gets the quantity price from 5 pieces", async () => {
    const retail = customer({ type: "RETAIL", priceLevel: "RETAIL", commissionPercent: "0.00" });
    const p = pricer({ who: retail });
    expect((await p.price(counter, ids.branchA, { customerId, lines: [line(4)] })).lines[0]!.rate).toBe(4000);
    expect((await p.price(counter, ids.branchA, { customerId, lines: [line(5)] })).lines[0]!.rate).toBe(3700);
  });

  it("without a customer the sale price is used", async () => {
    const { lines } = await pricer().price(counter, ids.branchA, { lines: [line(1)] });
    expect(lines[0]!.rate).toBe(4000);
  });

  it("refuses a price above the MRP, unless the setting is off", async () => {
    // 4000 + 18% = 4720 > MRP 4500
    const retail = customer({ type: "RETAIL", priceLevel: "RETAIL", commissionPercent: "0.00" });
    const blocked = await pricer({ mrp: 4500, who: retail }).price(counter, ids.branchA, {
      customerId,
      lines: [line(1)],
    });
    expect(blocked.quote.issues).toEqual([{ line: 0, message: "Battery 35Ah: price with GST is above the MRP ₹4500.00" }]);
    const ok = await pricer({ mrp: 4500, who: retail, blockAboveMrp: false }).price(counter, ids.branchA, {
      customerId,
      lines: [line(1)],
    });
    expect(ok.lines[0]!.rate).toBe(4000);
    expect(ok.quote.issues).toEqual([]);
  });

  it("the quote carries the customer's price level", async () => {
    const { quote } = await pricer().price(counter, ids.branchA, { customerId, lines: [line(1)] });
    expect(quote.customer).toMatchObject({ priceLevel: "MECHANIC", commissionPercent: "2.50" });
    expect(quote.lines[0]).toMatchObject({ rate: "3800.00" });
  });
});

describe("customer statement", () => {
  const movements: CustomerLedgerMovement[] = [
    { date: "2026-11-02", kind: "OPENING_BALANCE", id: "a", invoiceId: "a", number: "OB-1", reference: null, branchId: ids.branchA, description: "Old dues", amountPaise: 50_000 },
    { date: "2026-12-01", kind: "INVOICE", id: "b", invoiceId: "b", number: "INV-1", reference: null, branchId: ids.branchA, description: "Bill", amountPaise: 118_000 },
    { date: "2026-12-03", kind: "PAYMENT", id: "c", invoiceId: "b", number: "INV-1", reference: null, branchId: ids.branchA, description: "Payment (UPI)", amountPaise: -100_000 },
    { date: "2026-12-05", kind: "CREDIT_NOTE", id: "d", invoiceId: "b", number: "CN-1", reference: "INV-1", branchId: ids.branchA, description: "Credit note: damaged", amountPaise: -18_000 },
  ];
  const service = (seen: { branchIds?: string[] } = {}) =>
    new CustomerLedgerService(
      stub<ICustomerRepository>({
        findById: async (businessId) => (businessId === ids.business ? customer() : null),
        ledger: async (branchIds) => {
          seen.branchIds = branchIds;
          return movements;
        },
      }),
      stub<IBranchRepository>({
        list: async () => [{ id: ids.branchA, code: "MAIN", name: "Main", isActive: true }] as never,
      }),
    );

  it("runs a balance and carries earlier entries into the opening balance", async () => {
    const l = await service().ledger(authFor("owner"), customerId, ids.branchA, {
      from: "2026-12-01",
      to: "2026-12-31",
      format: "json",
    });
    expect(l.opening).toBe("500.00");
    expect(l.entries.map((e) => e.balance)).toEqual(["1680.00", "680.00", "500.00"]);
    expect(l.totals).toEqual({ debit: "1180.00", credit: "1180.00" });
    expect(l.closing).toBe("500.00");
    expect(l.customer.address).toBe("MG Road, Kochi");
  });

  it("downloads as CSV", async () => {
    const f = await service().ledgerFile(authFor("owner"), customerId, ids.branchA, { format: "csv" });
    expect(f.fileName).toMatch(/^customer-statement_babu-garage_\d{8}\.csv$/);
    expect(String(f.body)).toContain("Closing balance");
  });

  it("another shop's customer is not found", async () => {
    const auth = { ...authFor("owner"), businessId: ids.otherBusiness };
    const err = await service().ledger(auth, customerId, ids.branchA, { format: "json" }).catch((e: unknown) => e);
    expect((err as HttpError).status).toBe(404);
  });
});
