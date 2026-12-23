# meigu-edgar

Official Python SDK for [meigu.io](https://meigu.io) — source-traced SEC & market
data for AI agents and quants. 13F institutional holdings (88M+ rows,
2013→today), insider trades, Congress trading, crypto ETF exposure, macro
indicators, and a white-labeled EDGAR filings gateway.

```bash
pip install meigu-edgar
```

## Quickstart

Works out of the box in keyless demo mode — no signup required:

```python
from meigu_edgar import MeiguClient

meigu = MeiguClient()  # demo mode; or MeiguClient(api_key="ko_live_...")

# Who is Berkshire Hathaway holding right now?
for holding in meigu.institutions.holdings("1067983", per_page=10):
    print(holding["ticker"], holding["holding_value"])

# Which institutions hold NVDA?
for holder in meigu.stocks.holders("NVDA"):
    print(holder["name"], holder["shares_held"])

# What did Congress trade recently?
for trade in meigu.congress.trades(sort="recent", per_page=10):
    print(trade["member_name"], trade["ticker"], trade["transaction_type"])
```

With an API key:

```python
meigu = MeiguClient(api_key="ko_live_...")   # or set MEIGU_API_KEY env var
```

## Async

```python
from meigu_edgar import AsyncMeiguClient

async with AsyncMeiguClient() as meigu:
    result = await meigu.stocks.activity("NVDA", quarters=8)
```

## Pagination

```python
from meigu_edgar import MeiguClient, paginate

meigu = MeiguClient()
for trade in paginate(meigu.congress.trades, ticker="NVDA", per_page=100):
    ...
```

## Results and errors

Every method returns an `ApiResult`: iterate it for rows, or use
`result.data` / `result.meta` for the raw envelope. `result.truncated` tells
you when the plan's row cap trimmed the response.

```python
from meigu_edgar import MeiguClient, PlanRequiredError, RateLimitError

meigu = MeiguClient()
try:
    yields = meigu.macro.treasury_yields(days=90)   # requires Pro
except PlanRequiredError:
    print("macro data needs a Pro plan")
except RateLimitError as e:
    print(f"quota resets in {e.retry_after}s")
```

## Escape hatch

Any `/api/v1` endpoint not covered by a typed method:

```python
meigu.get("/api/v1/exec-compensation", ticker="AAPL", ceo_only=True)
```

## Changes in 0.3.0

- **Renamed** from `ko-edgar`. Install `meigu-edgar`, import `meigu_edgar`. `MeiguClient`,
  `AsyncMeiguClient` and `MeiguError` replace the `Ko...` classes; the old class names remain
  as aliases, so changing the import line is enough.
- **Changed** the default host to `https://api.meigu.io`. `ko-edgar` 0.1.0 reads `api.ko.io`,
  whose data is no longer updated.
- `MEIGU_API_KEY` and `MEIGU_API_URL` are read first, then `KO_API_KEY` and `KO_API_URL`.

## Changes since ko-edgar 0.1.0

- **Added** `details` on every `MeiguError`: the API's structured `error.details` dict when the
  error body carries one (e.g. `{"covered": ["se", "nl", "dk", "uk"]}` with an EU
  `COUNTRY_NOT_COVERED`), otherwise `None`.
- **Added** `eu` (sync and async): `markets()`, `insider_dealings()`, `major_holdings()`,
  `short_positions()`, `annual_reports()` and `issuer()` for Sweden, Netherlands, Denmark and
  the UK (`country` = `se` / `nl` / `dk` / `uk`). Until a market is activated its datasets raise
  `NotFoundError` with code `DATASET_NOT_LIVE` (pending, not an outage); `eu.markets()` says what
  is live. Rows carry their source credit in `source.attribution`.
- **Added** `gov_contracts` (sync and async): `company()`, `transactions()`, `search()`,
  `companies()` and `coverage()` for U.S. federal prime-contract obligations (USAspending,
  FY2015+). Amounts stay exact decimal strings; Free covers the trailing 92 days, history is Pro.
- **Removed** the `party` argument from `congress.trades()` (sync and async).
  The API has no party filter; the argument was sent and silently ignored,
  returning trades from every party. Filter by `chamber`, `ticker` or member
  name (`search`) instead.
- `macro.financial_stress()` (sync and async) accepts `page` / `per_page`, so it
  works with `paginate()`.

## Releases

`publish-python.yml` publishes through a PyPI Trusted Publisher, which has to be
configured on pypi.org for `meigu-edgar` first.

## Links

- Tool and REST reference: <https://github.com/SharpLu/meigu-mcp/blob/main/llms.txt>
- MCP server (same data inside Claude/Cursor/any agent): `https://mcp.meigu.io/mcp`
- Repository: <https://github.com/SharpLu/meigu-mcp>

MIT licensed.

## Government contracts

Added: U.S. federal prime-contract obligations (FY2015+) by public company.
Five methods cover company summaries, attributed transactions, action search, company rankings, and coverage.

```python
with MeiguClient() as meigu:
    result = meigu.gov_contracts.company("BA")
    actions = meigu.gov_contracts.transactions("BA", per_page=50)
    feed = meigu.gov_contracts.search(agency="097", sub_agency="2100")
    ranking = meigu.gov_contracts.companies(agency="097", sort="gross")
    coverage = meigu.gov_contracts.coverage()

async with AsyncMeiguClient() as meigu:
    result = await meigu.gov_contracts.company("BA")
```

The async namespace has the same five methods and arguments. Use `from_` for the REST `from` parameter.

Use one window form: period, fiscal year, or from/to. Omitting it uses the API default.
Free access covers the trailing 92 days. History requires Pro.
Amounts stay exact two-decimal strings, including negative obligations and large values.
For arithmetic, use a decimal library. Do not cast amounts to binary floating point.
Award queries retain `meta.identity`, `meta.scope`, `meta.refreshed_at`, and `meta.caveats` even when `data` is empty.
Award context is issuer-scoped: metadata from this company's latest attributed action; attributed totals are plan-gated.
Automatic links cover companies listed today, plus reviewed links. No link is not proof of no contracts.
