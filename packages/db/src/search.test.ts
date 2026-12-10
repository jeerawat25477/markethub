import { describe, expect, test } from "bun:test";
import { buildSearchText, escapeLike, normalizeSearch } from "./search";

describe("search text", () => {
  test("joins every searchable field, lower-cased", () => {
    expect(
      buildSearchText({
        title: "เสื้อยืด Cotton  100%",
        brand: "Siam Cotton",
        skus: ["SC-TEE-RED-M"],
        categoryNames: ["เสื้อผ้าผู้ชาย", "Men's Clothing"],
      }),
    ).toBe("เสื้อยืด cotton 100% | siam cotton | sc-tee-red-m | เสื้อผ้าผู้ชาย | men's clothing");
  });

  test("skips missing parts", () => {
    expect(buildSearchText({ title: "หนังสือ", brand: null })).toBe("หนังสือ");
  });

  test("normalises Thai input to NFC so stored text and queries match", () => {
    const decomposed = "เสื้อ".normalize("NFD");
    expect(normalizeSearch(` ${decomposed} `)).toBe("เสื้อ");
  });

  test("escapes LIKE wildcards", () => {
    expect(escapeLike("100%_off\\")).toBe("100\\%\\_off\\\\");
  });
});
