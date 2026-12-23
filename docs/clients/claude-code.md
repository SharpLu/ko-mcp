# Claude Code

Connect [meigu.io](https://meigu.io) to Claude Code in one command.

## Demo mode (no key)

```bash
claude mcp add meigu-sec-data --transport http https://mcp.meigu.io/mcp
```

No account is needed. Demo mode is rate-limited per IP and covers core SEC tools.

## With an API key

Existing `ko_live_...` keys keep working:

```bash
claude mcp add meigu-sec-data --transport http https://mcp.meigu.io/mcp \
  --header "Authorization: Bearer YOUR_KEY"
```

Or via query parameter (equivalent):

```bash
claude mcp add meigu-sec-data --transport http "https://mcp.meigu.io/mcp?api_key=YOUR_KEY"
```

## Verify

```
> claude
> /mcp                      # meigu-sec-data should show "connected"
> who are the biggest institutional holders of NVDA?
```

Claude will call `get_stock_holders` and cite the underlying 13F filings.

## Local stdio alternative

If your environment blocks outbound streaming HTTP, use the stdio proxy:

```bash
claude mcp add meigu-sec-data -- npx -y meigu-mcp
```

Set `MEIGU_API_KEY=ko_live_...` in the environment to use your quota.

## Troubleshooting

- `disconnected` → check corporate proxy allows `https://mcp.meigu.io`.
- `403 ... requires a paid plan` → the 4 macro tools and `sec_get_filing_document`
  are Pro+; core SEC tools (13F, insiders, Congress, stocks, crypto, FTD, and
  the filings list/index) work on Free.
- API-key quota resets at 00:00 UTC.

## Government contracts

Ask: "Show Boeing's federal contract obligations and recent actions."
The client can use `get_gov_contracts` with `ticker: "BA", include: "actions"`.
For the Army in a fiscal year, add `fiscal_year: 2026, agency: "097", sub_agency: "2100"` (history requires Pro).
`search_gov_contracts` supports `view: "actions"` or `view: "companies"`.
Choose one window form. Free access covers the trailing 92 days.
Amounts are exact decimal strings. Links cover companies listed today plus reviewed links.
