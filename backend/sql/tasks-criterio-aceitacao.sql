-- =====================================================================
-- Adiciona a coluna criterioAceitacao à tabela tasks — rodar no Supabase
-- =====================================================================
alter table tasks add column if not exists "criterioAceitacao" text;
