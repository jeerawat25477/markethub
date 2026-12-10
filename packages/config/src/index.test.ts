import { describe, expect, test } from "bun:test";
import { Type as T } from "@sinclair/typebox";
import { EnvError, MailEnv, parseEnv, RedisEnv } from "./index";

describe("parseEnv", () => {
  test("applies defaults and converts numbers", () => {
    const env = parseEnv(MailEnv, { SMTP_PORT: "2525" });
    expect(env).toEqual({
      SMTP_HOST: "localhost",
      SMTP_PORT: 2525,
      MAIL_FROM: "MarketHub <no-reply@markethub.test>",
    });
  });

  test("treats empty strings as missing so defaults apply", () => {
    expect(parseEnv(RedisEnv, { REDIS_URL: "" }).REDIS_URL).toBe("redis://localhost:6379");
  });

  test("ignores variables outside the schema", () => {
    expect(parseEnv(RedisEnv, { OTHER: "x" })).toEqual({ REDIS_URL: "redis://localhost:6379" });
  });

  test("lists every invalid variable in one error", () => {
    const schema = T.Object({ A: T.String(), B: T.String({ pattern: "^https?://" }) });
    expect(() => parseEnv(schema, { B: "ftp://x" })).toThrow(EnvError);
    try {
      parseEnv(schema, { B: "ftp://x" });
    } catch (e) {
      expect((e as Error).message).toContain("A:");
      expect((e as Error).message).toContain("B:");
    }
  });
});
