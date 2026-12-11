/**
 * Role → permission map. Routes check permissions (what), never roles (who), so a
 * role can gain or lose an ability here without touching route code.
 */
export const ROLES = ["customer", "seller", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "account:manage", // own profile, addresses, orders
  "store:manage", // own store: products, stock, orders, coupons (Phase 5)
  "catalog:manage", // categories, brands, attributes, banners, product approval (Phase 7)
  "orders:read:any",
  "users:manage",
  "sellers:approve", // seller applications, suspend/reinstate stores
  "finance:manage", // record payouts to stores (Phase 7A)
  "settings:manage",
  "queues:manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const GRANTS: Record<Role, readonly Permission[]> = {
  customer: ["account:manage"],
  seller: ["account:manage", "store:manage"],
  admin: PERMISSIONS,
};

type MaybeUser = { role?: string | null; banned?: boolean | null } | null | undefined;

/** A user's role; unknown or missing roles count as customer. */
export function roleOf(user: { role?: string | null }): Role {
  return (ROLES as readonly string[]).includes(user.role ?? "") ? (user.role as Role) : "customer";
}

/** True when the user holds any of the roles. Users without a role are customers. */
export function hasRole(user: MaybeUser, ...roles: Role[]): boolean {
  if (!user || user.banned) return false;
  return roles.includes(roleOf(user));
}

/** True when the user's role grants the permission. Banned users have none. */
export function can(user: MaybeUser, permission: Permission): boolean {
  if (!user || user.banned) return false;
  return GRANTS[roleOf(user)].includes(permission);
}
