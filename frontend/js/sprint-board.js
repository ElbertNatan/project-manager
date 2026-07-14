if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

const STATUS_LABEL     = { todo: 'A fazer', doing: 'Em andamento', done: 'Concluída' };
const TIPO_LABEL       = { historia: 'História', bug: 'Bug', tarefa: 'Tarefa' };
const PRIORIDADE_LABEL = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' };

let sprintAtiva = null;
let taskEditando = null;
const modal = document.getElementById('modal');

async function carregar() {
    let sprints;
    try { sprints = await api(`/projetos/${projetoId}/sprints`); }
    catch (err) { toast(err.message, 'error'); return; }

    sprintAtiva = sprints.find(s => s.status === 'ativa') || null;

    const semSprint    = document.getElementById('sem-sprint');
    const boardContent = document.getElementById('board-content');
    const btnNova      = document.getElementById('btn-nova');

    if (!sprintAtiva) {
        semSprint.style.display    = '';
        boardContent.style.display = 'none';
        btnNova.style.display      = 'none';
        // Reescreve o link do aviso com o projeto atual
        semSprint.querySelector('[data-tab-link]').href = ProjetoCtx.link('sprints.html');
        return;
    }

    semSprint.style.display    = 'none';
    boardContent.style.display = '';
    btnNova.style.display      = '';

    // Header da sprint
    const fmt = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR') : null;
    const ini = fmt(sprintAtiva.dataInicio), fim = fmt(sprintAtiva.dataFim);
    document.getElementById('sprint-nome').textContent    = sprintAtiva.nome;
    document.getElementById('sprint-datas').textContent   = ini && fim ? `${ini} → ${fim}` : ini || fim || '';
    const objEl = document.getElementById('sprint-objetivo');
    objEl.textContent    = sprintAtiva.objetivo || '';
    objEl.style.display  = sprintAtiva.objetivo ? '' : 'none';

    // Tasks da sprint
    let tasks;
    try { tasks = await api(`/projetos/${projetoId}/tasks?sprintId=${sprintAtiva.id}`); }
    catch (err) { toast(err.message, 'error'); return; }

    ['todo', 'doing', 'done'].forEach(s => document.getElementById(s).innerHTML = '');
    const counts = { todo: 0, doing: 0, done: 0 };
    let totalSP = 0, doneSP = 0;

    tasks.forEach(t => {
        const st = (t.status === 'backlog') ? 'todo' : t.status;
        const col = document.getElementById(st);
        if (!col) return;
        col.appendChild(renderCard(t));
        counts[st] = (counts[st] || 0) + 1;
        if (t.storyPoints) {
            totalSP += t.storyPoints;
            if (st === 'done') doneSP += t.storyPoints;
        }
    });

    ['todo', 'doing', 'done'].forEach(s => {
        document.getElementById('count-' + s).textContent = counts[s];
    });

    const pct = totalSP > 0 ? Math.round(doneSP / totalSP * 100) : 0;
    document.getElementById('progress-fill').style.width  = pct + '%';
    document.getElementById('progress-text').textContent  = `${doneSP} / ${totalSP} SP concluídos (${pct}%)`;

    // Deep-link: ?task=<id> vindo de notificação → abre o modal daquela task.
    const taskId = DeepLink.consumir('task');
    if (taskId) {
        const alvo = tasks.find(t => String(t.id) === String(taskId));
        if (alvo) abrirModal(alvo);
        else toast('Task não está na sprint ativa.', 'error');
    }
}

function renderCard(t) {
    const div = document.createElement('div');
    div.className = 'task-card';
    div.draggable = true;
    div.dataset.id = t.id;

    const tipoCls = t.tipo || 'tarefa';
    const respHtml = t.responsavel
        ? `<span class="resp-badge">${escapeHtml(t.responsavel.nome)}</span>`
        : `<span class="resp-badge sem-resp">Sem responsável</span>`;
    const spHtml = t.storyPoints != null ? `<span class="sp-badge">${t.storyPoints} SP</span>` : '';

    const prazoInfo = formatarPrazo(t.prazo);
    const prazoHtml = prazoInfo
        ? `<span class="prazo-badge prazo-${prazoInfo.classe}" title="Prazo">📅 ${prazoInfo.texto}</span>`
        : '';

    div.innerHTML = `
        <div class="card-meta-top">
            <span class="tipo-badge tipo-${tipoCls}">${TIPO_LABEL[tipoCls]}</span>
            ${t.prioridade ? `<span class="prio-badge prio-${t.prioridade}">${PRIORIDADE_LABEL[t.prioridade]}</span>` : ''}
            ${prazoHtml}
        </div>
        <div class="title">${escapeHtml(t.titulo)}</div>
        ${t.descricao ? `<div class="desc">${escapeHtml(t.descricao)}</div>` : ''}
        <div class="resp-row">${respHtml}</div>
        <div class="foot">
            <span class="when">${formatData(t.criadoEm)}</span>
            ${spHtml}
            <button class="btn-backlog" title="Devolver ao backlog">↩</button>
            <button class="del" title="Excluir">🗑</button>
        </div>
    `;

    div.addEventListener('dragstart', e => {
        div.classList.add('dragging');
        e.dataTransfer.setData('text/plain', t.id);
        e.dataTransfer.effectAllowed = 'move';
    });
    div.addEventListener('dragend', () => div.classList.remove('dragging'));
    div.querySelector('.btn-backlog').addEventListener('click', e => { e.stopPropagation(); devolverAoBacklog(t); });
    div.querySelector('.del').addEventListener('click', e => { e.stopPropagation(); excluir(t); });
    div.addEventListener('click', () => abrirModal(t));

    return div;
}

