-- =====================================================================
-- TeamTrack — schema completo do banco
-- =====================================================================
-- Rode uma vez no SQL Editor do Supabase para criar o schema do zero.
-- Idempotente (usa `if not exists`) — pode ser rodado de novo sem
-- quebrar, mas NÃO altera constraints/checks já criados por versões
-- antigas do schema. Para bases existentes, rode apenas os scripts
-- incrementais desta pasta (users-foto.sql, planning-poker.sql, etc.).
-- =====================================================================

-- ==========================================================
-- Usuários
-- ==========================================================
create table if not exists users (
    id      uuid primary key default gen_random_uuid(),
    nome    text not null,
    usuario text not null unique,
    email   text not null unique,
    senha   text not null,
    foto    text                 -- data URL base64, opcional
);
alter table users add column if not exists foto text;

-- ==========================================================
-- Projetos
-- ==========================================================
create table if not exists projetos (
    id          uuid primary key default gen_random_uuid(),
    nome        text not null,
    descricao   text,
    "donoId"    uuid references users(id),
    "criadoEm"  timestamptz not null default now()
);

-- ==========================================================
-- Membros do projeto (N:N com papel)
-- ==========================================================
create table if not exists membros (
    "projetoId" uuid references projetos(id) on delete cascade,
    "usuarioId" uuid references users(id)    on delete cascade,
    papel       text not null check (papel in ('PO','SM','DEV')),
    primary key ("projetoId", "usuarioId")
);

-- ==========================================================
-- Sprints
-- ==========================================================
create table if not exists sprints (
    id           uuid primary key default gen_random_uuid(),
    "projetoId"  uuid not null references projetos(id) on delete cascade,
    nome         text not null,
    objetivo     text,
    "dataInicio" date,
    "dataFim"    date,
    status       text not null default 'planejamento'
                 check (status in ('planejamento','ativa','concluida')),
    "criadoEm"   timestamptz not null default now()
);
create index if not exists sprints_projeto_idx
    on sprints ("projetoId", "criadoEm" desc);

-- ==========================================================
-- Tasks
-- ==========================================================
create table if not exists tasks (
    id                   uuid primary key default gen_random_uuid(),
    "projetoId"          uuid references projetos(id) on delete cascade,
    "sprintId"           uuid references sprints(id)  on delete set null,
    "responsavelId"      uuid references users(id),
    titulo               text not null,
    descricao            text,
    "criterioAceitacao"  text,
    status               text not null default 'backlog'
                         check (status in ('backlog','todo','doing','done')),
    prioridade           text check (prioridade in ('critica','alta','media','baixa')),
    tipo                 text not null default 'tarefa'
                         check (tipo in ('historia','bug','tarefa')),
    "storyPoints"        int,
    prazo                date,               -- data de entrega (opcional)
    "criadoEm"           timestamptz not null default now()
);
create index if not exists tasks_projeto_idx on tasks ("projetoId");
create index if not exists tasks_sprint_idx  on tasks ("sprintId");

-- Comentários das tasks
create table if not exists task_comentarios (
    id         uuid primary key default gen_random_uuid(),
    "taskId"   uuid not null references tasks(id) on delete cascade,
    "autorId"  uuid not null references users(id) on delete cascade,
    texto      text not null,
    "criadoEm" timestamptz not null default now()
);
create index if not exists task_comentarios_task_idx
    on task_comentarios ("taskId", "criadoEm" desc);

-- ==========================================================
-- Eventos da agenda + participantes
-- ==========================================================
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

-- ==========================================================
-- Notificações
-- ==========================================================
create table if not exists notificacoes (
    id                uuid primary key default gen_random_uuid(),
    "destinatarioId"  uuid not null references users(id)    on delete cascade,
    "autorId"         uuid          references users(id)    on delete set null,
    "projetoId"       uuid          references projetos(id) on delete cascade,
    tipo              text not null,
    titulo            text not null,
    mensagem          text,
    link              text,
    "referenciaTipo"  text,          -- 'task' | 'evento' | 'projeto' | 'poker_sessao' | ...
    "referenciaId"    uuid,
    "lidaEm"          timestamptz,
    "criadoEm"        timestamptz not null default now()
);
create index if not exists notificacoes_dest_idx
    on notificacoes ("destinatarioId", "criadoEm" desc);
create index if not exists notificacoes_naolidas_idx
    on notificacoes ("destinatarioId") where "lidaEm" is null;

-- ==========================================================
-- Planning Poker
-- ==========================================================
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
