import { Type as T, type Static } from "@sinclair/typebox";

/** Carriers a seller can pick when shipping. No carrier API yet: tracking is a link only. */
export const CARRIERS = ["thailand_post", "kerry", "flash", "jt", "other"] as const;
export const Carrier = T.Union([T.Literal("thailand_post"), T.Literal("kerry"), T.Literal("flash"), T.Literal("jt"), T.Literal("other")]);
export type Carrier = Static<typeof Carrier>;

export const TRACKING_NUMBER_PATTERN = "^[A-Za-z0-9-]{6,40}$";
/** Days after shipping that a parcel counts as delivered if the buyer has not confirmed. */
export const AUTO_DELIVER_DAYS = 7;

const TRACKING_PAGES: Partial<Record<Carrier, string>> = {
  thailand_post: "https://track.thailandpost.co.th/?trackNumber=",
  kerry: "https://th.kerryexpress.com/th/track/?track=",
  flash: "https://www.flashexpress.co.th/fle/tracking?se=",
  jt: "https://www.jtexpress.co.th/service/track?billcode=",
};

/** The carrier's public tracking page for a parcel; null for "other". */
export function trackingUrl(carrier: Carrier, trackingNumber: string): string | null {
  const base = TRACKING_PAGES[carrier];
  return base ? base + encodeURIComponent(trackingNumber) : null;
}

export const ShipmentDto = T.Object({
  carrier: Carrier,
  trackingNumber: T.String(),
  trackingUrl: T.Union([T.String(), T.Null()]),
  shippedAt: T.String(),
  deliveredAt: T.Union([T.String(), T.Null()]),
  deliveredBy: T.Union([T.Literal("customer"), T.Literal("auto"), T.Null()]),
});
export type ShipmentDto = Static<typeof ShipmentDto>;
