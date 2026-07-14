-- =====================================================================
-- Tasks: prazo + comentários — rodar no Supabase (SQL Editor)
-- =====================================================================
-- Adiciona a coluna 'prazo' em tasks (data de entrega, opcional) e cria
-- a tabela 'task_comentarios' com um comentário por linha.
-- =====================================================================

alter table tasks add column if not exists prazo date;

create table if not exists task_comentarios (
    id         uuid primary key default gen_random_uuid(),
    "taskId"   uuid not null references tasks(id) on delete cascade,
    "autorId"  uuid not null references users(id) on delete cascade,
    texto      text not null,
    "criadoEm" timestamptz not null default now()
);

create index if not exists task_comentarios_task_idx
    on task_comentarios ("taskId", "criadoEm" desc);
