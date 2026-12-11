import { Type as T, type Static } from "@sinclair/typebox";
import { PhoneNumber } from "./account";

const Text = (maxLength: number, minLength = 1) => T.String({ minLength, maxLength, pattern: "\\S" });

// ---- Store applications ----

/** Lowercase letters, digits and dashes, 3–40 characters, no dash at either end. */
export const StoreSlug = T.String({ pattern: "^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$" });
export const BusinessType = T.Union([T.Literal("individual"), T.Literal("company")]);
export const ApplicationStatus = T.Union([T.Literal("pending"), T.Literal("approved"), T.Literal("rejected")]);
export type ApplicationStatus = Static<typeof ApplicationStatus>;

export const SellerApplicationBody = T.Object({
  storeName: Text(60, 2),
  storeSlug: StoreSlug,
  description: T.String({ maxLength: 500 }),
  contactPhone: PhoneNumber,
  businessType: BusinessType,
});
export type SellerApplicationBody = Static<typeof SellerApplicationBody>;

export const SellerApplicationDto = T.Object({
  id: T.String(),
  storeName: T.String(),
  storeSlug: T.String(),
  description: T.String(),
  contactPhone: T.String(),
  businessType: BusinessType,
  status: ApplicationStatus,
  rejectReason: T.Union([T.String(), T.Null()]),
  createdAt: T.String(),
  reviewedAt: T.Union([T.String(), T.Null()]),
});
export type SellerApplicationDto = Static<typeof SellerApplicationDto>;

/** The signed-in user's latest request, and their store once they have one. */
export const MyApplicationResponse = T.Object({
  application: T.Union([SellerApplicationDto, T.Null()]),
  store: T.Union([T.Object({ id: T.String(), slug: T.String(), name: T.String() }), T.Null()]),
});
export type MyApplicationResponse = Static<typeof MyApplicationResponse>;

export const ApplicationIdParams = T.Object({ id: T.String({ format: "uuid" }) });

// ---- Admin review ----

export const AdminApplicationDto = T.Composite([
  SellerApplicationDto,
  T.Object({ applicant: T.Object({ id: T.String(), name: T.String(), email: T.String() }) }),
]);
export type AdminApplicationDto = Static<typeof AdminApplicationDto>;

/** T.Number, not T.Integer: Elysia only coerces Number from query strings. */
export const AdminApplicationQuery = T.Object({
  status: T.Optional(ApplicationStatus),
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
});
export const AdminApplicationList = T.Object({ items: T.Array(AdminApplicationDto), page: T.Integer(), pageCount: T.Integer() });
export type AdminApplicationList = Static<typeof AdminApplicationList>;

export const RejectApplicationBody = T.Object({ reason: Text(300, 3) });
export type RejectApplicationBody = Static<typeof RejectApplicationBody>;
export const ApproveApplicationResponse = T.Object({ storeId: T.String() });
export const OkResponse = T.Object({ ok: T.Literal(true) });
