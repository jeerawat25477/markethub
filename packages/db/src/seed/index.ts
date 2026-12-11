/**
 * Development seed: `bun run db:seed`. Safe to re-run: it clears catalog tables
 * and rebuilds them, and overwrites the same image keys in storage.
 * Refuses to run in production (load reference geo data there with `bun run db:seed:geo`).
 */
import { inArray, like, sql } from "drizzle-orm";
import { parseEnv, StorageEnv } from "@repo/config";
import { createStorage } from "@repo/storage";
import { client, db, schema } from "../index";
import { importGeo } from "../geo/import";
import { buildSearchText } from "../search";
import {
  ATTRIBUTES,
  BANNERS,
  SHIPPING_METHODS,
  COUPONS,
  BRANDS,
  CATEGORIES,
  COLOR_HEX,
  FEATURED_KEYS,
  FLASH_DEAL_KEYS,
  PRODUCTS,
  type SeedProduct,
  STORES,
} from "./data";
import { bannerSvg, productSvg } from "./images";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed a production database.");
  process.exit(1);
}

const storage = createStorage(parseEnv(StorageEnv));
const IMAGE_PREFIX = "public/catalog/";
const baht = (n: number) => Math.round(n * 100);
const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Deterministic PRNG so every seed run produces the same stock levels. */
function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function stockFor(sku: string) {
  const r = rng(sku)();
  if (r < 0.08) return 0; // sold out
  if (r < 0.22) return 1 + Math.floor(r * 20) % 4; // low stock: 1–4
  return 10 + Math.floor(r * 190);
}

type VariantDraft = { options: Record<string, string>; extra: number };

function variantsOf(p: SeedProduct): VariantDraft[] {
  let rows: VariantDraft[] = [{ options: {}, extra: 0 }];
  const expand = (code: string, values: { value: string; extra: number }[]) => {
    rows = rows.flatMap((r) => values.map((v) => ({ options: { ...r.options, [code]: v.value }, extra: r.extra + v.extra })));
  };
  if (p.axes?.color) expand("color", p.axes.color.map((value) => ({ value, extra: 0 })));
  if (p.axes?.size) expand("size", p.axes.size.map((value) => ({ value, extra: 0 })));
  if (p.axes?.capacity) expand("capacity", p.axes.capacity);
  return rows;
}

async function upload(key: string, svg: string) {
  const bytes = new TextEncoder().encode(svg);
  await storage.write(key, bytes, "image/svg+xml");
  return { storageKey: key, contentType: "image/svg+xml", sizeBytes: bytes.byteLength };
}

