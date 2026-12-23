ALTER TABLE "appointments" ADD COLUMN "service_done_at" timestamp;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "canceled_at" timestamp;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "canceled_by" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "cancel_reason" text;