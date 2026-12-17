import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { defaultSettings, toPaise, type SettingsGroup } from "@erp-software/shared";
import { HttpError } from "../common/http-error";
import type { Db } from "../common/prisma-types";
import type { IUnitOfWork } from "../common/unit-of-work";
import { authFor, branch, FakeAudit, ids, stub } from "../test/fakes";
import type { IBranchRepository } from "./branches/interfaces/ibranch.repository";
import type { IDocumentSequenceService } from "./document-sequences/interfaces/idocument-sequence.service";
import type { IPurchaseOrderRepository } from "./purchase-orders/interfaces/ipurchase-order.repository";
import { PurchaseOrderService } from "./purchase-orders/purchase-order.service";
import type { BillLineRow, IPurchaseRepository, LockedSupplier } from "./purchases/interfaces/ipurchase.repository";
import { DebitNoteService } from "./purchases/debit-note.service";
import { PurchaseBillService } from "./purchases/purchase-bill.service";
import type { AllocationData, BillHeaderData, BillLineData, LockedBill } from "./purchases/purchase.types";
import { settleSupplier } from "./purchases/supplier-settlement";
import { SupplierPaymentService } from "./purchases/supplier-payment.service";
import { itcTotals, marginPercent, ReportService } from "./reports/report.service";
import type { ISettingsService } from "./settings/interfaces/isettings.service";
import type { IStockService } from "./stock/interfaces/istock.service";
import type { StockMovement } from "./stock/stock.types";
import type { ISupplierRepository } from "./suppliers/interfaces/isupplier.repository";

async function expectHttp(promise: Promise<unknown>, status: number) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
  return err as HttpError;
}

const tx = {} as Db;
const uow: IUnitOfWork = { run: (work) => work(tx) };
const supplierId = "50000000-0000-4000-8000-000000000001";
const itemId = "40000000-0000-4000-8000-000000000001";
const owner = authFor("owner");

const supplier: LockedSupplier = {
  id: supplierId,
  name: "Sri Balaji Auto",
  gstType: "REGULAR",
  gstin: "32AAPFU0939F1ZX",
  stateCode: "32",
  paymentTermsDays: 30,
  isActive: true,
};

const settings = (allowNegativeStock = false) =>
  stub<ISettingsService>({
    get: async (_b: string, group: SettingsGroup) => {
      const v = defaultSettings(group) as Record<string, unknown>;
      if (group === "pos") v.allowNegativeStock = allowNegativeStock;
      return v as never;
    },
  });

class FakeStock {
  posted: { movements: StockMovement[]; allowNegative?: boolean }[] = [];
  service = stub<IStockService>({
    post: async (_tx: Db, _actor: unknown, movements: StockMovement[], opts?: { allowNegative?: boolean }) => {
      this.posted.push({ movements, allowNegative: opts?.allowNegative });
    },
  });
}

let seq = 0;
const sequences = stub<IDocumentSequenceService>({
  next: async (_tx: Db, _branchId: string, type: string) => ({ number: `${type}-${++seq}` }) as never,
});

// In-memory bills, payments, debit notes and append-only allocations; outstanding is derived like the SQL.
class FakePurchaseRepo {
  bills = new Map<string, LockedBill & { lines: BillLineRow[]; header?: BillHeaderData }>();
  payments = new Map<string, { id: string; branchId: string; supplierId: string; amountPaise: number; kind: string | null; reverses: string | null; mode: string }>();
  debitNotes = new Map<string, { totalPaise: number; billId: string }>();
  allocations: AllocationData[] = [];
  itemCosts = new Map<string, { avgCost: number | null; onHandMilli: number }>();
  costUpdates: { itemId: string; avgCost: number; lastRate: number }[] = [];
  duplicate = false;
  returned = new Map<string, number>();
  private n = 0;

  allocated(f: (a: AllocationData) => boolean) {
    return this.allocations.filter(f).reduce((s, a) => s + toPaise(a.amount), 0);
  }
  outstanding(billId: string) {
    const b = this.bills.get(billId)!;
    return toPaise(b.grandTotal) - this.allocated((a) => a.billId === billId);
  }
  addBill(id: string, grand: string, extra: Partial<LockedBill> = {}, lines: BillLineRow[] = []) {
    this.bills.set(id, {
      id,
      number: `PB-${id}`,
      branchId: ids.branchA,
      supplierId,
      kind: "BILL",
      status: "UNPAID",
      supplyType: "INTRA_STATE",
      grandTotal: grand,
      paidTotal: "0.00",
      debitedTotal: "0.00",
      purchaseOrderId: null,
      lines,
      ...extra,
    });
  }

