require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { exec } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.use((req, res, next) => {
    const inicio = Date.now();
    res.on('finish', () => {
        console.log(`[${req.method}] ${res.statusCode} ${req.url} (${Date.now() - inicio}ms)`);
    });
    next();
});

const norm = s => (s || '').trim().toLowerCase();
const sanitizeUser = u => ({ id: u.id, nome: u.nome, usuario: u.usuario || null, email: u.email, foto: u.foto || null });

const PAPEIS = ['PO', 'SM', 'DEV'];

// ===== Auth: identificação via header X-User-Id =====
async function autenticar(req, res, next) {
    const uid = req.header('x-user-id');
    if (!uid) return res.status(401).json({ erro: 'Não autenticado.' });
    const { data: user } = await supabase.from('users').select('*').eq('id', uid).single();
    if (!user) return res.status(401).json({ erro: 'Sessão inválida.' });
    req.user = user;
    next();
}

async function getMembro(projetoId, userId) {
    const { data } = await supabase
        .from('membros')
        .select('*')
        .eq('projetoId', projetoId)
        .eq('usuarioId', userId)
        .maybeSingle();
    return data;
}

async function exigirMembro(req, res, projetoId, papeisPermitidos) {
    const m = await getMembro(projetoId, req.user.id);
    if (!m) {
        console.log('[exigirMembro] 403 não-membro; projetoId=', projetoId, 'userId=', req.user.id);
        res.status(403).json({ erro: 'Você não é membro deste projeto.' });
        return null;
    }
    if (papeisPermitidos && !papeisPermitidos.includes(m.papel)) {
        console.log('[exigirMembro] 403 papel; projetoId=', projetoId, 'userId=', req.user.id, 'papel=', m.papel, 'requer=', papeisPermitidos);
        res.status(403).json({ erro: `Ação restrita a ${papeisPermitidos.join('/')}.` });
        return null;
    }
    return m;
}

// ===== Login / Cadastro =====
app.post('/login', async (req, res) => {
    const body = req.body || {};
    const identificador = (body.login != null ? body.login : body.email) || '';
    const senha = body.senha;
    if (!identificador || !senha) return res.status(400).json({ erro: 'Informe usuário/email e senha.' });

    const alvo = norm(identificador);
    const { data: users } = await supabase.from('users').select('*').eq('senha', senha);
    const user = (users || []).find(x => norm(x.email) === alvo || norm(x.usuario) === alvo);
    if (!user) return res.status(401).json({ erro: 'Usuário/email ou senha inválidos.' });
    res.json(sanitizeUser(user));
});

app.post('/register', async (req, res) => {
    const { nome, usuario, email, senha } = req.body || {};
    if (!nome || !usuario || !email || !senha)
        return res.status(400).json({ erro: 'Preencha nome, usuário, email e senha.' });
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(usuario))
        return res.status(400).json({ erro: 'Usuário deve ter 3-20 caracteres (letras, números, "_" ou ".").' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return res.status(400).json({ erro: 'Email inválido.' });
    if (senha.length < 4)
        return res.status(400).json({ erro: 'A senha deve ter ao menos 4 caracteres.' });

    const { data: emailExiste } = await supabase
        .from('users').select('id').ilike('email', email.trim()).maybeSingle();
    if (emailExiste) return res.status(409).json({ erro: 'Já existe uma conta com esse email.' });

    const { data: usuarioExiste } = await supabase
        .from('users').select('id').ilike('usuario', usuario.trim()).maybeSingle();
    if (usuarioExiste) return res.status(409).json({ erro: 'Esse nome de usuário já está em uso.' });

    const { data: novo, error } = await supabase
        .from('users')
        .insert({ nome: nome.trim(), usuario: usuario.trim(), email: email.trim(), senha })
        .select()
        .single();
    if (error) return res.status(500).json({ erro: 'Erro ao criar conta.' });
    res.status(201).json(sanitizeUser(novo));
});

// ===== Perfil do usuário logado =====
// Body aceita (todos opcionais): nome, usuario, foto, senhaAtual + senhaNova.
// Email nunca é alterado. Trocar senha exige senhaAtual correta.
app.put('/perfil', autenticar, async (req, res) => {
    const { nome, usuario, foto, senhaAtual, senhaNova } = req.body || {};
    const updates = {};

    if (nome != null) {
        const t = String(nome).trim();
        if (!t) return res.status(400).json({ erro: 'Nome não pode ser vazio.' });
        updates.nome = t;
    }

    if (usuario != null) {
        const u = String(usuario).trim();
        if (!/^[a-zA-Z0-9_.]{3,20}$/.test(u))
            return res.status(400).json({ erro: 'Usuário deve ter 3-20 caracteres (letras, números, "_" ou ".").' });
        if (norm(u) !== norm(req.user.usuario || '')) {
            const { data: dup } = await supabase
                .from('users').select('id').ilike('usuario', u)
                .neq('id', req.user.id).maybeSingle();
            if (dup) return res.status(409).json({ erro: 'Esse nome de usuário já está em uso.' });
            updates.usuario = u;
        }
    }

    if (foto !== undefined) {
        if (foto === null || foto === '') {
            updates.foto = null;
        } else {
            if (typeof foto !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,/.test(foto))
                return res.status(400).json({ erro: 'Foto inválida. Envie PNG, JPG ou WebP em base64.' });
            if (foto.length > 500 * 1024)
                return res.status(400).json({ erro: 'Foto muito grande. Limite: ~500 KB.' });
            updates.foto = foto;
        }
    }

    if (senhaNova) {
        if (!senhaAtual) return res.status(400).json({ erro: 'Informe a senha atual para trocar a senha.' });
        if (String(senhaAtual) !== String(req.user.senha))
            return res.status(401).json({ erro: 'Senha atual incorreta.' });
        if (String(senhaNova).length < 4)
            return res.status(400).json({ erro: 'A nova senha deve ter ao menos 4 caracteres.' });
        updates.senha = String(senhaNova);
    }

    if (Object.keys(updates).length === 0) return res.json(sanitizeUser(req.user));

    const { data: atualizado, error } = await supabase
        .from('users').update(updates).eq('id', req.user.id).select().single();
    if (error) {
        console.error('[perfil update]', error);
        return res.status(500).json({ erro: error.message });
    }
    res.json(sanitizeUser(atualizado));
});

// ===== Busca de usuários (para convidar) =====
app.get('/usuarios', autenticar, async (req, res) => {
    const busca = norm(req.query.busca);
    let query = supabase.from('users').select('id, nome, usuario, email').limit(20);
    if (busca) {
        query = query.or(`nome.ilike.%${busca}%,usuario.ilike.%${busca}%,email.ilike.%${busca}%`);
    }
    const { data } = await query;
    res.json(data || []);
});

// ===== Projetos =====
app.get('/projetos', autenticar, async (req, res) => {
    const { data: meusMembros } = await supabase
        .from('membros').select('*').eq('usuarioId', req.user.id);
    if (!meusMembros?.length) return res.json([]);

    const projetoIds = meusMembros.map(m => m.projetoId);
    const [{ data: projetos }, { data: tasks }, { data: todosMembros }] = await Promise.all([
        supabase.from('projetos').select('*').in('id', projetoIds),
        supabase.from('tasks').select('id, projetoId, status').in('projetoId', projetoIds),
        supabase.from('membros').select('projetoId, usuarioId').in('projetoId', projetoIds),
    ]);

    const lista = meusMembros.map(m => {
        const p = (projetos || []).find(p => p.id == m.projetoId);
        if (!p) return null;
        const ts = (tasks || []).filter(t => t.projetoId == p.id);
        return {
            ...p,
            papel: m.papel,
            totalTasks: ts.length,
            concluidas: ts.filter(t => t.status === 'done').length,
            membros: (todosMembros || []).filter(x => x.projetoId == p.id).length
        };
    }).filter(Boolean);
    res.json(lista);
});

app.post('/projetos', autenticar, async (req, res) => {
    const { nome, descricao } = req.body || {};
    if (!nome || !nome.trim()) return res.status(400).json({ erro: 'Informe o nome do projeto.' });

    const { data: novo, error } = await supabase
        .from('projetos')
        .insert({ nome: nome.trim(), descricao: (descricao || '').trim(), donoId: req.user.id })
        .select()
        .single();
    if (error) {
        console.error('[projetos insert]', error);
        return res.status(500).json({ erro: 'Erro ao criar projeto: ' + error.message });
    }

    const { error: errMembro } = await supabase.from('membros')
        .insert({ projetoId: novo.id, usuarioId: String(req.user.id), papel: 'PO' });
    if (errMembro) {
        console.error('[membros insert PO criador]', errMembro);
        await supabase.from('projetos').delete().eq('id', novo.id);
        return res.status(500).json({ erro: 'Erro ao vincular dono ao projeto: ' + errMembro.message });
    }
    res.status(201).json({ ...novo, papel: 'PO', totalTasks: 0, concluidas: 0, membros: 1 });
});

app.get('/projetos/:id', autenticar, async (req, res) => {
    const m = await exigirMembro(req, res, req.params.id);
    if (!m) return;
    const { data: p } = await supabase.from('projetos').select('*').eq('id', req.params.id).single();
    if (!p) return res.status(404).json({ erro: 'Projeto não encontrado.' });
    res.json({ ...p, papelDoUsuario: m.papel });
});

app.put('/projetos/:id', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id, ['PO'])) return;
    const updates = {};
    if (req.body.nome != null) {
        if (!req.body.nome.trim()) return res.status(400).json({ erro: 'Nome do projeto não pode ser vazio.' });
        updates.nome = req.body.nome.trim();
    }
    if (req.body.descricao !== undefined) updates.descricao = (req.body.descricao || '').trim();
    const { data: p } = await supabase.from('projetos').update(updates).eq('id', req.params.id).select().single();
    res.json(p);
});

