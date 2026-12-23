-- Quem já era profissional antes das permissões via a própria agenda e os
-- próprios ganhos. Sem isto, perderia o acesso ao atualizar. Cadastros novos
-- continuam sem nada marcado (o padrão da coluna segue '{}').
UPDATE "employees" SET "permissions" = ARRAY['minha_agenda','meus_relatorios']::text[] WHERE "permissions" = '{}';
