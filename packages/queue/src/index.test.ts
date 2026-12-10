import { describe, expect, test } from "bun:test";
import { assertPayload, isOutboxEventType, OUTBOX_ROUTES, redisConnection } from "./index";

describe("outbox routing", () => {
  test("knows registered event types only", () => {
    expect(isOutboxEventType("email.send")).toBe(true);
    expect(isOutboxEventType("toString")).toBe(false);
    expect(isOutboxEventType("nope")).toBe(false);
  });

  test("validates payloads against the route schema", () => {
    const { schema } = OUTBOX_ROUTES["email.send"];
    expect(assertPayload(schema, { to: "a@example.test", subject: "Hi", text: "x" }).to).toBe("a@example.test");
    expect(() => assertPayload(schema, { to: "not-an-email", subject: "", text: "x" })).toThrow(/Invalid job payload/);
  });
});

describe("redisConnection", () => {
  test("parses credentials and tls from the URL", () => {
    expect(redisConnection("rediss://user:pw@cache.example:6380")).toMatchObject({
      host: "cache.example",
      port: 6380,
      username: "user",
      password: "pw",
      tls: {},
      maxRetriesPerRequest: null,
    });
  });
});
