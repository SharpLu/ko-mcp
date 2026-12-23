interface Env {
  MEIGU_API_URL?: string;
  /** Former name, read when MEIGU_API_URL is not set (self-hosted copies). */
  KO_API_URL?: string;
  // NOTE: deliberately no API key. This worker must never hold a server-side
  // API key — a shared key would let anonymous callers spend a paid quota.
  // Each request carries the caller's own key (see auth.ts / index.ts).
}