  repo = stub<IPurchaseRepository>({
    findItems: async (_b: string, idsIn: string[]) =>
      idsIn.map((id) => ({
        id,
        sku: "OF-1",
        name: "Oil filter",
        unit: "PCS",
        hsnCode: "8421",
        gstRate: "18.00",
        isActive: true,
        avgCost: null,
        lastPurchaseRate: null,
      })),
    findDuplicateBill: async () => (this.duplicate ? { id: "x", number: "PB-1", status: "UNPAID" } : null),
    findBill: async (id: string) => ({ id, branchId: ids.branchA }) as never,
    lockSupplier: async (_db: Db, businessId: string, id: string) =>
      businessId === ids.business && id === supplierId ? supplier : null,
    lockBill: async (_db: Db, id: string) => {
      const b = this.bills.get(id);
      if (!b) return null;
      const paid = this.allocated((a) => a.billId === id && a.paymentId != null);
      const debited = this.allocated((a) => a.billId === id && a.debitNoteId != null);
      return { ...b, paidTotal: (paid / 100).toFixed(2), debitedTotal: (debited / 100).toFixed(2) };
    },
    lockItemsForCost: async () => new Map(this.itemCosts),
    createBill: async (_db: Db, header: BillHeaderData, lines: BillLineData[]) => {
      const id = `bill-${++this.n}`;
      this.addBill(
        id,
        header.grandTotal,
        { number: header.number, status: header.status as LockedBill["status"], kind: header.kind },
        lines.map((l, i) => ({
          id: `${id}-l${i}`,
          itemId: l.itemId,
          sku: l.sku,
          name: l.name,
          hsnCode: l.hsnCode,
          stockUnit: l.stockUnit,
          stockQtyMilli: Math.round(Number(l.stockQty) * 1000),
          returnedMilli: 0,
          gstRate: Number(l.gstRate),
          taxablePaise: toPaise(l.taxable),
          cgstPaise: toPaise(l.cgst),
          sgstPaise: toPaise(l.sgst),
          igstPaise: toPaise(l.igst),
          landedUnitCost: Number(l.landedUnitCost),
          purchaseOrderLineId: l.purchaseOrderLineId,
        })),
      );
      this.bills.get(id)!.header = header;
      return id;
    },
    setItemCosts: async (_db: Db, rows: { itemId: string; avgCost: number; lastRate: number }[]) => {
      this.costUpdates.push(...rows);
    },
    openBills: async (_db: Db, sid: string, branchId: string) =>
      [...this.bills.values()]
        .filter((b) => b.supplierId === sid && b.branchId === branchId && !["DRAFT", "CANCELLED"].includes(b.status))
        .map((b) => ({
          id: b.id,
          number: b.number,
          supplierBillNo: "S",
          billDate: "2026-12-01",
          dueDate: "2026-12-31",
          outstandingPaise: this.outstanding(b.id),
        }))
        .filter((b) => b.outstandingPaise > 0),
    creditSources: async () => [
      ...[...this.payments.values()]
        .filter((p) => p.kind == null && ![...this.payments.values()].some((r) => r.reverses === p.id))
        .map((p) => ({
          paymentId: p.id,
          debitNoteId: null,
          remainingPaise: p.amountPaise - this.allocated((a) => a.paymentId === p.id),
        })),
      ...[...this.debitNotes.entries()].map(([id, d]) => ({
        paymentId: null,
        debitNoteId: id,
        remainingPaise: d.totalPaise - this.allocated((a) => a.debitNoteId === id),
      })),
    ].filter((s) => s.remainingPaise > 0),
    insertAllocations: async (_db: Db, rows: AllocationData[]) => {
      this.allocations.push(...rows);
    },
    recomputeBills: async () => {},
    billHasDebitNotes: async (_db: Db, billId: string) => [...this.debitNotes.values()].some((d) => d.billId === billId),
    billAllocationsBySource: async (_db: Db, billId: string) => {
      const m = new Map<string, { paymentId: string | null; debitNoteId: string | null; amountPaise: number }>();
      for (const a of this.allocations.filter((x) => x.billId === billId)) {
        const k = `${a.paymentId}:${a.debitNoteId}`;
        const e = m.get(k) ?? { paymentId: a.paymentId, debitNoteId: a.debitNoteId, amountPaise: 0 };
        e.amountPaise += toPaise(a.amount);
        m.set(k, e);
      }
      return [...m.values()].filter((e) => e.amountPaise > 0);
    },
    paymentAllocationsByBill: async (_db: Db, paymentId: string) => {
      const m = new Map<string, number>();
      for (const a of this.allocations.filter((x) => x.paymentId === paymentId))
        m.set(a.billId, (m.get(a.billId) ?? 0) + toPaise(a.amount));
      return [...m].filter(([, v]) => v > 0).map(([billId, amountPaise]) => ({ billId, amountPaise }));
    },
    cancelBill: async (_db: Db, id: string) => {
      this.bills.get(id)!.status = "CANCELLED";
      return true;
    },
    billLines: async (_db: Db, id: string) =>
      this.bills.get(id)!.lines.map((l) => ({ ...l, returnedMilli: this.returned.get(l.id) ?? l.returnedMilli })),
    returnedAmounts: async () => new Map(this.returnedAmounts),
    createDebitNote: async (_db: Db, data: { billId: string; total: string }) => {
      const id = `dn-${++this.n}`;
      this.debitNotes.set(id, { totalPaise: toPaise(data.total), billId: data.billId });
      this.lastDebitNote = data;
      return id;
    },
    addReturnedQty: async () => {},
    findDebitNote: async (id: string) => ({ id, branchId: ids.branchA }) as never,
    createPayment: async (
      _db: Db,
      data: { branchId: string; supplierId: string; amount: string; kind: "REVERSAL" | null; reversesPaymentId: string | null; mode: string },
    ) => {
      const id = `pay-${++this.n}`;
      this.payments.set(id, {
        id,
        branchId: data.branchId,
        supplierId: data.supplierId,
        amountPaise: toPaise(data.amount),
        kind: data.kind,
        reverses: data.reversesPaymentId,
        mode: data.mode,
      });
      return id;
    },
    lockPayment: async (_db: Db, id: string) => {
      const p = this.payments.get(id);
      return p ? { ...p, amount: (p.amountPaise / 100).toFixed(2) } : null;
    },
    isReversed: async (_db: Db, id: string) => [...this.payments.values()].some((p) => p.reverses === id),
    findPayment: async (id: string) => ({ id, branchId: ids.branchA }) as never,
  });
  returnedAmounts = new Map<string, { taxable: number; cgst: number; sgst: number; igst: number }>();
  lastDebitNote: unknown;
}

