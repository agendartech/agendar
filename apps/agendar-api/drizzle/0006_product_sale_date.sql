ALTER TABLE "product_sales" ADD COLUMN "sale_date" date DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "product_sales" AS ps
SET "sale_date" = a."date"
FROM "appointments" AS a
WHERE ps."appointment_id" = a."id";
