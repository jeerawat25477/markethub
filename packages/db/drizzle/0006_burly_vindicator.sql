CREATE TABLE "addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"label" text,
	"recipient_name" text NOT NULL,
	"phone" text NOT NULL,
	"line1" text NOT NULL,
	"line2" text,
	"subdistrict_id" integer NOT NULL,
	"postal_code" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "addresses_phone_chk" CHECK ("addresses"."phone" ~ '^0[0-9]{8,9}$'),
	CONSTRAINT "addresses_postal_chk" CHECK ("addresses"."postal_code" ~ '^[0-9]{5}$'),
	CONSTRAINT "addresses_lengths_chk" CHECK (length("addresses"."recipient_name") between 1 and 100 and length("addresses"."line1") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "geo_districts" (
	"id" integer PRIMARY KEY NOT NULL,
	"province_id" integer NOT NULL,
	"name_th" text NOT NULL,
	"name_en" text NOT NULL,
	"prefix_th" text NOT NULL,
	"prefix_en" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geo_provinces" (
	"id" integer PRIMARY KEY NOT NULL,
	"name_th" text NOT NULL,
	"name_en" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geo_subdistricts" (
	"id" integer PRIMARY KEY NOT NULL,
	"district_id" integer NOT NULL,
	"name_th" text NOT NULL,
	"name_en" text NOT NULL,
	"prefix_th" text NOT NULL,
	"prefix_en" text NOT NULL,
	"postal_code" text NOT NULL,
	"search_text" text NOT NULL,
	CONSTRAINT "geo_subdistricts_postal_chk" CHECK ("geo_subdistricts"."postal_code" ~ '^[0-9]{5}$')
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"phone" text,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_phone_chk" CHECK ("user_profiles"."phone" is null or "user_profiles"."phone" ~ '^0[0-9]{8,9}$')
);
--> statement-breakpoint
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_subdistrict_id_geo_subdistricts_id_fk" FOREIGN KEY ("subdistrict_id") REFERENCES "public"."geo_subdistricts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geo_districts" ADD CONSTRAINT "geo_districts_province_id_geo_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."geo_provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geo_subdistricts" ADD CONSTRAINT "geo_subdistricts_district_id_geo_districts_id_fk" FOREIGN KEY ("district_id") REFERENCES "public"."geo_districts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "addresses_user_idx" ON "addresses" USING btree ("user_id") WHERE "addresses"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "addresses_one_default_idx" ON "addresses" USING btree ("user_id") WHERE "addresses"."is_default" and "addresses"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "geo_districts_province_idx" ON "geo_districts" USING btree ("province_id");--> statement-breakpoint
CREATE INDEX "geo_subdistricts_district_idx" ON "geo_subdistricts" USING btree ("district_id");--> statement-breakpoint
CREATE INDEX "geo_subdistricts_postal_idx" ON "geo_subdistricts" USING btree ("postal_code");--> statement-breakpoint
CREATE INDEX "geo_subdistricts_search_trgm_idx" ON "geo_subdistricts" USING gin ("search_text" gin_trgm_ops);