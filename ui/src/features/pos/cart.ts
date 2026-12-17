import {
  convertQuantity,
  rateInUnit,
  resolveUnitPrice,
  sellUnitsFor,
  type BillDiscount,
  type ExtraPriceLevel,
  type ItemUnit,
  type PriceLevel,
} from "@erp-software/shared";
import type { CartBody, ChargeBody } from "@/features/invoices/api";
import type { CustomerCredit } from "@/lib/types";

// POS cart state: a reducer persisted to sessionStorage per branch, so a refresh doesn't lose a sale.

export interface CartLine {
  kind: "ITEM" | "LABOUR";
  id: string; // item or labour service id
  name: string;
  sku: string | null;
  unit: string; // the unit sold in: wire stocked in metres can be sold in feet
  rate: number; // sale price per `unit` (incl. GST when taxInclusive)
  gstRate: number;
  taxInclusive: boolean;
  // Kept as typed text so "1." or "" can be edited; parsed with qtyOf().
  quantity: string;
  discount: number; // ₹ on the line
  available: number | null; // in `unit`; null for labour
  // The item's own unit, price and stock, so switching units never drifts by rounding.
  baseUnit: string;
  baseRate: number;
  baseAvailable: number | null;
  // The item's price list (in its own unit): the rate follows the customer's price level and the quantity.
  // Missing on labour and on lines loaded from a held cart (the server quote prices those).
  pricing?: LinePricing;
  // Batteries and other serial-numbered items: one serial per unit sold, typed or scanned at the counter.
  trackSerials?: boolean;
  serials?: string[];
}

// An old part taken back (old-battery exchange); its value is paid off the bill.
export interface CartExchange {
  itemId: string;
  name: string;
  quantity: number;
  value: number; // ₹ for all of them
}

export interface LinePricing {
  salePrice: number;
  levelPrices: Partial<Record<ExtraPriceLevel, number>>;
  qtyBreaks: { minQty: number; price: number }[];
}

// The rate for the customer's level and this quantity (counted in the item's unit), like the server's.
export function reprice<L extends CartLine>(l: L, level: PriceLevel | null | undefined): L {
  if (!l.pricing) return l;
  const base = resolveUnitPrice(l.pricing, level, convertQuantity(qtyOf(l), l.unit, l.baseUnit)).price;
  if (base === l.baseRate && l.rate === rateInUnit(base, l.baseUnit, l.unit)) return l;
  return { ...l, baseRate: base, rate: rateInUnit(base, l.baseUnit, l.unit) };
}

// The line sold in another unit (metres ↔ feet); price and stock follow, the typed quantity stays.
export function inUnit<L extends Omit<CartLine, "quantity" | "discount">>(l: L, unit: string): L {
  if (!sellUnitsFor(l.baseUnit).includes(unit as never)) return l;
  return {
    ...l,
    unit,
    rate: rateInUnit(l.baseRate, l.baseUnit, unit),
    available: l.baseAvailable === null ? null : convertQuantity(l.baseAvailable, l.baseUnit, unit),
  };
}

export interface CartState {
  lines: CartLine[];
  customer: CustomerCredit | null;
  billDiscount: BillDiscount | null;
  heldCartId: string | null;
  // Optional vehicle number for the bill, as typed (the server tidies it).
  vehicleNumber: string;
  // The mechanic / garage who sent the customer (earns commission on the bill).
  referredBy: { id: string; name: string } | null;
  exchanges: CartExchange[];
  // One key per charge attempt, reused by retries until the charge succeeds; any cart change resets it.
  idempotencyKey: string;
}

