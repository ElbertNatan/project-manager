if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();
const sessaoIdInicial = new URLSearchParams(location.search).get('sessao');

const DECK = ['0', '1', '2', '3', '5', '8', '13', '21', '?'];
const POLL_MS = 1500;

const STATUS_LABEL = {
    aberta:    'Aberta',
    revelada:  'Revelada',
    fechada:   'Fechada',
    cancelada: 'Cancelada'
};
const STATUS_CLASSE = {
    aberta:    'st-aberta',
    revelada:  'st-revelada',
    fechada:   'st-fechada',
    cancelada: 'st-cancelada'
};

let sessaoAtual = null;      // detalhe completo da sessão em memória
let meuVoto = null;          // string
let pollTimer = null;
let ultimoAtualizadoEm = null;

const lobbyEl        = document.getElementById('lobby');
const salaEl         = document.getElementById('sala');
const modalNova      = document.getElementById('modal-nova');
const modalFechar    = document.getElementById('modal-fechar');

// ==============================
// Bootstrap
// ==============================
async function iniciar() {
    if (sessaoIdInicial) {
        lobbyEl.style.display = 'none';
        salaEl.style.display  = '';
        await entrarSala(sessaoIdInicial);
    } else {
        lobbyEl.style.display = '';
        salaEl.style.display  = 'none';
        await renderLobby();
    }
}

// ==============================
// LOBBY
// ==============================
async function renderLobby() {
    const lista = document.getElementById('lista-sessoes');
    lista.innerHTML = '<div class="empty-state">Carregando…</div>';
    let sessoes;
    try {
        sessoes = await api(`/projetos/${projetoId}/planning-poker`);
    } catch (err) {
        lista.innerHTML = '';
        toast('Falha ao carregar sessões: ' + err.message, 'error');
        return;
    }
    if (!sessoes.length) {
        lista.innerHTML = `
            <div class="empty-state">
                Nenhuma sessão criada ainda. Clique em <strong>＋ Nova sessão</strong> para começar.
            </div>`;
        return;
    }
    lista.innerHTML = '';
    sessoes.forEach(s => lista.appendChild(renderSessaoCard(s)));
}

function renderSessaoCard(s) {
    const card = document.createElement('a');
    card.className = 'glass poker-sessao-card';
    card.href = `poker.html?projeto=${projetoId}&sessao=${s.id}`;
    const stCls = STATUS_CLASSE[s.status] || '';
    const valor = s.status === 'fechada' && s.valorFinal != null
        ? `<span class="sp-badge">${s.valorFinal} SP</span>` : '';
    card.innerHTML = `
        <div class="poker-sessao-head">
            <span class="badge ${stCls}">${STATUS_LABEL[s.status] || s.status}</span>
            ${valor}
        </div>
        <div class="poker-sessao-titulo">${escapeHtml(s.task?.titulo || 'Task removida')}</div>
        <div class="poker-sessao-meta">
            ${s.criadoPor ? 'Aberta por ' + escapeHtml(s.criadoPor.nome) : ''}
            ${s.criadoEm ? ' · ' + formatData(s.criadoEm) : ''}
        </div>`;
    return card;
}

// Botão "Nova sessão" abre modal com tasks candidatas
document.getElementById('btn-nova-sessao').addEventListener('click', abrirModalNova);

async function abrirModalNova() {
    const select = document.getElementById('task-select');
    select.innerHTML = '<option value="">Carregando tasks…</option>';
    modalNova.classList.add('show');
    try {
        const tasks = await api(`/projetos/${projetoId}/tasks`);
        // Candidatas: sem story points OU não concluídas (não faz sentido estimar 'done')
        const candidatas = tasks.filter(t => t.status !== 'done');
        if (!candidatas.length) {
            select.innerHTML = '<option value="">Nenhuma task disponível</option>';
            return;
        }
        select.innerHTML = '';
        candidatas.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t.id;
            const sp = t.storyPoints != null ? ` — ${t.storyPoints} SP` : '';
            opt.textContent = t.titulo + sp;
            select.appendChild(opt);
        });
    } catch (err) {
        select.innerHTML = '<option value="">Erro ao carregar</option>';
        toast('Falha ao carregar tasks: ' + err.message, 'error');
    }
}