app.delete('/projetos/:id', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id, ['PO'])) return;
    const projetoId = req.params.id;
    await Promise.all([
        supabase.from('tasks').delete().eq('projetoId', projetoId),
        supabase.from('membros').delete().eq('projetoId', projetoId),
    ]);
    await supabase.from('projetos').delete().eq('id', projetoId);
    res.json({ ok: true });
});

// ===== Membros do projeto =====
app.get('/projetos/:id/membros', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id)) return;
    const { data: membros } = await supabase.from('membros').select('*').eq('projetoId', req.params.id);
    const userIds = (membros || []).map(m => m.usuarioId);
    const { data: users } = await supabase.from('users').select('id, nome, usuario, email').in('id', userIds);
    res.json((membros || []).map(m => {
        const u = (users || []).find(u => u.id == m.usuarioId) || { id: m.usuarioId, nome: '(usuário removido)' };
        return { ...sanitizeUser(u), papel: m.papel };
    }));
});

app.post('/projetos/:id/membros', autenticar, async (req, res) => {
    console.log('[POST membros] entrada', { projetoId: req.params.id, body: req.body, autorId: req.user.id });
    if (!await exigirMembro(req, res, req.params.id, ['PO', 'SM'])) return;
    const { usuarioId, papel } = req.body || {};
    if (!usuarioId) {
        console.log('[POST membros] 400 sem usuarioId; body=', req.body);
        return res.status(400).json({ erro: 'Informe o usuário.' });
    }
    if (papel && !PAPEIS.includes(papel)) return res.status(400).json({ erro: 'Papel inválido.' });

    const { data: u, error: errLookup } = await supabase.from('users').select('id').eq('id', usuarioId).maybeSingle();
    if (errLookup) console.error('[POST membros] users lookup error', errLookup);
    if (!u) {
        console.log('[POST membros] 404 user não encontrado; usuarioId=', usuarioId, 'tipo=', typeof usuarioId);
        return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    const { data: existing } = await supabase
        .from('membros').select('*')
        .eq('projetoId', req.params.id).eq('usuarioId', usuarioId)
        .maybeSingle();
    if (existing) return res.status(409).json({ erro: 'Esse usuário já é membro do projeto.' });

    const { data: novo, error: errInsert } = await supabase
        .from('membros')
        .insert({ projetoId: req.params.id, usuarioId: String(usuarioId), papel: papel || 'DEV' })
        .select()
        .single();
    if (errInsert) {
        console.error('[membros insert]', errInsert);
        return res.status(500).json({ erro: errInsert.message });
    }
    const { data: projetoInfo } = await supabase.from('projetos').select('nome').eq('id', req.params.id).maybeSingle();
    await criarNotificacao({
        destinatarioId: usuarioId,
        autorId:        req.user.id,
        projetoId:      req.params.id,
        tipo:           'membro_adicionado',
        titulo:         `Você foi adicionado ao projeto "${projetoInfo?.nome || 'projeto'}"`,
        mensagem:       (req.user.nome || 'Alguém') + ` te adicionou como ${novo.papel}.`,
        link:           `dashboard.html?projeto=${req.params.id}`,
        referenciaTipo: 'projeto',
        referenciaId:   req.params.id
    });
    res.status(201).json(novo);
});

app.put('/projetos/:id/membros/:usuarioId', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id, ['PO', 'SM'])) return;
    const { papel } = req.body || {};
    if (!PAPEIS.includes(papel)) return res.status(400).json({ erro: 'Papel inválido.' });

    const { data: alvo } = await supabase
        .from('membros').select('*')
        .eq('projetoId', req.params.id).eq('usuarioId', req.params.usuarioId)
        .maybeSingle();
    if (!alvo) return res.status(404).json({ erro: 'Membro não encontrado.' });

    if (alvo.papel === 'PO' && papel !== 'PO') {
        const { data: pos } = await supabase
            .from('membros').select('*')
            .eq('projetoId', req.params.id).eq('papel', 'PO');
        if ((pos || []).length === 1)
            return res.status(400).json({ erro: 'Deve haver ao menos 1 Product Owner no projeto.' });
    }

    // Papéis PO e SM são únicos por projeto. Se já existe alguém com esse papel,
    // rebaixa esse alguém para DEV automaticamente (transferência de propriedade).
    let rebaixado = null;
    if (['PO', 'SM'].includes(papel)) {
        const { data: existente } = await supabase
            .from('membros').select('*')
            .eq('projetoId', req.params.id).eq('papel', papel)
            .neq('usuarioId', req.params.usuarioId)
            .maybeSingle();
        if (existente) {
            const { data: rebaixadoRow } = await supabase.from('membros')
                .update({ papel: 'DEV' })
                .eq('projetoId', req.params.id)
                .eq('usuarioId', existente.usuarioId)
                .select().single();
            rebaixado = rebaixadoRow;
        }
    }

    const { data: updated } = await supabase
        .from('membros')
        .update({ papel })
        .eq('projetoId', req.params.id).eq('usuarioId', req.params.usuarioId)
        .select()
        .single();

    const { data: projetoInfo } = await supabase.from('projetos').select('nome').eq('id', req.params.id).maybeSingle();

    if (alvo.papel !== papel) {
        await criarNotificacao({
            destinatarioId: req.params.usuarioId,
            autorId:        req.user.id,
            projetoId:      req.params.id,
            tipo:           'membro_papel',
            titulo:         `Seu papel em "${projetoInfo?.nome || 'projeto'}" agora é ${papel}`,
            mensagem:       (req.user.nome || 'Alguém') + ` alterou seu papel de ${alvo.papel} para ${papel}.`,
            link:           `dashboard.html?projeto=${req.params.id}`,
            referenciaTipo: 'projeto',
            referenciaId:   req.params.id
        });
    }

    if (rebaixado) {
        await criarNotificacao({
            destinatarioId: rebaixado.usuarioId,
            autorId:        req.user.id,
            projetoId:      req.params.id,
            tipo:           'membro_papel',
            titulo:         `Seu papel em "${projetoInfo?.nome || 'projeto'}" agora é DEV`,
            mensagem:       (req.user.nome || 'Alguém') + ` promoveu outro membro a ${papel}.`,
            link:           `dashboard.html?projeto=${req.params.id}`,
            referenciaTipo: 'projeto',
            referenciaId:   req.params.id
        });
    }

    res.json({ ...updated, rebaixado: rebaixado ? { usuarioId: rebaixado.usuarioId, papel: 'DEV' } : null });
});

