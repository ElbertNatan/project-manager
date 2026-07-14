if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

const TIPO_LABEL = { historia: 'História', bug: 'Bug', tarefa: 'Tarefa' };
const PRIORIDADE_LABEL = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const PRIO_ORDER = { critica: 0, alta: 1, media: 2, baixa: 3 };

let tasks = [];
let sprints = [];
let taskEditando = null;
let taskParaMover = null;

const modalTask   = document.getElementById('modal-task');
const modalSprint = document.getElementById('modal-sprint');

async function carregar() {
    try {
        [tasks, sprints] = await Promise.all([
            api(`/projetos/${projetoId}/tasks?backlog=true`),
            api(`/projetos/${projetoId}/sprints`).catch(() => [])
        ]);
    } catch (err) { toast(err.message, 'error'); return; }
    renderizar();

    // Deep-link: ?task=<id> vindo de notificação → abre o modal daquela task.
    const taskId = DeepLink.consumir('task');
    if (taskId) {
        const alvo = tasks.find(t => String(t.id) === String(taskId));
        if (alvo) abrirModalTask(alvo);
        else toast('Task não está no backlog (talvez em uma sprint).', 'error');
    }
}

function renderizar() {
    const tipo      = document.getElementById('filtro-tipo').value;
    const prioridade = document.getElementById('filtro-prioridade').value;

    let lista = [...tasks];
    if (tipo)      lista = lista.filter(t => t.tipo === tipo);
    if (prioridade) lista = lista.filter(t => t.prioridade === prioridade);
    lista.sort((a, b) => (PRIO_ORDER[a.prioridade] ?? 4) - (PRIO_ORDER[b.prioridade] ?? 4));

    document.getElementById('stat-itens').textContent    = lista.length;
    document.getElementById('stat-sp').textContent       = lista.reduce((s, t) => s + (t.storyPoints || 0), 0);
    document.getElementById('stat-historias').textContent = lista.filter(t => t.tipo === 'historia').length;
    document.getElementById('stat-bugs').textContent     = lista.filter(t => t.tipo === 'bug').length;

    const container = document.getElementById('backlog-lista');
    if (!lista.length) {
        container.innerHTML = '<div class="empty-state">Nenhum item no backlog.</div>';
        return;
    }
    container.innerHTML = '';
    lista.forEach((t, i) => container.appendChild(renderItem(t, i + 1)));
}

function renderItem(t, rank) {
    const div = document.createElement('div');
    div.className = 'glass backlog-item';
    const tipoCls = t.tipo || 'tarefa';

    div.innerHTML = `
        <div class="backlog-item-left">
            <span class="backlog-rank">#${rank}</span>
        </div>
        <div class="backlog-item-body">
            <div class="backlog-item-meta">
                <span class="tipo-badge tipo-${tipoCls}">${TIPO_LABEL[tipoCls]}</span>
                ${t.prioridade ? `<span class="prio-badge prio-${t.prioridade}">${PRIORIDADE_LABEL[t.prioridade]}</span>` : ''}
                ${t.storyPoints != null ? `<span class="sp-badge">${t.storyPoints} SP</span>` : ''}
                ${(() => { const p = formatarPrazo(t.prazo); return p ? `<span class="prazo-badge prazo-${p.classe}" title="Prazo">📅 ${p.texto}</span>` : ''; })()}
                ${t.responsavel ? `<span class="resp-badge">${escapeHtml(t.responsavel.nome)}</span>` : ''}
            </div>
            <div class="backlog-item-title">${escapeHtml(t.titulo)}</div>
            ${t.descricao ? `<div class="backlog-item-desc">${escapeHtml(t.descricao)}</div>` : ''}
            ${t.criterioAceitacao ? `<div class="backlog-criterios">${escapeHtml(t.criterioAceitacao)}</div>` : ''}
        </div>
        <div class="backlog-item-actions">
            <button class="btn btn-sm btn-primary btn-mover" title="Mover para sprint">→ Sprint</button>
            <button class="btn btn-sm btn-ghost btn-editar" title="Editar">✎</button>
            <button class="btn btn-sm btn-ghost btn-del" title="Excluir">🗑</button>
        </div>
    `;

    div.querySelector('.btn-mover').addEventListener('click', () => abrirModalSprint(t));
    div.querySelector('.btn-editar').addEventListener('click', () => abrirModalTask(t));
    div.querySelector('.btn-del').addEventListener('click', () => excluir(t));
    return div;
}

// ── Modal criar/editar task ──────────────────────────────────────────────────

document.getElementById('btn-nova').addEventListener('click', () => abrirModalTask());
modalTask.addEventListener('click', e => { if (e.target === modalTask) fecharModalTask(); });
modalTask.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModalTask));

