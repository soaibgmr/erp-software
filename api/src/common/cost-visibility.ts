import { hasPermission, type AuthContext } from "./auth-context";

// Cost figures only reach users with `cost.view`: counter staff see sale prices, not what the shop paid.
const COST_KEYS = new Set(["purchasePrice", "avgCost", "lastPurchaseRate", "lastPurchasedAt", "marginPercent", "unitCost"]);

const strip = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(strip);
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !COST_KEYS.has(k))
      .map(([k, v]) => [k, strip(v)]),
  );
};

// Returns the data unchanged for users who may see cost; otherwise a copy without the cost fields.
export const hideCost = <T>(auth: AuthContext, data: T): T =>
  hasPermission(auth, "cost.view") ? data : (strip(data) as T);
