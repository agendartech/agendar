CREATE TABLE "customer_messages" (
	"establishment_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"enabled" boolean NOT NULL,
	"body" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT current_timestamp,
	CONSTRAINT "customer_messages_establishment_id_kind_pk" PRIMARY KEY("establishment_id","kind")
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "whatsapp_opt_out" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "birthday_message_year" integer;--> statement-breakpoint
ALTER TABLE "customer_messages" ADD CONSTRAINT "customer_messages_establishment_id_establishments_id_fk" FOREIGN KEY ("establishment_id") REFERENCES "public"."establishments"("id") ON DELETE cascade ON UPDATE no action;