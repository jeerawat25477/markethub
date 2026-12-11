/**
 * Pure checks for a CSV import: turns parsed rows into products/variants to write, plus
 * an error per bad cell (row numbers are 1-based file lines, header = 1).
 * Database facts (categories, brands, who owns a SKU or handle) come in as lookups.
 */
import { bahtToSatang, IMPORT_COLUMNS, type ImportColumn, MAX_IMPORT_ROWS, REQUIRED_IMPORT_COLUMNS } from "@repo/contracts";
import type { ImportError } from "@repo/db/schema";

export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/;
export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,38}[A-Z0-9]$/;

export type ImportLookups = {
  /** Leaf category slug → id. */
  categories: Map<string, string>;
  /** Brand slug or lower-case name → id. */
  brands: Map<string, string>;
  /** Product slug → owning store and id. */
  handles: Map<string, { storeId: string; productId: string }>;
  /** SKU → owning store and product. */
  skus: Map<string, { storeId: string; productId: string; variantId: string }>;
};

export type ImportVariant = {
  row: number;
  sku: string;
  options: Record<string, string>;
  price: number;
  compareAt: number | null;
  stock: number;
  variantId: string | null;
};
export type ImportProduct = {
  handle: string;
  productId: string | null;
  title: string;
  description: string;
  categoryId: string;
  brandId: string | null;
  variants: ImportVariant[];
};
export type ImportPlan = { products: ImportProduct[]; errors: ImportError[]; totalRows: number };

export class ImportFileError extends Error {}

/** Checks the header and every row. Throws ImportFileError when the file as a whole is unusable. */
export function planImport(rows: string[][], storeId: string, lookups: ImportLookups): ImportPlan {
  const [header, ...data] = rows;
  if (!header) throw new ImportFileError("empty_file");
  const names = header.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_IMPORT_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length) throw new ImportFileError(`missing_columns:${missing.join(",")}`);
  if (data.length === 0) throw new ImportFileError("no_rows");
  if (data.length > MAX_IMPORT_ROWS) throw new ImportFileError("too_many_rows");
  const index = new Map(IMPORT_COLUMNS.map((c) => [c, names.indexOf(c)] as const));
  const cell = (r: string[], c: ImportColumn) => {
    const i = index.get(c)!;
    return i < 0 ? "" : (r[i] ?? "").trim();
  };

  const errors: ImportError[] = [];
  const products = new Map<string, ImportProduct>();
  const seenSkus = new Map<string, number>();

  data.forEach((r, i) => {
    const row = i + 2;
    const fail = (column: ImportColumn | null, message: string) => errors.push({ row, column, message });
    const before = errors.length;

    const handle = cell(r, "handle").toLowerCase();
    const title = cell(r, "title");
    const sku = cell(r, "sku").toUpperCase();
    const categorySlug = cell(r, "category").toLowerCase();
    const brandRef = cell(r, "brand");
    const price = bahtToSatang(cell(r, "price"));
    const compareRaw = cell(r, "compare_at");
    const compareAt = compareRaw ? bahtToSatang(compareRaw) : null;
    const stockRaw = cell(r, "stock");
    const stock = /^\d{1,7}$/.test(stockRaw) ? Number(stockRaw) : null;

    if (!HANDLE_PATTERN.test(handle)) fail("handle", "handle must be 3–60 lowercase letters, digits or dashes");
    else {
      const owner = lookups.handles.get(handle);
      if (owner && owner.storeId !== storeId) fail("handle", "handle is used by another store");
    }
    if (title.length < 3 || title.length > 200) fail("title", "title must be 3–200 characters");
    const categoryId = lookups.categories.get(categorySlug);
    if (!categoryId) fail("category", `unknown category "${categorySlug}" (use a sub-category slug)`);
    const brandId = brandRef ? (lookups.brands.get(brandRef.toLowerCase()) ?? null) : null;
    if (brandRef && !brandId) fail("brand", `unknown brand "${brandRef}"`);
    if (!SKU_PATTERN.test(sku)) fail("sku", "SKU must be 3–40 letters, digits or dashes");
    else if (seenSkus.has(sku)) fail("sku", `SKU repeats row ${seenSkus.get(sku)}`);
    else {
      const owner = lookups.skus.get(sku);
      if (owner && owner.storeId !== storeId) fail("sku", "SKU belongs to another store");
      else if (owner && lookups.handles.get(handle)?.productId !== owner.productId) fail("sku", "SKU belongs to another product of yours");
    }
    if (price === null || price < 100) fail("price", "price must be a baht amount of at least 1.00");
    if (compareRaw && compareAt === null) fail("compare_at", "compare_at must be a baht amount");
    else if (compareAt !== null && price !== null && compareAt <= price) fail("compare_at", "compare_at must be higher than price");
    if (stock === null) fail("stock", "stock must be a whole number 0 or more");
    if (cell(r, "description").length > 5000) fail("description", "description is longer than 5000 characters");
    const options: Record<string, string> = {};
    for (const axis of ["color", "size"] as const) {
      const value = cell(r, axis);
      if (value.length > 40) fail(axis, `${axis} is longer than 40 characters`);
      else if (value) options[axis] = value;
    }
    if (SKU_PATTERN.test(sku) && !seenSkus.has(sku)) seenSkus.set(sku, row);
    if (errors.length > before) return;

    let product = products.get(handle);
    if (!product) {
      product = {
        handle,
        productId: lookups.handles.get(handle)?.productId ?? null,
        title,
        description: cell(r, "description"),
        categoryId: categoryId!,
        brandId,
        variants: [],
      };
      products.set(handle, product);
    }
    const sameOptions = product.variants.find((v) => JSON.stringify(sortKeys(v.options)) === JSON.stringify(sortKeys(options)));
    if (sameOptions) return fail("color", `same colour/size as row ${sameOptions.row}`);
    product.variants.push({ row, sku, options, price: price!, compareAt, stock: stock!, variantId: lookups.skus.get(sku)?.variantId ?? null });
  });

  return { products: [...products.values()], errors, totalRows: data.length };
}

const sortKeys = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