app.delete('/projetos/:id/membros/:usuarioId', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id, ['PO', 'SM'])) return;

    const { data: alvo } = await supabase
        .from('membros').select('*')
        .eq('projetoId', req.params.id).eq('usuarioId', req.params.usuarioId)
        .maybeSingle();
    if (!alvo) return res.status(404).json({ erro: 'Membro não encontrado.' });

    if (alvo.papel === 'PO') {
        const { data: pos } = await supabase
            .from('membros').select('*')
            .eq('projetoId', req.params.id).eq('papel', 'PO');
        if ((pos || []).length === 1)
            return res.status(400).json({ erro: 'Não é possível remover o único Product Owner.' });
    }

    await supabase.from('membros')
        .delete()
        .eq('projetoId', req.params.id).eq('usuarioId', req.params.usuarioId);
    const { data: projetoInfo } = await supabase.from('projetos').select('nome').eq('id', req.params.id).maybeSingle();
    await criarNotificacao({
        destinatarioId: req.params.usuarioId,
        autorId:        req.user.id,
        projetoId:      req.params.id,
        tipo:           'membro_removido',
        titulo:         `Você foi removido do projeto "${projetoInfo?.nome || 'projeto'}"`,
        mensagem:       (req.user.nome || 'Alguém') + ' removeu seu acesso.',
        link:           `projetos.html`,
        referenciaTipo: 'projeto',
        referenciaId:   req.params.id
    });
    res.json({ ok: true });
});

// ===== Sprints =====
app.get('/projetos/:id/sprints', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id)) return;
    const { data: sprints } = await supabase
        .from('sprints').select('*').eq('projetoId', req.params.id)
        .order('criadoEm', { ascending: false });
    res.json(sprints || []);
});

app.post('/projetos/:id/sprints', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id, ['PO', 'SM'])) return;
    const { nome, objetivo, dataInicio, dataFim } = req.body || {};
    if (!nome || !nome.trim()) return res.status(400).json({ erro: 'Informe o nome da sprint.' });
    const { data: nova, error } = await supabase
        .from('sprints')
        .insert({
            projetoId: req.params.id,
            nome: nome.trim(),
            objetivo: (objetivo || '').trim() || null,
            dataInicio: dataInicio || null,
            dataFim: dataFim || null,
            status: 'planejamento'
        })
        .select().single();
    if (error) return res.status(500).json({ erro: error.message });
    res.status(201).json(nova);
});

app.put('/sprints/:id', autenticar, async (req, res) => {
    const { data: sprint } = await supabase.from('sprints').select('*').eq('id', req.params.id).maybeSingle();
    if (!sprint) return res.status(404).json({ erro: 'Sprint não encontrada.' });
    if (!await exigirMembro(req, res, sprint.projetoId, ['PO', 'SM'])) return;

    const updates = {};
    if (req.body.nome != null) updates.nome = req.body.nome.trim();
    if (req.body.objetivo !== undefined) updates.objetivo = req.body.objetivo || null;
    if (req.body.dataInicio !== undefined) updates.dataInicio = req.body.dataInicio || null;
    if (req.body.dataFim !== undefined) updates.dataFim = req.body.dataFim || null;
    if (req.body.status) {
        if (!['planejamento', 'ativa', 'concluida'].includes(req.body.status))
            return res.status(400).json({ erro: 'Status de sprint inválido.' });
        if (req.body.status === 'ativa') {
            await supabase.from('sprints')
                .update({ status: 'concluida' })
                .eq('projetoId', sprint.projetoId)
                .eq('status', 'ativa')
                .neq('id', req.params.id);
        }
        updates.status = req.body.status;
    }
    const { data: updated } = await supabase.from('sprints').update(updates).eq('id', req.params.id).select().single();
    res.json(updated);
});

app.delete('/sprints/:id', autenticar, async (req, res) => {
    const { data: sprint } = await supabase.from('sprints').select('*').eq('id', req.params.id).maybeSingle();
    if (!sprint) return res.status(404).json({ erro: 'Sprint não encontrada.' });
    if (!await exigirMembro(req, res, sprint.projetoId, ['PO'])) return;
    await supabase.from('sprints').delete().eq('id', req.params.id);
    res.json({ ok: true });
});

// ===== Tasks (escopadas por projeto) =====
app.get('/projetos/:projetoId/tasks', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.projetoId)) return;
    let query = supabase.from('tasks').select('*').eq('projetoId', req.params.projetoId);
    if (req.query.sprintId) query = query.eq('sprintId', req.query.sprintId);
    else if (req.query.backlog === 'true') query = query.is('sprintId', null);
    const { data: tasks } = await query;

    const responsavelIds = [...new Set((tasks || []).map(t => t.responsavelId).filter(Boolean))];
    const sprintIds = [...new Set((tasks || []).map(t => t.sprintId).filter(Boolean))];
    let usersMap = {};
    let papeisMap = {};
    let sprintsMap = {};

    await Promise.all([
        responsavelIds.length
            ? Promise.all([
                supabase.from('users').select('id, nome, usuario').in('id', responsavelIds),
                supabase.from('membros').select('usuarioId, papel').eq('projetoId', req.params.projetoId).in('usuarioId', responsavelIds)
            ]).then(([{ data: users }, { data: membros }]) => {
                (users || []).forEach(u => { usersMap[u.id] = u; });
                (membros || []).forEach(m => { papeisMap[m.usuarioId] = m.papel; });
            })
            : Promise.resolve(),
        sprintIds.length
            ? supabase.from('sprints').select('id, nome, status').in('id', sprintIds)
                .then(({ data: sprints }) => { (sprints || []).forEach(s => { sprintsMap[s.id] = s; }); })
            : Promise.resolve()
    ]);

    res.json((tasks || []).map(t => ({
        ...t,
        responsavel: t.responsavelId && usersMap[t.responsavelId]
            ? { ...usersMap[t.responsavelId], papel: papeisMap[t.responsavelId] || null }
            : null,
        sprint: t.sprintId && sprintsMap[t.sprintId] ? sprintsMap[t.sprintId] : null
    })));
});

app.post('/projetos/:projetoId/tasks', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.projetoId)) return;
    const { titulo, descricao, status, storyPoints, prioridade, tipo, sprintId, criterioAceitacao, prazo } = req.body || {};
    if (!titulo || !titulo.trim()) return res.status(400).json({ erro: 'Informe o título da task.' });
    if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(String(prazo)))
        return res.status(400).json({ erro: 'Prazo deve estar no formato YYYY-MM-DD.' });

    const { data: nova, error } = await supabase
        .from('tasks')
        .insert({
            projetoId: req.params.projetoId,
            titulo: titulo.trim(),
            descricao: (descricao || '').trim(),
            status: ['backlog', 'todo', 'doing', 'done'].includes(status) ? status : 'backlog',
            responsavelId: req.body.responsavelId || null,
            storyPoints: storyPoints != null ? parseInt(storyPoints, 10) || null : null,
            prioridade: ['critica', 'alta', 'media', 'baixa'].includes(prioridade) ? prioridade : null,
            tipo: ['historia', 'bug', 'tarefa'].includes(tipo) ? tipo : 'tarefa',
            sprintId: sprintId || null,
            criterioAceitacao: (criterioAceitacao || '').trim() || null,
            prazo: prazo || null
        })
        .select()
        .single();
    if (error) {
        console.error('[tasks insert]', error);
        return res.status(500).json({ erro: error.message });
    }
    if (nova.responsavelId) {
        await criarNotificacao({
            destinatarioId: nova.responsavelId,
            autorId:        req.user.id,
            projetoId:      req.params.projetoId,
            tipo:           'task_atribuida',
            titulo:         `Task "${nova.titulo}" foi atribuída a você`,
            mensagem:       req.user.nome + ' criou uma task e te definiu como responsável.',
            link:           `kanban.html?projeto=${req.params.projetoId}&task=${nova.id}`,
            referenciaTipo: 'task',
            referenciaId:   nova.id
        });
    }
    res.status(201).json(nova);
});

