import { describe, expect, test } from "bun:test";
import { parseCsv } from "@repo/contracts";
import { ImportFileError, type ImportLookups, planImport } from "./import-rows";

const STORE = "store-1";
const lookups = (): ImportLookups => ({
  categories: new Map([["men-clothing", "cat-1"]]),
  brands: new Map([["siam-cotton", "brand-1"], ["siam cotton", "brand-1"]]),
  handles: new Map([["old-tee", { storeId: STORE, productId: "prod-old" }], ["their-tee", { storeId: "store-2", productId: "prod-x" }]]),
  skus: new Map([
    ["OLD-1", { storeId: STORE, productId: "prod-old", variantId: "var-old" }],
    ["THEIRS-1", { storeId: "store-2", productId: "prod-x", variantId: "var-x" }],
  ]),
});
const HEADER = "handle,title,category,brand,description,sku,color,size,price,compare_at,stock";
const plan = (lines: string[]) => planImport(parseCsv([HEADER, ...lines].join("\n")), STORE, lookups());

describe("planImport", () => {
  test("groups rows by handle and converts baht to satang", () => {
    const p = plan([
      "new-tee,เสื้อใหม่,men-clothing,Siam Cotton,ผ้านุ่ม,NEW-1,ดำ,M,199,290,10",
      "new-tee,เสื้อใหม่,men-clothing,Siam Cotton,ผ้านุ่ม,new-2,ดำ,L,199.50,,0",
      'old-tee,เสื้อเก่า,men-clothing,,,OLD-1,,,"1,299.00",,5',
    ]);
    expect(p.errors).toEqual([]);
    expect(p.totalRows).toBe(3);
    const [fresh, old] = p.products;
    expect(fresh).toMatchObject({ handle: "new-tee", productId: null, categoryId: "cat-1", brandId: "brand-1" });
    expect(fresh!.variants.map((v) => [v.sku, v.price, v.compareAt, v.stock, v.options])).toEqual([
      ["NEW-1", 19900, 29000, 10, { color: "ดำ", size: "M" }],
      ["NEW-2", 19950, null, 0, { color: "ดำ", size: "L" }],
    ]);
    expect(old).toMatchObject({ productId: "prod-old", variants: [{ sku: "OLD-1", variantId: "var-old", price: 129900 }] });
  });

  test("reports each bad cell with its file row and column, and keeps good rows", () => {
    const p = plan([
      "ok-tee,เสื้อดี,men-clothing,,,OK-1,,,100,,1",
      "x,สั้น,shoes,ไม่มีแบรนด์,,bad sku,,,abc,50,-1",
      "ok-tee,เสื้อดี,men-clothing,,,OK-1,ขาว,,100,,1",
      "their-tee,ของคนอื่น,men-clothing,,,THEIRS-1,,,100,,1",
      "ok-tee,เสื้อดี,men-clothing,,,OK-2,,,100,90,1",
    ]);
    expect(p.products.map((x) => x.variants.map((v) => v.sku))).toEqual([["OK-1"]]);
    const at = (row: number) => p.errors.filter((e) => e.row === row).map((e) => e.column);
    expect(at(3)).toEqual(["handle", "category", "brand", "sku", "price", "stock"]);
    expect(at(4)).toEqual(["sku"]); // repeats row 2
    expect(at(5)).toEqual(["handle", "sku"]); // another store's handle and SKU
    expect(at(6)).toEqual(["compare_at"]);
  });

  test("two variants of a product cannot share colour and size", () => {
    const p = plan(["a-tee,เสื้อเอ,men-clothing,,,A-1,ดำ,M,100,,1", "a-tee,เสื้อเอ,men-clothing,,,A-2,ดำ,M,100,,1"]);
    expect(p.errors).toEqual([{ row: 3, column: "color", message: "same colour/size as row 2" }]);
  });

  test("a SKU of another product in the same store is an error", () => {
    const p = plan(["new-tee,เสื้อใหม่,men-clothing,,,OLD-1,,,100,,1"]);
    expect(p.errors[0]).toMatchObject({ row: 2, column: "sku" });
  });

  test("rejects unusable files", () => {
    expect(() => planImport([], STORE, lookups())).toThrow(ImportFileError);
    expect(() => planImport(parseCsv("handle,title\nx,y"), STORE, lookups())).toThrow("missing_columns:category,sku,price,stock");
    expect(() => planImport(parseCsv(HEADER), STORE, lookups())).toThrow("no_rows");
    const many = [HEADER, ...Array.from({ length: 1001 }, (_, i) => `t-${i},title,men-clothing,,,S-${i},,,1,,1`)].join("\n");
    expect(() => planImport(parseCsv(many), STORE, lookups())).toThrow("too_many_rows");
  });
});
