import { Type as T, type Static } from "@sinclair/typebox";
import { LocalizedText } from "./catalog";

export const LOCALES = ["th", "en"] as const;
export const Locale = T.Union([T.Literal("th"), T.Literal("en")]);
export type Locale = Static<typeof Locale>;

/** Thai phone number, digits only (the web strips spaces and dashes before sending). */
export const PhoneNumber = T.String({ pattern: "^0[0-9]{8,9}$" });
export const PostalCode = T.String({ pattern: "^[0-9]{5}$" });
/** Required text with at least one visible character. */
const Text = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: "\\S" });

// ---- Geo ----

/** One subdistrict with its district and province: what an address points at. */
export const GeoArea = T.Object({
  subdistrictId: T.Integer(),
  postalCode: T.String(),
  subdistrict: LocalizedText,
  /** "ตำบล"/"Tambon", or "แขวง"/"Khwaeng" in Bangkok */
  subdistrictPrefix: LocalizedText,
  district: LocalizedText,
  /** "อำเภอ"/"Amphoe", or "เขต"/"Khet" in Bangkok */
  districtPrefix: LocalizedText,
  province: LocalizedText,
});
export type GeoArea = Static<typeof GeoArea>;

export const GeoSearchQuery = T.Object({ q: T.String({ minLength: 1, maxLength: 60 }) });
export const GeoSearchResponse = T.Array(GeoArea);
export const GEO_SEARCH_LIMIT = 20;

// ---- Account ----


export const MeResponse = T.Object({
  user: T.Object({
    id: T.String(),
    name: T.String(),
    email: T.String(),
    emailVerified: T.Boolean(),
    role: T.Union([T.Literal("customer"), T.Literal("seller"), T.Literal("admin")]),
    locale: Locale,
    createdAt: T.String(),
  }),
  profile: T.Object({ phone: T.Union([T.String(), T.Null()]), marketingOptIn: T.Boolean() }),
});
export type MeResponse = Static<typeof MeResponse>;

export const UpdateProfileBody = T.Object(
  {
    name: T.Optional(Text(80)),
    phone: T.Optional(T.Union([PhoneNumber, T.Null()])),
    marketingOptIn: T.Optional(T.Boolean()),
    locale: T.Optional(Locale),
  },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateProfileBody = Static<typeof UpdateProfileBody>;

export const MAX_ADDRESSES = 10;

export const AddressInput = T.Object(
  {
    label: T.Optional(T.Union([T.String({ maxLength: 30 }), T.Null()])),
    recipientName: Text(100),
    phone: PhoneNumber,
    line1: Text(200),
    line2: T.Optional(T.Union([T.String({ maxLength: 200 }), T.Null()])),
    subdistrictId: T.Integer({ minimum: 1 }),
    postalCode: PostalCode,
  },
  { additionalProperties: false },
);
export type AddressInput = Static<typeof AddressInput>;

export const CreateAddressBody = T.Object(
  { ...AddressInput.properties, isDefault: T.Optional(T.Boolean()) },
  { additionalProperties: false },
);
export type CreateAddressBody = Static<typeof CreateAddressBody>;

export const AddressDto = T.Object({
  id: T.String(),
  label: T.Union([T.String(), T.Null()]),
  recipientName: T.String(),
  phone: T.String(),
  line1: T.String(),
  line2: T.Union([T.String(), T.Null()]),
  area: GeoArea,
  isDefault: T.Boolean(),
  updatedAt: T.String(),
});
export type AddressDto = Static<typeof AddressDto>;
export const AddressList = T.Array(AddressDto);

export const AddressIdParams = T.Object({ id: T.String({ format: "uuid" }) });

/** Error codes the address routes return; the web maps them to messages. */
export const ADDRESS_ERRORS = ["address_limit", "unknown_subdistrict", "postal_code_mismatch", "not_found"] as const;