app.put('/tasks/:id', autenticar, async (req, res) => {
    const { data: task } = await supabase.from('tasks').select('*').eq('id', req.params.id).maybeSingle();
    if (!task) return res.status(404).json({ erro: 'Task não encontrada.' });
    const m = await getMembro(task.projetoId, req.user.id);
    if (!m) return res.status(403).json({ erro: 'Você não é membro do projeto desta task.' });

    const updates = {};
    if (req.body.status) {
        if (!['backlog', 'todo', 'doing', 'done'].includes(req.body.status))
            return res.status(400).json({ erro: 'Status inválido.' });
        updates.status = req.body.status;
    }
    if (req.body.titulo) updates.titulo = req.body.titulo.trim();
    if (req.body.descricao !== undefined) updates.descricao = (req.body.descricao || '').trim();
    if (req.body.responsavelId !== undefined) updates.responsavelId = req.body.responsavelId || null;
    if (req.body.storyPoints !== undefined) updates.storyPoints = req.body.storyPoints != null ? parseInt(req.body.storyPoints, 10) || null : null;
    if (req.body.prioridade !== undefined) updates.prioridade = ['critica', 'alta', 'media', 'baixa'].includes(req.body.prioridade) ? req.body.prioridade : null;
    if (req.body.tipo !== undefined) updates.tipo = ['historia', 'bug', 'tarefa'].includes(req.body.tipo) ? req.body.tipo : 'tarefa';
    if (req.body.criterioAceitacao !== undefined) updates.criterioAceitacao = (req.body.criterioAceitacao || '').trim() || null;
    if (req.body.prazo !== undefined) {
        if (req.body.prazo && !/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.prazo)))
            return res.status(400).json({ erro: 'Prazo deve estar no formato YYYY-MM-DD.' });
        updates.prazo = req.body.prazo || null;
    }
    if (req.body.sprintId !== undefined) {
        updates.sprintId = req.body.sprintId || null;
        if (!req.body.status) {
            if (updates.sprintId && task.status === 'backlog') updates.status = 'todo';
            if (!updates.sprintId && task.status === 'todo') updates.status = 'backlog';
        }
    }

    const { data: updated, error } = await supabase.from('tasks').update(updates).eq('id', req.params.id).select().single();
    if (error) {
        console.error('[tasks update]', error);
        return res.status(500).json({ erro: error.message });
    }

    // ----- Notificações da task alterada -----
    const dadosBase = {
        autorId: req.user.id,
        projetoId: task.projetoId,
        link: `kanban.html?projeto=${task.projetoId}&task=${task.id}`,
        referenciaTipo: 'task',
        referenciaId: task.id
    };
    // Responsável mudou → notifica novo + antigo
    if (updates.responsavelId !== undefined && updates.responsavelId !== task.responsavelId) {
        if (updates.responsavelId) {
            await criarNotificacao({
                ...dadosBase,
                destinatarioId: updates.responsavelId,
                tipo: 'task_atribuida',
                titulo: `Task "${updated.titulo}" foi atribuída a você`,
                mensagem: (req.user.nome || 'Alguém') + ' te definiu como responsável.'
            });
        }
        if (task.responsavelId) {
            await criarNotificacao({
                ...dadosBase,
                destinatarioId: task.responsavelId,
                tipo: 'task_removida',
                titulo: `Você não é mais responsável por "${updated.titulo}"`,
                mensagem: (req.user.nome || 'Alguém') + ' removeu você como responsável.'
            });
        }
    }
    // Demais alterações → notifica o responsável atual (se existir e não for o próprio autor)
    const responsavelAlvo = updates.responsavelId !== undefined ? updates.responsavelId : task.responsavelId;
    if (responsavelAlvo) {
        if (updates.status && updates.status !== task.status) {
            const STATUS_LABEL = { backlog: 'Backlog', todo: 'A fazer', doing: 'Em andamento', done: 'Concluída' };
            await criarNotificacao({
                ...dadosBase,
                destinatarioId: responsavelAlvo,
                tipo: 'task_status',
                titulo: `Task "${updated.titulo}" foi movida para ${STATUS_LABEL[updates.status] || updates.status}`,
                mensagem: (req.user.nome || 'Alguém') + ' alterou o status.'
            });
        }
        if (updates.sprintId !== undefined && updates.sprintId !== task.sprintId) {
            await criarNotificacao({
                ...dadosBase,
                destinatarioId: responsavelAlvo,
                tipo: 'task_sprint',
                titulo: `Task "${updated.titulo}" ${updates.sprintId ? 'foi movida para uma sprint' : 'voltou ao backlog'}`,
                mensagem: (req.user.nome || 'Alguém') + ' alterou o vínculo com sprint.'
            });
        }
        const outrosMudaram = ['titulo','descricao','prioridade','tipo','storyPoints','criterioAceitacao','prazo']
            .some(k => updates[k] !== undefined && updates[k] !== task[k]);
        if (outrosMudaram) {
            await criarNotificacao({
                ...dadosBase,
                destinatarioId: responsavelAlvo,
                tipo: 'task_alterada',
                titulo: `Task "${updated.titulo}" foi alterada`,
                mensagem: (req.user.nome || 'Alguém') + ' editou os dados da task.'
            });
        }
    }
    res.json(updated);
});

app.delete('/tasks/:id', autenticar, async (req, res) => {
    const { data: task } = await supabase.from('tasks').select('*').eq('id', req.params.id).maybeSingle();
    if (!task) return res.status(404).json({ erro: 'Task não encontrada.' });
    const m = await getMembro(task.projetoId, req.user.id);
    if (!m) return res.status(403).json({ erro: 'Você não é membro do projeto desta task.' });

    await supabase.from('tasks').delete().eq('id', req.params.id);
    if (task.responsavelId) {
        await criarNotificacao({
            destinatarioId: task.responsavelId,
            autorId:        req.user.id,
            projetoId:      task.projetoId,
            tipo:           'task_excluida',
            titulo:         `Task "${task.titulo}" foi excluída`,
            mensagem:       (req.user.nome || 'Alguém') + ' removeu essa task.',
            link:           null,
            referenciaTipo: 'task',
            referenciaId:   task.id
        });
    }
    res.json(task);
});

// ===== Comentários de Tasks =====

// Lista comentários de uma task (hidratados com autor).
app.get('/tasks/:taskId/comentarios', autenticar, async (req, res) => {
    const { data: task } = await supabase.from('tasks')
        .select('id, projetoId').eq('id', req.params.taskId).maybeSingle();
    if (!task) return res.status(404).json({ erro: 'Task não encontrada.' });
    if (!await exigirMembro(req, res, task.projetoId)) return;

    const { data: comentarios, error } = await supabase
        .from('task_comentarios').select('*')
        .eq('taskId', req.params.taskId)
        .order('criadoEm', { ascending: true });
    if (error) return res.status(500).json({ erro: error.message });

    const autorIds = [...new Set((comentarios || []).map(c => c.autorId).filter(Boolean))];
    const { data: autores } = autorIds.length
        ? await supabase.from('users').select('id, nome, usuario, foto').in('id', autorIds)
        : { data: [] };
    const autoresMap = {}; (autores || []).forEach(u => { autoresMap[u.id] = u; });

    res.json((comentarios || []).map(c => ({
        ...c,
        autor: autoresMap[c.autorId] || null
    })));
});