async function devolverAoBacklog(t) {
    if (!(await confirmar(`Devolver "${t.titulo}" ao Product Backlog?`, { tipo: 'danger', confirmar: 'Devolver' }))) return;
    try {
        await api('/tasks/' + t.id, { method: 'PUT', body: { sprintId: null, status: 'backlog' } });
        toast('Item devolvido ao backlog.', 'success');
        carregar();
    } catch (err) { toast(err.message, 'error'); }
}

// Drag and drop
document.querySelectorAll('.dropzone').forEach(zone => {
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', async e => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain');
        const novoStatus = zone.dataset.status;
        const card = document.querySelector(`.task-card[data-id="${id}"]`);
        if (!card) return;
        const origem = card.parentElement;
        if (origem === zone) return;
        zone.appendChild(card);
        atualizarContadores();
        try {
            await api('/tasks/' + id, { method: 'PUT', body: { status: novoStatus } });
            toast('Task movida para "' + STATUS_LABEL[novoStatus] + '".', 'success');
        } catch (err) {
            origem.appendChild(card);
            atualizarContadores();
            toast(err.message, 'error');
        }
    });
});

function atualizarContadores() {
    ['todo', 'doing', 'done'].forEach(s => {
        document.getElementById('count-' + s).textContent =
            document.getElementById(s).querySelectorAll('.task-card').length;
    });
}

// Modal nova/editar task
document.getElementById('btn-nova').addEventListener('click', () => abrirModal());
modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModal));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('show')) fecharModal(); });

async function abrirModal(task) {
    taskEditando = task || null;
    document.getElementById('modal-titulo').textContent  = task ? 'Editar task' : 'Nova task na sprint';
    document.getElementById('modal-submit').textContent  = task ? 'Salvar' : 'Criar task';
    document.getElementById('form-task').reset();
    if (task) {
        document.getElementById('titulo').value       = task.titulo;
        document.getElementById('descricao').value    = task.descricao || '';
        document.getElementById('criterio').value     = task.criterioAceitacao || '';
        document.getElementById('tipo').value         = task.tipo || 'tarefa';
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
    modal.classList.add('show');
    setTimeout(() => document.getElementById('titulo').focus(), 50);
    if (task) Comentarios.abrir(task.id); else Comentarios.fechar();
}

function fecharModal() { modal.classList.remove('show'); taskEditando = null; Comentarios.fechar(); }

document.getElementById('form-task').addEventListener('submit', async ev => {
    ev.preventDefault();
    const spRaw = document.getElementById('story-points').value;
    const body = {
        titulo:            document.getElementById('titulo').value.trim(),
        descricao:         document.getElementById('descricao').value.trim(),
        criterioAceitacao: document.getElementById('criterio').value.trim() || null,
        tipo:              document.getElementById('tipo').value,
        prioridade:        document.getElementById('prioridade').value || null,
        responsavelId:     document.getElementById('responsavel').value || null,
        storyPoints:       spRaw !== '' ? parseInt(spRaw, 10) : null,
        prazo:             document.getElementById('prazo').value || null,
        ...(taskEditando ? {} : { status: 'todo', sprintId: sprintAtiva?.id || null })
    };
    if (!body.titulo) return;
    try {
        if (taskEditando) {
            await api('/tasks/' + taskEditando.id, { method: 'PUT', body });
        } else {
            await api(`/projetos/${projetoId}/tasks`, { method: 'POST', body });
        }
        toast(taskEditando ? 'Task atualizada.' : 'Task criada na sprint.', 'success');
        fecharModal();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

async function excluir(t) {
    if (!(await confirmar(`Excluir "${t.titulo}"?`, { tipo: 'danger', confirmar: 'Excluir' }))) return;
    try {
        await api('/tasks/' + t.id, { method: 'DELETE' });
        toast('Task excluída.', 'success');
        carregar();
    } catch (err) { toast(err.message, 'error'); }
}

carregar();
