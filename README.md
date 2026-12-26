<div align="center">

# meigu.io — Wall Street data feed for AI agents

**One command connects Claude, Cursor, Windsurf, Zed, Codex, and any MCP client
to 100M+ source-traced SEC records. Every answer traces to a real filing.**

[![CI](https://github.com/SharpLu/meigu-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/SharpLu/meigu-mcp/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/ko-edgar)](https://pypi.org/project/ko-edgar/)
[![npm](https://img.shields.io/npm/v/%40ko-io%2Fsdk)](https://www.npmjs.com/package/@ko-io/sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Website](https://meigu.io) · [MCP setup](#connect-your-client) · [Tool and REST reference](llms.txt) · [Data notes (Chinese)](https://meigu.io/methodology/)

<img src="assets/demo.svg" alt="Claude querying NVDA institutional holders through the meigu.io MCP server" width="760"/>

</div>

## 30-second start

**In an AI agent (MCP)** — works instantly, no key needed:

```bash
claude mcp add meigu-data --transport http https://mcp.meigu.io/mcp
```

Then ask: *"who is buying NVDA?"*, *"what did Congress trade last month?"*,
*"which institutions hold spot BTC ETFs?"* — the agent calls real tools and
cites real filings.

**Over REST** — keyless demo mode:

```bash
curl "https://api.meigu.io/api/v1/institutions?search=berkshire&demo=true"
```

**In Python**:

```bash
pip install ko-edgar
```

```python
from ko_edgar import KoClient

# demo mode; add api_key="ko_live_..." if you have a key
ko = KoClient(base_url="https://api.meigu.io")
for h in ko.stocks.holders("NVDA"):
    print(h["name"], h["holding_value"], h["action"])
```

**In TypeScript**:

```bash
npm install @ko-io/sdk
```

```ts
import { KoClient } from "@ko-io/sdk";

// demo mode; add apiKey: "ko_live_..." if you have a key
const ko = new KoClient({ baseUrl: "https://api.meigu.io" });
const { rows } = await ko.congress.trades({ sort: "recent" });
```

Demo mode needs no account. Existing `ko_live_...` API keys keep working. Always pass
`https://api.meigu.io` to the SDKs as above (or set `KO_API_URL` to it): the address built
into the published packages is closed, and a client left on it only gets errors.

## What's in this repo

Browse the [documentation index](docs/README.md) for setup guides, package docs, and contributor workflows.

| Directory | What it is |
|-----------|------------|
| [`server/`](server) | **The hosted MCP server** (mcp.meigu.io) — Cloudflare Worker, 32 tools, deployed from this repo |
| [`docs/clients/`](docs/clients) | Verified setup guides for every MCP client |
| [`python/`](python) | `ko-edgar` — official Python SDK (sync + async, typed) |
| [`typescript/sdk/`](typescript/sdk) | `@ko-io/sdk` — official TypeScript SDK (Node 18+, browsers, edge) |
| [`typescript/mcp-proxy/`](typescript/mcp-proxy) | `@ko-io/mcp-sec-data` — stdio bridge; prefer the HTTP endpoint (see the note below) |
| [`cookbook/`](cookbook) | 10 runnable answers to real investing questions |
| [`llms.txt`](llms.txt) | Machine-readable map of every tool and endpoint |

The MCP server in [`server/`](server) is the exact code running at
`https://mcp.meigu.io/mcp` — every push to `main` that touches `server/` deploys
it. You can also self-host it on your own Cloudflare account (`cd server`,
drop the `routes` block in `wrangler.toml` — it is pinned to our own zones —
then `npx wrangler deploy`); it proxies to `api.meigu.io` with your API key, so
your quota and plan follow you. The data pipelines behind the API run as a
managed service (ClickHouse in three regions: Europe, Asia and North America; 29 pipelines
refreshing on each source's publication schedule).

> **Renamed in December 2026**: the MCP server is now called `meigu-data` (it was
> `ko-sec-data`). A client that already has it as `ko-sec-data` keeps working as it is:
> that name is a label in your own config. The `x-ko-api-key` header is still accepted
> next to `x-meigu-api-key`. The packages keep their names: `ko-edgar` on PyPI,
> `@ko-io/sdk` and `@ko-io/mcp-sec-data` on npm.
>
> **stdio bridge**: the published `@ko-io/mcp-sec-data` 0.1.0 points at a host that no
> longer exists and exits at startup. Connect to `https://mcp.meigu.io/mcp` directly. If
> your client can only start a local process, set `KO_MCP_URL=https://mcp.meigu.io/mcp`
> in its environment.

## Connect your client

| Client | Guide | One-liner |
|--------|-------|-----------|
| Claude Code | [guide](docs/clients/claude-code.md) | `claude mcp add meigu-data --transport http https://mcp.meigu.io/mcp` |
| Claude Desktop | [guide](docs/clients/claude-desktop.md) | remote HTTP config |
| Cursor | [guide](docs/clients/cursor.md) | `~/.cursor/mcp.json` |
| Windsurf | [guide](docs/clients/windsurf.md) | Cascade → MCP |
| Zed | [guide](docs/clients/zed.md) | `context_servers` in settings |
| OpenAI Codex | [guide](docs/clients/codex.md) | `codex mcp add meigu-data --url https://mcp.meigu.io/mcp` |
| ChatGPT / Gemini / Grok | [guide](docs/clients/chatgpt-gemini-grok.md) | REST API / Custom GPT Actions |

To use your own quota, send your key in a header: `Authorization: Bearer YOUR_KEY`. Each
guide shows where it goes. Do not put the key in the server URL: addresses end up in
logs, histories and screenshots.

## The data

| Dataset | Coverage | Free tier |
|---------|----------|-----------|
| 13F institutional holdings | 88M+ rows, 2013 → today, family-consolidated | ✅ |
| Insider trades (Forms 3/4/5) | 11M+ transactions, open-market classified | ✅ |
| Congress trading | STOCK Act disclosures, both chambers | ✅ |
| Crypto ETF exposure | Institutional spot-BTC-ETF holdings from 13F | ✅ |
| Form 144 | Planned insider sales (forward-looking) | ✅ |
| Fails-to-deliver + Reg SHO | Short-side stress footprints | ✅ |
| Stock prices & financials | Daily OHLCV + XBRL-derived 10-K/10-Q statements incl. cash, capex, free cash flow, buybacks, dividends | ✅ |
| SEC filings gateway | Any filing document, signed shareable links | list/index ✅ · documents Pro |
| Macro (Treasury, Fed, CPI, OFR stress) | Daily federal sources | Pro |
| European disclosures (SE, NL, DK, UK) | Insider dealings (PDMR), major holdings, net short positions (not UK), annual reports; per-row source credit. Live: all four since 2026-10-17 (UK has no short positions) -- `get_eu_markets` shows what is live | ✅ (trailing window) |

All data is source-traced through the pipeline, and the filings gateway can
pull the underlying SEC documents — so your agent cites real filings instead
of inventing numbers.

## The 32 MCP tools

**Institutions**: `get_institution_holdings` · `list_institutions` ·
**Stocks**: `get_stock_profile` · `get_stock_holders` · `get_stock_activity` ·
`get_stock_price` · `get_stock_financials` ·
**Insiders**: `get_insider_trades` · `list_insider_traders` ·
**Congress**: `get_congress_trades` · `get_congress_member` ·
**Government contracts**: `get_gov_contracts` · `search_gov_contracts` ·
**Crypto**: `get_crypto_exposure` · `get_crypto_holders` · `get_crypto_holder` ·
**Filings**: `sec_list_filings` · `sec_get_filing_index` · `sec_get_filing_document` ·
**Short data**: `get_ftd_data` ·
**Search**: `search` · **Form 144**: `get_form144_notices` ·
**Macro (Pro)**: `get_treasury_yields` · `get_fed_rates` ·
`get_economic_indicators` · `get_financial_stress` ·
**Europe**: `get_eu_markets` · `get_eu_insider_dealings` · `get_eu_major_holdings` ·
`get_eu_short_positions` · `get_eu_annual_reports` · `get_eu_issuer`

Full parameter reference: [llms.txt](llms.txt)

### Company financials

`get_stock_financials` returns 10-K/10-Q statement values: revenue, net income, EPS, margins, operating cash flow,
`cash_and_equivalents`, `total_assets`, `total_liabilities`, `capex`, `free_cash_flow`, `stock_repurchase` (buybacks),
`dividends_paid`, `investing_cashflow`, `financing_cashflow` and debt.
Capex, buybacks and dividends are each normally a positive cash payment (USD); negative values are passed through as filed or derived; a negative `capex` makes `free_cash_flow` null.
`free_cash_flow` = `operating_cashflow` - `capex` only when both are reported and `capex` >= 0; otherwise null (a missing value is never read as 0).
`cash_and_equivalents` excludes short-term investments; `long_term_debt` is us-gaap `LongTermDebt`, which includes the current portion.
Example: *"MSFT buybacks last 4 quarters"* -> `get_stock_financials(ticker="MSFT", period_type="quarterly", limit=4)`.
Free and keyless calls return the latest quarter only; earlier quarters and annual statements require Pro.

### Government contracts

`get_gov_contracts` returns issuer-level U.S. federal prime-contract obligations since FY2015.
Use `include=actions` for action rows or `award_id` for one award's attributed actions.
`search_gov_contracts` searches actions across companies or ranks companies with `view=companies`.
Amounts remain exact decimal strings. Gross is positive obligations; deobligations are negative; net is their sum.
Free access covers the trailing 92 days. History requires Pro.
Choose one window: `period`, `fiscal_year`, or `from`/`to`.
Automatic exact matches cover companies listed today, plus reviewed links with recorded evidence.
No linked actions does not prove no contracts. Recent months are provisional; Defense reports about 90 days late.

## Why not scrape EDGAR directly?

Excellent open-source tools exist for pulling raw filings from SEC EDGAR
(e.g. [sec-edgar-mcp](https://github.com/stefanoamorelli/sec-edgar-mcp) — if
you need one company's raw documents in a local process, it's a fine choice).
meigu.io solves a different problem — the questions raw EDGAR can't answer:

| | Raw EDGAR access | meigu.io |
|---|---|---|
| "Get AAPL's latest 10-K" | ✅ | ✅ (filings gateway) |
| "Who is buying NVDA across *all* institutions?" | ❌ needs every 13F parsed | ✅ 122ms |
| "Berkshire's portfolio, 52 quarters back" | ❌ parse 50+ filings live | ✅ precomputed |
| "Vanguard's 7 filing entities as one manager" | ❌ | ✅ family consolidation |
| Congress trades, FTD, macro, crypto exposure | ❌ not in EDGAR | ✅ |
| Works in web-based AI (claude.ai, ChatGPT) | ❌ local process | ✅ hosted MCP |
| Setup | Python env + install | one command, zero install |

## API limits

Limits follow the plan of the API key you send; without a key you are in demo mode.

| | Demo (no key) | Free | Pro | Builder |
|---|---|---|---|---|
| Calls/day | limited | 200 | 20,000 | 200,000 |
| Rows/request | 25 | 500 | 5,000 | 50,000 |
| Core SEC data | ✅ | ✅ | ✅ | ✅ |
| History depth | latest | latest | full | full |
| Macro (Treasury/Fed/CPI/stress) | — | — | ✅ | ✅ |
| Bulk export | — | — | — | ✅ |

Quota resets 00:00 UTC. MCP and REST share one quota.

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](docs/CONTRIBUTING.md).
Security reports: [SECURITY.md](SECURITY.md).

MIT — see [LICENSE](LICENSE).
