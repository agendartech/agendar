ALTER TABLE "customer_service_packages" ADD COLUMN "paid_amount" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "commission_rate" numeric(5, 4);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
-- O percentual antigo não foi guardado: o que já foi concluído fica com o
-- percentual atual, e mudanças daqui em diante não mexem mais nele.
UPDATE "appointments" SET "commission_rate" = COALESCE((SELECT max(es."commission") FROM "employee_services" es WHERE es."employee_id" = "appointments"."employee_id" AND es."service_id" = "appointments"."service_id"), 0) WHERE "status" = 'completed';--> statement-breakpoint
UPDATE "customer_service_packages" SET "paid_amount" = p."price" FROM "packages" p WHERE p."id" = "customer_service_packages"."service_package_id" AND "customer_service_packages"."paid";
