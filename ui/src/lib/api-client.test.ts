import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, session, setSessionExpiredHandler, tokenSubject } from "./api-client";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const unauthorized = () => json(401, { success: false, error: { code: "UNAUTHORIZED", message: "Expired" } });

describe("api client session handling", () => {
  const expired = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    session.set({ token: "old-access", refreshToken: "refresh-1" });
    expired.mockReset();
    setSessionExpiredHandler(expired);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the session when the refresh fails on a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/auth/refresh")) throw new TypeError("Failed to fetch");
        return unauthorized();
      }),
    );
    const err = await api.get("/users/me").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("NETWORK");
    expect(session.refreshToken).toBe("refresh-1");
    expect(expired).not.toHaveBeenCalled();
  });

  it("keeps the session when the refresh endpoint has a server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.endsWith("/auth/refresh") ? json(503, {}) : unauthorized())),
    );
    await expect(api.get("/users/me")).rejects.toMatchObject({ code: "NETWORK" });
    expect(session.refreshToken).toBe("refresh-1");
    expect(expired).not.toHaveBeenCalled();
  });

  it("signs out when the API refuses the refresh token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => unauthorized()),
    );
    await expect(api.get("/users/me")).rejects.toMatchObject({ status: 401 });
    expect(session.token).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
  });

  it("rotates the token and retries the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/auth/refresh"))
          return json(200, { success: true, data: { token: "new-access", refreshToken: "refresh-2" } });
        const auth = ((init?.headers ?? {}) as Record<string, string>).authorization;
        return auth === "Bearer new-access" ? json(200, { success: true, data: { ok: true } }) : unauthorized();
      }),
    );
    await expect(api.get("/users/me")).resolves.toEqual({ ok: true });
    expect(session.refreshToken).toBe("refresh-2");
  });

  it("ends the session on a 401 when another tab already signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        session.set(null); // the other tab cleared the tokens while this request was in flight
        return unauthorized();
      }),
    );
    await expect(api.get("/users/me")).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledOnce();
  });

  it("times out as a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) =>
            init?.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError"))),
          ),
      ),
    );
    await expect(api.post("/invoices", {}, { timeoutMs: 10 })).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("forgets the POS carts on sign-out", () => {
    sessionStorage.setItem("ami.pos.cart.branch-1", "{}");
    session.clear();
    expect(sessionStorage.getItem("ami.pos.cart.branch-1")).toBeNull();
  });

  it("reads the user a token belongs to", () => {
    const payload = btoa(JSON.stringify({ sub: "user-1" }));
    expect(tokenSubject(`h.${payload}.s`)).toBe("user-1");
    expect(tokenSubject("garbage")).toBeNull();
  });
});
