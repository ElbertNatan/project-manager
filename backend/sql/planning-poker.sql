-- =====================================================================
-- Planning Poker — rodar no Supabase (SQL Editor)
-- =====================================================================
-- Cria duas tabelas:
--   planning_poker_sessoes -> uma sessão de estimativa (atrelada a uma task)
--   planning_poker_votos   -> voto de cada participante numa sessão
-- =====================================================================

create table if not exists planning_poker_sessoes (
    id             uuid primary key default gen_random_uuid(),
    "projetoId"    uuid not null references projetos(id) on delete cascade,
    "taskId"       uuid not null references tasks(id)   on delete cascade,
    deck           text not null default 'fibonacci',
    status         text not null default 'aberta'
                   check (status in ('aberta','revelada','fechada','cancelada')),
    "valorFinal"   int,
    "criadoPorId"  uuid references users(id),
    "criadoEm"     timestamptz not null default now(),
    "atualizadoEm" timestamptz not null default now()
);

create index if not exists poker_sessoes_projeto_idx
    on planning_poker_sessoes ("projetoId", "criadoEm" desc);

create table if not exists planning_poker_votos (
    "sessaoId"  uuid references planning_poker_sessoes(id) on delete cascade,
    "usuarioId" uuid references users(id) on delete cascade,
    valor       text not null,
    "votadoEm"  timestamptz not null default now(),
    primary key ("sessaoId", "usuarioId")
);
