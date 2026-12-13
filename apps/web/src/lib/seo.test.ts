import { describe, expect, test } from "bun:test";
import { alternatesFor, buildSitemap, localePath, siteUrl } from "./seo";

describe("localePath / alternatesFor", () => {
  test("Thai at the root, English under /en", () => {
    expect(localePath("th", "/p/x")).toBe("/p/x");
    expect(localePath("en", "/p/x")).toBe("/en/p/x");
    expect(localePath("en", "/")).toBe("/en");
  });
  test("an English page is canonical to itself and lists both languages", () => {
    expect(alternatesFor("en", "/c/books")).toEqual({
      canonical: "/en/c/books",
      languages: { th: "/c/books", en: "/en/c/books", "x-default": "/c/books" },
    });
  });
});

describe("buildSitemap", () => {
  test("home, help, categories and products, each with its English alternate", () => {
    const map = buildSitemap(
      { categories: [{ slug: "books", updatedAt: "2026-12-01T00:00:00Z" }], products: [{ slug: "pen", updatedAt: "2026-12-02T00:00:00Z" }] },
      ["shipping"],
      "https://shop.example",
    );
    expect(map.map((e) => e.url)).toEqual([
      "https://shop.example/",
      "https://shop.example/help",
      "https://shop.example/help/shipping",
      "https://shop.example/c/books",
      "https://shop.example/p/pen",
    ]);
    expect(map.at(-1)).toMatchObject({ lastModified: "2026-12-02T00:00:00Z", alternates: { languages: { en: "https://shop.example/en/p/pen" } } });
    expect(map[0]!.alternates!.languages).toMatchObject({ en: "https://shop.example/en" });
  });
});

describe("siteUrl", () => {
  test("an empty APP_URL (unset Docker build arg) falls back instead of breaking new URL()", () => {
    const saved = process.env.APP_URL;
    try {
      process.env.APP_URL = "";
      expect(siteUrl()).toBe("http://localhost:3000");
      process.env.APP_URL = "https://shop.example/";
      expect(siteUrl()).toBe("https://shop.example");
    } finally {
      if (saved === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = saved;
    }
  });
});
