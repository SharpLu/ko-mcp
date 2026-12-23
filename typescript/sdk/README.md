# meigu-sdk

Typed TypeScript client for the [meigu.io](https://meigu.io) financial data API — SEC 13F institutional holdings, insider trades (Form 4), congress trading, crypto ETF exposure, short-side data and macro series.

- Zero runtime dependencies — works on Node 18+, browsers and edge workers (global `fetch`).
- Typed errors, automatic retries (502/503/504 + network errors), request timeout (covers the whole request, including reading the response body).
- Keyless demo mode out of the box; add an API key for full access.

```bash
npm install meigu-sdk
```

## Quick start (demo mode, no key)

```ts
import { MeiguClient } from "meigu-sdk";

const meigu = new MeiguClient(); // no key -> demo mode (capped rows)

const { rows } = await meigu.institutions.list({ search: "berkshire" });
console.log(rows);

const price = await meigu.stocks.price("NVDA", { days: 30 });
console.log(price.rows.length, "days of prices");
```

## With an API key

Set `MEIGU_API_KEY` in the environment (picked up automatically), or pass it explicitly.

```ts
const meigu = new MeiguClient({ apiKey: "ko_live_..." });

const holdings = await meigu.institutions.holdings("1067983", { perPage: 100 });
console.log(holdings.meta.total_count, "positions");
if (holdings.truncated) console.log(holdings.meta.upgrade_hint);

// Every method returns { data, meta, rows, truncated }.
// `rows` is always an array, derived deterministically from `data`:
//   (a) data is an array           -> data
//   (b) data.data is an array      -> data.data   (double-nested endpoints)
//   (c) data has exactly one
//       array-valued property      -> that array  (e.g. data.holders, data.trend)
//   (d) otherwise                  -> [data]      (object payloads, e.g. financials history)
```

## Error handling

```ts
import { MeiguClient, RateLimitError, PlanRequiredError, NotFoundError } from "meigu-sdk";

const meigu = new MeiguClient();
try {
  await meigu.macro.treasuryYields({ days: 90 }); // Pro plan or higher
} catch (err) {
  if (err instanceof PlanRequiredError) console.log("Upgrade needed:", err.message);
  else if (err instanceof RateLimitError) console.log(`Retry in ${err.retryAfter}s`);
  else if (err instanceof NotFoundError) console.log("Not found");
  else throw err;
}
```

## API surface

| Namespace | Methods |
|---|---|
| `meigu.search(q, opts)` | full-text search |
| `meigu.institutions` | `list`, `get`, `holdings`, `quarters`, `activity`, `similar` |
| `meigu.stocks` | `list`, `get`, `price`, `holders`, `activity`, `financials`, `financialsHistory` |
| `meigu.insiders` | `trades`, `byCompany`, `get`, `transactions`, `executiveTrades` |
| `meigu.congress` | `trades`, `member`, `stock` |
| `meigu.crypto` | `exposureSummary`, `holders`, `holder` |
| `meigu.form144` | `list` |
| `meigu.short` | `ftd`, `regSho` |
| `meigu.macro` | `treasuryYields`, `fedRates`, `economicIndicators`, `financialStress` (Pro+) |
| `meigu.filings` | `list`, `index`, `share` (EDGAR gateway) |
| `meigu.eu` | `markets`, `insiderDealings`, `majorHoldings`, `shortPositions`, `annualReports`, `issuer` (SE / NL / DK / UK; pending until activated -- see below) |
| `meigu.get(path, params)` | raw escape hatch for any endpoint |

## Changes in 0.3.0

- **Renamed** from `@ko-io/sdk`. `MeiguClient` and `MeiguError` replace `KoClient` and `KoError`;
  the old names remain exported, so changing the import line is enough.
- **Changed** the default host to `https://api.meigu.io`. `@ko-io/sdk` 0.1.0 reads `api.ko.io`,
  whose data is no longer updated.
- `MEIGU_API_KEY` and `MEIGU_API_URL` are read first, then `KO_API_KEY` and `KO_API_URL`.

## Changes since @ko-io/sdk 0.1.0

- **Added** `details` on every `MeiguError`: the API's structured `error.details` object when the
  error body carries one (e.g. `{ covered: ["se", "nl", "dk", "uk"] }` with an EU
  `COUNTRY_NOT_COVERED`), otherwise `undefined`.
- **Added** `meigu.eu` for the European market routes (`/api/v1/eu/*`). Until a market is
  activated its datasets throw `NotFoundError` with `code: "DATASET_NOT_LIVE"` (pending, not an
  outage); UK short positions throw `DATASET_NOT_OFFERED`; `meigu.eu.markets()` (no key needed) says
  what is live. Rows carry their source credit in `source.attribution`.
- **Added** `meigu.govContracts` (`company`, `transactions`, `search`, `companies`, `coverage`) for
  U.S. federal prime-contract obligations (USAspending, FY2015+). Amounts stay exact decimal
  strings (`GovMoney`); Free covers the trailing 92 days, history is Pro.
- **Removed** `party` from `congress.trades()` options. The API has no party
  filter; the option was sent and silently ignored, returning trades from every
  party. Filter by `chamber`, `ticker` or member name (`search`) instead.
- `macro.financialStress()` accepts `page` / `perPage`.
- `timeoutMs` now also bounds reading the response body; a server that sends
  headers and then stalls fails with `MeiguError` code `TIMEOUT` instead of hanging.

## Configuration

| Option | Env var | Default |
|---|---|---|
| `apiKey` | `MEIGU_API_KEY` | none (demo mode) |
| `baseUrl` | `MEIGU_API_URL` | `https://api.meigu.io` |
| `timeoutMs` | — | `30000` |
| `maxRetries` | — | `2` |
| `fetch` | — | global `fetch` |

Prefer MCP? there is also a hosted MCP server at `https://mcp.meigu.io/mcp` and a stdio bridge: [`meigu-mcp`](https://www.npmjs.com/package/meigu-mcp).

MIT License.

## Government contracts

Added: U.S. federal prime-contract obligations (FY2015+) by public company.
Five methods cover company summaries, attributed transactions, action search, company rankings, and coverage.

```typescript
const result = await meigu.govContracts.company("BA");
const actions = await meigu.govContracts.transactions("BA", { perPage: 50 });
const feed = await meigu.govContracts.search({ agency: "097", subAgency: "2100" });
const ranking = await meigu.govContracts.companies({ agency: "097", sort: "gross" });
const coverage = await meigu.govContracts.coverage();
```

Options use `fiscalYear`, `subAgency`, `awardId`, `minAmount`, and `perPage`. Returned fields retain REST spelling.

Use one window form: period, fiscal year, or from/to. Omitting it uses the API default.
Free access covers the trailing 92 days. History requires Pro.
Amounts stay exact two-decimal strings, including negative obligations and large values.
For arithmetic, use a decimal library. Do not cast amounts to binary floating point.
Award queries retain `meta.identity`, `meta.scope`, `meta.refreshed_at`, and `meta.caveats` even when `data` is empty.
Award context is issuer-scoped: metadata from this company's latest attributed action; attributed totals are plan-gated.
Automatic links cover companies listed today, plus reviewed links. No link is not proof of no contracts.