async function abrirModalTask(task) {
    taskEditando = task || null;
    document.getElementById('modal-task-titulo').textContent = task ? 'Editar item' : 'Novo item do backlog';
    document.getElementById('task-submit').textContent = task ? 'Salvar' : 'Criar item';
    document.getElementById('form-task').reset();
    if (task) {
        document.getElementById('titulo').value       = task.titulo;
        document.getElementById('descricao').value    = task.descricao || '';
        document.getElementById('criterio').value     = task.criterioAceitacao || '';
        document.getElementById('tipo').value         = task.tipo || 'historia';
        document.getElementById('prioridade').value   = task.prioridade || '';
        document.getElementById('story-points').value = task.storyPoints != null ? task.storyPoints : '';
        document.getElementById('prazo').value = task.prazo || '';
    }
    const sel = document.getElementById('responsavel');
    sel.innerHTML = '<option value="">Sem responsável</option>';
    try {
        const membros = await api(`/projetos/${projetoId}/membros`);
        membros.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m.id;
            opt.textContent = m.nome + (m.usuario ? ` (@${m.usuario})` : '');
            if (task && task.responsavelId === m.id) opt.selected = true;
            sel.appendChild(opt);
        });
    } catch { /* sem responsáveis */ }
    modalTask.classList.add('show');
    setTimeout(() => document.getElementById('titulo').focus(), 50);
    if (task) Comentarios.abrir(task.id); else Comentarios.fechar();
}

function fecharModalTask() { modalTask.classList.remove('show'); taskEditando = null; Comentarios.fechar(); }

document.getElementById('form-task').addEventListener('submit', async ev => {
    ev.preventDefault();
    const spRaw = document.getElementById('story-points').value;
    const body = {
        titulo:              document.getElementById('titulo').value.trim(),
        descricao:           document.getElementById('descricao').value.trim(),
        criterioAceitacao:   document.getElementById('criterio').value.trim() || null,
        tipo:                document.getElementById('tipo').value,
        prioridade:          document.getElementById('prioridade').value || null,
        responsavelId:       document.getElementById('responsavel').value || null,
        storyPoints:         spRaw !== '' ? parseInt(spRaw, 10) : null,
        prazo:               document.getElementById('prazo').value || null,
    };
    if (!body.titulo) return;
    try {
        if (taskEditando) {
            await api('/tasks/' + taskEditando.id, { method: 'PUT', body });
        } else {
            await api(`/projetos/${projetoId}/tasks`, { method: 'POST', body: { ...body, status: 'backlog' } });
        }
        toast(taskEditando ? 'Item atualizado.' : 'Item criado.', 'success');
        fecharModalTask();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

// ── Modal mover para sprint ──────────────────────────────────────────────────

modalSprint.addEventListener('click', e => { if (e.target === modalSprint) fecharModalSprint(); });
modalSprint.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModalSprint));

function abrirModalSprint(task) {
    taskParaMover = task;
    document.getElementById('mover-task-nome').textContent = `"${task.titulo}"`;
    const sel = document.getElementById('select-sprint');
    sel.innerHTML = '<option value="">Selecione uma sprint...</option>';
    const disponiveis = sprints.filter(s => s.status !== 'concluida');
    disponiveis.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.nome + (s.status === 'ativa' ? ' ★' : '');
        sel.appendChild(opt);
    });
    if (!disponiveis.length) {
        sel.innerHTML = '<option value="">Nenhuma sprint disponível</option>';
    }
    modalSprint.classList.add('show');
}

function fecharModalSprint() { modalSprint.classList.remove('show'); taskParaMover = null; }

document.getElementById('form-sprint-mover').addEventListener('submit', async ev => {
    ev.preventDefault();
    const sprintId = document.getElementById('select-sprint').value;
    if (!sprintId || !taskParaMover) return;
    try {
        await api('/tasks/' + taskParaMover.id, { method: 'PUT', body: { sprintId, status: 'todo' } });
        toast('Item movido para a sprint.', 'success');
        fecharModalSprint();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

async function excluir(t) {
    if (!(await confirmar(`Excluir "${t.titulo}"?`, { tipo: 'danger', confirmar: 'Excluir' }))) return;
    try {
        await api('/tasks/' + t.id, { method: 'DELETE' });
        toast('Item excluído.', 'success');
        carregar();
    } catch (err) { toast(err.message, 'error'); }
}

document.getElementById('filtro-tipo').addEventListener('change', renderizar);
document.getElementById('filtro-prioridade').addEventListener('change', renderizar);

document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    fecharModalTask();
    fecharModalSprint();
});

carregar();
