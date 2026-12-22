# Security Policy

## Reporting a vulnerability

Please email **admin@ko.io** with a description and reproduction steps.
Do not open a public issue for security reports.

## Scope

- This repository: the hosted MCP server's source (`server/`), the SDKs, the
  MCP stdio proxy, and the cookbook.
- The hosted service (api.meigu.io, mcp.meigu.io, mcp.ko.io): also reportable via the same
  address.

## Notes for users

- Treat your API key like a password. Prefer the `Authorization: Bearer`
  header or the `KO_API_KEY` environment variable; avoid committing keys or
  embedding them in shared configs.
- To have a leaked key revoked, email the address above.
