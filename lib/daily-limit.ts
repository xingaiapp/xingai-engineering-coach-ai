/**
 * Daily spend guard for routes that call a paid LLM.
 *
 * Two counters per UTC day: one per client IP and one for the whole instance.
 * A limit of 0 disables that counter.
 *
 * State lives in process memory. On serverless a cold start or a second
 * instance resets it, so this is a cost brake, not an exact quota. Pair it with
 * a monthly usage cap in the provider dashboard.
 */

export type DailyLimitResult =
  | { ok: true }
  | { ok: false; scope: "client" | "global"; limit: number; resetAt: string };

export type DailyLimiterOptions = {
  perClient: number;
  global: number;
  now?: () => Date;
  /** Max tracked clients before the table is cleared (memory guard). */
  maxClients?: number;
};

export function parseLimit(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function utcDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createDailyLimiter(opts: DailyLimiterOptions) {
  const now = opts.now ?? (() => new Date());
  const maxClients = opts.maxClients ?? 10_000;
  let day = utcDayKey(now());
  let globalCount = 0;
  const clients = new Map<string, number>();

  function rollDay(today: string) {
    if (today !== day) {
      day = today;
      globalCount = 0;
      clients.clear();
    }
  }

  return {
    /** Count one paid call for `clientId`. Call it only when a paid call is about to happen. */
    consume(clientId: string): DailyLimitResult {
      const today = utcDayKey(now());
      rollDay(today);
      const resetAt = `${today}T24:00:00Z`;

      if (opts.global > 0 && globalCount >= opts.global) {
        return { ok: false, scope: "global", limit: opts.global, resetAt };
      }
      const used = clients.get(clientId) ?? 0;
      if (opts.perClient > 0 && used >= opts.perClient) {
        return { ok: false, scope: "client", limit: opts.perClient, resetAt };
      }
      if (clients.size >= maxClients && !clients.has(clientId)) clients.clear();
      clients.set(clientId, used + 1);
      globalCount += 1;
      return { ok: true };
    },
  };
}

/** Best-effort client IP behind Vercel / a proxy. Falls back to a shared bucket. */
export function getClientIp(req: Request): string {
  const fwd =
    req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for");
  const first = fwd?.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
