export const DEFAULT_MCP_URL = "https://mcp.meigu.io/mcp";
export const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;

export interface ProxyConfig {
  /** Remote Streamable HTTP MCP endpoint. */
  url: string;
  /** meigu.io API key; omitted -> remote serves demo mode. */
  apiKey?: string;
  /** Max time to wait for the initial remote connection (ms). Default 10000. */
  connectTimeoutMs?: number;
}

type Env = Record<string, string | undefined>;

/** `MEIGU_<name>`, else the former `KO_<name>`; reports which variable was read. */
function readEnv(env: Env, name: string): { variable: string; value?: string } {
  for (const variable of [`MEIGU_${name}`, `KO_${name}`]) {
    const value = env[variable]?.trim();
    if (value) return { variable, value };
  }
  return { variable: `MEIGU_${name}` };
}

/** Parse configuration from environment variables. Pure — pass a custom env for tests. */
export function loadConfig(env: Env = process.env): ProxyConfig {
  const url = readEnv(env, "MCP_URL");
  const raw = url.value ?? DEFAULT_MCP_URL;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${url.variable} is not a valid URL: "${raw}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${url.variable} must be an http(s) URL, got "${parsed.protocol}//"`);
  }

  let connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS;
  const timeout = readEnv(env, "MCP_CONNECT_TIMEOUT_MS");
  if (timeout.value) {
    const n = Number(timeout.value);
    if (!Number.isInteger(n) || n <= 0) {
      throw new Error(`${timeout.variable} must be a positive integer, got "${timeout.value}"`);
    }
    connectTimeoutMs = n;
  }

  const apiKey = readEnv(env, "API_KEY").value;
  const config: ProxyConfig = { url: parsed.toString(), connectTimeoutMs };
  if (apiKey) config.apiKey = apiKey;
  return config;
}

/** HTTP headers to send to the remote MCP server. */
export function requestHeaders(config: ProxyConfig): Record<string, string> {
  return config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {};
}
