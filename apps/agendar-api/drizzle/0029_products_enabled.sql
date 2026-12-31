ALTER TABLE "establishments" ADD COLUMN "products_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "establishments" SET "products_enabled" = true WHERE EXISTS (SELECT 1 FROM "products" WHERE "products"."establishment_id" = "establishments"."id");
