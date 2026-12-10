ALTER TABLE "orders" ADD COLUMN "source" text NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_source_chk" CHECK ("orders"."source" in ('cart', 'buy_now'));