document.getElementById('form-nova-sessao').addEventListener('submit', async ev => {
    ev.preventDefault();
    const taskId = document.getElementById('task-select').value;
    if (!taskId) return;
    try {
        const nova = await api(`/projetos/${projetoId}/planning-poker`, {
            method: 'POST',
            body: { taskId }
        });
        toast('Sessão aberta.', 'success');
        location.href = `poker.html?projeto=${projetoId}&sessao=${nova.id}`;
    } catch (err) {
        toast('Falha ao abrir sessão: ' + err.message, 'error');
    }
});

// ==============================
// SALA
// ==============================
async function entrarSala(sessaoId) {
    try {
        const s = await api(`/planning-poker/${sessaoId}`);
        sessaoAtual = s;
        // Descobre voto já existente do próprio usuário
        const eu = Auth.get();
        const meuVotante = (s.votantes || []).find(v => String(v.usuarioId) === String(eu.id));
        meuVoto = meuVotante && meuVotante.valor != null ? meuVotante.valor : null;
        desenharSala(s);
        atualizarUltimoTimestamp(s.atualizadoEm);
        pollTimer = setInterval(tick, POLL_MS);
    } catch (err) {
        toast('Falha ao carregar sessão: ' + err.message, 'error');
    }
}

function atualizarUltimoTimestamp(ts) { ultimoAtualizadoEm = ts; }

async function tick() {
    if (!sessaoAtual) return;
    try {
        const estado = await api(`/planning-poker/${sessaoAtual.id}/estado`);
        if (estado.atualizadoEm === ultimoAtualizadoEm) return;
        atualizarUltimoTimestamp(estado.atualizadoEm);
        // Se o status mudou, precisamos recarregar a sessão inteira (para pegar valorFinal, notificações, etc.)
        const mudouStatus = estado.status !== sessaoAtual.status;
        if (mudouStatus) {
            const fresh = await api(`/planning-poker/${sessaoAtual.id}`);
            sessaoAtual = fresh;
            desenharSala(fresh);
        } else {
            aplicarEstadoIncremental(estado);
        }
    } catch (err) {
        // Silencioso; próximo tick tenta de novo. 401 é tratado no api().
    }
}

function desenharSala(s) {
    document.getElementById('sala-titulo').textContent = s.task?.titulo || 'Task removida';
    document.getElementById('sala-subtitulo').textContent =
        s.criadoPor ? 'Sessão iniciada por ' + s.criadoPor.nome : '—';

    const st = document.getElementById('sala-status');
    st.textContent = STATUS_LABEL[s.status] || s.status;
    st.className = 'badge ' + (STATUS_CLASSE[s.status] || '');

    document.getElementById('task-titulo').textContent   = s.task?.titulo || '—';
    document.getElementById('task-descricao').textContent = s.task?.descricao || '';
    const meta = [];
    if (s.task?.storyPoints != null) meta.push(`SP atual: ${s.task.storyPoints}`);
    if (s.task?.prioridade)          meta.push('Prioridade: ' + s.task.prioridade);
    if (s.task?.tipo)                meta.push('Tipo: ' + s.task.tipo);
    document.getElementById('task-meta').textContent = meta.join(' · ');

    renderPlayers(s);
    renderHand(s);
    renderControles(s);
}

function aplicarEstadoIncremental(estado) {
    // Atualiza status e valorFinal em memória
    sessaoAtual.status     = estado.status;
    sessaoAtual.valorFinal = estado.valorFinal;
    // Mescla lista de votantes (mantém nome/papel; atualiza votou/valor)
    const byId = {};
    (sessaoAtual.votantes || []).forEach(v => { byId[String(v.usuarioId)] = v; });
    (estado.votantes || []).forEach(v => {
        const alvo = byId[String(v.usuarioId)];
        if (alvo) { alvo.votou = v.votou; alvo.valor = v.valor; }
    });
    const st = document.getElementById('sala-status');
    st.textContent = STATUS_LABEL[estado.status] || estado.status;
    st.className = 'badge ' + (STATUS_CLASSE[estado.status] || '');
    renderPlayers(sessaoAtual);
    renderHand(sessaoAtual);
    renderControles(sessaoAtual);
}

