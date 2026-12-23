#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { wireLifecycle } from "./lifecycle.js";
import { createProxy } from "./proxy.js";
import { VERSION } from "./version.js";

const HELP = `meigu-mcp v${VERSION}
Local stdio MCP server bridging to the hosted meigu.io MCP server.

Usage:
  npx -y meigu-mcp

Environment:
  MEIGU_API_KEY                 meigu.io API key (optional; without it the remote serves demo mode)
  MEIGU_MCP_URL                 remote MCP endpoint (default: https://mcp.meigu.io/mcp)
  MEIGU_MCP_CONNECT_TIMEOUT_MS  startup connect timeout in ms (default: 10000)

The former KO_* names are still read when the new one is not set.

Options:
  --version, -v   print version
  --help, -h      show this help
`;

// stdout is the MCP protocol channel — all diagnostics go to stderr.
function log(message: string): void {
  process.stderr.write(`[meigu-mcp] ${message}\n`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--version") || args.includes("-v")) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP);
    return;
  }

  const config = loadConfig();
  log(`v${VERSION} connecting to ${config.url} (${config.apiKey ? "API key auth" : "demo mode, set MEIGU_API_KEY for full access"})`);

  const proxy = await createProxy(config);

  // SIGINT/SIGTERM, stdin EOF and transport close all funnel into one shutdown.
  wireLifecycle(proxy, {
    proc: process,
    stdin: process.stdin,
    exit: (code) => process.exit(code),
  });

  await proxy.server.connect(new StdioServerTransport());
  log("ready — proxying MCP over stdio");
}

main().catch((err: unknown) => {
  log(`fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
