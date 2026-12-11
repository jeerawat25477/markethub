import { Type as T, type Static } from "@sinclair/typebox";
import { ImageDto, LocalizedText, MoneyDto, StoreRef } from "./catalog";
import { AppliedCouponDto } from "./coupons";

/** Most of one variant a cart line may hold; stock may lower it further. */
export const MAX_CART_LINE_QUANTITY = 10;

const Quantity = T.Integer({ minimum: 1, maximum: MAX_CART_LINE_QUANTITY });

export const VariantIdParams = T.Object({ variantId: T.String({ format: "uuid" }) });

/** A variant-axis value with its attribute name, e.g. สี: แดง. */
export const OptionDto = T.Object({ name: LocalizedText, value: T.String() });

/**
 * - ok: can be bought as is
 * - insufficient: less stock than the line holds; only `maxQuantity` counts
 * - out_of_stock / unavailable (withdrawn): counts nothing until removed
 */
export const LineAvailability = T.Union([T.Literal("ok"), T.Literal("insufficient"), T.Literal("out_of_stock"), T.Literal("unavailable")]);
export type LineAvailability = Static<typeof LineAvailability>;

export const CartLine = T.Object({
  variantId: T.String(),
  productSlug: T.String(),
  title: T.String(),
  sku: T.String(),
  image: T.Union([ImageDto, T.Null()]),
  options: T.Array(OptionDto),
  quantity: T.Integer(),
  /** What one unit costs now (flash deal applied). */
  unitPrice: MoneyDto,
  compareAt: T.Union([MoneyDto, T.Null()]),
  /** Set when the price changed since the shopper last saw it: the price they saw. */
  previousPrice: T.Union([MoneyDto, T.Null()]),
  lineTotal: MoneyDto,
  availability: LineAvailability,
  available: T.Integer(),
  maxQuantity: T.Integer(),
});
export type CartLine = Static<typeof CartLine>;

export const CartGroup = T.Object({
  storeId: T.String(),
  store: StoreRef,
  lines: T.Array(CartLine),
  /** The store coupon the shopper entered, if any. Per-buyer limits are checked at checkout. */
  coupon: T.Union([AppliedCouponDto, T.Null()]),
});

export const CartSummary = T.Object({
  /** Units that can be bought now. */
  itemCount: T.Integer(),
  subtotal: MoneyDto,
  /** Flash-deal savings. */
  discount: MoneyDto,
  /** Store coupons. */
  coupon: MoneyDto,
  total: MoneyDto,
});

export const CartDto = T.Object({
  groups: T.Array(CartGroup),
  summary: CartSummary,
  /** True when any line needs the shopper's attention (price change, stock). */
  hasIssues: T.Boolean(),
});
export type CartDto = Static<typeof CartDto>;

export const CartCount = T.Object({ count: T.Integer() });
export type CartCount = Static<typeof CartCount>;

export const AddToCartBody = T.Object({ variantId: T.String({ format: "uuid" }), quantity: Quantity });
export type AddToCartBody = Static<typeof AddToCartBody>;
export const UpdateCartLineBody = T.Object({ quantity: Quantity });

/** Answer to an add: the cart, plus how many were actually added (stock and the cap may lower it). */
export const AddToCartResponse = T.Object({ cart: CartDto, added: T.Integer(), quantity: T.Integer(), capped: T.Boolean() });
export type AddToCartResponse = Static<typeof AddToCartResponse>;

export const CART_ERRORS = ["not_found", "out_of_stock", "unavailable", "line_full"] as const;

// ---- Wishlist ----

export const WishlistItem = T.Object({
  variantId: T.String(),
  productSlug: T.String(),
  title: T.String(),
  image: T.Union([ImageDto, T.Null()]),
  options: T.Array(OptionDto),
  store: StoreRef,
  price: MoneyDto,
  compareAt: T.Union([MoneyDto, T.Null()]),
  availability: LineAvailability,
  addedAt: T.String({ format: "date-time" }),
});
export type WishlistItem = Static<typeof WishlistItem>;
export const WishlistDto = T.Object({ items: T.Array(WishlistItem) });
export type WishlistDto = Static<typeof WishlistDto>;
export const WishlistIds = T.Object({ variantIds: T.Array(T.String()) });
export type WishlistIds = Static<typeof WishlistIds>;
