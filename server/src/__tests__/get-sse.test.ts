import { afterEach, describe, it, expect, vi } from "vitest";
import worker from "../index.js";

// GET /mcp is the Streamable HTTP "standalone SSE stream". This server is
// stateless and never pushes server-initiated messages, so it must answer 405
// (spec-sanctioned) instead of opening a stream nobody writes to. The old
// behaviour made the Workers runtime cancel the request as hung, and every MCP
// client reconnected immediately: 7.29M wasted, errored invocations / 30 days.
const env: Env = { MEIGU_API_URL: "https://api.meigu.io" };
const ctx = {} as ExecutionContext;

const sseGet = () =>
  new Request("https://mcp.meigu.io/mcp", {
    method: "GET",
    headers: { accept: "text/event-stream", "mcp-protocol-version": "2025-11-25", "user-agent": "claude-code/2.1.280 (cli)" },
  });

describe("GET /mcp (standalone SSE stream)", () => {
  it("answers 405 with a finite body instead of an open stream", async () => {
    const res = await worker.fetch(sseGet(), env, ctx);
    expect(res.status).toBe(405);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(res.headers.get("content-type")).not.toMatch(/event-stream/);
    expect(res.headers.get("allow")).toBe("POST, DELETE, OPTIONS");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    // An open SSE stream would never resolve here; a 2s test timeout catches a regression.
    const body = await res.json() as { error: { code: number } };
    expect(body.error.code).toBe(-32000);
  }, 2000);

  it("405s regardless of Accept (no path back into the SDK's GET handler)", async () => {
    for (const accept of ["*/*", "application/json, text/event-stream"]) {
      const res = await worker.fetch(new Request("https://mcp.meigu.io/mcp", { headers: { accept } }), env, ctx);
      expect(res.status).toBe(405);
    }
  });

  it("negative control: POST /mcp initialize still works", async () => {
    const res = await worker.fetch(
      new Request("https://mcp.meigu.io/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
        }),
      }),
      env, ctx,
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { result: { serverInfo: { name: string } } };
    expect(body.result.serverInfo.name).toBe("meigu-sec-data");
  });

  it("negative control: /health and OPTIONS are untouched", async () => {
    expect((await worker.fetch(new Request("https://mcp.meigu.io/health"), env, ctx)).status).toBe(200);
    expect((await worker.fetch(new Request("https://mcp.meigu.io/mcp", { method: "OPTIONS" }), env, ctx)).status).toBe(204);
  });
});

describe("names from before the rename to meigu", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The host a tool call goes to, and the key it carries. */
  async function upstreamOf(e: Env, headers: Record<string, string> = {}) {
    const seen: { host: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const r = new Request(input, init);
      seen.push({ host: new URL(r.url).host, auth: r.headers.get("authorization") });
      return Response.json({ data: [], meta: {} });
    });
    await worker.fetch(
      new Request("https://mcp.meigu.io/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search", arguments: { query: "nvidia" } } }),
      }),
      e, ctx,
    ).then((r) => r.text());
    expect(seen.length).toBeGreaterThan(0);
    return seen[0];
  }

  it("KO_API_URL still selects the API host; MEIGU_API_URL wins; neither means the default", async () => {
    expect((await upstreamOf({ KO_API_URL: "https://old.example" })).host).toBe("old.example");
    expect((await upstreamOf({ KO_API_URL: "https://old.example", MEIGU_API_URL: "https://new.example" })).host).toBe("new.example");
    expect((await upstreamOf({})).host).toBe("api.meigu.io");
  });

  it("a key in either header reaches the API", async () => {
    for (const name of ["x-meigu-api-key", "x-ko-api-key"]) {
      expect((await upstreamOf(env, { [name]: "ko_test_key" })).auth).toBe("Bearer ko_test_key");
    }
  });

  it("the CORS preflight allows both key headers", async () => {
    const res = await worker.fetch(new Request("https://mcp.meigu.io/mcp", { method: "OPTIONS" }), env, ctx);
    const allowed = res.headers.get("access-control-allow-headers")!.split(", ");
    expect(allowed).toEqual(expect.arrayContaining(["x-meigu-api-key", "x-ko-api-key"]));
  });
});
