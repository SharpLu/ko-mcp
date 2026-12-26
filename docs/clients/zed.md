# Zed

Add to `settings.json` (`cmd-,` / `ctrl-,`):

```json
{
  "context_servers": {
    "meigu-data": {
      "source": "custom",
      "url": "https://mcp.meigu.io/mcp"
    }
  }
}
```

If you already have an API key:

```json
{
  "context_servers": {
    "meigu-data": {
      "source": "custom",
      "url": "https://mcp.meigu.io/mcp",
      "headers": { "Authorization": "Bearer YOUR_KEY" }
    }
  }
}
```

## Verify

Open the Agent Panel; `meigu-data` appears under context servers. Ask:
*"Which institutions added AAPL last quarter?"*

## Government contracts

Ask: "Show Boeing's federal contract obligations and recent actions."
The client can use `get_gov_contracts` with `ticker: "BA", include: "actions"`.
For the Army in a fiscal year, add `fiscal_year: 2026, agency: "097", sub_agency: "2100"` (history requires Pro).
`search_gov_contracts` supports `view: "actions"` or `view: "companies"`.
Choose one window form. Free access covers the trailing 92 days.
Amounts are exact decimal strings. Links cover companies listed today plus reviewed links.