// Cria comentário na task. Notifica o responsável (se diferente do autor).
app.post('/tasks/:taskId/comentarios', autenticar, async (req, res) => {
    const { texto } = req.body || {};
    if (!texto || !String(texto).trim())
        return res.status(400).json({ erro: 'Informe o texto do comentário.' });
    if (String(texto).length > 2000)
        return res.status(400).json({ erro: 'Comentário muito longo (máx 2000 caracteres).' });

    const { data: task } = await supabase.from('tasks')
        .select('id, projetoId, titulo, responsavelId').eq('id', req.params.taskId).maybeSingle();
    if (!task) return res.status(404).json({ erro: 'Task não encontrada.' });
    if (!await exigirMembro(req, res, task.projetoId)) return;

    const { data: novo, error } = await supabase
        .from('task_comentarios')
        .insert({ taskId: task.id, autorId: req.user.id, texto: String(texto).trim() })
        .select().single();
    if (error) {
        console.error('[task_comentarios insert]', error);
        return res.status(500).json({ erro: error.message });
    }

    if (task.responsavelId) {
        await criarNotificacao({
            destinatarioId: task.responsavelId,
            autorId:        req.user.id,
            projetoId:      task.projetoId,
            tipo:           'task_comentario',
            titulo:         `Novo comentário em "${task.titulo}"`,
            mensagem:       (req.user.nome || 'Alguém') + ' comentou na task.',
            link:           `kanban.html?projeto=${task.projetoId}&task=${task.id}`,
            referenciaTipo: 'task',
            referenciaId:   task.id
        });
    }

    res.status(201).json({
        ...novo,
        autor: { id: req.user.id, nome: req.user.nome, usuario: req.user.usuario, foto: req.user.foto || null }
    });
});

// Remove comentário — apenas o próprio autor.
app.delete('/comentarios/:id', autenticar, async (req, res) => {
    const { data: comentario } = await supabase.from('task_comentarios')
        .select('*').eq('id', req.params.id).maybeSingle();
    if (!comentario) return res.status(404).json({ erro: 'Comentário não encontrado.' });
    if (String(comentario.autorId) !== String(req.user.id))
        return res.status(403).json({ erro: 'Só o autor pode excluir o comentário.' });
    await supabase.from('task_comentarios').delete().eq('id', req.params.id);
    res.json({ ok: true });
});

// ===== Eventos (Agenda) =====
const TIPOS_EVENTO = ['daily', 'planning', 'review', 'retro', 'outro'];

function podeMexerEvento(evento, membro, userId) {
    return evento.criadoPorId === userId || ['PO', 'SM'].includes(membro.papel);
}

async function hidratarEventos(eventos) {
    if (!eventos.length) return [];
    const eventoIds = eventos.map(e => e.id);
    const sprintIds = [...new Set(eventos.map(e => e.sprintId).filter(Boolean))];
    const taskIds   = [...new Set(eventos.map(e => e.taskId).filter(Boolean))];
    const criadorIds = [...new Set(eventos.map(e => e.criadoPorId).filter(Boolean))];

    const [{ data: participantes }, { data: sprints }, { data: tasks }, { data: usuariosCriadores }] = await Promise.all([
        supabase.from('evento_participantes').select('*').in('eventoId', eventoIds),
        sprintIds.length ? supabase.from('sprints').select('id, nome, status').in('id', sprintIds) : Promise.resolve({ data: [] }),
        taskIds.length   ? supabase.from('tasks').select('id, titulo').in('id', taskIds)          : Promise.resolve({ data: [] }),
        criadorIds.length ? supabase.from('users').select('id, nome, usuario').in('id', criadorIds) : Promise.resolve({ data: [] }),
    ]);

    const usuarioIds = [...new Set((participantes || []).map(p => p.usuarioId))];
    const { data: usuariosPart } = usuarioIds.length
        ? await supabase.from('users').select('id, nome, usuario').in('id', usuarioIds)
        : { data: [] };

    const mapa = id => arr => (arr || []).find(x => x.id == id);
    return eventos.map(e => ({
        ...e,
        sprint:    e.sprintId    ? mapa(e.sprintId)(sprints)              : null,
        task:      e.taskId      ? mapa(e.taskId)(tasks)                  : null,
        criadoPor: e.criadoPorId ? mapa(e.criadoPorId)(usuariosCriadores) : null,
        participantes: (participantes || [])
            .filter(p => p.eventoId == e.id)
            .map(p => (usuariosPart || []).find(u => u.id == p.usuarioId))
            .filter(Boolean)
    }));
}

async function validarVinculosEvento(projetoId, body) {
    if (body.sprintId) {
        const { data: sprint } = await supabase.from('sprints').select('projetoId').eq('id', body.sprintId).maybeSingle();
        if (!sprint || sprint.projetoId != projetoId) return 'Sprint não pertence a este projeto.';
    }
    if (body.taskId) {
        const { data: task } = await supabase.from('tasks').select('projetoId').eq('id', body.taskId).maybeSingle();
        if (!task || task.projetoId != projetoId) return 'Task não pertence a este projeto.';
    }
    if (Array.isArray(body.participantesIds) && body.participantesIds.length) {
        const { data: membros } = await supabase
            .from('membros').select('usuarioId')
            .eq('projetoId', projetoId).in('usuarioId', body.participantesIds);
        const validos = new Set((membros || []).map(m => m.usuarioId));
        const invalido = body.participantesIds.find(id => !validos.has(id));
        if (invalido) return 'Todos os participantes precisam ser membros do projeto.';
    }
    return null;
}

app.get('/projetos/:id/eventos', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id)) return;
    const mes = (req.query.mes || '').match(/^(\d{4})-(\d{2})$/);
    let query = supabase.from('eventos').select('*').eq('projetoId', req.params.id).order('dataInicio', { ascending: true });
    if (mes) {
        const ano = parseInt(mes[1], 10), m = parseInt(mes[2], 10);
        const inicio = new Date(Date.UTC(ano, m - 1, 1)).toISOString();
        const fim    = new Date(Date.UTC(ano, m, 1)).toISOString();
        query = query.gte('dataInicio', inicio).lt('dataInicio', fim);
    }
    const { data: eventos, error } = await query;
    if (error) return res.status(500).json({ erro: error.message });
    res.json(await hidratarEventos(eventos || []));
});

app.get('/projetos/:id/eventos/proximos', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id)) return;
    const limite = Math.min(parseInt(req.query.limit, 10) || 5, 50);
    const { data: eventos } = await supabase
        .from('eventos').select('*')
        .eq('projetoId', req.params.id)
        .gte('dataInicio', new Date().toISOString())
        .order('dataInicio', { ascending: true })
        .limit(limite);
    res.json(await hidratarEventos(eventos || []));
});