const supplierRepo = stub<ISupplierRepository>({
  findById: async (businessId: string, id: string) =>
    businessId === ids.business && id === supplierId ? ({ ...supplier } as never) : null,
});
const branches = stub<IBranchRepository>({
  findById: async (_b: string, id: string) => branch(id),
});
const noOrders = stub<IPurchaseOrderRepository>({});

function billService(fake = new FakePurchaseRepo(), stock = new FakeStock(), audit = new FakeAudit()) {
  const svc = new PurchaseBillService(uow, fake.repo, supplierRepo, noOrders, branches, stock.service, settings(), sequences, audit);
  return { svc, fake, stock, audit };
}

const billInput = (over: Record<string, unknown> = {}) =>
  ({
    supplierId,
    supplierBillNo: "SBA/1043",
    billDate: "2026-12-10",
    itcEligible: true,
    post: true,
    charges: [],
    lines: [{ itemId, quantity: 30, rate: 120, gstRate: 18, discountPercent: 0, discount: 0 }],
    ...over,
  }) as never;

describe("PurchaseBillService", () => {
  it("posting adds stock at landed cost, updates the moving average and uses an advance", async () => {
    const { svc, fake, stock, audit } = billService();
    fake.itemCosts.set(itemId, { avgCost: 100, onHandMilli: 10_000 });
    fake.payments.set("adv", {
      id: "adv",
      branchId: ids.branchA,
      supplierId,
      amountPaise: 100_000,
      kind: null,
      reverses: null,
      mode: "UPI",
    });

    await svc.create(owner, ids.branchA, billInput());

    const bill = [...fake.bills.values()][0]!;
    expect(bill.header!.grandTotal).toBe("4248.00"); // 3600 + 324 + 324
    expect(bill.header!.cgstTotal).toBe("324.00");
    expect(bill.header!.igstTotal).toBe("0.00");
    expect(bill.number).toMatch(/^PURCHASE_BILL-/);
    expect(stock.posted[0]!.movements[0]).toMatchObject({ type: "PURCHASE", quantity: 30, unitCost: 120, itemId });
    // (10 × 100 + 30 × 120) / 40
    expect(fake.costUpdates).toEqual([{ itemId, avgCost: 115, lastRate: 120 }]);
    expect(fake.allocations).toEqual([expect.objectContaining({ billId: bill.id, paymentId: "adv", amount: "1000.00" })]);
    expect(audit.entries.map((e) => e.action)).toContain("purchase.post");
  });

  it("uses IGST for a supplier from another state", async () => {
    const { fake } = billService();
    const other = stub<IBranchRepository>({ findById: async (_b: string, id: string) => branch(id, { stateCode: "29" }) });
    const s = new PurchaseBillService(uow, fake.repo, supplierRepo, noOrders, other, new FakeStock().service, settings(), sequences, new FakeAudit());
    await s.create(owner, ids.branchA, billInput());
    expect([...fake.bills.values()][0]!.header!.igstTotal).toBe("648.00");
  });

  it("a draft moves no stock and takes no number", async () => {
    const { svc, fake, stock } = billService();
    await svc.create(owner, ids.branchA, billInput({ post: false }));
    expect([...fake.bills.values()][0]!.number).toBeNull();
    expect(stock.posted).toEqual([]);
  });

  it("refuses the same supplier bill number twice", async () => {
    const { svc, fake } = billService();
    fake.duplicate = true;
    const err = await expectHttp(svc.create(owner, ids.branchA, billInput()), 409);
    expect(err.message).toMatch(/already entered as PB-1/);
  });

  it("refuses a bill total far from the priced total", async () => {
    const { svc } = billService();
    await expectHttp(svc.create(owner, ids.branchA, billInput({ billTotal: 4300 })), 400);
  });

  it("refuses future bill dates, other branches and other companies' suppliers", async () => {
    const { svc } = billService();
    await expectHttp(svc.create(owner, ids.branchA, billInput({ billDate: "2999-01-01" })), 400);
    await expectHttp(svc.create(authFor("manager"), ids.branchB, billInput()), 403);
    await expectHttp(
      svc.create({ ...owner, businessId: ids.otherBusiness }, ids.branchA, billInput()),
      400,
    );
  });

  it("cancelling takes the stock back out and turns what was paid into an advance", async () => {
    const { svc, fake, stock } = billService();
    fake.addBill("b1", "1180.00", {}, [
      {
        id: "l1",
        itemId,
        sku: "OF-1",
        name: "Oil filter",
        hsnCode: null,
        stockUnit: "PCS",
        stockQtyMilli: 10_000,
        returnedMilli: 0,
        gstRate: 18,
        taxablePaise: 100_000,
        cgstPaise: 9_000,
        sgstPaise: 9_000,
        igstPaise: 0,
        landedUnitCost: 100,
        purchaseOrderLineId: null,
      },
    ]);
    fake.payments.set("p1", { id: "p1", branchId: ids.branchA, supplierId, amountPaise: 50_000, kind: null, reverses: null, mode: "CASH" });
    fake.allocations.push({ branchId: ids.branchA, supplierId, billId: "b1", paymentId: "p1", debitNoteId: null, amount: "500.00", createdById: ids.owner });

    await svc.cancel(owner, ids.branchA, "b1", "Wrong supplier");

    expect(fake.bills.get("b1")!.status).toBe("CANCELLED");
    expect(fake.allocated((a) => a.billId === "b1")).toBe(0);
    expect(stock.posted[0]!.movements[0]).toMatchObject({ type: "PURCHASE_CANCEL", quantity: -10 });
    expect(stock.posted[0]!.allowNegative).toBe(false);
  });

  it("cancelling is refused once goods were returned", async () => {
    const { svc, fake } = billService();
    fake.addBill("b1", "1180.00");
    fake.debitNotes.set("dn", { totalPaise: 100, billId: "b1" });
    await expectHttp(svc.cancel(owner, ids.branchA, "b1", "x"), 409);
  });
});

