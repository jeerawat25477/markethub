import { describe, expect, test } from "bun:test";

// The module reads env and opens a (lazy) Redis client; give it what it needs to load
process.env.BETTER_AUTH_SECRET ??= "x".repeat(32);
process.env.MOCK_PAYMENT_SECRET ??= "x".repeat(32);
process.env.INTERNAL_JOB_SECRET ??= "x".repeat(32);
process.env.STORAGE_ENDPOINT ??= "http://localhost:9000";
process.env.STORAGE_PUBLIC_URL ??= "http://localhost:9000/b";
process.env.STORAGE_BUCKET ??= "bucket";
process.env.STORAGE_ACCESS_KEY_ID ??= "k";
process.env.STORAGE_SECRET_ACCESS_KEY ??= "s";
// Trusted proxies: the default loopback ranges (AUTH_TRUSTED_PROXIES)
const { callerKey, hit, windowOf } = await import("./rate-limit");

const rule = { name: "t", limit: 2, windowSec: 60 };
const headers = (h: Record<string, string>) => new Headers(h);

describe("windowOf", () => {
  test("buckets by window and counts down to the next one", () => {
    expect(windowOf(rule, 120_000)).toEqual({ bucket: 2, retryAfter: 60 });
    expect(windowOf(rule, 179_999)).toEqual({ bucket: 2, retryAfter: 1 });
    expect(windowOf(rule, 180_000).bucket).toBe(3);
  });
});

describe("callerKey", () => {
  test("a signed-in caller counts by session, whatever the IP", () => {
    const a = callerKey(headers({ cookie: "x=1; mh.session_token=abc.def", "x-forwarded-for": "203.0.113.9" }));
    const b = callerKey(headers({ cookie: "mh.session_token=abc.def", "x-forwarded-for": "203.0.113.10" }));
    expect(a).toStartWith("s:");
    expect(a).toBe(b);
    expect(a).not.toContain("abc");
    expect(callerKey(headers({ cookie: "__Secure-mh.session_token=abc.def" }))).toBe(a);
  });
  test("a guest counts by the client IP after trusted proxies", () => {
    expect(callerKey(headers({ "x-forwarded-for": "203.0.113.9, 127.0.0.1" }))).toBe("ip:203.0.113.9");
    // A client can't pick its IP by sending its own x-forwarded-for: the right-most untrusted hop wins
    expect(callerKey(headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))).toBe("ip:203.0.113.9");
  });
  test("unknown callers (proxy-only chain, loopback, no header) are not pooled", () => {
    expect(callerKey(headers({ "x-forwarded-for": "::1, 127.0.0.1" }))).toBeNull();
    expect(callerKey(headers({ "x-forwarded-for": "127.0.0.1" }))).toBeNull();
    expect(callerKey(headers({}))).toBeNull();
  });
});

describe("hit", () => {
  test("over the limit returns the wait; at the limit passes", async () => {
    let n = 0;
    const fake = { eval: async () => ++n };
    expect(await hit(rule, "ip:x", 120_000, fake)).toBeNull();
    expect(await hit(rule, "ip:x", 120_000, fake)).toBeNull();
    expect(await hit(rule, "ip:x", 150_000, fake)).toBe(30);
  });
  test("fails open when Redis errors or hangs", async () => {
    expect(await hit(rule, "ip:x", 0, { eval: async () => Promise.reject(new Error("down")) })).toBeNull();
    const started = Date.now();
    expect(await hit(rule, "ip:x", 0, { eval: () => new Promise(() => {}) })).toBeNull();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