app.post('/projetos/:id/eventos', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.id)) return;
    const { titulo, descricao, tipo, dataInicio, dataFim, local, sprintId, taskId, participantesIds } = req.body || {};
    if (!titulo || !titulo.trim()) return res.status(400).json({ erro: 'Informe o título do evento.' });
    if (!dataInicio) return res.status(400).json({ erro: 'Informe a data de início.' });
    const ini = new Date(dataInicio);
    if (isNaN(ini.getTime())) return res.status(400).json({ erro: 'Data de início inválida.' });
    let fim = null;
    if (dataFim) {
        fim = new Date(dataFim);
        if (isNaN(fim.getTime())) return res.status(400).json({ erro: 'Data de fim inválida.' });
        if (fim < ini) return res.status(400).json({ erro: 'Data de fim deve ser posterior à de início.' });
    }
    const tipoFinal = TIPOS_EVENTO.includes(tipo) ? tipo : 'outro';
    const erroVinc = await validarVinculosEvento(req.params.id, req.body);
    if (erroVinc) return res.status(400).json({ erro: erroVinc });

    const { data: novo, error } = await supabase
        .from('eventos')
        .insert({
            projetoId:   req.params.id,
            titulo:      titulo.trim(),
            descricao:   (descricao || '').trim() || null,
            tipo:        tipoFinal,
            dataInicio:  ini.toISOString(),
            dataFim:     fim ? fim.toISOString() : null,
            local:       (local || '').trim() || null,
            sprintId:    sprintId || null,
            taskId:      taskId   || null,
            criadoPorId: req.user.id
        })
        .select().single();
    if (error) {
        console.error('[eventos insert]', error);
        return res.status(500).json({ erro: error.message });
    }

    if (Array.isArray(participantesIds) && participantesIds.length) {
        const rows = participantesIds.map(uid => ({ eventoId: novo.id, usuarioId: String(uid) }));
        const { error: errPart } = await supabase.from('evento_participantes').insert(rows);
        if (errPart) console.error('[evento_participantes insert]', errPart);
    }

    const quando = new Date(novo.dataInicio).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
    await notificarVarios(participantesIds || [], {
        autorId:        req.user.id,
        projetoId:      req.params.id,
        tipo:           'evento_criado',
        titulo:         `Você foi adicionado ao evento "${novo.titulo}"`,
        mensagem:       `${req.user.nome || 'Alguém'} marcou para ${quando}.`,
        link:           `agenda.html?projeto=${req.params.id}`,
        referenciaTipo: 'evento',
        referenciaId:   novo.id
    });

    const [full] = await hidratarEventos([novo]);
    res.status(201).json(full);
});

app.get('/eventos/:id', autenticar, async (req, res) => {
    const { data: evento } = await supabase.from('eventos').select('*').eq('id', req.params.id).maybeSingle();
    if (!evento) return res.status(404).json({ erro: 'Evento não encontrado.' });
    if (!await exigirMembro(req, res, evento.projetoId)) return;
    const [full] = await hidratarEventos([evento]);
    res.json(full);
});

app.put('/eventos/:id', autenticar, async (req, res) => {
    const { data: evento } = await supabase.from('eventos').select('*').eq('id', req.params.id).maybeSingle();
    if (!evento) return res.status(404).json({ erro: 'Evento não encontrado.' });
    const m = await getMembro(evento.projetoId, req.user.id);
    if (!m) return res.status(403).json({ erro: 'Você não é membro do projeto deste evento.' });
    if (!podeMexerEvento(evento, m, req.user.id))
        return res.status(403).json({ erro: 'Apenas o criador, PO ou SM podem editar este evento.' });

    const updates = {};
    if (req.body.titulo != null) {
        if (!req.body.titulo.trim()) return res.status(400).json({ erro: 'Título não pode ser vazio.' });
        updates.titulo = req.body.titulo.trim();
    }
    if (req.body.descricao !== undefined) updates.descricao = (req.body.descricao || '').trim() || null;
    if (req.body.tipo !== undefined) updates.tipo = TIPOS_EVENTO.includes(req.body.tipo) ? req.body.tipo : 'outro';
    if (req.body.local !== undefined) updates.local = (req.body.local || '').trim() || null;

    let novoIni = evento.dataInicio;
    if (req.body.dataInicio !== undefined) {
        const d = new Date(req.body.dataInicio);
        if (isNaN(d.getTime())) return res.status(400).json({ erro: 'Data de início inválida.' });
        updates.dataInicio = d.toISOString();
        novoIni = updates.dataInicio;
    }
    if (req.body.dataFim !== undefined) {
        if (req.body.dataFim === null || req.body.dataFim === '') {
            updates.dataFim = null;
        } else {
            const d = new Date(req.body.dataFim);
            if (isNaN(d.getTime())) return res.status(400).json({ erro: 'Data de fim inválida.' });
            if (new Date(d) < new Date(novoIni)) return res.status(400).json({ erro: 'Data de fim deve ser posterior à de início.' });
            updates.dataFim = d.toISOString();
        }
    }

    const erroVinc = await validarVinculosEvento(evento.projetoId, req.body);
    if (erroVinc) return res.status(400).json({ erro: erroVinc });
    if (req.body.sprintId !== undefined) updates.sprintId = req.body.sprintId || null;
    if (req.body.taskId   !== undefined) updates.taskId   = req.body.taskId   || null;

    const { data: updated, error } = await supabase.from('eventos').update(updates).eq('id', req.params.id).select().single();
    if (error) return res.status(500).json({ erro: error.message });

    // participantes antigos (pra calcular deltas)
    const { data: partAntigos } = await supabase.from('evento_participantes')
        .select('usuarioId').eq('eventoId', req.params.id);
    const idsAntigos = new Set((partAntigos || []).map(p => String(p.usuarioId)));
    let idsNovos = idsAntigos;

    if (Array.isArray(req.body.participantesIds)) {
        await supabase.from('evento_participantes').delete().eq('eventoId', req.params.id);
        if (req.body.participantesIds.length) {
            const rows = req.body.participantesIds.map(uid => ({ eventoId: req.params.id, usuarioId: String(uid) }));
            await supabase.from('evento_participantes').insert(rows);
        }
        idsNovos = new Set(req.body.participantesIds.map(String));
    }

    const dadosEv = {
        autorId:        req.user.id,
        projetoId:      evento.projetoId,
        link:           `agenda.html?projeto=${evento.projetoId}`,
        referenciaTipo: 'evento',
        referenciaId:   evento.id
    };
    // Adicionados
    const adicionados = [...idsNovos].filter(id => !idsAntigos.has(id));
    await notificarVarios(adicionados, {
        ...dadosEv,
        tipo: 'evento_adicionado',
        titulo: `Você foi adicionado ao evento "${updated.titulo}"`,
        mensagem: (req.user.nome || 'Alguém') + ' te incluiu como participante.'
    });
    // Removidos
    const removidos = [...idsAntigos].filter(id => !idsNovos.has(id));
    await notificarVarios(removidos, {
        ...dadosEv,
        tipo: 'evento_removido_participante',
        titulo: `Você não é mais participante de "${updated.titulo}"`,
        mensagem: (req.user.nome || 'Alguém') + ' removeu você.'
    });
    // Data mudou → notifica todos que continuam
    if (updates.dataInicio && updates.dataInicio !== evento.dataInicio) {
        const permanecem = [...idsNovos].filter(id => idsAntigos.has(id));
        const quando = new Date(updated.dataInicio).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
        await notificarVarios(permanecem, {
            ...dadosEv,
            tipo: 'evento_alterado',
            titulo: `Evento "${updated.titulo}" foi remarcado`,
            mensagem: `Nova data: ${quando}.`
        });
    }

    const [full] = await hidratarEventos([updated]);
    res.json(full);
});

app.delete('/eventos/:id', autenticar, async (req, res) => {
    const { data: evento } = await supabase.from('eventos').select('*').eq('id', req.params.id).maybeSingle();
    if (!evento) return res.status(404).json({ erro: 'Evento não encontrado.' });
    const m = await getMembro(evento.projetoId, req.user.id);
    if (!m) return res.status(403).json({ erro: 'Você não é membro do projeto deste evento.' });
    if (!podeMexerEvento(evento, m, req.user.id))
        return res.status(403).json({ erro: 'Apenas o criador, PO ou SM podem excluir este evento.' });
    const { data: partAntigos } = await supabase.from('evento_participantes')
        .select('usuarioId').eq('eventoId', req.params.id);
    await supabase.from('eventos').delete().eq('id', req.params.id);
    await notificarVarios((partAntigos || []).map(p => p.usuarioId), {
        autorId:        req.user.id,
        projetoId:      evento.projetoId,
        tipo:           'evento_excluido',
        titulo:         `Evento "${evento.titulo}" foi cancelado`,
        mensagem:       (req.user.nome || 'Alguém') + ' excluiu o evento.',
        link:           `agenda.html?projeto=${evento.projetoId}`,
        referenciaTipo: 'evento',
        referenciaId:   evento.id
    });
    res.json({ ok: true });
});

