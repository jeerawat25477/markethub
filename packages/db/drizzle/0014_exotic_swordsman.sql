CREATE TABLE "home_sections" (
	"key" text PRIMARY KEY NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_sections_key_chk" CHECK ("home_sections"."key" in ('banners', 'categories', 'flash_deals', 'featured', 'best_sellers', 'new_arrivals'))
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"commission_bps" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "platform_settings_single_chk" CHECK ("platform_settings"."id" = 1),
	CONSTRAINT "platform_settings_commission_chk" CHECK ("platform_settings"."commission_bps" between 0 and 5000)
);
--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_chk";--> statement-breakpoint
ALTER TABLE "banners" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "is_popular" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "popular_position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "disabled_by" text;--> statement-breakpoint
ALTER TABLE "flash_deals" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_disabled_by_user_id_fk" FOREIGN KEY ("disabled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flash_deals" ADD CONSTRAINT "flash_deals_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_disabled_chk" CHECK (("coupons"."disabled_reason" is null) = ("coupons"."disabled_at" is null) and ("coupons"."disabled_reason" is null or not "coupons"."is_active"));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_chk" CHECK ("notifications"."type" in ('order.new', 'stock.low', 'order.cancelled', 'return.requested', 'return.shipped_back', 'product.approved', 'product.rejected', 'store.suspended', 'store.reinstated', 'payout.recorded', 'coupon.disabled', 'flash_deal.scheduled'));