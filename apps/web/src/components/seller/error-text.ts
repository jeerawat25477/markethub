/** API error code → message key under "Seller.errors" (unknown codes get the generic one). */
const KNOWN = new Set([
  "already_seller", "already_pending", "slug_taken", "email_not_verified", "not_pending", "no_store", "store_suspended",
  "not_found", "archived", "unknown_category", "category_not_leaf", "unknown_brand", "duplicate_attribute", "unknown_attribute",
  "invalid_transition", "duplicate_options", "unknown_option", "compare_at_not_above_price", "sku_taken", "last_active_variant",
  "negative", "below_reserved", "unsupported_type", "too_large", "foreign_key", "upload_missing", "already_used", "too_many_images",
  "last_image", "image_list_mismatch", "upload_failed", "no_variant", "no_image",
  "wrong_state", "code_taken", "coupon_in_use", "invalid_code", "invalid_value", "invalid_dates", "below_used",
]);

export function errorKey(code: string | null | undefined): string {
  if (!code) return "generic";
  if (code.startsWith("cannot_publish:")) return "cannot_publish";
  return KNOWN.has(code) ? code : "generic";
}