// ===== Notificações =====
async function criarNotificacao({ destinatarioId, autorId, projetoId, tipo, titulo, mensagem, link, referenciaTipo, referenciaId }) {
    if (!destinatarioId) return;
    if (autorId && String(autorId) === String(destinatarioId)) return; // não auto-notifica
    const { error } = await supabase.from('notificacoes').insert({
        destinatarioId: String(destinatarioId),
        autorId:        autorId ? String(autorId) : null,
        projetoId:      projetoId || null,
        tipo,
        titulo,
        mensagem:       mensagem || null,
        link:           link || null,
        referenciaTipo: referenciaTipo || null,
        referenciaId:   referenciaId || null
    });
    if (error) console.error('[notificacoes insert]', error);
}

async function notificarVarios(destinatariosIds, dados) {
    const unicos = [...new Set((destinatariosIds || []).filter(Boolean).map(String))];
    await Promise.all(unicos.map(id => criarNotificacao({ ...dados, destinatarioId: id })));
}

app.get('/notificacoes', autenticar, async (req, res) => {
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const limit  = Math.min(100, parseInt(req.query.limit,  10) || 20);
    const { data, error } = await supabase
        .from('notificacoes').select('*')
        .eq('destinatarioId', req.user.id)
        .order('criadoEm', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) return res.status(500).json({ erro: error.message });
    res.json({ itens: data || [], offset, limit, temMais: (data || []).length === limit });
});

app.get('/notificacoes/nao-lidas', autenticar, async (req, res) => {
    const { data, error } = await supabase
        .from('notificacoes').select('*')
        .eq('destinatarioId', req.user.id)
        .is('lidaEm', null)
        .order('criadoEm', { ascending: false })
        .limit(50);
    if (error) return res.status(500).json({ erro: error.message });
    res.json(data || []);
});

app.post('/notificacoes/marcar-lidas', autenticar, async (req, res) => {
    let query = supabase.from('notificacoes').update({ lidaEm: new Date().toISOString() })
        .eq('destinatarioId', req.user.id)
        .is('lidaEm', null);
    if (Array.isArray(req.body?.ids) && req.body.ids.length) {
        query = query.in('id', req.body.ids);
    } else if (!req.body?.todas) {
        return res.status(400).json({ erro: 'Informe ids[] ou todas=true.' });
    }
    const { error } = await query;
    if (error) return res.status(500).json({ erro: error.message });
    res.json({ ok: true });
});

// ===== Planning Poker =====

// Lista sessões do projeto (mais recentes primeiro), com task e criador hidratados.
app.get('/projetos/:projetoId/planning-poker', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.projetoId)) return;
    const { data: sessoes, error } = await supabase
        .from('planning_poker_sessoes').select('*')
        .eq('projetoId', req.params.projetoId)
        .order('criadoEm', { ascending: false });
    if (error) return res.status(500).json({ erro: error.message });

    const taskIds    = [...new Set((sessoes || []).map(s => s.taskId).filter(Boolean))];
    const criadorIds = [...new Set((sessoes || []).map(s => s.criadoPorId).filter(Boolean))];
    const [{ data: tasks }, { data: criadores }] = await Promise.all([
        taskIds.length    ? supabase.from('tasks').select('id, titulo, storyPoints').in('id', taskIds) : Promise.resolve({ data: [] }),
        criadorIds.length ? supabase.from('users').select('id, nome, usuario').in('id', criadorIds)    : Promise.resolve({ data: [] })
    ]);
    const tasksMap = {};    (tasks    || []).forEach(t => { tasksMap[t.id] = t; });
    const criadoresMap = {}; (criadores || []).forEach(u => { criadoresMap[u.id] = u; });

    res.json((sessoes || []).map(s => ({
        ...s,
        task:      s.taskId      ? tasksMap[s.taskId]         || null : null,
        criadoPor: s.criadoPorId ? criadoresMap[s.criadoPorId] || null : null
    })));
});

// Cria sessão nova. PO/SM. Se já existir uma aberta/revelada para a mesma task, devolve ela.
app.post('/projetos/:projetoId/planning-poker', autenticar, async (req, res) => {
    if (!await exigirMembro(req, res, req.params.projetoId, ['PO', 'SM'])) return;
    const { taskId } = req.body || {};
    if (!taskId) return res.status(400).json({ erro: 'Informe a task a estimar.' });

    const { data: task } = await supabase.from('tasks')
        .select('id, titulo, projetoId').eq('id', taskId).maybeSingle();
    if (!task || task.projetoId != req.params.projetoId)
        return res.status(400).json({ erro: 'Task não pertence a este projeto.' });

    const { data: existente } = await supabase
        .from('planning_poker_sessoes').select('*')
        .eq('taskId', taskId).in('status', ['aberta', 'revelada'])
        .maybeSingle();
    if (existente) return res.status(200).json(existente);

    const agora = new Date().toISOString();
    const { data: nova, error } = await supabase
        .from('planning_poker_sessoes')
        .insert({
            projetoId:    req.params.projetoId,
            taskId,
            status:       'aberta',
            criadoPorId:  req.user.id,
            atualizadoEm: agora
        })
        .select().single();
    if (error) {
        console.error('[planning_poker insert]', error);
        return res.status(500).json({ erro: error.message });
    }

    const { data: membros } = await supabase.from('membros').select('usuarioId')
        .eq('projetoId', req.params.projetoId);
    await notificarVarios((membros || []).map(m => m.usuarioId), {
        autorId:        req.user.id,
        projetoId:      req.params.projetoId,
        tipo:           'poker_sessao_aberta',
        titulo:         `Planning Poker aberto: "${task.titulo}"`,
        mensagem:       (req.user.nome || 'Alguém') + ' iniciou uma estimativa colaborativa.',
        link:           `poker.html?projeto=${req.params.projetoId}&sessao=${nova.id}`,
        referenciaTipo: 'poker_sessao',
        referenciaId:   nova.id
    });

    res.status(201).json(nova);
});

// Detalhe completo da sessão (para primeira renderização da sala).
app.get('/planning-poker/:sessaoId', autenticar, async (req, res) => {
    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    const m = await exigirMembro(req, res, sessao.projetoId);
    if (!m) return;

    const [{ data: task }, { data: votos }, { data: membros }, { data: criador }] = await Promise.all([
        supabase.from('tasks').select('id, titulo, descricao, storyPoints, prioridade, tipo').eq('id', sessao.taskId).maybeSingle(),
        supabase.from('planning_poker_votos').select('*').eq('sessaoId', sessao.id),
        supabase.from('membros').select('usuarioId, papel').eq('projetoId', sessao.projetoId),
        sessao.criadoPorId
            ? supabase.from('users').select('id, nome, usuario').eq('id', sessao.criadoPorId).maybeSingle()
            : Promise.resolve({ data: null })
    ]);

    const userIds = [...new Set((membros || []).map(x => x.usuarioId))];
    const { data: users } = userIds.length
        ? await supabase.from('users').select('id, nome, usuario').in('id', userIds)
        : { data: [] };
    const usersMap = {}; (users || []).forEach(u => { usersMap[u.id] = u; });
    const votosMap = {}; (votos || []).forEach(v => { votosMap[v.usuarioId] = v; });

    const revelar = sessao.status === 'revelada' || sessao.status === 'fechada';
    const votantes = (membros || []).map(mem => {
        const v = votosMap[mem.usuarioId];
        return {
            usuarioId: mem.usuarioId,
            nome:      usersMap[mem.usuarioId]?.nome || '—',
            papel:     mem.papel,
            votou:     !!v,
            valor:     v && revelar ? v.valor : null
        };
    });

    res.json({
        ...sessao,
        task:      task    || null,
        criadoPor: criador || null,
        votantes,
        meuPapel:  m.papel
    });
});