function renderPlayers(s) {
    const cont = document.getElementById('poker-players-lista');
    cont.innerHTML = '';
    const revelar = s.status === 'revelada' || s.status === 'fechada';
    let votados = 0;
    (s.votantes || []).forEach(v => {
        if (v.votou) votados++;
        const card = document.createElement('div');
        card.className = 'poker-player' + (v.votou ? ' votou' : '');
        const marca = revelar && v.valor != null
            ? `<span class="poker-player-valor">${escapeHtml(v.valor)}</span>`
            : `<span class="poker-player-check">${v.votou ? '✓' : '…'}</span>`;
        card.innerHTML = `
            <div class="poker-player-nome">${escapeHtml(v.nome)}</div>
            <div class="poker-player-papel">${v.papel || ''}</div>
            ${marca}`;
        cont.appendChild(card);
    });
    document.getElementById('poker-votados-count').textContent =
        `${votados}/${(s.votantes || []).length} votaram`;
}

function renderHand(s) {
    const hand = document.getElementById('poker-hand');
    const titulo = document.getElementById('hand-titulo');
    hand.innerHTML = '';

    if (s.status !== 'aberta') {
        titulo.textContent = s.status === 'revelada'
            ? 'Cartas reveladas — discutam e escolham o valor final.'
            : (s.status === 'fechada'
                ? `Encerrada com ${s.valorFinal} SP.`
                : 'Sessão cancelada.');
        return;
    }
    titulo.textContent = meuVoto != null
        ? `Seu voto: ${meuVoto} (clique para trocar).`
        : 'Escolha sua carta.';

    DECK.forEach(v => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'poker-card' + (meuVoto === v ? ' selected' : '');
        btn.textContent = v;
        btn.addEventListener('click', () => votar(v));
        hand.appendChild(btn);
    });
}

function renderControles(s) {
    const papelPO_SM = ['PO', 'SM'].includes(s.meuPapel);
    const controlesEl = document.getElementById('controles-po-sm');
    const infoEl = document.getElementById('info-encerrada');
    const btnRevelar   = document.getElementById('btn-revelar');
    const btnReset     = document.getElementById('btn-nova-rodada');
    const btnFechar    = document.getElementById('btn-fechar');
    const btnCancelar  = document.getElementById('btn-cancelar-sessao');

    controlesEl.style.display = papelPO_SM && ['aberta', 'revelada'].includes(s.status) ? '' : 'none';
    infoEl.style.display = ['fechada', 'cancelada'].includes(s.status) ? '' : 'none';

    if (papelPO_SM) {
        btnRevelar.style.display  = s.status === 'aberta'   ? '' : 'none';
        btnReset.style.display    = s.status === 'revelada' ? '' : 'none';
        btnFechar.style.display   = s.status === 'revelada' ? '' : 'none';
        btnCancelar.style.display = ['aberta', 'revelada'].includes(s.status) ? '' : 'none';
    }

    if (s.status === 'fechada') {
        document.getElementById('info-encerrada-msg').textContent =
            `Sessão encerrada. Valor final gravado: ${s.valorFinal} SP.`;
    } else if (s.status === 'cancelada') {
        document.getElementById('info-encerrada-msg').textContent = 'Sessão cancelada.';
    }
}

