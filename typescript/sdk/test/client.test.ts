import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthenticationError,
  BadRequestError,
  KoClient,
  MeiguClient,
  MeiguError,
  NotFoundError,
  PlanRequiredError,
  RateLimitError,
  ServerError,
  VERSION,
} from "../src/index.js";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function mockFetch(...outcomes: Array<Response | Error>) {
  const calls: RecordedCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), init: init ?? {} });
    const next = outcomes.shift();
    if (!next) throw new Error("mockFetch: no more outcomes queued");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const OK = { data: [{ id: 1 }], meta: { total_count: 1, page: 1, per_page: 50, query_time_ms: 3 } };

beforeEach(() => {
  for (const name of ["API_KEY", "API_URL"]) {
    delete process.env[`MEIGU_${name}`];
    delete process.env[`KO_${name}`];
  }
});

afterEach(() => {
  for (const name of ["API_KEY", "API_URL"]) {
    delete process.env[`MEIGU_${name}`];
    delete process.env[`KO_${name}`];
  }
});

describe("envelope parsing and rows normalization", () => {
  it("returns data/meta and rows=data when data is an array", async () => {
    const { fn } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.institutions.list();
    expect(res.data).toEqual([{ id: 1 }]);
    expect(res.rows).toEqual([{ id: 1 }]);
    expect(res.meta.total_count).toBe(1);
    expect(res.truncated).toBe(false);
  });

  it("normalizes double-nested data.data (stock-holders shape)", async () => {
    const body = { data: { summary: { holders: 2 }, data: [{ cik: "1" }, { cik: "2" }] }, meta: {} };
    const { fn } = mockFetch(jsonResponse(body));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.holders("nvda");
    expect(res.rows).toEqual([{ cik: "1" }, { cik: "2" }]);
    expect((res.data as { summary: { holders: number } }).summary.holders).toBe(2);
  });

  it("wraps plain-object data as [data] (financials historical shape)", async () => {
    const body = { data: { revenue: { "2025": 1 } }, meta: {} };
    const { fn } = mockFetch(jsonResponse(body));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.financialsHistory("NVDA");
    expect(res.rows).toEqual([{ revenue: { "2025": 1 } }]);
    expect(res.data).toEqual({ revenue: { "2025": 1 } });
  });

  it("extracts the single array-valued property (crypto holders / activity / by-company shapes)", async () => {
    const body = { data: { summary: { total: 2 }, holders: [{ cik: "1" }, { cik: "2" }] }, meta: {} };
    const { fn } = mockFetch(jsonResponse(body));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.crypto.holders();
    expect(res.rows).toEqual([{ cik: "1" }, { cik: "2" }]);
  });

  it("prefers data.data over the single-array-key rule", async () => {
    const body = { data: { data: [1, 2], meta_info: "x" }, meta: {} };
    const { fn } = mockFetch(jsonResponse(body));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.holders("NVDA");
    expect(res.rows).toEqual([1, 2]);
  });

  it("wraps objects with multiple array-valued properties as [data]", async () => {
    const payload = { adds: [1], drops: [2] };
    const { fn } = mockFetch(jsonResponse({ data: payload, meta: {} }));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.activity("NVDA");
    expect(res.rows).toEqual([payload]);
  });

  it("wraps non-object data as [data]", async () => {
    const { fn } = mockFetch(jsonResponse({ data: 42, meta: {} }));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.get("/api/v1/anything");
    expect(res.rows).toEqual([42]);
  });

  it("throws INVALID_RESPONSE when a 2xx body has no data property", async () => {
    const { fn } = mockFetch(jsonResponse({ meta: { page: 1 } }));
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MeiguError);
    expect(err).toMatchObject({ code: "INVALID_RESPONSE", status: 200 });
    expect((err as MeiguError).message).toMatch(/"data"/);
  });

  it("surfaces plan truncation via truncated flag and meta", async () => {
    const body = {
      data: [1, 2, 3],
      meta: { truncated: true, showing: 3, total_available: 500, upgrade_hint: "Upgrade to Pro" },
    };
    const { fn } = mockFetch(jsonResponse(body));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.congress.trades();
    expect(res.truncated).toBe(true);
    expect(res.meta.showing).toBe(3);
    expect(res.meta.total_available).toBe(500);
  });
});

