// Typed fetch wrapper: adds clientid, bearer token and branch headers, unwraps the API envelope,
// and rotates the refresh token once on a 401.

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8000/api/v1";
const CLIENT_ID = (import.meta.env.VITE_CLIENT_ID as string | undefined) ?? "";

const TOKEN_KEY = "ami.token";
const REFRESH_KEY = "ami.refresh";
const BRANCH_KEY = "ami.branch";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: { formErrors?: string[]; fieldErrors?: Record<string, string[] | undefined> },
  ) {
    super(message);
    this.name = "ApiError";
  }

  get fieldErrors(): Record<string, string> {
    const entries = Object.entries(this.details?.fieldErrors ?? {}).filter(([, v]) => v?.length);
    return Object.fromEntries(entries.map(([k, v]) => [k, v![0]!]));
  }
}

// Storage can be unavailable (private mode, blocked site data); fall back to memory.
const memory = new Map<string, string>();
const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      if (value === null) memory.delete(key);
      else memory.set(key, value);
    }
  },
};

export const session = {
  get token() {
    return storage.get(TOKEN_KEY);
  },
  get refreshToken() {
    return storage.get(REFRESH_KEY);
  },
  set(tokens: { token: string; refreshToken: string } | null) {
    storage.set(TOKEN_KEY, tokens?.token ?? null);
    storage.set(REFRESH_KEY, tokens?.refreshToken ?? null);
  },
  get branchId() {
    return storage.get(BRANCH_KEY);
  },
  // Signing out forgets the branch and the POS carts too, so the next person (maybe of another shop)
  // starts clean.
  clear() {
    this.set(null);
    storage.set(BRANCH_KEY, null);
    try {
      for (const key of Object.keys(sessionStorage)) if (key.startsWith("ami.pos.")) sessionStorage.removeItem(key);
    } catch {
      // Storage blocked: nothing was kept there.
    }
  },
  set branchId(id: string | null) {
    storage.set(BRANCH_KEY, id);
  },
};

export const TOKEN_STORAGE_KEY = TOKEN_KEY;

// The user a token belongs to (its `sub`), without verifying it: only used to tell a token rotation
// (same user) from someone else signing in in another tab.
export function tokenSubject(token: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const payload = part.replace(/-/g, "+").replace(/_/g, "/");
    return (JSON.parse(atob(payload)) as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
}

let onSessionExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn;
};

// Called when the API says the user's shop is no longer active (403 BUSINESS_SUSPENDED…).
let onBusinessBlocked: (message: string) => void = () => {};
export const setBusinessBlockedHandler = (fn: (message: string) => void) => {
  onBusinessBlocked = fn;
};

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  query?: Query;
  body?: unknown;
  signal?: AbortSignal;
  auth?: boolean;
  // Extra request headers, e.g. Idempotency-Key on the POS charge.
  headers?: Record<string, string>;
  // Send this token instead of the shop session (the platform admin console). No refresh, no branch header.
  bearer?: string | null;
  // Give up after this long and throw NETWORK (e.g. the POS charge, so the counter is never stuck).
  timeoutMs?: number;
}

const NETWORK_MESSAGE = "The server didn't respond. Check the connection and try again.";

function buildUrl(path: string, query?: Query) {
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}

// "unreachable" = network error or server error: keep the session and let the user retry, instead of
// signing a cashier out in the middle of a sale because of a blip at the moment the token expired.
type RefreshResult = "ok" | "expired" | "unreachable";
let refreshing: Promise<RefreshResult> | null = null;

// Runs fn while holding a lock shared by every tab of this site, so two tabs never send the same
// refresh token (the API treats a reused refresh token as theft and signs the user out everywhere).
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("erp-session-refresh", fn) as Promise<T>;
  }
  return fn();
}