export type CartAction =
  | { type: "add"; line: Omit<CartLine, "quantity" | "discount">; quantity?: number }
  | { type: "setQty"; key: string; quantity: string }
  | { type: "step"; key: string; delta: number }
  | { type: "setDiscount"; key: string; discount: number }
  | { type: "setUnit"; key: string; unit: string }
  | { type: "remove"; key: string }
  | { type: "setCustomer"; customer: CustomerCredit | null }
  | { type: "setBillDiscount"; billDiscount: BillDiscount | null }
  | { type: "setVehicleNumber"; vehicleNumber: string }
  | { type: "setReferredBy"; referredBy: { id: string; name: string } | null }
  | { type: "setSerials"; key: string; serials: string[] }
  | { type: "setExchanges"; exchanges: CartExchange[] }
  // Rates from the server quote for these exact lines (no new idempotency key: the cart didn't change).
  | { type: "syncRates"; rates: { key: string; quantity: number; unit: string; rate: number }[] }
  | {
      type: "load";
      lines: CartLine[];
      customer: CustomerCredit | null;
      billDiscount: BillDiscount | null;
      heldCartId: string | null;
      vehicleNumber?: string | null;
      referredBy?: { id: string; name: string } | null;
    }
  | { type: "clear" };

export const lineKey = (l: Pick<CartLine, "kind" | "id">) => `${l.kind}:${l.id}`;

