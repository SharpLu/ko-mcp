# Claude Desktop

Connects over remote HTTP; there is nothing to install.

Settings → Developer → Edit Config, then add:

```json
{
  "mcpServers": {
    "meigu-sec-data": {
      "type": "http",
      "url": "https://mcp.meigu.io/mcp"
    }
  }
}
```

If you already have an API key, append it to the URL to use its plan and quota:

```json
{
  "mcpServers": {
    "meigu-sec-data": {
      "type": "http",
      "url": "https://mcp.meigu.io/mcp?api_key=YOUR_KEY"
    }
  }
}
```

If the entry is ignored, update Claude Desktop: older versions do not support remote
HTTP servers.

## Verify

Restart Claude Desktop, open a new chat, and look for the tools icon
(🔨). Ask: *"What did Congress members trade last month?"*

## Notes

- No account is needed for demo mode; existing `ko_live_...` keys keep working.
- Config file locations: macOS
  `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows
  `%APPDATA%\Claude\claude_desktop_config.json`.

## Government contracts

Ask: "Show Boeing's federal contract obligations and recent actions."
The client can use `get_gov_contracts` with `ticker: "BA", include: "actions"`.
For the Army in a fiscal year, add `fiscal_year: 2026, agency: "097", sub_agency: "2100"` (history requires Pro).
`search_gov_contracts` supports `view: "actions"` or `view: "companies"`.
Choose one window form. Free access covers the trailing 92 days.
Amounts are exact decimal strings. Links cover companies listed today plus reviewed links.
