if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();
const usuarioAtual = Auth.get();

const TIPO_LABEL = { daily: 'Daily', planning: 'Planning', review: 'Review', retro: 'Retro', outro: 'Outro' };
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const modal = document.getElementById('modal');
const modalDia = document.getElementById('modal-dia');

let mesAtual = new Date();
mesAtual.setDate(1); mesAtual.setHours(0,0,0,0);
let eventosMes = [];
let eventosProximos = [];
let sprintsCache = [];
let tasksCache = [];
let membrosCache = [];
let eventoEditando = null;
let diaSelecionado = null; // Date

// ============ carga geral ============
async function carregar() {
    const [mes, prox] = await Promise.all([
        api(`/projetos/${projetoId}/eventos?mes=${fmtMesParam(mesAtual)}`),
        api(`/projetos/${projetoId}/eventos/proximos?limit=6`)
    ]);
    eventosMes = mes || [];
    eventosProximos = prox || [];
    renderCalendario();
    renderProximos();
}

function fmtMesParam(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// ============ Calendário ============
function renderCalendario() {
    document.getElementById('calendar-titulo').textContent =
        MESES[mesAtual.getMonth()] + ' de ' + mesAtual.getFullYear();

    const grid = document.getElementById('calendar-grid');
    grid.innerHTML = '';

    const primeiro = new Date(mesAtual);
    // JS: 0=Dom, 1=Seg ... 6=Sáb. Queremos segunda como primeiro dia.
    const offset = (primeiro.getDay() + 6) % 7; // Dom -> 6, Seg -> 0, ...
    const ultimoDia = new Date(mesAtual.getFullYear(), mesAtual.getMonth() + 1, 0).getDate();
    const hoje = new Date(); hoje.setHours(0,0,0,0);

    // agrupa eventos por yyyy-mm-dd
    const porDia = {};
    eventosMes.forEach(e => {
        const k = dataKey(new Date(e.dataInicio));
        (porDia[k] = porDia[k] || []).push(e);
    });

    // 6 linhas x 7 colunas (42 células cobrem qualquer mês)
    for (let i = 0; i < 42; i++) {
        const diaNum = i - offset + 1;
        const cell = document.createElement('div');
        cell.className = 'calendar-cell';

        if (diaNum < 1 || diaNum > ultimoDia) {
            cell.classList.add('calendar-cell-out');
            grid.appendChild(cell);
            continue;
        }

        const data = new Date(mesAtual.getFullYear(), mesAtual.getMonth(), diaNum);
        if (data.getTime() === hoje.getTime()) cell.classList.add('calendar-cell-hoje');

        const evs = (porDia[dataKey(data)] || []).sort((a,b) => new Date(a.dataInicio) - new Date(b.dataInicio));

        const label = document.createElement('div');
        label.className = 'calendar-cell-dia';
        label.textContent = diaNum;
        cell.appendChild(label);

        const mrk = document.createElement('div');
        mrk.className = 'calendar-cell-marks';
        evs.slice(0, 3).forEach(e => {
            const chip = document.createElement('div');
            chip.className = 'calendar-mark ev-' + e.tipo;
            chip.textContent = fmtHora(e.dataInicio) + ' ' + e.titulo;
            chip.title = e.titulo;
            chip.addEventListener('click', ev => { ev.stopPropagation(); abrirModal(e); });
            mrk.appendChild(chip);
        });
        if (evs.length > 3) {
            const mais = document.createElement('div');
            mais.className = 'calendar-mark calendar-mark-mais';
            mais.textContent = '+' + (evs.length - 3) + ' mais';
            mrk.appendChild(mais);
        }
        cell.appendChild(mrk);

        cell.addEventListener('click', () => abrirModalDia(data, evs));
        grid.appendChild(cell);
    }
}

function dataKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function fmtHora(iso) {
    const d = new Date(iso);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function fmtDataHora(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) + ' ' + fmtHora(iso);
}

// ============ Próximos ============
function renderProximos() {
    const host = document.getElementById('proximos-lista');
    if (!eventosProximos.length) {
        host.innerHTML = '<div class="empty-state-sm">Nada agendado à frente.</div>';
        return;
    }
    host.innerHTML = '';
    eventosProximos.forEach(e => {
        const item = document.createElement('div');
        item.className = 'proximo-item ev-border-' + e.tipo;
        item.innerHTML = `
            <div class="proximo-topo">
                <span class="ev-chip ev-${e.tipo}">${TIPO_LABEL[e.tipo] || 'Outro'}</span>
                <span class="proximo-data">${escapeHtml(fmtDataHora(e.dataInicio))}</span>
            </div>
            <div class="proximo-titulo">${escapeHtml(e.titulo)}</div>
            ${e.local ? `<div class="proximo-local">📍 ${escapeHtml(e.local)}</div>` : ''}
        `;
        item.addEventListener('click', () => abrirModal(e));
        host.appendChild(item);
    });
}

// ============ Modal do dia ============
function abrirModalDia(data, eventos) {
    diaSelecionado = data;
    document.getElementById('modal-dia-titulo').textContent =
        data.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    const host = document.getElementById('modal-dia-lista');
    if (!eventos.length) {
        host.innerHTML = '<div class="empty-state-sm">Nenhum evento neste dia.</div>';
    } else {
        host.innerHTML = '';
        eventos.forEach(e => {
            const div = document.createElement('div');
            div.className = 'modal-dia-item ev-border-' + e.tipo;
            div.innerHTML = `
                <div class="proximo-topo">
                    <span class="ev-chip ev-${e.tipo}">${TIPO_LABEL[e.tipo] || 'Outro'}</span>
                    <span class="proximo-data">${escapeHtml(fmtHora(e.dataInicio))}${e.dataFim ? ' – ' + escapeHtml(fmtHora(e.dataFim)) : ''}</span>
                </div>
                <div class="proximo-titulo">${escapeHtml(e.titulo)}</div>
                ${e.local ? `<div class="proximo-local">📍 ${escapeHtml(e.local)}</div>` : ''}
            `;
            div.addEventListener('click', () => { fecharModalDia(); abrirModal(e); });
            host.appendChild(div);
        });
    }
    modalDia.classList.add('show');
}
function fecharModalDia() { modalDia.classList.remove('show'); }

// ============ Modal criar / editar ============
async function abrirModal(evento) {
    eventoEditando = evento || null;

    if (!sprintsCache.length && !tasksCache.length && !membrosCache.length) {
        try {
            const [sprints, tasks, membros] = await Promise.all([
                api(`/projetos/${projetoId}/sprints`),
                api(`/projetos/${projetoId}/tasks`),
                api(`/projetos/${projetoId}/membros`)
            ]);
            sprintsCache = sprints || [];
            tasksCache = tasks || [];
            membrosCache = membros || [];
        } catch (err) {
            toast('Falha ao carregar dados: ' + err.message, 'error');
        }
    }

    document.getElementById('modal-titulo').textContent = evento ? 'Editar evento' : 'Novo evento';
    document.getElementById('modal-submit').textContent = evento ? 'Salvar' : 'Criar evento';
    document.getElementById('form-evento').reset();

    preencherSelect('sprintId', sprintsCache.map(s => ({ value: s.id, label: s.nome })));
    preencherSelect('taskId',   tasksCache.map(t   => ({ value: t.id, label: t.titulo })));
    renderParticipantes(evento ? (evento.participantes || []).map(p => p.id) : [usuarioAtual.id]);

    if (evento) {
        document.getElementById('titulo').value    = evento.titulo || '';
        document.getElementById('tipo').value      = evento.tipo || 'outro';
        document.getElementById('local').value     = evento.local || '';
        document.getElementById('descricao').value = evento.descricao || '';
        document.getElementById('dataInicio').value= toDatetimeLocal(evento.dataInicio);
        document.getElementById('dataFim').value   = evento.dataFim ? toDatetimeLocal(evento.dataFim) : '';
        document.getElementById('sprintId').value  = evento.sprintId || '';
        document.getElementById('taskId').value    = evento.taskId || '';
    } else if (diaSelecionado) {
        const d = new Date(diaSelecionado);
        d.setHours(9, 0, 0, 0); // sugere 9h
        document.getElementById('dataInicio').value = toDatetimeLocal(d);
    }

    const btnExcluir = document.getElementById('btn-excluir');
    btnExcluir.style.display = evento && podeMexer(evento) ? '' : 'none';

    modal.classList.add('show');
    setTimeout(() => document.getElementById('titulo').focus(), 50);
}
function fecharModal() { modal.classList.remove('show'); eventoEditando = null; }

function preencherSelect(id, opcoes) {
    const el = document.getElementById(id);
    const primeiro = el.options[0];
    el.innerHTML = '';
    el.appendChild(primeiro);
    opcoes.forEach(o => {
        const op = document.createElement('option');
        op.value = o.value; op.textContent = o.label;
        el.appendChild(op);
    });
}

function renderParticipantes(idsMarcados) {
    const host = document.getElementById('participantes-lista');
    if (!membrosCache.length) {
        host.innerHTML = '<div class="empty-state-sm">Sem membros no projeto.</div>';
        return;
    }
    host.innerHTML = '';
    const marcados = new Set((idsMarcados || []).map(String));
    membrosCache.forEach(m => {
        const lbl = document.createElement('label');
        lbl.className = 'participante-item';
        const inp = document.createElement('input');
        inp.type = 'checkbox'; inp.value = m.id;
        inp.checked = marcados.has(String(m.id));
        lbl.appendChild(inp);
        const span = document.createElement('span');
        span.textContent = m.nome + (m.papel ? ` (${m.papel})` : '');
        lbl.appendChild(span);
        host.appendChild(lbl);
    });
}

function coletarParticipantes() {
    return Array.from(document.querySelectorAll('#participantes-lista input:checked')).map(i => i.value);
}

function toDatetimeLocal(iso) {
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
         + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function podeMexer(e) {
    if (!e || !usuarioAtual) return false;
    if (e.criadoPor && e.criadoPor.id === usuarioAtual.id) return true;
    if (e.criadoPorId === usuarioAtual.id) return true;
    const meuPapel = (membrosCache.find(m => m.id === usuarioAtual.id) || {}).papel;
    return meuPapel === 'PO' || meuPapel === 'SM';
}

// ============ Ações ============
document.getElementById('form-evento').addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = {
        titulo:            document.getElementById('titulo').value.trim(),
        tipo:              document.getElementById('tipo').value,
        local:             document.getElementById('local').value.trim() || null,
        descricao:         document.getElementById('descricao').value.trim() || null,
        dataInicio:        new Date(document.getElementById('dataInicio').value).toISOString(),
        dataFim:           document.getElementById('dataFim').value ? new Date(document.getElementById('dataFim').value).toISOString() : null,
        sprintId:          document.getElementById('sprintId').value || null,
        taskId:            document.getElementById('taskId').value || null,
        participantesIds:  coletarParticipantes()
    };
    if (!body.titulo) return;
    try {
        if (eventoEditando) {
            await api('/eventos/' + eventoEditando.id, { method: 'PUT', body });
            toast('Evento atualizado.', 'success');
        } else {
            await api(`/projetos/${projetoId}/eventos`, { method: 'POST', body });
            toast('Evento criado.', 'success');
        }
        fecharModal();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('btn-excluir').addEventListener('click', async () => {
    if (!eventoEditando) return;
    if (!(await confirmar(`Excluir o evento "${eventoEditando.titulo}"?`, { tipo: 'danger', confirmar: 'Excluir' }))) return;
    try {
        await api('/eventos/' + eventoEditando.id, { method: 'DELETE' });
        toast('Evento excluído.', 'success');
        fecharModal();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('btn-novo').addEventListener('click', () => { diaSelecionado = null; abrirModal(); });
document.getElementById('btn-novo-neste-dia').addEventListener('click', () => { fecharModalDia(); abrirModal(); });
document.getElementById('btn-mes-ant').addEventListener('click', () => { mesAtual.setMonth(mesAtual.getMonth() - 1); carregar(); });
document.getElementById('btn-mes-prox').addEventListener('click', () => { mesAtual.setMonth(mesAtual.getMonth() + 1); carregar(); });
document.getElementById('btn-hoje').addEventListener('click', () => { mesAtual = new Date(); mesAtual.setDate(1); mesAtual.setHours(0,0,0,0); carregar(); });

modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModal));
modalDia.addEventListener('click', e => { if (e.target === modalDia) fecharModalDia(); });
modalDia.querySelectorAll('[data-close-dia]').forEach(b => b.addEventListener('click', fecharModalDia));
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (modal.classList.contains('show')) fecharModal();
    else if (modalDia.classList.contains('show')) fecharModalDia();
});

carregar();
