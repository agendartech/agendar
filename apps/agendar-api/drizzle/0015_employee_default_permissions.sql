ALTER TABLE "employees" ALTER COLUMN "permissions" SET DEFAULT ARRAY['minha_agenda','meus_relatorios']::text[];--> statement-breakpoint
UPDATE "employees" SET "permissions" = array_cat(ARRAY['minha_agenda','meus_relatorios']::text[], "permissions") WHERE NOT ("permissions" @> ARRAY['minha_agenda']::text[]);
