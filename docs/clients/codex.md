# OpenAI Codex CLI

```bash
codex mcp add meigu-data --url https://mcp.meigu.io/mcp
```

If you already have an API key, keep it in an environment variable and give Codex the
variable's name; it is sent as `Authorization: Bearer`:

```bash
export MEIGU_API_KEY=YOUR_KEY
codex mcp add meigu-data --url https://mcp.meigu.io/mcp --bearer-token-env-var MEIGU_API_KEY
```

Or configure in `~/.codex/config.toml`:

```toml
[mcp_servers.meigu-data]
url = "https://mcp.meigu.io/mcp"
bearer_token_env_var = "MEIGU_API_KEY"
```

## Verify

```
codex
> /mcp                # meigu-data listed with its tools
> what are the latest Form 144 notices for TSLA?
```

## Government contracts

Ask: "Show Boeing's federal contract obligations and recent actions."
The client can use `get_gov_contracts` with `ticker: "BA", include: "actions"`.
For the Army in a fiscal year, add `fiscal_year: 2026, agency: "097", sub_agency: "2100"` (history requires Pro).
`search_gov_contracts` supports `view: "actions"` or `view: "companies"`.
Choose one window form. Free access covers the trailing 92 days.
Amounts are exact decimal strings. Links cover companies listed today plus reviewed links.
