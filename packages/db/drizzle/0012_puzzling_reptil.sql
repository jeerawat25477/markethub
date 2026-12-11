CREATE TABLE "return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"return_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"amount" integer NOT NULL,
	CONSTRAINT "return_items_quantity_chk" CHECK ("return_items"."quantity" >= 1),
	CONSTRAINT "return_items_amount_chk" CHECK ("return_items"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_order_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"reason" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"reject_reason" text,
	"return_carrier" text,
	"return_tracking" text,
	"refund_amount" integer NOT NULL,
	"currency" text DEFAULT 'THB' NOT NULL,
	"restocked" boolean,
	"approved_at" timestamp with time zone,
	"shipped_back_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "returns_status_chk" CHECK ("returns"."status" in ('requested', 'approved', 'rejected', 'cancelled', 'shipped_back', 'received', 'refunded')),
	CONSTRAINT "returns_reason_chk" CHECK ("returns"."reason" in ('damaged', 'wrong_item', 'not_as_described', 'changed_mind', 'other')),
	CONSTRAINT "returns_amount_chk" CHECK ("returns"."refund_amount" > 0),
	CONSTRAINT "returns_reject_chk" CHECK (("returns"."status" = 'rejected') = ("returns"."reject_reason" is not null)),
	CONSTRAINT "returns_tracking_chk" CHECK ("returns"."return_tracking" is null or "returns"."return_tracking" ~ '^[A-Za-z0-9-]{6,40}$')
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"rating" integer NOT NULL,
	"body" text NOT NULL,
	"seller_reply" text,
	"replied_at" timestamp with time zone,
	"status" text DEFAULT 'visible' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_order_item_id_unique" UNIQUE("order_item_id"),
	CONSTRAINT "reviews_rating_chk" CHECK ("reviews"."rating" between 1 and 5),
	CONSTRAINT "reviews_body_chk" CHECK (char_length("reviews"."body") <= 2000),
	CONSTRAINT "reviews_status_chk" CHECK ("reviews"."status" in ('visible', 'hidden')),
	CONSTRAINT "reviews_reply_chk" CHECK (("reviews"."seller_reply" is null) = ("reviews"."replied_at" is null))
);
--> statement-breakpoint
CREATE TABLE "seller_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"seller_order_id" uuid,
	"refund_id" uuid,
	"return_id" uuid,
	"type" text NOT NULL,
	"bucket" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'THB' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_type_chk" CHECK ("seller_ledger_entries"."type" in ('sale', 'commission', 'refund', 'commission_reversal', 'release', 'payout', 'adjustment')),
	CONSTRAINT "ledger_bucket_chk" CHECK ("seller_ledger_entries"."bucket" in ('pending', 'available')),
	CONSTRAINT "ledger_amount_chk" CHECK ("seller_ledger_entries"."amount" <> 0),
	CONSTRAINT "ledger_sign_chk" CHECK (("seller_ledger_entries"."type" in ('sale', 'commission_reversal') and "seller_ledger_entries"."amount" > 0)
       or ("seller_ledger_entries"."type" in ('commission', 'refund', 'payout') and "seller_ledger_entries"."amount" < 0)
       or "seller_ledger_entries"."type" in ('release', 'adjustment')),
	CONSTRAINT "ledger_order_chk" CHECK ("seller_ledger_entries"."type" in ('payout', 'adjustment') or "seller_ledger_entries"."seller_order_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "inventory_movements" DROP CONSTRAINT "inventory_movements_reason_chk";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_chk";--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_status_chk";--> statement-breakpoint
ALTER TABLE "seller_orders" DROP CONSTRAINT "seller_orders_fulfillment_chk";--> statement-breakpoint
DROP INDEX "payments_order_live_uq";--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "seller_order_id" uuid;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "return_id" uuid;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "commission_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "commission_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "cancelled_by" text;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_seller_order_id_seller_orders_id_fk" FOREIGN KEY ("seller_order_id") REFERENCES "public"."seller_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_seller_order_id_seller_orders_id_fk" FOREIGN KEY ("seller_order_id") REFERENCES "public"."seller_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_refund_id_refunds_id_fk" FOREIGN KEY ("refund_id") REFERENCES "public"."refunds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_return_id_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "return_items_line_uq" ON "return_items" USING btree ("return_id","order_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "returns_open_uq" ON "returns" USING btree ("seller_order_id") WHERE "returns"."status" in ('requested', 'approved', 'shipped_back', 'received');--> statement-breakpoint
CREATE INDEX "returns_user_idx" ON "returns" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "returns_seller_order_idx" ON "returns" USING btree ("seller_order_id");--> statement-breakpoint
CREATE INDEX "reviews_product_idx" ON "reviews" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "reviews_user_idx" ON "reviews" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_once_uq" ON "seller_ledger_entries" USING btree ("seller_order_id","type","bucket") WHERE "seller_ledger_entries"."type" in ('sale', 'commission', 'release');--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_refund_uq" ON "seller_ledger_entries" USING btree ("refund_id","type") WHERE "seller_ledger_entries"."refund_id" is not null;--> statement-breakpoint
CREATE INDEX "ledger_store_idx" ON "seller_ledger_entries" USING btree ("store_id","created_at");--> statement-breakpoint
CREATE INDEX "ledger_seller_order_idx" ON "seller_ledger_entries" USING btree ("seller_order_id");--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_seller_order_id_seller_orders_id_fk" FOREIGN KEY ("seller_order_id") REFERENCES "public"."seller_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_return_id_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."returns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refunds_seller_order_idx" ON "refunds" USING btree ("seller_order_id");--> statement-breakpoint
CREATE INDEX "seller_orders_release_idx" ON "seller_orders" USING btree ("delivered_at") WHERE "seller_orders"."released_at" is null and "seller_orders"."delivered_at" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_order_live_uq" ON "payments" USING btree ("order_id") WHERE "payments"."status" in ('pending', 'succeeded', 'partially_refunded');--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_reason_chk" CHECK ("inventory_movements"."reason" in ('initial', 'reserve', 'release', 'sale', 'adjust', 'import', 'cancel', 'return'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_chk" CHECK ("notifications"."type" in ('order.new', 'stock.low', 'order.cancelled', 'return.requested', 'return.shipped_back'));--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_status_chk" CHECK ("payments"."status" in ('pending', 'succeeded', 'failed', 'partially_refunded', 'refunded'));--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_commission_chk" CHECK ("seller_orders"."commission_bps" between 0 and 10000 and "seller_orders"."commission_amount" >= 0 and "seller_orders"."commission_amount" <= "seller_orders"."subtotal_amount" - "seller_orders"."discount_amount");--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_cancel_chk" CHECK (("seller_orders"."fulfillment_status" = 'cancelled') = ("seller_orders"."cancelled_at" is not null and "seller_orders"."cancelled_by" in ('customer', 'seller') and "seller_orders"."cancel_reason" is not null));--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_fulfillment_chk" CHECK ("seller_orders"."fulfillment_status" in ('unfulfilled', 'packed', 'shipped', 'delivered', 'cancelled'));