describe("DebitNoteService", () => {
  const line: BillLineRow = {
    id: "l1",
    itemId,
    sku: "OF-1",
    name: "Oil filter",
    hsnCode: null,
    stockUnit: "PCS",
    stockQtyMilli: 3_000,
    returnedMilli: 0,
    gstRate: 18,
    taxablePaise: 10_000, // 3 × 33.33 + 0.01
    cgstPaise: 900,
    sgstPaise: 900,
    igstPaise: 0,
    landedUnitCost: 33.3333,
    purchaseOrderLineId: null,
  };
  const setup = () => {
    const fake = new FakePurchaseRepo();
    const stock = new FakeStock();
    fake.addBill("b1", "118.00", {}, [{ ...line }]);
    const svc = new DebitNoteService(uow, fake.repo, stock.service, settings(), sequences, new FakeAudit());
    return { fake, stock, svc };
  };

  it("returns a share of the line; the last units take exactly what is left", async () => {
    const { fake, stock, svc } = setup();
    await svc.create(owner, ids.branchA, "b1", { reason: "Damaged", lines: [{ billLineId: "l1", quantity: 1 }] } as never);
    expect(fake.lastDebitNote).toMatchObject({ taxable: "33.33", cgst: "3.00", sgst: "3.00", total: "39.33" });
    expect(stock.posted[0]!.movements[0]).toMatchObject({ type: "PURCHASE_RETURN", quantity: -1 });
    // Bill unpaid: the return lowers what is due on it.
    expect(fake.allocations).toEqual([expect.objectContaining({ billId: "b1", amount: "39.33" })]);

    fake.returned.set("l1", 1_000);
    fake.returnedAmounts.set("l1", { taxable: 3_333, cgst: 300, sgst: 300, igst: 0 });
    await svc.create(owner, ids.branchA, "b1", { reason: "Damaged", lines: [{ billLineId: "l1", quantity: 2 }] } as never);
    expect(fake.lastDebitNote).toMatchObject({ taxable: "66.67", cgst: "6.00", sgst: "6.00", total: "78.67" });
    expect(fake.outstanding("b1")).toBe(0);
  });

  it("refuses more than is left on the line", async () => {
    const { svc } = setup();
    const err = await expectHttp(
      svc.create(owner, ids.branchA, "b1", { reason: "x", lines: [{ billLineId: "l1", quantity: 4 }] } as never),
      400,
    );
    expect(JSON.stringify(err.details)).toMatch(/Only 3/);
  });

  it("a return on a paid bill becomes an advance", async () => {
    const { fake, svc } = setup();
    fake.payments.set("p1", { id: "p1", branchId: ids.branchA, supplierId, amountPaise: 11_800, kind: null, reverses: null, mode: "CASH" });
    fake.allocations.push({ branchId: ids.branchA, supplierId, billId: "b1", paymentId: "p1", debitNoteId: null, amount: "118.00", createdById: ids.owner });
    await svc.create(owner, ids.branchA, "b1", { reason: "x", lines: [{ billLineId: "l1", quantity: 1 }] } as never);
    expect(fake.allocations.filter((a) => a.debitNoteId)).toEqual([]);
    const sources = await fake.repo.creditSources(tx, supplierId, ids.branchA);
    expect(sources).toEqual([expect.objectContaining({ remainingPaise: 3_933 })]);
  });
});