// Estado enxuto para polling (~1,5s).
app.get('/planning-poker/:sessaoId/estado', autenticar, async (req, res) => {
    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    if (!await exigirMembro(req, res, sessao.projetoId)) return;

    const [{ data: votos }, { data: membros }] = await Promise.all([
        supabase.from('planning_poker_votos').select('*').eq('sessaoId', sessao.id),
        supabase.from('membros').select('usuarioId').eq('projetoId', sessao.projetoId)
    ]);
    const votosMap = {}; (votos || []).forEach(v => { votosMap[v.usuarioId] = v; });
    const revelar = sessao.status === 'revelada' || sessao.status === 'fechada';
    const votantes = (membros || []).map(mem => {
        const v = votosMap[mem.usuarioId];
        return { usuarioId: mem.usuarioId, votou: !!v, valor: v && revelar ? v.valor : null };
    });
    res.json({
        status:       sessao.status,
        atualizadoEm: sessao.atualizadoEm,
        valorFinal:   sessao.valorFinal,
        votantes
    });
});

// Registra/atualiza voto do usuário logado. Só permitido enquanto sessão está aberta.
app.post('/planning-poker/:sessaoId/votos', autenticar, async (req, res) => {
    const { valor } = req.body || {};
    if (valor == null || !String(valor).trim())
        return res.status(400).json({ erro: 'Informe o valor do voto.' });

    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    if (!await exigirMembro(req, res, sessao.projetoId)) return;
    if (sessao.status !== 'aberta')
        return res.status(400).json({ erro: 'Só é possível votar enquanto a sessão está aberta.' });

    const agora = new Date().toISOString();
    const { error } = await supabase.from('planning_poker_votos').upsert({
        sessaoId:  sessao.id,
        usuarioId: String(req.user.id),
        valor:     String(valor),
        votadoEm:  agora
    }, { onConflict: 'sessaoId,usuarioId' });
    if (error) {
        console.error('[poker votos upsert]', error);
        return res.status(500).json({ erro: error.message });
    }
    await supabase.from('planning_poker_sessoes')
        .update({ atualizadoEm: agora }).eq('id', sessao.id);
    res.json({ ok: true });
});

// Revelar — PO/SM. Exige pelo menos 1 voto.
app.post('/planning-poker/:sessaoId/revelar', autenticar, async (req, res) => {
    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    if (!await exigirMembro(req, res, sessao.projetoId, ['PO', 'SM'])) return;
    if (sessao.status !== 'aberta')
        return res.status(400).json({ erro: 'A sessão não está aberta para revelar.' });

    const { data: votos } = await supabase.from('planning_poker_votos')
        .select('sessaoId').eq('sessaoId', sessao.id).limit(1);
    if (!votos || !votos.length)
        return res.status(400).json({ erro: 'Ainda não há votos para revelar.' });

    const agora = new Date().toISOString();
    const { data: updated, error } = await supabase.from('planning_poker_sessoes')
        .update({ status: 'revelada', atualizadoEm: agora })
        .eq('id', sessao.id).select().single();
    if (error) return res.status(500).json({ erro: error.message });
    res.json(updated);
});

// Nova rodada — apaga votos e volta para 'aberta'. PO/SM.
app.post('/planning-poker/:sessaoId/reset', autenticar, async (req, res) => {
    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    if (!await exigirMembro(req, res, sessao.projetoId, ['PO', 'SM'])) return;
    if (sessao.status === 'fechada' || sessao.status === 'cancelada')
        return res.status(400).json({ erro: 'Sessão já encerrada.' });

    await supabase.from('planning_poker_votos').delete().eq('sessaoId', sessao.id);
    const agora = new Date().toISOString();
    const { data: updated, error } = await supabase.from('planning_poker_sessoes')
        .update({ status: 'aberta', atualizadoEm: agora })
        .eq('id', sessao.id).select().single();
    if (error) return res.status(500).json({ erro: error.message });
    res.json(updated);
});

// Fechar sessão gravando o valor final na task.storyPoints. PO/SM.
app.post('/planning-poker/:sessaoId/fechar', autenticar, async (req, res) => {
    const { valorFinal } = req.body || {};
    if (valorFinal == null || isNaN(parseInt(valorFinal, 10)))
        return res.status(400).json({ erro: 'Informe um valor final numérico.' });

    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    if (!await exigirMembro(req, res, sessao.projetoId, ['PO', 'SM'])) return;
    if (sessao.status === 'fechada' || sessao.status === 'cancelada')
        return res.status(400).json({ erro: 'Sessão já encerrada.' });

    const vf = parseInt(valorFinal, 10);
    const agora = new Date().toISOString();
    const [{ data: updated, error: errSess }, { data: task, error: errTask }] = await Promise.all([
        supabase.from('planning_poker_sessoes')
            .update({ status: 'fechada', valorFinal: vf, atualizadoEm: agora })
            .eq('id', sessao.id).select().single(),
        supabase.from('tasks')
            .update({ storyPoints: vf })
            .eq('id', sessao.taskId).select('id, titulo').single()
    ]);
    if (errSess) return res.status(500).json({ erro: errSess.message });
    if (errTask) console.error('[poker fechar tasks update]', errTask);

    const { data: membros } = await supabase.from('membros').select('usuarioId')
        .eq('projetoId', sessao.projetoId);
    await notificarVarios((membros || []).map(m => m.usuarioId), {
        autorId:        req.user.id,
        projetoId:      sessao.projetoId,
        tipo:           'poker_sessao_fechada',
        titulo:         `Story points definidos: ${vf} — "${task?.titulo || 'task'}"`,
        mensagem:       (req.user.nome || 'Alguém') + ' fechou a sessão de Planning Poker.',
        link:           `poker.html?projeto=${sessao.projetoId}&sessao=${sessao.id}`,
        referenciaTipo: 'poker_sessao',
        referenciaId:   sessao.id
    });
    res.json(updated);
});

// Cancelar sessão (soft delete). PO/SM ou criador.
app.delete('/planning-poker/:sessaoId', autenticar, async (req, res) => {
    const { data: sessao } = await supabase.from('planning_poker_sessoes')
        .select('*').eq('id', req.params.sessaoId).maybeSingle();
    if (!sessao) return res.status(404).json({ erro: 'Sessão não encontrada.' });
    const m = await getMembro(sessao.projetoId, req.user.id);
    if (!m) return res.status(403).json({ erro: 'Você não é membro deste projeto.' });
    const podeCancelar = String(sessao.criadoPorId) === String(req.user.id) || ['PO', 'SM'].includes(m.papel);
    if (!podeCancelar) return res.status(403).json({ erro: 'Apenas o criador, PO ou SM podem cancelar.' });

    const agora = new Date().toISOString();
    const { data: updated, error } = await supabase.from('planning_poker_sessoes')
        .update({ status: 'cancelada', atualizadoEm: agora })
        .eq('id', sessao.id).select().single();
    if (error) return res.status(500).json({ erro: error.message });
    res.json(updated);
});

const PORT = process.env.PORT || 3000;
const URL = `http://localhost:${PORT}`;

app.listen(PORT, () => {
    console.log(`TeamTrack rodando em ${URL}`);
    if (process.env.OPEN_BROWSER !== 'false') abrirNavegador(URL);
});

function abrirNavegador(url) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"`
              : process.platform === 'darwin' ? `open "${url}"`
              :                                 `xdg-open "${url}"`;
    exec(cmd, err => {
        if (err) console.warn(`Não foi possível abrir o navegador automaticamente. Acesse ${url} manualmente.`);
    });
}
