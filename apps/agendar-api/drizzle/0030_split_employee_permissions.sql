-- Ações que antes todo profissional podia fazer, ou que vinham com outra
-- permissão, ganham permissão própria. Quem já está cadastrado continua com o
-- que tinha; o dono desmarca o que não quer. "bloquear_horarios" é novo e
-- ninguém recebe.
UPDATE "employees" SET "permissions" = "permissions"
  || ARRAY['vender_produtos', 'telefone_clientes']::text[]
  || CASE WHEN "permissions" && ARRAY['minha_agenda', 'agenda', 'caixa']::text[] THEN ARRAY['fechar_comanda']::text[] ELSE '{}'::text[] END
  || CASE WHEN 'clientes' = ANY("permissions") THEN ARRAY['excluir_clientes']::text[] ELSE '{}'::text[] END
WHERE "deleted_at" IS NULL;
