import { errorFromResponse, MeiguError } from "./errors.js";
import type {
  ApiResult,
  GovWindowOptions,
  GovTransactionsOptions,
  GovSearchOptions,
  GovCompaniesOptions,
  GovSummary,
  GovAction,
  GovFeedAction,
  GovCompany,
  GovCoverage,
  GovTransactionsMeta,

  CongressTradesOptions,
  CryptoHoldersOptions,
  EconomicIndicatorsOptions,
  FedRatesOptions,
  FilingShareOptions,
  FilingsListOptions,
  FinancialStressOptions,
  Form144ListOptions,
  FtdOptions,
  HoldingsOptions,
  InsiderTradesOptions,
  InsiderTransactionsOptions,
  InstitutionsListOptions,
  MeiguClientOptions,
  Meta,
  PageOptions,
  QueryParams,
  RegShoOptions,
  SearchOptions,
  StockActivityOptions,
  StockHoldersOptions,
  StockPriceOptions,
  StocksListOptions,
  TreasuryYieldsOptions,
  EuCountry,
  EuListOptions,
} from "./types.js";
import { VERSION } from "./version.js";

const DEFAULT_BASE_URL = "https://api.meigu.io";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

/** `MEIGU_<name>`, else the former `KO_<name>`. Empty counts as unset. */
function envVar(name: string): string | undefined {
  // Guard: process is undefined in browsers / edge workers.
  if (typeof process === "undefined" || !process.env) return undefined;
  return process.env[`MEIGU_${name}`] || process.env[`KO_${name}`] || undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

/** Map a response to a result or a typed error. Runs inside the request timeout. */
async function parseResult<T>(response: Response): Promise<ApiResult<T>> {
  if (!response.ok) throw await errorFromResponse(response);

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new MeiguError("meigu.io API returned a non-JSON success body", {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }

  if (raw === null || typeof raw !== "object" || !("data" in raw)) {
    throw new MeiguError('meigu.io API returned a success body without a "data" property', {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }

  const body = raw as { data: T; meta?: Meta };
  const meta: Meta = body.meta ?? {};
  return {
    data: body.data,
    meta,
    rows: normalizeRows(body.data),
    truncated: meta.truncated === true,
  };
}

/**
 * Settle with `work`, or reject with an AbortError as soon as `signal` aborts --
 * whichever comes first. `fetch()` resolving only means the HEADERS arrived; a
 * body that then stalls would leave `response.json()` pending forever unless the
 * request timeout also governs body consumption. On abort, a real fetch tears the
 * body down through the (same, now aborted) request signal; the cancel() here is
 * a best-effort release for a body nobody has started reading.
 */
function untilAborted<R>(work: Promise<R>, signal: AbortSignal, response: Response): Promise<R> {
  return new Promise<R>((resolve, reject) => {
    const onAbort = () => {
      response.body?.cancel().catch(() => undefined);
      reject(new DOMException("The operation was aborted", "AbortError"));
    };
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/** Uppercase + URL-encode a ticker path segment. */
function tick(ticker: string): string {
  return encodeURIComponent(ticker.toUpperCase());
}

function seg(value: string): string {
  return encodeURIComponent(value);
}

const NETWORKISH_MESSAGE = /fetch failed|network|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|socket|terminated/i;

// Only fetch's own connectivity failures are retryable; other TypeErrors
// (e.g. an invalid header value from a malformed API key) are programmer errors.
function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && NETWORKISH_MESSAGE.test(err.message);
}

/**
 * Deterministic rows extraction (matches the Python SDK):
 * (a) `data` is an array -> `data`;
 * (b) `data.data` is an array -> `data.data`;
 * (c) `data` is an object with exactly one array-valued property -> that array;
 * (d) otherwise -> `[data]`.
 */
function normalizeRows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data !== null && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data;
    const arrays = Object.values(record).filter((value): value is unknown[] => Array.isArray(value));
    if (arrays.length === 1) return arrays[0]!;
  }
  return [data];
}

/**
 * Typed client for the meigu.io financial data API.
 *
 * Zero runtime dependencies; works in Node 18+, browsers and edge workers.
 *
 * @example
 * ```ts
 * import { MeiguClient } from "meigu-sdk";
 *
 * const meigu = new MeiguClient(); // uses MEIGU_API_KEY env var, else demo mode
 * const { rows } = await meigu.institutions.list({ search: "berkshire" });
 * ```
 */
export class MeiguClient {
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: MeiguClientOptions = {}) {
    this.apiKey = options.apiKey ?? envVar("API_KEY");
    this.baseUrl = (options.baseUrl ?? envVar("API_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    // Bind to globalThis: calling an unbound `fetch` throws "Illegal invocation" in browsers.
    this.fetchImpl = (options.fetch ?? globalThis.fetch).bind(globalThis);
  }

  /**
   * Escape hatch: GET any meigu.io API path with raw query parameters.
   * Handles auth, demo mode, retries, timeout and envelope parsing.
   *
   * @example
   * ```ts
   * const res = await meigu.get("/api/v1/institutions", { search: "bridgewater", per_page: 5 });
   * console.log(res.rows.length, res.meta.total_count);
   * ```
   */
  async get<T = unknown>(path: string, params?: QueryParams): Promise<ApiResult<T>> {
    const url = this.buildUrl(path, params);
    return this.requestWithRetry(url, (response) => parseResult<T>(response));
  }

  private buildUrl(path: string, params?: QueryParams): string {
    const url = new URL(this.baseUrl + (path.startsWith("/") ? path : `/${path}`));
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null) continue;
        url.searchParams.set(key, String(value));
      }
    }
    if (!this.apiKey) url.searchParams.set("demo", "true");
    return url.toString();
  }

  /**
   * One timeout per attempt, covering the WHOLE attempt: connect, headers and
   * body consumption (`consume`, which parses success and error bodies alike).
   * A server that sends headers and then stalls the body is a timeout, not a
   * hang.
   */
  private async requestWithRetry<R>(url: string, consume: (response: Response) => Promise<R>): Promise<R> {
    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < this.maxRetries;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      (timer as { unref?: () => void }).unref?.();
      try {
        const response = await this.doFetch(url, controller.signal);
        if (RETRYABLE_STATUSES.has(response.status) && canRetry) {
          clearTimeout(timer);
          // Consume the discarded body so the connection can be reused.
          await response.body?.cancel().catch(() => undefined);
          await sleep(250 * 2 ** attempt);
          continue;
        }
        return await untilAborted(consume(response), controller.signal, response);
      } catch (err) {
        if (err instanceof MeiguError) throw err;
        // We accept no caller-provided signals, so every abort is our own timeout.
        if (isAbortError(err)) {
          if (canRetry) {
            await sleep(250 * 2 ** attempt);
            continue;
          }
          throw new MeiguError(`Request timed out after ${this.timeoutMs}ms`, {
            status: 0,
            code: "TIMEOUT",
          });
        }
        if (isNetworkError(err)) {
          if (canRetry) {
            await sleep(250 * 2 ** attempt);
            continue;
          }
          throw new MeiguError(`Network error calling meigu.io API: ${(err as Error).message}`, {
            status: 0,
            code: "NETWORK_ERROR",
          });
        }
        const message = err instanceof Error ? err.message : String(err);
        throw new MeiguError(`Request failed: ${message}`, {
          status: 0,
          code: "REQUEST_ERROR",
        });
      } finally {
        clearTimeout(timer);
      }
    }
  }

  private async doFetch(url: string, signal: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      // User-Agent is forbidden in browsers; a custom header is safe everywhere. The header
      // keeps its name: the API's CORS preflight allows exactly this one.
      "X-Ko-Client": `meigu-sdk-js/${VERSION}`,
    };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    return this.fetchImpl(url, { headers, signal });
  }

  /**
   * Full-text search across institutions, stocks, insiders and congress members.
   *
   * @example
   * ```ts
   * const { rows } = await meigu.search("nvidia", { limit: 5 });
   * ```
   */
  search<T = unknown>(query: string, options: SearchOptions = {}): Promise<ApiResult<T>> {
    return this.get<T>("/api/v1/search", { q: query, limit: options.limit });
  }

  /** 13F institutional managers. */
  readonly institutions = {
    /**
     * List 13F institutions, filterable by name search and category.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.institutions.list({ search: "bridgewater", perPage: 10 });
     * ```
     */
    list: <T = unknown>(options: InstitutionsListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/institutions", {
        search: options.search,
        category: options.category,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Institution profile by CIK.
     *
     * @example
     * ```ts
     * const { data } = await meigu.institutions.get("1067983"); // Berkshire Hathaway
     * ```
     */
    get: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/institutions/${seg(cik)}`),

    /**
     * 13F holdings for an institution. Defaults to the latest quarter.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.institutions.holdings("1067983", { ticker: "AAPL", scope: "all" });
     * ```
     */
    holdings: <T = unknown>(cik: string, options: HoldingsOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/holdings/${seg(cik)}`, {
        quarter: options.quarter,
        ticker: options.ticker,
        action: options.action,
        scope: options.scope,
        page: options.page,
        per_page: options.perPage,
        include: options.include,
        trades_only: options.tradesOnly,
      }),

    /**
     * Available filing quarters for an institution.
     * Returns `{ quarters: [...], latest_quarter }` in `data`; `rows` surfaces the quarters array.
     *
     * @example
     * ```ts
     * const { data, rows } = await meigu.institutions.quarters("1067983");
     * ```
     */
    quarters: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/holdings/${seg(cik)}`, { type: "quarters" }),

    /**
     * Quarter-over-quarter buy/sell activity for an institution.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.institutions.activity("1067983");
     * ```
     */
    activity: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/institution-activity/${seg(cik)}`),

    /**
     * Institutions with a similar strategy profile (label-based).
     *
     * @example
     * ```ts
     * const { rows } = await meigu.institutions.similar("1067983");
     * ```
     */
    similar: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/institutions/${seg(cik)}/similar`),
  };

  /** Stock profiles, prices, holders and financials. */
  readonly stocks = {
    /**
     * List stocks, filterable by search and sector.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.stocks.list({ sector: "Technology", perPage: 25 });
     * ```
     */
    list: <T = unknown>(options: StocksListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/stocks", {
        search: options.search,
        sector: options.sector,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Stock profile by ticker (case-insensitive).
     *
     * @example
     * ```ts
     * const { data } = await meigu.stocks.get("NVDA");
     * ```
     */
    get: <T = unknown>(ticker: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stocks/${tick(ticker)}`),

    /**
     * Daily price history.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.stocks.price("NVDA", { days: 30 });
     * ```
     */
    price: <T = unknown>(ticker: string, options: StockPriceOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stock-price/${tick(ticker)}`, {
        days: options.days,
        start_date: options.startDate,
        end_date: options.endDate,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Institutional holders of a stock (13F). Rows live at `data.data`;
     * the SDK surfaces them via `result.rows`.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.stocks.holders("NVDA", { action: "ADDED" });
     * ```
     */
    holders: <T = unknown>(ticker: string, options: StockHoldersOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stock-holders/${tick(ticker)}`, {
        quarter: options.quarter,
        action: options.action,
        type: options.type,
        quarters: options.quarters,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Aggregated institutional activity for a stock across recent quarters.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.stocks.activity("NVDA", { quarters: 8 });
     * ```
     */
    activity: <T = unknown>(ticker: string, options: StockActivityOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stock-holders/${tick(ticker)}`, {
        type: "activity",
        quarters: options.quarters,
      }),

    /**
     * Latest quarterly financials.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.stocks.financials("NVDA");
     * ```
     */
    financials: <T = unknown>(ticker: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stocks/${tick(ticker)}/financials`),

    /**
     * Multi-year financial history. Returns a plain object — read it from `data`
     * (`rows` wraps it as `[data]`).
     *
     * @example
     * ```ts
     * const { data } = await meigu.stocks.financialsHistory("NVDA");
     * ```
     */
    financialsHistory: <T = unknown>(ticker: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/stocks/${tick(ticker)}/financials/historical`),
  };

  /** USAspending prime-contract obligations. Exact decimal strings. Free: 92 days; history: Pro. */
  readonly govContracts = {
    company: (ticker: string, options: GovWindowOptions = {}): Promise<ApiResult<GovSummary>> =>
      this.get(`/api/v1/gov-contracts/${tick(ticker)}`, govParams(options)),
    transactions: (ticker: string, options: GovTransactionsOptions = {}): Promise<ApiResult<GovAction[]> & { meta: GovTransactionsMeta }> =>
      this.get<GovAction[]>(`/api/v1/gov-contracts/${tick(ticker)}/transactions`, {
        ...govParams(options), award_id: options.awardId, award_type: options.awardType, min_amount: options.minAmount,
        sort: options.sort, page: options.page ?? 1, per_page: options.perPage ?? 50,
      }) as Promise<ApiResult<GovAction[]> & { meta: GovTransactionsMeta }>,
    search: (options: GovSearchOptions = {}): Promise<ApiResult<GovFeedAction[]>> =>
      this.get('/api/v1/gov-contracts', {
        ...govParams(options), ticker: options.ticker, recipient: options.recipient, naics: options.naics,
        award_type: options.awardType, min_amount: options.minAmount, sort: options.sort, facets: options.facets,
        page: options.page ?? 1, per_page: options.perPage ?? 50,
      }),
    companies: (options: GovCompaniesOptions = {}): Promise<ApiResult<GovCompany[]>> =>
      this.get('/api/v1/gov-contracts/companies', { ...govParams(options), ticker: options.ticker, sort: options.sort, page: options.page ?? 1, per_page: options.perPage ?? 50 }),
    coverage: (): Promise<ApiResult<GovCoverage[]>> => this.get('/api/v1/gov-contracts/coverage'),
  };

  /** SEC Form 4 insider transactions. */
  readonly insiders = {
    /**
     * Recent insider trades across the market.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.insiders.trades({ ticker: "NVDA", role: "CEO" });
     * ```
     */
    trades: <T = unknown>(options: InsiderTradesOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/insider-trades", {
        ticker: options.ticker,
        role: options.role,
        period: options.period,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Insiders who traded a given company.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.insiders.byCompany("NVDA");
     * ```
     */
    byCompany: <T = unknown>(ticker: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/insider/by-company/${tick(ticker)}`),

    /**
     * Insider profile by CIK.
     *
     * @example
     * ```ts
     * const { data } = await meigu.insiders.get("1548760");
     * ```
     */
    get: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/insider/${seg(cik)}`),

    /**
     * Transactions filed by an insider.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.insiders.transactions("1548760", { side: "buy" });
     * ```
     */
    transactions: <T = unknown>(cik: string, options: InsiderTransactionsOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/insider/${seg(cik)}/transactions`, {
        ticker: options.ticker,
        signal: options.signal,
        side: options.side,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Executive (C-suite) trades for a company.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.insiders.executiveTrades("NVDA");
     * ```
     */
    executiveTrades: <T = unknown>(ticker: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/executive-trades/${tick(ticker)}`),
  };

  /** US congress member stock trading disclosures. */
  readonly congress = {
    /**
     * Congress trades, filterable by ticker, chamber and member name (`search`).
     * There is no party filter: the API does not implement one (the former
     * `party` option was silently ignored and has been removed).
     *
     * @example
     * ```ts
     * const { rows } = await meigu.congress.trades({ ticker: "NVDA", chamber: "senate" });
     * ```
     */
    trades: <T = unknown>(options: CongressTradesOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/congress-trades", {
        ticker: options.ticker,
        chamber: options.chamber,
        search: options.search,
        sort: options.sort,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Trades disclosed by a single member (URL slug, e.g. "nancy-pelosi").
     *
     * @example
     * ```ts
     * const { rows } = await meigu.congress.member("nancy-pelosi", { perPage: 20 });
     * ```
     */
    member: <T = unknown>(slug: string, options: PageOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/congress-trades/${seg(slug)}`, {
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Congress trades in a single stock.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.congress.stock("NVDA");
     * ```
     */
    stock: <T = unknown>(ticker: string, options: PageOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/congress-trades/stock/${tick(ticker)}`, {
        page: options.page,
        per_page: options.perPage,
      }),
  };

  /** Institutional crypto ETF exposure (BTC ETFs et al). */
  readonly crypto = {
    /**
     * Market-wide crypto ETF exposure summary.
     * Returns `{ complex, products: [...] }` in `data`; `rows` surfaces the products array.
     *
     * @example
     * ```ts
     * const { data } = await meigu.crypto.exposureSummary();
     * ```
     */
    exposureSummary: <T = unknown>(): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/crypto/exposure-summary"),

    /**
     * Institutions holding crypto ETF products.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.crypto.holders({ product: "IBIT" });
     * ```
     */
    holders: <T = unknown>(options: CryptoHoldersOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/crypto/institutional-holders", {
        product: options.product,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Crypto ETF positions of a single institution.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.crypto.holder("1067983");
     * ```
     */
    holder: <T = unknown>(cik: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/crypto/holder/${seg(cik)}`),
  };

  /** SEC Form 144 proposed-sale notices. */
  readonly form144 = {
    /**
     * Form 144 notices (planned insider sales).
     *
     * @example
     * ```ts
     * const { rows } = await meigu.form144.list({ ticker: "NVDA" });
     * ```
     */
    list: <T = unknown>(options: Form144ListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/form144-notices", {
        ticker: options.ticker,
        cik: options.cik,
        page: options.page,
        per_page: options.perPage,
      }),
  };

  /** Short-side signals: fails-to-deliver and Reg SHO threshold lists. */
  readonly short = {
    /**
     * SEC fails-to-deliver data.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.short.ftd({ ticker: "GME", days: 90 });
     * ```
     */
    ftd: <T = unknown>(options: FtdOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/sec/ftd", {
        ticker: options.ticker,
        days: options.days,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * Reg SHO threshold list appearances.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.short.regSho({ symbol: "GME" });
     * ```
     */
    regSho: <T = unknown>(options: RegShoOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/reg-sho-threshold", {
        symbol: options.symbol,
        page: options.page,
        per_page: options.perPage,
      }),
  };

  /** Macro-economic series. All macro endpoints require Pro plan or higher. */
  readonly macro = {
    /**
     * US Treasury yield curve history. Requires Pro plan or higher.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.macro.treasuryYields({ days: 90 });
     * ```
     */
    treasuryYields: <T = unknown>(options: TreasuryYieldsOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/treasury/yields", {
        days: options.days,
        from: options.from,
        to: options.to,
      }),

    /**
     * Federal Reserve policy rates. Requires Pro plan or higher.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.macro.fedRates({ series: "EFFR" });
     * ```
     */
    fedRates: <T = unknown>(options: FedRatesOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/fed/rates", {
        days: options.days,
        series: options.series,
      }),

    /**
     * Economic indicators (BLS, Census, FRED...). Requires Pro plan or higher.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.macro.economicIndicators({ category: "employment" });
     * ```
     */
    economicIndicators: <T = unknown>(options: EconomicIndicatorsOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/economic/indicators", {
        category: options.category,
        series_id: options.seriesId,
        days: options.days,
        page: options.page,
        per_page: options.perPage,
      }),

    /**
     * OFR Financial Stress Index. Requires Pro plan or higher.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.macro.financialStress({ days: 365 });
     * ```
     */
    financialStress: <T = unknown>(options: FinancialStressOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>("/api/v1/stress/ofr", {
        days: options.days,
        series_name: options.seriesName,
        page: options.page,
        per_page: options.perPage,
      }),
  };

  /** SEC EDGAR filing gateway (white-labeled source documents). */
  readonly filings = {
    /**
     * List SEC filings for a CIK.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.filings.list("1067983", { form: "13F-HR", limit: 10 });
     * ```
     */
    list: <T = unknown>(cik: string, options: FilingsListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/filings/${seg(cik)}`, {
        form: options.form,
        from: options.from,
        to: options.to,
        limit: options.limit,
      }),

    /**
     * Document index of a single filing.
     *
     * @example
     * ```ts
     * const { data } = await meigu.filings.index("1067983", "0000950123-25-008361");
     * ```
     */
    index: <T = unknown>(cik: string, accession: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/filings/${seg(cik)}/${seg(accession)}`),

    /**
     * Signed shareable link for a filing document (24h validity).
     * Requires a paid plan.
     *
     * @example
     * ```ts
     * const { data } = await meigu.filings.share("1067983", "0000950123-25-008361", { file: "primary" });
     * ```
     */
    share: <T = unknown>(cik: string, accession: string, options: FilingShareOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/filings/${seg(cik)}/${seg(accession)}/share`, {
        file: options.file,
      }),
  };

  /**
   * European market disclosures (Sweden, Netherlands, Denmark, UK). A market is
   * served once meigu.io activates it: until then a dataset answers 404
   * `DATASET_NOT_LIVE` (pending), UK short positions 404 `DATASET_NOT_OFFERED`,
   * and an uncovered market 404 `COUNTRY_NOT_COVERED` -- all as `NotFoundError`
   * with that `code`. Every row carries its source credit (`source.attribution`).
   */
  readonly eu = {
    /**
     * Per market and dataset: `live`, `pending` or `not_offered`, with the latest source date. No key needed.
     *
     * @example
     * ```ts
     * const { data } = await meigu.eu.markets();
     * ```
     */
    markets: <T = unknown>(): Promise<ApiResult<T>> => this.get<T>("/api/v1/eu/markets"),

    /**
     * Insider dealings: transactions by persons discharging managerial responsibilities (MAR art. 19).
     *
     * @example
     * ```ts
     * const { rows } = await meigu.eu.insiderDealings("se", { perPage: 25 });
     * ```
     */
    insiderDealings: <T = unknown>(country: EuCountry, options: EuListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/eu/${euSeg(country)}/insider-dealings`, euList(options)),

    /**
     * Major holdings (voting-rights) notifications.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.eu.majorHoldings("nl", { issuer: "co:kvk:33216172" });
     * ```
     */
    majorHoldings: <T = unknown>(country: EuCountry, options: EuListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/eu/${euSeg(country)}/major-holdings`, euList(options)),

    /**
     * Disclosed net short positions (not offered for the UK).
     *
     * @example
     * ```ts
     * const { rows } = await meigu.eu.shortPositions("se");
     * ```
     */
    shortPositions: <T = unknown>(country: EuCountry, options: EuListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/eu/${euSeg(country)}/short-positions`, euList(options)),

    /**
     * Annual financial report filings, with links to the original report where the source allows.
     *
     * @example
     * ```ts
     * const { rows } = await meigu.eu.annualReports("dk", { page: 2 });
     * ```
     */
    annualReports: <T = unknown>(country: EuCountry, options: EuListOptions = {}): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/eu/${euSeg(country)}/annual-reports`, euList(options)),

    /**
     * One issuer in one market: identity plus its newest rows (up to 100) in every live dataset.
     *
     * @example
     * ```ts
     * const { data } = await meigu.eu.issuer("se", "lei:549300UINV5RINHGMG07");
     * ```
     */
    issuer: <T = unknown>(country: EuCountry, issuer: string): Promise<ApiResult<T>> =>
      this.get<T>(`/api/v1/eu/${euSeg(country)}/issuers/${seg(issuer)}`),
  };
}

/** Lower-case + URL-encode an EU market path segment. */
function euSeg(country: string): string {
  return encodeURIComponent(country.toLowerCase());
}

function euList(options: EuListOptions): QueryParams {
  return { issuer: options.issuer, page: options.page, per_page: options.perPage };
}

function govParams(o: GovWindowOptions): QueryParams {
  return { period: o.period, fiscal_year: o.fiscalYear, from: o.from, to: o.to, agency: o.agency, sub_agency: o.subAgency };
}