export const qtyOf = (l: Pick<CartLine, "quantity">) => {
  const n = Number(l.quantity);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0;
};

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `pos-${crypto.randomUUID()}`
    : `pos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const emptyCart = (): CartState => ({
  lines: [],
  customer: null,
  billDiscount: null,
  heldCartId: null,
  vehicleNumber: "",
  referredBy: null,
  exchanges: [],
  idempotencyKey: newKey(),
});

const fmtQty = (n: number) => String(Math.round(n * 1000) / 1000);

export function cartReducer(state: CartState, action: CartAction): CartState {
  // Every change re-prices the lines for the customer's level and quantities, and gets a new charge key.
  const changed = (s: Omit<CartState, "idempotencyKey">): CartState => ({
    ...s,
    lines: s.lines.map((l) => reprice(l, s.customer?.priceLevel)),
    idempotencyKey: newKey(),
  });
  const map = (key: string, fn: (l: CartLine) => CartLine) => state.lines.map((l) => (lineKey(l) === key ? fn(l) : l));

  switch (action.type) {
    case "add": {
      const key = lineKey(action.line);
      const qty = action.quantity ?? 1;
      const existing = state.lines.find((l) => lineKey(l) === key);
      const lines = existing
        ? map(key, (l) => ({ ...inUnit({ ...l, ...action.line }, l.unit), quantity: fmtQty(qtyOf(l) + qty) }))
        : [...state.lines, { ...action.line, quantity: fmtQty(qty), discount: 0 }];
      return changed({ ...state, lines });
    }
    case "setQty":
      return changed({ ...state, lines: map(action.key, (l) => ({ ...l, quantity: action.quantity })) });
    case "step": {
      const lines = state.lines
        .map((l) => (lineKey(l) === action.key ? { ...l, quantity: fmtQty(Math.max(qtyOf(l) + action.delta, 0)) } : l))
        .filter((l) => lineKey(l) !== action.key || qtyOf(l) > 0);
      return changed({ ...state, lines });
    }
    case "setDiscount":
      return changed({ ...state, lines: map(action.key, (l) => ({ ...l, discount: Math.max(action.discount, 0) })) });
    case "setUnit":
      return changed({ ...state, lines: map(action.key, (l) => inUnit(l, action.unit)) });
    case "remove":
      return changed({ ...state, lines: state.lines.filter((l) => lineKey(l) !== action.key) });
    case "setCustomer":
      return changed({ ...state, customer: action.customer });
    case "setBillDiscount":
      return changed({ ...state, billDiscount: action.billDiscount });
    case "setVehicleNumber":
      return changed({ ...state, vehicleNumber: action.vehicleNumber });
    case "setReferredBy":
      return changed({ ...state, referredBy: action.referredBy });
    case "setSerials":
      return changed({ ...state, lines: map(action.key, (l) => ({ ...l, serials: action.serials })) });
    case "setExchanges":
      return changed({ ...state, exchanges: action.exchanges });
    case "syncRates": {
      // Only when the quote still describes the cart as it is.
      const same =
        action.rates.length === state.lines.length &&
        action.rates.every((r, i) => {
          const l = state.lines[i]!;
          return r.key === lineKey(l) && r.quantity === qtyOf(l) && r.unit === l.unit;
        });
      if (!same || action.rates.every((r, i) => r.rate === state.lines[i]!.rate)) return state;
      return {
        ...state,
        lines: state.lines.map((l, i) => {
          const rate = action.rates[i]!.rate;
          return rate === l.rate ? l : { ...l, rate, baseRate: rateInUnit(rate, l.unit, l.baseUnit) };
        }),
      };
    }
    case "load":
      return changed({
        lines: action.lines,
        customer: action.customer,
        billDiscount: action.billDiscount,
        heldCartId: action.heldCartId,
        vehicleNumber: action.vehicleNumber ?? "",
        referredBy: action.referredBy ?? null,
        exchanges: [],
      });
    case "clear":
      return emptyCart();
  }
}

// What the API needs: ids, quantities and discounts only. Prices come from the server's masters.
export function toCartBody(state: CartState): CartBody {
  return {
    customerId: state.customer?.id ?? null,
    lines: state.lines
      .filter((l) => qtyOf(l) > 0)
      .map((l) =>
        l.kind === "ITEM"
          ? {
              kind: "ITEM" as const,
              itemId: l.id,
              quantity: qtyOf(l),
              ...(l.unit !== l.baseUnit && { unit: l.unit as ItemUnit }),
              discount: l.discount,
            }
          : { kind: "LABOUR" as const, labourServiceId: l.id, quantity: qtyOf(l), discount: l.discount },
      ),
    billDiscount: state.billDiscount && state.billDiscount.value > 0 ? state.billDiscount : null,
  };
}

// Lines that still need serial numbers before charging (one per unit).
export const missingSerials = (state: CartState) =>
  state.lines.filter((l) => l.trackSerials && (l.serials?.length ?? 0) !== qtyOf(l));

export const exchangeTotalPaise = (state: CartState) =>
  state.exchanges.reduce((s, e) => s + Math.round(e.value * 100), 0);

// The charge also sends the serials sold and the old parts taken back (the quote doesn't need them).
export function toChargeParts(state: CartState): Pick<ChargeBody, "lines" | "exchanges"> {
  const serialsByKey = new Map(state.lines.map((l) => [lineKey(l), l.serials ?? []]));
  return {
    lines: toCartBody(state).lines.map((l) => {
      const serials = l.kind === "ITEM" ? serialsByKey.get(`ITEM:${l.itemId}`) : undefined;
      return serials?.length ? { ...l, serials } : l;
    }),
    ...(state.exchanges.length && {
      exchanges: state.exchanges.map(({ itemId, quantity, value }) => ({ itemId, quantity, value })),
    }),
  };
}

// ---------- Persistence ----------

const storageKey = (branchId: string) => `ami.pos.cart.${branchId}`;

export function loadCart(branchId: string): CartState {
  try {
    const raw = sessionStorage.getItem(storageKey(branchId));
    if (!raw) return emptyCart();
    const parsed = JSON.parse(raw) as Partial<CartState>;
    if (!Array.isArray(parsed.lines)) return emptyCart();
    // Carts saved before lines knew their base unit.
    const lines = parsed.lines.map((l: CartLine) => ({
      ...l,
      baseUnit: l.baseUnit ?? l.unit,
      baseRate: l.baseRate ?? l.rate,
      baseAvailable: l.baseAvailable === undefined ? l.available : l.baseAvailable,
    }));
    return { ...emptyCart(), ...parsed, lines };
  } catch {
    return emptyCart();
  }
}

export function saveCart(branchId: string, state: CartState) {
  try {
    sessionStorage.setItem(storageKey(branchId), JSON.stringify(state));
  } catch {
    // Storage blocked or full: the cart still works for this page view.
  }
}

// ---------- Scanner detection ----------

// A barcode scanner types a burst of characters a few ms apart and ends with Enter.
// Given the timestamps (ms) of the characters before Enter, decide whether it was a scan.
export function isScan(keyTimes: number[], { minLength = 4, maxGapMs = 30 } = {}): boolean {
  if (keyTimes.length < minLength) return false;
  for (let i = 1; i < keyTimes.length; i++) {
    if (keyTimes[i]! - keyTimes[i - 1]! >= maxGapMs) return false;
  }
  return true;
}
