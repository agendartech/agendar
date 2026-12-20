ALTER TABLE "employees" ALTER COLUMN "permissions" SET DEFAULT '{}';--> statement-breakpoint
UPDATE "employees" SET "permissions" = array_remove(array_remove("permissions", 'minha_agenda'), 'meus_relatorios');