// One refresh at a time; concurrent 401s wait for the same rotation. `usedToken` is the access
// token the failed request carried: if storage already holds a newer one, another tab (or an
// earlier refresh in this tab) rotated the session, and we just retry with it.
function refreshSession(usedToken: string | null): Promise<RefreshResult> {
  refreshing ??= withRefreshLock(async (): Promise<RefreshResult> => {
    if (session.token && session.token !== usedToken) return "ok";
    const refreshToken = session.refreshToken;
    if (!refreshToken) return "expired";
    try {
      const res = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        headers: { "content-type": "application/json", clientid: CLIENT_ID },
        body: JSON.stringify({ refreshToken }),
        signal: AbortSignal.timeout(20_000),
      });
      // Only the API saying the refresh token is no good ends the session.
      if (res.status === 401 || res.status === 403) return "expired";
      if (!res.ok) return "unreachable";
      const json = await res.json();
      session.set(json.data);
      return "ok";
    } catch {
      return "unreachable";
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function withTimeout(signal: AbortSignal | undefined, ms: number | undefined): AbortSignal | undefined {
  if (!ms) return signal;
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// A 401 on a signed-in request: rotate the refresh token, or end the session if the API refuses it
// (or there is none, e.g. another tab signed out). A network failure keeps the session.
async function handleUnauthorized(usedToken: string | null): Promise<void> {
  if (!usedToken && !session.token) return;
  const result = session.refreshToken ? await refreshSession(usedToken) : "expired";
  if (result === "ok") return;
  if (result === "unreachable") throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
  session.set(null);
  onSessionExpired();
}

async function raw(
  method: string,
  path: string,
  opts: RequestOptions = {},
  retried = false,
): Promise<{ data: unknown; meta?: unknown }> {
  const headers: Record<string, string> = { clientid: CLIENT_ID, ...opts.headers };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const separate = opts.bearer !== undefined;
  const useAuth = opts.auth !== false && !separate;
  if (separate && opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  const usedToken = useAuth ? session.token : null;
  if (usedToken) headers.authorization = `Bearer ${usedToken}`;
  if (!separate && session.branchId) headers["x-branch-id"] = session.branchId;

  let res: Response;
  try {
    // res.ok is checked below, after the 401 refresh.
    // react-doctor-disable-next-line react-doctor/no-fetch-response-used-without-status-check
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: withTimeout(opts.signal, opts.timeoutMs),
    });
  } catch (err) {
    if ((err as Error).name === "AbortError" && opts.signal?.aborted) throw err;
    throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
  }

  if (res.status === 401 && useAuth && !retried) await handleUnauthorized(usedToken);
  if (res.status === 401 && useAuth && !retried && session.token && session.token !== usedToken) {
    return raw(method, path, opts, true);
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const error = json?.error ?? {};
    if (useAuth && res.status === 403 && String(error.code ?? "").startsWith("BUSINESS_")) {
      onBusinessBlocked(error.message ?? "Your shop can't be used right now.");
    }
    throw new ApiError(
      res.status,
      error.code ?? "HTTP_ERROR",
      error.message ?? `Request failed (${res.status})`,
      error.details,
    );
  }
  return json;
}

// Downloads a file response (CSV, Excel, XML, JSON export) and hands it to the browser to save.
// Errors still come back as the JSON envelope and are thrown as ApiError.
async function download(path: string, query?: Query, retried = false): Promise<string> {
  const headers: Record<string, string> = { clientid: CLIENT_ID };
  const usedToken = session.token;
  if (usedToken) headers.authorization = `Bearer ${usedToken}`;
  if (session.branchId) headers["x-branch-id"] = session.branchId;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), { headers });
  } catch {
    throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
  }
  if (res.status === 401 && !retried) await handleUnauthorized(usedToken);
  if (res.status === 401 && !retried && session.token && session.token !== usedToken) {
    return download(path, query, true);
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const error = json?.error ?? {};
    throw new ApiError(
      res.status,
      error.code ?? "HTTP_ERROR",
      error.message ?? `Download failed (${res.status})`,
      error.details,
    );
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "download";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export const api = {
  download,
  get: async <T>(path: string, query?: Query, signal?: AbortSignal, opts?: { bearer?: string | null }) =>
    (await raw("GET", path, { query, signal, ...opts })).data as T,
  list: async <T>(path: string, query?: Query, signal?: AbortSignal, opts?: { bearer?: string | null }) => {
    const res = await raw("GET", path, { query, signal, ...opts });
    return { data: res.data as T[], meta: res.meta as PaginationMeta } satisfies Paginated<T>;
  },
  post: async <T>(
    path: string,
    body?: unknown,
    opts?: { auth?: boolean; headers?: Record<string, string>; bearer?: string | null; timeoutMs?: number },
  ) => (await raw("POST", path, { body: body ?? {}, ...opts })).data as T,
  // Like post, but also returns the server's message (shown to the user after sign-up, reset…).
  postWithMessage: async <T>(path: string, body: unknown) => {
    const res = (await raw("POST", path, { body, auth: false })) as { data: unknown; message?: string };
    return { data: res.data as T, message: res.message };
  },
  patch: async <T>(path: string, body: unknown, opts?: { bearer?: string | null }) =>
    (await raw("PATCH", path, { body, ...opts })).data as T,
  delete: async <T = null>(path: string) => (await raw("DELETE", path)).data as T,
};