describe("auth and demo mode", () => {
  it("appends demo=true when no API key is configured", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.stocks.list();
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get("demo")).toBe("true");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it("sends Authorization Bearer header and no demo param when key is set", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ apiKey: "ko_live_test123", fetch: fn });
    await meigu.stocks.list();
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get("demo")).toBeNull();
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer ko_live_test123");
  });

  it("defaults apiKey from MEIGU_API_KEY env var", async () => {
    process.env.MEIGU_API_KEY = "ko_live_from_env";
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.search("nvidia");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer ko_live_from_env");
  });

  it("still reads the former KO_ env vars, and prefers the new ones", async () => {
    process.env.KO_API_KEY = "ko_live_old";
    process.env.KO_API_URL = "https://old.example.com";
    const { fn, calls } = mockFetch(jsonResponse(OK), jsonResponse(OK));
    await new KoClient({ fetch: fn }).search("nvidia");
    process.env.MEIGU_API_KEY = "ko_live_new";
    process.env.MEIGU_API_URL = "https://new.example.com";
    await new MeiguClient({ fetch: fn }).search("nvidia");
    const seen = calls.map((c) => [new URL(c.url).origin, (c.init.headers as Record<string, string>).Authorization]);
    expect(seen).toEqual([
      ["https://old.example.com", "Bearer ko_live_old"],
      ["https://new.example.com", "Bearer ko_live_new"],
    ]);
  });

  it("always sends the X-Ko-Client version header", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.stocks.list();
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["X-Ko-Client"]).toBe(`meigu-sdk-js/${VERSION}`);
  });
});

describe("error mapping", () => {
  const errBody = (code: string, message: string) => ({ error: { code, message } });

  it("maps 401 to AuthenticationError with API code", async () => {
    const { fn } = mockFetch(jsonResponse(errBody("INVALID_API_KEY", "bad key"), { status: 401 }));
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthenticationError);
    expect(err).toMatchObject({ status: 401, code: "INVALID_API_KEY", message: "bad key" });
  });

  it("maps 403 to PlanRequiredError", async () => {
    const { fn } = mockFetch(jsonResponse(errBody("PLAN_REQUIRED", "Pro plan required"), { status: 403 }));
    const meigu = new MeiguClient({ fetch: fn });
    await expect(meigu.macro.treasuryYields()).rejects.toBeInstanceOf(PlanRequiredError);
  });

  it("maps 404 to NotFoundError and does not retry", async () => {
    const { fn } = mockFetch(jsonResponse(errBody("NOT_FOUND", "no such cik"), { status: 404 }));
    const meigu = new MeiguClient({ fetch: fn });
    await expect(meigu.institutions.get("0")).rejects.toBeInstanceOf(NotFoundError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("maps 429 to RateLimitError with retryAfter and does not retry", async () => {
    const res = jsonResponse(errBody("RATE_LIMIT_EXCEEDED", "slow down"), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "7" },
    });
    const { fn } = mockFetch(res);
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(7);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("maps 400 to BadRequestError", async () => {
    const { fn } = mockFetch(jsonResponse(errBody("INVALID_QUARTER", "bad quarter"), { status: 400 }));
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.institutions.holdings("123", { quarter: "nope" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestError);
    expect(err).toMatchObject({ code: "INVALID_QUARTER" });
  });

  it("maps 500 with a non-JSON body to ServerError with fallback code", async () => {
    const { fn } = mockFetch(new Response("<html>oops</html>", { status: 500 }));
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerError);
    expect(err).toMatchObject({ status: 500, code: "INTERNAL_ERROR" });
  });

  it("parses the flat docs-style error shape {error: CODE, message}", async () => {
    const { fn } = mockFetch(
      jsonResponse({ error: "NOT_FOUND", message: "institution not found" }, { status: 404 }),
    );
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.institutions.get("999").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err).toMatchObject({ code: "NOT_FOUND", message: "institution not found" });
  });

  it("treats an empty Retry-After header as undefined", async () => {
    const res = jsonResponse({ error: { code: "RATE_LIMIT_EXCEEDED", message: "slow down" } }, {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "" },
    });
    const { fn } = mockFetch(res);
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBeUndefined();
  });

  it("ignores non-digit Retry-After values (HTTP-date form)", async () => {
    const res = jsonResponse({ error: { code: "RATE_LIMIT_EXCEEDED", message: "slow down" } }, {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" },
    });
    const { fn } = mockFetch(res);
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect((err as RateLimitError).retryAfter).toBeUndefined();
  });
});