describe("SupplierPaymentService", () => {
  const setup = () => {
    const fake = new FakePurchaseRepo();
    fake.addBill("old", "500.00");
    fake.addBill("new", "300.00");
    return { fake, svc: new SupplierPaymentService(uow, fake.repo, new FakeAudit()) };
  };
  const pay = (over: Record<string, unknown> = {}) =>
    ({ supplierId, mode: "UPI", amount: 600, paidOn: "2026-12-15", ...over }) as never;

  it("settles the oldest bills first, then reversing reopens them", async () => {
    const { fake, svc } = setup();
    await svc.create(owner, ids.branchA, pay());
    expect(fake.outstanding("old")).toBe(0);
    expect(fake.outstanding("new")).toBe(20_000);

    const paymentId = [...fake.payments.keys()][0]!;
    await svc.reverse(owner, ids.branchA, paymentId, "Bounced");
    expect(fake.outstanding("old")).toBe(50_000);
    expect(fake.outstanding("new")).toBe(30_000);
    const reversal = [...fake.payments.values()].find((p) => p.kind === "REVERSAL")!;
    expect(reversal.amountPaise).toBe(-60_000);
    await expectHttp(svc.reverse(owner, ids.branchA, paymentId, "again"), 409);
  });

  it("sets the payment against the bills picked, and refuses more than is due", async () => {
    const { fake, svc } = setup();
    await svc.create(owner, ids.branchA, pay({ amount: 200, allocations: [{ billId: "new", amount: 200 }] }));
    expect(fake.outstanding("new")).toBe(10_000);
    expect(fake.outstanding("old")).toBe(50_000);
    await expectHttp(svc.create(owner, ids.branchA, pay({ amount: 400, allocations: [{ billId: "new", amount: 400 }] })), 400);
  });

  it("refuses a branch the user can't access", async () => {
    const { svc } = setup();
    await expectHttp(svc.create(authFor("manager"), ids.branchB, pay()), 403);
  });

  it("settleSupplier leaves what can't be used as an advance", async () => {
    const { fake } = setup();
    fake.payments.set("p", { id: "p", branchId: ids.branchA, supplierId, amountPaise: 100_000, kind: null, reverses: null, mode: "CASH" });
    await settleSupplier(fake.repo, tx, { supplierId, branchId: ids.branchA, userId: ids.owner, now: new Date() });
    expect(fake.outstanding("old") + fake.outstanding("new")).toBe(0);
    expect((await fake.repo.creditSources(tx, supplierId, ids.branchA))[0]!.remainingPaise).toBe(20_000);
  });
});

