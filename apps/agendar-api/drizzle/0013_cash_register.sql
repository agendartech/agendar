CREATE TABLE "cash_registers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"establishment_id" uuid NOT NULL,
	"opened_at" timestamp DEFAULT now() NOT NULL,
	"opened_by_name" text NOT NULL,
	"opening_cents" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp,
	"closed_by_name" text,
	"expected" jsonb,
	"counted" jsonb,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "product_sales" ADD COLUMN "paid_at" timestamp;--> statement-breakpoint
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_registers_one_open" ON "cash_registers" USING btree ("establishment_id") WHERE "cash_registers"."closed_at" is null;--> statement-breakpoint
UPDATE "appointments" SET "completed_at" = "start_time" WHERE "status" = 'completed' AND "completed_at" IS NULL;--> statement-breakpoint
UPDATE "product_sales" SET "paid_at" = "created_at" WHERE "paid" = true AND "paid_at" IS NULL;
