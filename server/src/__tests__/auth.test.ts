import { describe, it, expect } from "vitest";
import { extractUserKey, resolveApiKey, keyTransport } from "../auth.js";

const req = (opts: { auth?: string; xkey?: string; oldXkey?: string; qs?: string }) =>
  new Request(`https://mcp.meigu.io/mcp${opts.qs ? `?${opts.qs}` : ""}`, {
    headers: {
      ...(opts.auth ? { Authorization: opts.auth } : {}),
      ...(opts.xkey ? { "x-meigu-api-key": opts.xkey } : {}),
      ...(opts.oldXkey ? { "x-ko-api-key": opts.oldXkey } : {}),
    },
  });

describe("extractUserKey", () => {
  it("reads Authorization: Bearer ko_...", () => {
    expect(extractUserKey(req({ auth: "Bearer ko_live_abc123" }))).toBe("ko_live_abc123");
  });
  it("reads x-meigu-api-key header", () => {
    expect(extractUserKey(req({ xkey: "ko_live_xyz" }))).toBe("ko_live_xyz");
  });
  it("still reads the former x-ko-api-key header, and prefers the new one", () => {
    expect(extractUserKey(req({ oldXkey: "ko_live_old" }))).toBe("ko_live_old");
    expect(keyTransport(req({ oldXkey: "ko_live_old" }))).toBe("header");
    expect(extractUserKey(req({ xkey: "ko_live_new", oldXkey: "ko_live_old" }))).toBe("ko_live_new");
    expect(extractUserKey(req({ xkey: "sk_nope", oldXkey: "ko_live_old" }))).toBe("ko_live_old");
  });
  it("reads ?api_key= query param", () => {
    expect(extractUserKey(req({ qs: "api_key=ko_live_q" }))).toBe("ko_live_q");
  });
  it("reads ?key= query param", () => {
    expect(extractUserKey(req({ qs: "key=ko_live_k" }))).toBe("ko_live_k");
  });
  it("ignores a non-ko Bearer token (e.g. a JWT)", () => {
    expect(extractUserKey(req({ auth: "Bearer eyJhbGciOi.jwt.token" }))).toBeUndefined();
  });
  it("ignores a non-ko x-meigu-api-key", () => {
    expect(extractUserKey(req({ xkey: "sk_test_nope" }))).toBeUndefined();
  });
  it("returns undefined when no key is present", () => {
    expect(extractUserKey(req({}))).toBeUndefined();
  });
  it("prefers Authorization over header and query", () => {
    expect(extractUserKey(req({ auth: "Bearer ko_A", xkey: "ko_B", qs: "api_key=ko_C" }))).toBe("ko_A");
  });
});

describe("resolveApiKey (fallback-key vulnerability fix)", () => {
  it("returns the user key when present", () => {
    expect(resolveApiKey("ko_live_user")).toBe("ko_live_user");
  });
  it("returns empty string when no user key (-> demo mode, NOT a deployment key)", () => {
    expect(resolveApiKey(undefined)).toBe("");
    expect(resolveApiKey("")).toBe("");
  });
});

describe("keyTransport (warn on key-in-URL)", () => {
  it("header transport for Authorization Bearer", () => {
    expect(keyTransport(req({ auth: "Bearer ko_live_abc" }))).toBe("header");
  });
  it("header transport for x-meigu-api-key", () => {
    expect(keyTransport(req({ xkey: "ko_live_abc" }))).toBe("header");
  });
  it("query transport for ?api_key= (discouraged)", () => {
    expect(keyTransport(req({ qs: "api_key=ko_live_q" }))).toBe("query");
  });
  it("query transport for ?key=", () => {
    expect(keyTransport(req({ qs: "key=ko_live_k" }))).toBe("query");
  });
  it("none when no key present", () => {
    expect(keyTransport(req({}))).toBe("none");
  });
  it("prefers header over query when both supplied", () => {
    expect(keyTransport(req({ auth: "Bearer ko_A", qs: "api_key=ko_C" }))).toBe("header");
  });
});