async function main() {
  const started = performance.now();

  // ---- 1. Images first (storage is outside the DB transaction) ----
  const categoryOf = new Map<string, (typeof CATEGORIES)[number]>();
  for (const parent of CATEGORIES) for (const child of parent.children) categoryOf.set(child.slug, parent);

  type ImageDraft = { productKey: string; color?: string; view: number; asset: Awaited<ReturnType<typeof upload>> };
  const productImages: ImageDraft[] = [];
  await Promise.all(
    PRODUCTS.map(async (p) => {
      const parent = categoryOf.get(p.category)!;
      const colors = p.axes?.color ?? [];
      const shots = colors.length
        ? colors.map((color) => ({ color, view: 0 }))
        : [{ color: undefined, view: 0 }, { color: undefined, view: 1 }];
      for (const [i, shot] of shots.entries()) {
        const key = `${IMAGE_PREFIX}products/${p.key}-${i + 1}.svg`;
        const svg = productSvg({
          title: p.title,
          brand: p.brand,
          shape: parent.shape,
          hue: parent.hue,
          color: shot.color ? COLOR_HEX[shot.color] : undefined,
          view: shot.view,
        });
        productImages.push({ productKey: p.key, color: shot.color, view: i, asset: await upload(key, svg) });
      }
    }),
  );
  const bannerAssets = await Promise.all(
    BANNERS.map(async (b) => {
      const parent = CATEGORIES.find((c) => c.hue === b.hue) ?? CATEGORIES[0]!;
      return upload(`${IMAGE_PREFIX}banners/${b.key}.svg`, bannerSvg({ hue: b.hue, shape: parent.shape }));
    }),
  );

  // ---- 2. Rebuild catalog rows in one transaction ----
  const counts = await db.transaction(async (tx) => {
    // Dev orders point at catalog rows, so they go first (payments restrict deletes)
    await tx.delete(schema.paymentEvents);
    await tx.delete(schema.refunds);
    await tx.delete(schema.payments);
    await tx.delete(schema.orders);
    await tx.delete(schema.checkoutSessions);
    await tx.delete(schema.inventoryMovements);
    await tx.delete(schema.shippingMethods);
    await tx.delete(schema.flashDeals);
    await tx.delete(schema.banners);
    await tx.delete(schema.productImages);
    await tx.delete(schema.productAttributeValues);
    await tx.delete(schema.inventory);
    await tx.delete(schema.productVariants);
    await tx.delete(schema.products);
    await tx.delete(schema.mediaAssets).where(like(schema.mediaAssets.storageKey, `${IMAGE_PREFIX}%`));
    await tx.delete(schema.attributes);
    await tx.delete(schema.brands);
    await tx.execute(sql`delete from categories where parent_id is not null`);
    await tx.delete(schema.categories);
    await tx.delete(schema.stores).where(inArray(schema.stores.slug, STORES.map((s) => s.slug)));

    const stores = await tx.insert(schema.stores).values(STORES.map((s) => ({ ...s }))).returning();
    const storeId = new Map(stores.map((s) => [s.slug, s.id]));

    const categoryId = new Map<string, string>();
    const categoryNames = new Map<string, string[]>();
    for (const [i, parent] of CATEGORIES.entries()) {
      const [row] = await tx
        .insert(schema.categories)
        .values({ slug: parent.slug, nameTh: parent.th, nameEn: parent.en, icon: parent.icon, sortOrder: i })
        .returning();
      categoryId.set(parent.slug, row!.id);
      const children = await tx
        .insert(schema.categories)
        .values(parent.children.map((c, j) => ({ parentId: row!.id, slug: c.slug, nameTh: c.th, nameEn: c.en, sortOrder: j })))
        .returning();
      for (const c of children) {
        categoryId.set(c.slug, c.id);
        categoryNames.set(c.slug, [c.nameTh, c.nameEn, parent.th, parent.en]);
      }
    }

    const brands = await tx.insert(schema.brands).values(BRANDS.map((name) => ({ name, slug: slugify(name) }))).returning();
    const brandId = new Map(brands.map((b) => [b.name, b.id]));

    const attrs = await tx
      .insert(schema.attributes)
      .values(ATTRIBUTES.map((a, i) => ({ code: a.code, nameTh: a.th, nameEn: a.en, isVariantAxis: a.axis, sortOrder: i })))
      .returning();
    const attrId = new Map(attrs.map((a) => [a.code, a.id]));

    const assets = await tx
      .insert(schema.mediaAssets)
      .values([...productImages.map((i) => i.asset), ...bannerAssets].map((a) => ({ ...a, width: 800, height: 800 })))
      .returning();
    const assetId = new Map(assets.map((a) => [a.storageKey, a.id]));

    let variantCount = 0;
    const now = Date.now();
    for (const [index, p] of PRODUCTS.entries()) {
      const drafts = variantsOf(p);
      const brandCode = slugify(p.brand).split("-").map((w) => w[0]).join("").toUpperCase();
      const skus = drafts.map((_, i) => `${brandCode}-${p.key.toUpperCase().slice(0, 18)}-${String(i + 1).padStart(2, "0")}`);

      const [product] = await tx
        .insert(schema.products)
        .values({
          storeId: storeId.get(p.store)!,
          categoryId: categoryId.get(p.category)!,
          brandId: brandId.get(p.brand)!,
          slug: p.key,
          title: p.title,
          description: `${p.blurb}\n\nสินค้าจากร้านที่ผ่านการตรวจสอบ จัดส่งทั่วประเทศ`,
          status: "active",
          isFeatured: FEATURED_KEYS.includes(p.key),
          searchText: buildSearchText({ title: p.title, brand: p.brand, skus, categoryNames: categoryNames.get(p.category) }),
          // Spread creation times so "newest" has a stable, meaningful order
          createdAt: new Date(now - (PRODUCTS.length - index) * 3_600_000),
        })
        .returning();

      const variants = await tx
        .insert(schema.productVariants)
        .values(
          drafts.map((d, i) => ({
            productId: product!.id,
            sku: skus[i]!,
            options: d.options,
            priceAmount: baht(p.price + d.extra),
            compareAtAmount: p.compareAt ? baht(p.compareAt + d.extra) : null,
            isDefault: i === 0,
            position: i,
          })),
        )
        .returning();
      variantCount += variants.length;

      const stock = variants.map((v) => ({ variantId: v.id, onHand: stockFor(v.sku) }));
      await tx.insert(schema.inventory).values(stock);
      // Every stock level starts with a movement, so sum(movements) always equals inventory
      const opening = stock.filter((s) => s.onHand > 0);
      if (opening.length) {
        await tx.insert(schema.inventoryMovements).values(opening.map((s) => ({ variantId: s.variantId, deltaOnHand: s.onHand, reason: "initial" as const, note: "seed" })));
      }

      const specRows = Object.entries(p.specs).map(([code, value]) => ({ productId: product!.id, attributeId: attrId.get(code)!, value: value! }));
      if (specRows.length) await tx.insert(schema.productAttributeValues).values(specRows);

      const images = productImages.filter((i) => i.productKey === p.key).sort((a, b) => a.view - b.view);
      await tx.insert(schema.productImages).values(
        images.map((img, position) => ({
          productId: product!.id,
          // Colour shots link to the first variant of that colour; the API matches them by colour
          variantId: img.color ? variants.find((v) => v.options.color === img.color)?.id : null,
          mediaAssetId: assetId.get(img.asset.storageKey)!,
          alt: img.color ? `${p.title} สี${img.color}` : p.title,
          position,
        })),
      );

      if (FLASH_DEAL_KEYS.includes(p.key)) {
        const v = variants[0]!;
        const dealBaht = Math.max(9, Math.floor((v.priceAmount / 100) * 0.8 / 10) * 10 - 1); // e.g. 799
        const hours = 24 + (FLASH_DEAL_KEYS.indexOf(p.key) % 3) * 24;
        await tx.insert(schema.flashDeals).values({
          variantId: v.id,
          dealAmount: baht(dealBaht),
          startsAt: new Date(now - 3_600_000),
          endsAt: new Date(now + hours * 3_600_000),
        });
      }
    }

    await tx.insert(schema.shippingMethods).values(SHIPPING_METHODS);

    await tx.insert(schema.coupons).values(
      COUPONS.map(({ store, ...c }) => ({
        ...c,
        storeId: storeId.get(store)!,
        startsAt: new Date(now - 86_400_000),
        endsAt: new Date(now + 365 * 86_400_000),
      })),
    );

    await tx.insert(schema.banners).values(
      BANNERS.map((b, i) => ({
        mediaAssetId: assetId.get(bannerAssets[i]!.storageKey)!,
        titleTh: b.th,
        titleEn: b.en,
        subtitleTh: b.subTh,
        subtitleEn: b.subEn,
        href: b.href,
        sortOrder: i,
      })),
    );

    return { stores: stores.length, categories: categoryId.size, brands: brands.length, products: PRODUCTS.length, variants: variantCount, images: assets.length };
  });

  console.log(`Seeded ${JSON.stringify(counts)} in ${Math.round(performance.now() - started)} ms`);
  console.log(`Geo ${JSON.stringify(await importGeo(db))}`);
}

try {
  await main();
} finally {
  await client.end({ timeout: 5 });
}
