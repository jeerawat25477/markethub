import { createHash } from "node:crypto";
import { Elysia } from "elysia";
import { clientIp, trustedProxyList } from "@repo/auth";
import { env } from "../env";
import { redis } from "./services";

/** One limit: at most `limit` requests per `windowSec` for each caller. */
export type RateRule = { name: string; limit: number; windowSec: number };

/** Limits on the write routes a script could hammer (ADR-055). Sign-in and sign-up use Better Auth's own (ADR-021). */
export const RATE_RULES = {
  placeOrder: { name: "order", limit: 10, windowSec: 60 },
  checkout: { name: "checkout", limit: 30, windowSec: 60 },
  pay: { name: "pay", limit: 20, windowSec: 60 },
  cart: { name: "cart", limit: 60, windowSec: 60 },
  upload: { name: "upload", limit: 30, windowSec: 60 },
  feedback: { name: "feedback", limit: 10, windowSec: 60 },
} as const satisfies Record<string, RateRule>;

const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?mh\.session_token=([^;]+)/;
const trustedProxies = trustedProxyList(env.AUTH_TRUSTED_PROXIES);

/**
 * Who a request counts against: the session when signed in (each account has its own
 * budget, also behind a shared NAT), otherwise the client IP after trusted proxies.
 * Null when neither is known (a proxy-only chain such as dev or the Next server itself):
 * such requests are not limited rather than all sharing one bucket.
 */
export function callerKey(headers: Headers): string | null {
  const token = headers.get("cookie")?.match(SESSION_COOKIE)?.[1];
  if (token) return `s:${createHash("sha256").update(decodeURIComponent(token)).digest("base64url").slice(0, 22)}`;
  const ip = clientIp(headers, trustedProxies);
  return ip ? `ip:${ip}` : null;
}

/** Fixed window: the bucket for `now` and the seconds until it resets. */
export function windowOf(rule: RateRule, nowMs: number) {
  const now = Math.floor(nowMs / 1000);
  const bucket = Math.floor(now / rule.windowSec);
  return { bucket, retryAfter: (bucket + 1) * rule.windowSec - now };
}

// INCR and set the expiry on the first hit, in one round trip
const SCRIPT = `local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n`;
/** Redis that answers slower than this is treated as down: the request goes through. */
const TIMEOUT_MS = 250;

/** The one Redis call `hit` makes; tests pass a stand-in. */
type Counter = { eval: (script: string, keys: number, ...args: string[]) => Promise<unknown> };

/**
 * Counts one hit. Returns the seconds to wait when over the limit, otherwise null.
 * Fails open: with Redis down or slow the shop keeps selling.
 */
export async function hit(rule: RateRule, caller: string, nowMs = Date.now(), client: Counter = redis): Promise<number | null> {
  if (!env.RATE_LIMIT_ENABLED) return null;
  const { bucket, retryAfter } = windowOf(rule, nowMs);
  const key = `${env.RATE_LIMIT_PREFIX}:${rule.name}:${caller}:${bucket}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const count = await Promise.race([
      client.eval(SCRIPT, 1, key, String(rule.windowSec + 1)),
      new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("redis timeout")), TIMEOUT_MS))),
    ]);
    return Number(count) > rule.limit ? retryAfter : null;
  } catch (err) {
    console.warn(`rate limit ${rule.name} skipped: ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** `{ rateLimit: RATE_RULES.cart }` on a route: 429 `rate_limited` with Retry-After when over. */
export const rateLimitPlugin = new Elysia({ name: "rate-limit" }).macro({
  rateLimit: (rule: RateRule) => ({
    async beforeHandle({ request, set, status }) {
      const caller = callerKey(request.headers);
      if (!caller) return;
      const wait = await hit(rule, caller);
      if (wait === null) return;
      set.headers["retry-after"] = String(wait);
      return status(429, { error: "rate_limited" });
    },
  }),
});
