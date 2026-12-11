CREATE TABLE "seller_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'THB' NOT NULL,
	"reference" text NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seller_payouts_amount_chk" CHECK ("seller_payouts"."amount" > 0),
	CONSTRAINT "seller_payouts_reference_chk" CHECK (char_length("seller_payouts"."reference") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_chk";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "reject_reason" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_reason" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_by" text;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD COLUMN "payout_id" uuid;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seller_payouts" ADD CONSTRAINT "seller_payouts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_payouts" ADD CONSTRAINT "seller_payouts_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seller_payouts_store_idx" ON "seller_payouts" USING btree ("store_id","created_at");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_hidden_by_user_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_payout_id_seller_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."seller_payouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_review_queue_idx" ON "products" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "reviews_status_idx" ON "reviews" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_payout_uq" ON "seller_ledger_entries" USING btree ("payout_id") WHERE "seller_ledger_entries"."payout_id" is not null;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_chk" CHECK ("notifications"."type" in ('order.new', 'stock.low', 'order.cancelled', 'return.requested', 'return.shipped_back', 'product.approved', 'product.rejected', 'store.suspended', 'store.reinstated', 'payout.recorded'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_reject_chk" CHECK ("products"."status" <> 'rejected' or "products"."reject_reason" is not null);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_hidden_chk" CHECK (("reviews"."status" = 'hidden') = ("reviews"."hidden_reason" is not null));--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "ledger_payout_chk" CHECK (("seller_ledger_entries"."type" = 'payout') = ("seller_ledger_entries"."payout_id" is not null));--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_suspended_chk" CHECK (("stores"."status" = 'suspended') = ("stores"."suspended_reason" is not null));