import { describe, expect, test } from "bun:test";
import { buildObjectKey, publicUrl } from "./index";

const UUID = "[0-9a-f-]{36}";
const at = new Date("2026-12-10T00:00:00Z");

describe("buildObjectKey", () => {
  test("slugifies the name and keeps the extension", () => {
    expect(buildObjectKey("products", "Red Shirt (Front).JPG", at)).toMatch(
      new RegExp(`^products/2026/12/${UUID}-red-shirt-front\\.jpg$`),
    );
  });

  test("drops characters that are not URL-safe, such as Thai text", () => {
    expect(buildObjectKey("products", "เสื้อ.png", at)).toMatch(new RegExp(`^products/2026/12/${UUID}\\.png$`));
  });

  test("blocks path traversal", () => {
    const key = buildObjectKey("products", "../../etc/passwd", at);
    expect(key).not.toContain("..");
    expect(key.startsWith("products/2026/12/")).toBe(true);
  });
});

describe("publicUrl", () => {
  test("joins the base and key without double slashes", () => {
    expect(publicUrl("http://localhost:9000/markethub/", "public/catalog/a b.svg")).toBe(
      "http://localhost:9000/markethub/public/catalog/a%20b.svg",
    );
  });

  test("refuses private keys", () => {
    expect(() => publicUrl("https://cdn.example", "uploads/user/x.png")).toThrow(/public/);
  });
});
