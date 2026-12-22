import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import worker from "../index.ts";

/**
 * The public name is mcp.meigu.io; mcp.ko.io stays routed to the same Worker
 * for clients that were configured with it. None of this shows up in the golden
 * gate: `wrangler dev` ignores routes and global_fetch_strictly_public.
 */
const server = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(server, p), "utf8");
// "ko.io" as a host or a name, not the tail of "meigu.io".
const KO_IO = /(?<![\w-])ko\.io\b/;

async function rpc(host, method, params = {}) {
  const res = await worker.fetch(
    new Request(`https://${host}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    {},
    {},
  );
  return res.json();
}

describe("public host", () => {
  const toml = read("wrangler.toml").replace(/^\s*#.*$/gm, "");

  it("routes the new name and the old one", () => {
    expect(toml).toMatch(/pattern = "mcp\.meigu\.io\/\*", zone_name = "meigu\.io"/);
    expect(toml).toMatch(/pattern = "mcp\.ko\.io\/\*", zone_name = "ko\.io"/);
  });

  it("calls the live API, through its Worker route", () => {
    expect(toml).toMatch(/KO_API_URL = "https:\/\/api\.meigu\.io"/);
    // Without the flag a same-zone fetch skips the route api.meigu.io lives on.
    expect(toml).toMatch(/compatibility_flags = \[[^\]]*"global_fetch_strictly_public"/);
  });

  it("answers both names with the same tools, and names only meigu.io in them", async () => {
    const [now, old] = await Promise.all([rpc("mcp.meigu.io", "tools/list"), rpc("mcp.ko.io", "tools/list")]);
    expect(now.result.tools.length).toBeGreaterThan(0);
    expect(old.result).toEqual(now.result);
    expect(JSON.stringify(now.result)).not.toMatch(KO_IO);
  });

  it("pins no answer that names ko.io", () => {
    const dir = join(server, "src", "contract", "golden");
    const named = readdirSync(dir).filter((f) =>
      JSON.parse(readFileSync(join(dir, f), "utf8")).cases
        .some((c) => KO_IO.test(JSON.stringify(c.contract))));
    expect(named).toEqual([]);
  });

  it("reports one version everywhere (iron rule 8)", async () => {
    const init = await rpc("mcp.meigu.io", "initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" },
    });
    const { version } = JSON.parse(read("package.json"));
    expect(init.result.serverInfo).toMatchObject({ name: "ko-sec-data", version });
    expect(JSON.parse(read("server.json")).version).toBe(version);
  });
});
