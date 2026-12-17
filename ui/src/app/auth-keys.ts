import type { Me } from "@/lib/types";

// Query key for the signed-in user (GET /auth/me).
export const meKey = ["me"] as const;

// The last /users/me answer, so a POS opened without internet can still bill (cleared on sign-out).
const OFFLINE_ME_KEY = "erp.offline-me";

export function rememberOfflineMe(me: Me) {
  try {
    localStorage.setItem(OFFLINE_ME_KEY, JSON.stringify(me));
  } catch {
    // Storage blocked: offline start just isn't available.
  }
}

export function readOfflineMe(): Me | undefined {
  try {
    const raw = localStorage.getItem(OFFLINE_ME_KEY);
    return raw ? (JSON.parse(raw) as Me) : undefined;
  } catch {
    return undefined;
  }
}

export function forgetOfflineMe() {
  try {
    // The profile and the last shift per branch.
    for (const key of Object.keys(localStorage)) if (key.startsWith("erp.offline-")) localStorage.removeItem(key);
  } catch {
    // Nothing stored.
  }
}
