-- =====================================================================
-- Agenda / Eventos — rodar no Supabase (SQL Editor)
-- =====================================================================
-- Cria duas tabelas:
--   eventos              -> um evento do projeto (com data/hora)
--   evento_participantes -> relação N:N evento <-> usuário
-- =====================================================================

create table if not exists eventos (
    id             uuid primary key default gen_random_uuid(),
    "projetoId"    uuid not null references projetos(id) on delete cascade,
    titulo         text not null,
    descricao      text,
    tipo           text not null default 'outro'
                   check (tipo in ('daily','planning','review','retro','outro')),
    "dataInicio"   timestamptz not null,
    "dataFim"      timestamptz,
    local          text,
    "sprintId"     uuid references sprints(id) on delete set null,
    "taskId"       uuid references tasks(id)   on delete set null,
    "criadoPorId"  uuid references users(id),
    "criadoEm"     timestamptz not null default now()
);

create index if not exists eventos_projeto_idx
    on eventos ("projetoId", "dataInicio");

create table if not exists evento_participantes (
    "eventoId"  uuid references eventos(id) on delete cascade,
    "usuarioId" uuid references users(id)   on delete cascade,
    primary key ("eventoId", "usuarioId")
);
