-- =====================================================================
-- Users: coluna foto (base64 data URL) — rodar no Supabase (SQL Editor)
-- =====================================================================
-- Adiciona a coluna 'foto' na tabela users para guardar a imagem de
-- perfil como data URL base64 (ex: 'data:image/jpeg;base64,...').
-- O frontend redimensiona pra 256x256 antes de enviar, então o tamanho
-- fica em ~40-80 KB por usuário — ok pra armazenar no PostgreSQL.
-- =====================================================================

alter table users add column if not exists foto text;