// ==============================
// Ações na sala
// ==============================
async function votar(valor) {
    if (!sessaoAtual || sessaoAtual.status !== 'aberta') return;
    const anterior = meuVoto;
    meuVoto = valor;
    renderHand(sessaoAtual);   // feedback imediato
    try {
        await api(`/planning-poker/${sessaoAtual.id}/votos`, {
            method: 'POST',
            body: { valor }
        });
        // Atualiza estado local de "votou" para o próprio usuário
        const eu = Auth.get();
        const meuV = (sessaoAtual.votantes || []).find(v => String(v.usuarioId) === String(eu.id));
        if (meuV) meuV.votou = true;
        renderPlayers(sessaoAtual);
    } catch (err) {
        meuVoto = anterior;
        renderHand(sessaoAtual);
        toast('Falha ao votar: ' + err.message, 'error');
    }
}

document.getElementById('btn-revelar').addEventListener('click', async () => {
    try {
        await api(`/planning-poker/${sessaoAtual.id}/revelar`, { method: 'POST' });
        await forcarRecarga();
        toast('Cartas reveladas.', 'success');
    } catch (err) { toast('Falha ao revelar: ' + err.message, 'error'); }
});

document.getElementById('btn-nova-rodada').addEventListener('click', async () => {
    if (!(await confirmar('Iniciar uma nova rodada? Os votos atuais serão apagados.', { confirmar: 'Nova rodada' }))) return;
    try {
        await api(`/planning-poker/${sessaoAtual.id}/reset`, { method: 'POST' });
        meuVoto = null;
        await forcarRecarga();
        toast('Nova rodada iniciada.', 'success');
    } catch (err) { toast('Falha ao reiniciar: ' + err.message, 'error'); }
});

document.getElementById('btn-fechar').addEventListener('click', () => {
    document.getElementById('valor-final').value = '';
    modalFechar.classList.add('show');
    setTimeout(() => document.getElementById('valor-final').focus(), 50);
});

document.getElementById('form-fechar').addEventListener('submit', async ev => {
    ev.preventDefault();
    const vf = parseInt(document.getElementById('valor-final').value, 10);
    if (isNaN(vf) || vf < 0) return;
    try {
        await api(`/planning-poker/${sessaoAtual.id}/fechar`, {
            method: 'POST',
            body: { valorFinal: vf }
        });
        fecharModal(modalFechar);
        await forcarRecarga();
        toast('Sessão fechada. Story points gravados na task.', 'success');
    } catch (err) {
        toast('Falha ao fechar: ' + err.message, 'error');
    }
});

document.getElementById('btn-cancelar-sessao').addEventListener('click', async () => {
    if (!(await confirmar('Cancelar esta sessão? Ela não poderá mais receber votos.', { tipo: 'danger', confirmar: 'Cancelar sessão', cancelar: 'Voltar' }))) return;
    try {
        await api(`/planning-poker/${sessaoAtual.id}`, { method: 'DELETE' });
        await forcarRecarga();
        toast('Sessão cancelada.', 'success');
    } catch (err) { toast('Falha ao cancelar: ' + err.message, 'error'); }
});

async function forcarRecarga() {
    ultimoAtualizadoEm = null;  // força o próximo tick a redesenhar
    const fresh = await api(`/planning-poker/${sessaoAtual.id}`);
    sessaoAtual = fresh;
    const eu = Auth.get();
    const meuV = (fresh.votantes || []).find(v => String(v.usuarioId) === String(eu.id));
    meuVoto = meuV && meuV.valor != null ? meuV.valor : (fresh.status === 'aberta' ? null : meuVoto);
    desenharSala(fresh);
    atualizarUltimoTimestamp(fresh.atualizadoEm);
}

// ==============================
// Modais — abertura/fechamento comuns
// ==============================
[modalNova, modalFechar].forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) fecharModal(m); });
    m.querySelectorAll('[data-close]').forEach(b => {
        b.addEventListener('click', () => fecharModal(m));
    });
});
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    [modalNova, modalFechar].forEach(m => { if (m.classList.contains('show')) fecharModal(m); });
});
function fecharModal(m) { m.classList.remove('show'); }

// ==============================
// Cleanup
// ==============================
window.addEventListener('beforeunload', () => { if (pollTimer) clearInterval(pollTimer); });

// ==============================
iniciar();