describe("PurchaseOrderService", () => {
  const make = (impl: Partial<IPurchaseOrderRepository>) => {
    const deleted: string[] = [];
    const repo = stub<IPurchaseOrderRepository>({
      findById: async (id: string) => ({ id, branchId: ids.branchA }) as never,
      deleteOrderListRows: async (_db: Db, _b: string, rows: string[]) => {
        deleted.push(...rows);
      },
      create: async () => "po-1",
      ...impl,
    });
    return { deleted, svc: new PurchaseOrderService(uow, repo, supplierRepo, branches, sequences, new FakeAudit()) };
  };

  it("creating from the order list takes the rows off the list", async () => {
    const { svc, deleted } = make({
      findOrderListRows: async () => [{ id: "ol-1", itemId, quantity: "5.000", rate: "120.00" }],
    });
    await svc.fromOrderList(owner, ids.branchA, { supplierId, orderListItemIds: ["ol-1"] } as never);
    expect(deleted).toEqual(["ol-1"]);
  });

  it("refuses rows that are no longer on the list", async () => {
    const { svc } = make({ findOrderListRows: async () => [] });
    await expectHttp(svc.fromOrderList(owner, ids.branchA, { supplierId, orderListItemIds: ["ol-1"] } as never), 400);
  });

  it("can't cancel once goods have arrived; close it instead", async () => {
    const { svc } = make({
      lock: async () => ({ id: "po-1", number: "PO-1", branchId: ids.branchA, supplierId, status: "SENT" }),
      hasReceipts: async () => true,
    });
    const err = await expectHttp(svc.cancel(owner, ids.branchA, "po-1"), 409);
    expect(err.message).toMatch(/close it instead/);
  });
});

describe("purchase report builders", () => {
  const rows = [
    { source: "BILL", itcEligible: true, rate: "18.00", taxable: "1000.00", cgst: "90.00", sgst: "90.00", igst: "0.00" },
    { source: "BILL", itcEligible: true, rate: "28.00", taxable: "500.00", cgst: "0.00", sgst: "0.00", igst: "140.00" },
    { source: "BILL", itcEligible: false, rate: "18.00", taxable: "200.00", cgst: "18.00", sgst: "18.00", igst: "0.00" },
    { source: "DEBIT_NOTE", itcEligible: true, rate: "18.00", taxable: "100.00", cgst: "9.00", sgst: "9.00", igst: "0.00" },
  ] as const;

  it("splits purchase GST into eligible, returned and ineligible credit", () => {
    expect(itcTotals([...rows])).toEqual({
      eligible: { igst: 14_000, cgst: 9_000, sgst: 9_000 },
      returned: { igst: 0, cgst: 900, sgst: 900 },
      ineligible: { igst: 0, cgst: 1_800, sgst: 1_800 },
    });
  });

  it("GSTR-3B table 4 nets returns and shows tax payable after credit", () => {
    const svc = new ReportService(stub({}), stub({}));
    const [itc, net] = svc.gstr3bItc({ igst: 20_000, cgst: 10_000, sgst: 10_000 }, [...rows]);
    expect(itc!.rows[2]).toEqual({ head: "4C Net ITC available", igst: "140.00", cgst: "81.00", sgst: "81.00" });
    expect(net!.rows[0]).toMatchObject({ igst: "60.00", cgst: "19.00", sgst: "19.00" });
  });

  it("margin is profit over sales", () => {
    expect(marginPercent(2_500, 10_000)).toBe("25.00");
    expect(marginPercent(-500, 10_000)).toBe("-5.00");
    expect(marginPercent(100, 0)).toBeNull();
  });
});
