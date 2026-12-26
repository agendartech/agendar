-- Antes desta permissão todo profissional podia vender produto. Quem já está
-- cadastrado continua podendo; o dono desmarca quem não deve vender.
UPDATE "employees" SET "permissions" = array_append("permissions", 'vender_produtos') WHERE "deleted_at" IS NULL AND NOT ('vender_produtos' = ANY("permissions"));