describe("retries and timeout", () => {
  it("retries a 503 and succeeds on the next attempt", async () => {
    const { fn } = mockFetch(
      new Response("unavailable", { status: 503 }),
      jsonResponse(OK),
    );
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("retries a network error and succeeds", async () => {
    const { fn } = mockFetch(new TypeError("fetch failed"), jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("exhausts retries on persistent 503 and throws ServerError", async () => {
    const { fn } = mockFetch(
      new Response("down", { status: 503 }),
      new Response("down", { status: 503 }),
      new Response("down", { status: 503 }),
    );
    const meigu = new MeiguClient({ fetch: fn, maxRetries: 2 });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerError);
    expect(err).toMatchObject({ status: 503, code: "SERVICE_UNAVAILABLE" });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("aborts via timeout and throws a TIMEOUT MeiguError when retries are exhausted", async () => {
    let attempts = 0;
    const hanging = ((_url: RequestInfo | URL, init?: RequestInit) => {
      attempts++;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted", "AbortError")),
        );
      });
    }) as unknown as typeof fetch;
    const meigu = new MeiguClient({ fetch: hanging, timeoutMs: 20, maxRetries: 1 });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MeiguError);
    expect(err).toMatchObject({ status: 0, code: "TIMEOUT" });
    expect(attempts).toBe(2); // timeouts are retried like network errors
  });

  it("retries a timeout and succeeds on the next attempt", async () => {
    let attempts = 0;
    const flaky = ((_url: RequestInfo | URL, init?: RequestInit) => {
      attempts++;
      if (attempts === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("The operation was aborted", "AbortError")),
          );
        });
      }
      return Promise.resolve(jsonResponse(OK));
    }) as unknown as typeof fetch;
    const meigu = new MeiguClient({ fetch: flaky, timeoutMs: 20, maxRetries: 1 });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
    expect(attempts).toBe(2);
  });

  it("does not retry non-network TypeErrors and wraps them in MeiguError", async () => {
    const { fn } = mockFetch(new TypeError("Headers.append: 'ko_live_\\n' is an invalid header value"));
    const meigu = new MeiguClient({ fetch: fn });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MeiguError);
    expect(err).toMatchObject({ status: 0, code: "REQUEST_ERROR" });
    expect((err as MeiguError).message).toContain("invalid header value");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  /**
   * Headers arrive, then the body stalls forever. fetch() has resolved, so a
   * timeout that only wraps fetch() never fires and response.json() hangs.
   * The stream ignores everything but cancel(): it is the body-read path, not
   * the fetch signal, that must give up.
   */
  function headersThenStall(status = 200): Response {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"data": ['));
      },
    });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  }

  it("times out a success body that stalls after the headers", async () => {
    const { fn } = mockFetch(headersThenStall());
    const meigu = new MeiguClient({ fetch: fn, timeoutMs: 30, maxRetries: 0 });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MeiguError);
    expect(err).toMatchObject({ status: 0, code: "TIMEOUT" });
  }, 2000); // a hang fails here in 2s instead of running to the suite default

  it("times out an error body that stalls after the headers", async () => {
    const { fn } = mockFetch(headersThenStall(400));
    const meigu = new MeiguClient({ fetch: fn, timeoutMs: 30, maxRetries: 0 });
    const err = await meigu.stocks.list().catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 0, code: "TIMEOUT" });
  }, 2000);

  it("retries a stalled body like any other timeout and succeeds", async () => {
    const { fn } = mockFetch(headersThenStall(), jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn, timeoutMs: 30, maxRetries: 1 });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(2);
  }, 2000);

  it("does not abort a body that finishes inside the budget", async () => {
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        await new Promise((r) => setTimeout(r, 5));
        c.enqueue(new TextEncoder().encode(JSON.stringify(OK)));
        c.close();
      },
    });
    const { fn } = mockFetch(new Response(body, { status: 200 }));
    const meigu = new MeiguClient({ fetch: fn, timeoutMs: 1000, maxRetries: 0 });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
  });

  it("cancels the response body before retrying a retryable status", async () => {
    const first = new Response("gateway down", { status: 503 });
    const cancelSpy = vi.spyOn(first.body!, "cancel");
    const { fn } = mockFetch(first, jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    const res = await meigu.stocks.list();
    expect(res.rows).toHaveLength(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });
});

