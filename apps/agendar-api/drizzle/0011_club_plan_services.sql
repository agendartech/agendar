CREATE TABLE "club_plan_services" (
	"plan_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	CONSTRAINT "club_plan_services_plan_id_service_id_pk" PRIMARY KEY("plan_id","service_id")
);
--> statement-breakpoint
ALTER TABLE "club_plan_services" ADD CONSTRAINT "club_plan_services_plan_id_club_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."club_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_plan_services" ADD CONSTRAINT "club_plan_services_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;