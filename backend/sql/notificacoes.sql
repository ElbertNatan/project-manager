-- =====================================================================
-- Notificações — rodar no Supabase (SQL Editor)
-- =====================================================================
-- Uma linha por notificação recebida por um usuário. Ordenação por
-- criadoEm desc para a UI. lidaEm nulo = não lida.
-- =====================================================================

create table if not exists notificacoes (
    id                uuid primary key default gen_random_uuid(),
    "destinatarioId"  uuid not null references users(id)    on delete cascade,
    "autorId"         uuid          references users(id)    on delete set null,
    "projetoId"       uuid          references projetos(id) on delete cascade,
    tipo              text not null,
    titulo            text not null,
    mensagem          text,
    link              text,
    "referenciaTipo"  text,   -- 'task' | 'evento' | 'projeto' | 'membro'
    "referenciaId"    uuid,
    "lidaEm"          timestamptz,
    "criadoEm"        timestamptz not null default now()
);

create index if not exists notificacoes_dest_idx
    on notificacoes ("destinatarioId", "criadoEm" desc);

create index if not exists notificacoes_naolidas_idx
    on notificacoes ("destinatarioId")
    where "lidaEm" is null;