describe("URL building and query serialization", () => {
  it("maps camelCase options to snake_case params and skips undefined", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.institutions.holdings("1067983", {
      perPage: 50,
      tradesOnly: true,
      page: 2,
      quarter: undefined,
    });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/api/v1/holdings/1067983");
    expect(url.searchParams.get("per_page")).toBe("50");
    expect(url.searchParams.get("trades_only")).toBe("true");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.has("quarter")).toBe(false);
    expect(url.searchParams.has("perPage")).toBe(false);
  });

  it("uppercases tickers in paths and maps date range params", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.stocks.price("nvda", { startDate: "2026-01-01", endDate: "2026-02-01" });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/api/v1/stock-price/NVDA");
    expect(url.searchParams.get("start_date")).toBe("2026-01-01");
    expect(url.searchParams.get("end_date")).toBe("2026-02-01");
  });

  it("respects baseUrl override and strips trailing slash", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ baseUrl: "https://staging.meigu.io/", fetch: fn });
    await meigu.search("tesla", { limit: 3 });
    const url = new URL(calls[0]!.url);
    expect(url.origin).toBe("https://staging.meigu.io");
    expect(url.pathname).toBe("/api/v1/search");
    expect(url.searchParams.get("q")).toBe("tesla");
    expect(url.searchParams.get("limit")).toBe("3");
  });

  it("congress.trades sends no party param (the API has no party filter; option removed)", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    // @ts-expect-error -- `party` was removed from CongressTradesOptions
    await meigu.congress.trades({ ticker: "NVDA", chamber: "senate", party: "D" });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/api/v1/congress-trades");
    expect(url.searchParams.get("chamber")).toBe("senate");
    expect(url.searchParams.has("party")).toBe(false);
  });

  it("macro.financialStress serializes page/perPage", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.macro.financialStress({ days: 365, seriesName: "OFR FSI", page: 3, perPage: 200 });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/api/v1/stress/ofr");
    expect(url.searchParams.get("days")).toBe("365");
    expect(url.searchParams.get("series_name")).toBe("OFR FSI");
    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("per_page")).toBe("200");
  });

  it("eu.* builds the /api/v1/eu paths (lower-cased market, encoded issuer id) and maps perPage/issuer", async () => {
    const { fn, calls } = mockFetch(
      jsonResponse(OK), jsonResponse(OK), jsonResponse(OK), jsonResponse(OK), jsonResponse(OK), jsonResponse(OK),
    );
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.eu.markets();
    await meigu.eu.insiderDealings("SE", { issuer: "lei:549300UINV5RINHGMG07", page: 2, perPage: 25 });
    await meigu.eu.majorHoldings("nl");
    await meigu.eu.shortPositions("dk");
    await meigu.eu.annualReports("uk", { page: 3 });
    await meigu.eu.issuer("se", "co:kvk:33216172");
    const urls = calls.map((c) => new URL(c.url));
    expect(urls.map((u) => u.pathname)).toEqual([
      "/api/v1/eu/markets",
      "/api/v1/eu/se/insider-dealings",
      "/api/v1/eu/nl/major-holdings",
      "/api/v1/eu/dk/short-positions",
      "/api/v1/eu/uk/annual-reports",
      "/api/v1/eu/se/issuers/co%3Akvk%3A33216172",
    ]);
    expect(urls[1]!.searchParams.get("issuer")).toBe("lei:549300UINV5RINHGMG07");
    expect(urls[1]!.searchParams.get("page")).toBe("2");
    expect(urls[1]!.searchParams.get("per_page")).toBe("25");
    expect(urls[2]!.searchParams.has("issuer")).toBe(false);
  });

  it("eu: a pending market surfaces as NotFoundError carrying DATASET_NOT_LIVE", async () => {
    const { fn } = mockFetch(jsonResponse(
      { error: { code: "DATASET_NOT_LIVE", message: "insider-dealings for SE is not live yet", details: { status: "pending" } } },
      { status: 404 },
    ));
    const meigu = new MeiguClient({ fetch: fn });
    const e = await meigu.eu.insiderDealings("se").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NotFoundError);
    expect((e as MeiguError).code).toBe("DATASET_NOT_LIVE");
    expect((e as MeiguError).details).toEqual({ status: "pending" });
  });

  it("errors expose the API's error.details object (e.g. the covered markets list)", async () => {
    const { fn } = mockFetch(jsonResponse(
      { error: { code: "COUNTRY_NOT_COVERED", message: "fr is not covered", details: { covered: ["se", "nl", "dk", "uk"] } } },
      { status: 404 },
    ));
    const meigu = new MeiguClient({ fetch: fn });
    const e = await meigu.eu.markets().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NotFoundError);
    expect((e as MeiguError).details).toEqual({ covered: ["se", "nl", "dk", "uk"] });
  });

  // Mirror of python test_error_details_on_rate_limit: details reach the RateLimitError subclass too.
  it("a 429 carries error.details alongside retryAfter", async () => {
    const { fn } = mockFetch(jsonResponse(
      { error: { code: "RATE_LIMIT_EXCEEDED", message: "q", details: { limit: 200 } } },
      { status: 429, headers: { "content-type": "application/json", "retry-after": "5" } },
    ));
    const e = await new MeiguClient({ fetch: fn }).search("x").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(RateLimitError);
    expect((e as RateLimitError).details).toEqual({ limit: 200 });
    expect((e as RateLimitError).retryAfter).toBe(5);
    expect((e as RateLimitError).code).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("errors leave details undefined when the body has none or it is not an object", async () => {
    for (const body of [
      { error: { code: "NOT_FOUND", message: "nope" } },
      { error: { code: "NOT_FOUND", message: "nope", details: ["x"] } },
      { error: { code: "NOT_FOUND", message: "nope", details: "x" } },
      { error: "NOT_FOUND", message: "flat shape" },
    ]) {
      const { fn } = mockFetch(jsonResponse(body, { status: 404 }));
      const e = await new MeiguClient({ fetch: fn }).eu.markets().catch((x: unknown) => x);
      expect(e).toBeInstanceOf(NotFoundError);
      expect((e as MeiguError).details).toBeUndefined();
    }
  });

  it("exposes get() as a raw escape hatch", async () => {
    const { fn, calls } = mockFetch(jsonResponse(OK));
    const meigu = new MeiguClient({ fetch: fn });
    await meigu.get("/api/v1/insider-trades", { ticker: "NVDA", per_page: 5, role: null });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/api/v1/insider-trades");
    expect(url.searchParams.get("per_page")).toBe("5");
    expect(url.searchParams.has("role")).toBe(false);
  });
});
