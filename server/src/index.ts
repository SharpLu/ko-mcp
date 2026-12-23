import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { registerInstitutionTools } from "./tools/institutions.js";
import { registerStockTools } from "./tools/stocks.js";
import { registerInsiderTools } from "./tools/insiders.js";
import { registerCongressTools } from "./tools/congress.js";
import { registerSearchTool } from "./tools/search.js";
import { registerForm144Tools } from "./tools/form144.js";
import { registerFilingTools } from "./tools/filings.js";
import { registerFinancialTools } from "./tools/financials.js";
import { registerMacroTools } from "./tools/macro.js";
import { registerGovTools } from "./tools/gov.js";
import { registerCryptoTools } from "./tools/crypto.js";
import { registerEuTools } from "./tools/eu.js";
import { extractUserKey, resolveApiKey, keyTransport } from "./auth.js";
import type { KoConfig } from "./ko-fetch.js";

function createServer(env: Env, userApiKey?: string): McpServer {
  const server = new McpServer({
    name: "meigu-sec-data",
    version: "1.6.0",
  });

  const config: KoConfig = {
    baseUrl: env.MEIGU_API_URL || env.KO_API_URL || "https://api.meigu.io",
    // No deployment API key fallback by design: a missing user key -> "" -> koFetch
    // uses ?demo=true (free tier, rate-limited at ko-api). Falling back to a
    // deployment key would let anonymous callers spend a shared paid quota.
    apiKey: resolveApiKey(userApiKey),
  };

  registerInstitutionTools(server, config);
  registerStockTools(server, config);
  registerInsiderTools(server, config);
  registerCongressTools(server, config);
  registerSearchTool(server, config);
  registerForm144Tools(server, config);
  registerFilingTools(server, config);
  registerFinancialTools(server, config);
  registerMacroTools(server, config);
  registerCryptoTools(server, config);
  registerEuTools(server, config);
  registerGovTools(server, config);

  return server;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-meigu-api-key, x-ko-api-key, mcp-session-id, mcp-protocol-version",
  "Access-Control-Expose-Headers": "mcp-session-id",
};

export default {
  async fetch(req: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Health check
    if (url.pathname === "/health") {
      // `service` is the Worker's name. Uptime checks compare it literally, so they have to
      // accept a new value before this one changes.
      return Response.json({ status: "ok", service: "ko-mcp-server" });
    }

    // Standalone SSE stream (GET /mcp): refuse with 405, as the Streamable HTTP
    // spec allows ("the server MUST either return text/event-stream ... or else
    // return HTTP 405 Method Not Allowed"). This server is stateless and never
    // sends server-initiated messages, so there is nothing to stream. Before
    // this, the SDK opened an SSE stream that nothing would ever write to; the
    // Workers runtime cancelled it as hung (outcome=exception) within ms, and
    // every MCP client (claude-code, opencode, node SDK) reconnected at once --
    // ~98% of this Worker's invocations (7.29M of 7.44M in 30 days) were that
    // loop. The SDK clients treat 405 as "no SSE here" and stop asking.
    if (url.pathname === "/mcp" && req.method === "GET") {
      return Response.json(
        {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method Not Allowed: this server does not offer a standalone SSE stream; use POST /mcp" },
          id: null,
        },
        { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, DELETE, OPTIONS" } },
      );
    }

    // MCP endpoint
    if (url.pathname === "/mcp") {
      const server = createServer(env, extractUserKey(req));
      const transport = new WebStandardStreamableHTTPServerTransport({
        // Tool arguments are a few hundred bytes. The SDK's own limit is 4 MB, enough to
        // exhaust an isolate while zod validates it (GHSA-mrhx-c7xc-m3w5).
        maxRequestBodySize: 256 * 1024,
        sessionIdGenerator: undefined, // stateless
        enableJsonResponse: true,
      });

      await server.connect(transport);
      const response = await transport.handleRequest(req);

      // Add CORS headers
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) {
        headers.set(k, v);
      }
      // Warn (don't break) when the key arrived via URL query: keys in URLs leak
      // into history / Referer / proxy + edge logs. Clients should use a header.
      if (keyTransport(req) === "query") {
        headers.set(
          "X-Meigu-Key-Transport-Warning",
          "API key passed via URL query param is discouraged (URLs leak into logs, history and Referer). Send it as 'Authorization: Bearer ko_...' or the 'x-meigu-api-key' header instead.",
        );
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
