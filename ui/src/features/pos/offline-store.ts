import type { ChargeBody } from "@/features/invoices/api";
import type { CustomerCredit, Item } from "@/lib/types";

// What the POS keeps on this computer so billing goes on when the internet drops: the items and customers
// it has already seen (per branch), and bills charged while offline, waiting to be sent.

export interface PendingBill {
  key: string; // the bill's Idempotency-Key: sending it twice gives the same invoice
  branchId: string;
  body: ChargeBody;
  customerName: string;
  totalPaise: number;
  createdAt: string;
  // Set when the server refused the bill (not for a missing connection).
  error?: string;
}

interface ItemRow {
  key: string;
  branchId: string;
  item: Item;
  text: string; // lower-case name, SKU, OEM no. and barcodes, for search
}

interface CustomerRow {
  key: string; // branch + mobile or email
  branchId: string;
  customer: CustomerCredit;
}

const DB = "erp-pos-offline";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

const available = () => typeof indexedDB !== "undefined";

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("items"))
        d.createObjectStore("items", { keyPath: "key" }).createIndex("branch", "branchId");
      if (!d.objectStoreNames.contains("customers")) d.createObjectStore("customers", { keyPath: "key" });
      if (!d.objectStoreNames.contains("pending"))
        d.createObjectStore("pending", { keyPath: "key" }).createIndex("branch", "branchId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function store(name: "items" | "customers" | "pending", mode: IDBTransactionMode) {
  return (await db()).transaction(name, mode).objectStore(name);
}

// Storage can be blocked (private mode, full disk): the POS then works online only.
async function safe<T>(fallback: T, work: () => Promise<T>): Promise<T> {
  if (!available()) return fallback;
  try {
    return await work();
  } catch {
    return fallback;
  }
}

export const searchText = (i: Pick<Item, "name" | "sku" | "oemPartNo" | "barcodes">) =>
  [i.name, i.sku, i.oemPartNo ?? "", ...(i.barcodes ?? [])].join(" ").toLowerCase();

// Every word typed must appear (name, SKU, OEM no. or barcode).
export const matches = (text: string, q: string) =>
  q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));

export const rememberItems = (branchId: string, items: Item[]) =>
  safe(undefined, async () => {
    const s = await store("items", "readwrite");
    for (const item of items)
      s.put({ key: `${branchId}:${item.id}`, branchId, item, text: searchText(item) } satisfies ItemRow);
  });

async function branchItems(branchId: string): Promise<ItemRow[]> {
  const s = await store("items", "readonly");
  return done(s.index("branch").getAll(branchId) as IDBRequest<ItemRow[]>);
}

export const searchOfflineItems = (branchId: string, q: string, limit = 48) =>
  safe<Item[]>([], async () =>
    (await branchItems(branchId))
      .filter((r) => r.item.isActive && !r.item.isScrap && (!q.trim() || matches(r.text, q)))
      .sort((a, b) => a.item.name.localeCompare(b.item.name))
      .slice(0, limit)
      .map((r) => r.item),
  );

export const findOfflineBarcode = (branchId: string, code: string) =>
  safe<Item | null>(null, async () => {
    const c = code.trim().toLowerCase();
    const rows = await branchItems(branchId);
    return (
      rows.find((r) => r.item.barcodes.some((b) => b.toLowerCase() === c) || r.item.sku.toLowerCase() === c)?.item ??
      null
    );
  });

const customerKey = (branchId: string, identifier: string) => `${branchId}:${identifier.trim().toLowerCase()}`;

export const rememberCustomer = (branchId: string, identifier: string, customer: CustomerCredit) =>
  safe(undefined, async () => {
    const s = await store("customers", "readwrite");
    s.put({ key: customerKey(branchId, identifier), branchId, customer } satisfies CustomerRow);
  });

export const findOfflineCustomer = (branchId: string, identifier: string) =>
  safe<CustomerCredit | null>(null, async () => {
    const s = await store("customers", "readonly");
    const row = (await done(s.get(customerKey(branchId, identifier)))) as CustomerRow | undefined;
    return row?.customer ?? null;
  });

export const savePendingBill = (bill: PendingBill) =>
  safe(false, async () => {
    const s = await store("pending", "readwrite");
    await done(s.put(bill));
    return true;
  });

export const listPendingBills = (branchId: string) =>
  safe<PendingBill[]>([], async () => {
    const s = await store("pending", "readonly");
    const rows = (await done(s.index("branch").getAll(branchId))) as PendingBill[];
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });

export const removePendingBill = (key: string) =>
  safe(undefined, async () => {
    const s = await store("pending", "readwrite");
    await done(s.delete(key));
  });
