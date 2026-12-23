import { describe, expect, it } from "vitest";
import { DEFAULT_CONNECT_TIMEOUT_MS, DEFAULT_MCP_URL, loadConfig, requestHeaders } from "../src/config.js";

describe("loadConfig", () => {
  it("defaults to the hosted meigu.io MCP URL with no API key", () => {
    const config = loadConfig({});
    expect(config.url).toBe(DEFAULT_MCP_URL);
    expect(config.apiKey).toBeUndefined();
  });

  it("picks up MEIGU_API_KEY", () => {
    const config = loadConfig({ MEIGU_API_KEY: "ko_live_abc" });
    expect(config.apiKey).toBe("ko_live_abc");
  });

  it("treats empty/whitespace MEIGU_API_KEY as unset", () => {
    expect(loadConfig({ MEIGU_API_KEY: "  " }).apiKey).toBeUndefined();
    expect(loadConfig({ MEIGU_API_KEY: "" }).apiKey).toBeUndefined();
  });

  it("honors MEIGU_MCP_URL override", () => {
    const config = loadConfig({ MEIGU_MCP_URL: "http://localhost:8788/mcp" });
    expect(config.url).toBe("http://localhost:8788/mcp");
  });

  it("still reads the former KO_ names, and prefers the new ones", () => {
    const old = { KO_API_KEY: "ko_live_old", KO_MCP_URL: "http://localhost:1/mcp", KO_MCP_CONNECT_TIMEOUT_MS: "500" };
    expect(loadConfig(old)).toEqual({ url: "http://localhost:1/mcp", apiKey: "ko_live_old", connectTimeoutMs: 500 });
    expect(loadConfig({ ...old, MEIGU_API_KEY: "ko_live_new" }).apiKey).toBe("ko_live_new");
    // A blank new name does not hide a value under the old one.
    expect(loadConfig({ ...old, MEIGU_API_KEY: " " }).apiKey).toBe("ko_live_old");
    expect(() => loadConfig({ KO_MCP_URL: "not a url" })).toThrow(/^KO_MCP_URL is not/);
  });

  it("rejects an invalid URL", () => {
    expect(() => loadConfig({ MEIGU_MCP_URL: "not a url" })).toThrow(/not a valid URL/);
  });

  it("rejects a non-http(s) URL", () => {
    expect(() => loadConfig({ MEIGU_MCP_URL: "ftp://mcp.meigu.io/mcp" })).toThrow(/http\(s\)/);
  });

  it("defaults connectTimeoutMs to 10000", () => {
    expect(DEFAULT_CONNECT_TIMEOUT_MS).toBe(10_000);
    expect(loadConfig({}).connectTimeoutMs).toBe(DEFAULT_CONNECT_TIMEOUT_MS);
  });

  it("honors MEIGU_MCP_CONNECT_TIMEOUT_MS override", () => {
    expect(loadConfig({ MEIGU_MCP_CONNECT_TIMEOUT_MS: "2500" }).connectTimeoutMs).toBe(2500);
  });

  it("rejects non-positive or non-integer connect timeouts", () => {
    expect(() => loadConfig({ MEIGU_MCP_CONNECT_TIMEOUT_MS: "0" })).toThrow(/positive integer/);
    expect(() => loadConfig({ MEIGU_MCP_CONNECT_TIMEOUT_MS: "abc" })).toThrow(/positive integer/);
    expect(() => loadConfig({ MEIGU_MCP_CONNECT_TIMEOUT_MS: "1.5" })).toThrow(/positive integer/);
  });
});

describe("requestHeaders", () => {
  it("sends Authorization Bearer when an API key is configured", () => {
    expect(requestHeaders({ url: DEFAULT_MCP_URL, apiKey: "ko_live_abc" })).toEqual({
      Authorization: "Bearer ko_live_abc",
    });
  });

  it("sends no headers in demo mode", () => {
    expect(requestHeaders({ url: DEFAULT_MCP_URL })).toEqual({});
  });
});
