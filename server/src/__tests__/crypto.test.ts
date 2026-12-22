import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock ONLY the transport. Spreading importActual keeps the module's real
// constants (KO_FETCH_TIMEOUT_MS) and classes (KoTimeoutError) in place: a
// factory that lists exports by hand silently yields `undefined` for any new
// one, which is how the internal#127 timeout constant first read as undefined
// inside filings.ts and made a declared upstream leg vanish from this gate.
vi.mock("../ko-fetch.js", async () => ({
  ...(await vi.importActual<typeof import("../ko-fetch.js")>("../ko-fetch.js")),
  koFetch: vi.fn(),
}));
import { koFetch } from "../ko-fetch.js";
import { registerCryptoTools } from "../tools/crypto.js";
import { makeFakeServer, textOf } from "./helpers.js";

const config = { baseUrl: "https://api.meigu.io", apiKey: "" };
const mock = vi.mocked(koFetch);

function tools() {
  const { server, tools } = makeFakeServer();
  registerCryptoTools(server, config);
  return tools;
}

beforeEach(() => mock.mockReset());

describe("get_crypto_exposure", () => {
  it("proxies /crypto/exposure-summary and renders complex + per-ETF table", async () => {
    mock.mockResolvedValue({
      complex: { total_usd: 16058608240, qoq_change: -3034047728, products: 11 },
      products: [{ product_ticker: "IBIT", product_name: "iShares Bitcoin Trust ETF", sponsor: "BlackRock", holders: "1456", total_usd: "9184839201", prev_usd: "10597896632", qoq_change: "-1413057431" }],
    });
    const t = tools().get("get_crypto_exposure")!;
    const out = textOf(await t.handler({}));
    expect(mock.mock.calls[0][1]).toBe("/api/v1/crypto/exposure-summary");
    expect(out).toContain("$16.06B");      // complex total (number)
    expect(out).toContain("IBIT");
    expect(out).toContain("$9.18B");        // per-ETF total (string coerced)
    expect(out).toContain("BlackRock");
  });
});

describe("get_crypto_holders", () => {
  it("proxies /crypto/institutional-holders, coerces string USD, passes product filter", async () => {
    mock.mockResolvedValue({
      product: "IBIT", page: 1, per_page: 50, total_count: 1456,
      holders: [{ cik: "1512857", name: "Brevan Howard Capital Management LP", slug: "x", total_usd: "933789955", prev_usd: "923865255", qoq_value_change: "9924700", product_count: "1", products: ["IBIT"], rank: 1 }],
    });
    const t = tools().get("get_crypto_holders")!;
    const out = textOf(await t.handler({ product: "ibit", page: 1, limit: 50 }));
    expect(mock.mock.calls[0][1]).toBe("/api/v1/crypto/institutional-holders");
    expect(mock.mock.calls[0][2]).toMatchObject({ product: "IBIT", page: 1, per_page: 50 });
    expect(out).toContain("Brevan Howard");
    expect(out).toContain("$933.79M");      // string "933789955" coerced via Number
    expect(out).toContain("1512857");
  });

  it("renders an empty-but-valid message when there are no holders", async () => {
    mock.mockResolvedValue({ total_count: 0, holders: [] });
    const t = tools().get("get_crypto_holders")!;
    const out = textOf(await t.handler({}));
    expect(out).toMatch(/no institutional holders/i);
  });
});

describe("get_crypto_holder", () => {
  it("proxies /crypto/holder/:cik and renders positions", async () => {
    mock.mockResolvedValue({
      institution: { cik: "1512857", name: "Brevan Howard Capital Management LP", slug: "x", latest_quarter: "2026-03-31", total_usd: 933789955, qoq_change: 9924700, products: 1, portfolio_weight_pct: 8.26, rank: 1, total_holders: 1992 },
      positions: [{ product_ticker: "IBIT", product_name: "iShares Bitcoin Trust ETF", sponsor: "BlackRock", shares_held: "24304788", usd_value: "933789955", prev_usd_value: "923865255", qoq_value_change: "9924700", share_change: "5697230", action: "ADDED", portfolio_weight_pct: 8.26 }],
      history: [],
    });
    const t = tools().get("get_crypto_holder")!;
    const out = textOf(await t.handler({ institution: "1512857" }));
    expect(mock.mock.calls[0][1]).toBe("/api/v1/crypto/holder/1512857");
    expect(out).toContain("Brevan Howard");
    expect(out).toContain("IBIT");
    expect(out).toContain("ADDED");
  });

  it("a name that matches nothing is 'not found' only after a successful lookup", async () => {
    mock.mockResolvedValueOnce([]); // /institutions?search= answered: zero matches
    const t = tools().get("get_crypto_holder")!;
    const r = await t.handler({ institution: "not-a-cik" });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][1]).toBe("/api/v1/institutions");
    expect(textOf(r)).toMatch(/numeric CIK/i);
    expect(r.structuredContent).toMatchObject({ cik: null, positions: [] });
  });

  it("accepts the explicit 'CIK <digits>' form without a lookup", async () => {
    mock.mockResolvedValue({ institution: { cik: "1512857" }, positions: [], history: [] });
    const t = tools().get("get_crypto_holder")!;
    await t.handler({ institution: "CIK 1512857" });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][1]).toBe("/api/v1/crypto/holder/1512857");
  });

  it("digits inside a name are not a CIK: 'Point72 Asset Management' resolves by name, never /holder/72", async () => {
    mock
      .mockResolvedValueOnce([{ cik: "1603466", name: "Point72 Asset Management, L.P.", slug: "point72-asset-management" }])
      .mockResolvedValueOnce({ institution: { cik: "1603466", name: "Point72 Asset Management, L.P." }, positions: [], history: [] });
    const t = tools().get("get_crypto_holder")!;
    const out = textOf(await t.handler({ institution: "Point72 Asset Management" }));
    expect(mock.mock.calls[0][1]).toBe("/api/v1/institutions");
    expect(mock.mock.calls[0][2]).toMatchObject({ search: "Point72 Asset Management" });
    expect(mock.mock.calls[1][1]).toBe("/api/v1/crypto/holder/1603466");
    expect(mock.mock.calls.map((c) => c[1])).not.toContain("/api/v1/crypto/holder/72");
    expect(out).toContain("Interpreted \"Point72 Asset Management\" as Point72 Asset Management, L.P. (CIK 1603466)");
  });

  it("a slug is looked up by name (the holder route takes only a CIK), not stripped to its digits", async () => {
    mock
      .mockResolvedValueOnce([{ cik: "1603466", name: "Point72 Asset Management, L.P.", slug: "point72-asset-management" }])
      .mockResolvedValueOnce({ institution: { cik: "1603466" }, positions: [], history: [] });
    const t = tools().get("get_crypto_holder")!;
    await t.handler({ institution: "point72-asset-management" });
    expect(mock.mock.calls[0][1]).toBe("/api/v1/institutions");
    expect(mock.mock.calls[1][1]).toBe("/api/v1/crypto/holder/1603466");
  });
});
