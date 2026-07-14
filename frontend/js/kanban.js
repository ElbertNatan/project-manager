if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

const STATUS_LABEL = { backlog: 'Backlog', todo: 'A fazer', doing: 'Em andamento', done: 'Concluída' };
const PRIORIDADE_LABEL = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const TIPO_LABEL = { historia: 'História', bug: 'Bug', tarefa: 'Tarefa' };

const modal = document.getElementById('modal');
let taskEditando = null;
let sprintsCache = [];

async function carregar() {
    let tasks;
    try {
        [tasks, sprintsCache] = await Promise.all([
            api(`/projetos/${projetoId}/tasks`),
            api(`/projetos/${projetoId}/sprints`).catch(() => [])
        ]);
    }
    catch (err) { toast('Falha ao carregar: ' + err.message, 'error'); return; }

    ['backlog', 'todo', 'doing', 'done'].forEach(s => document.getElementById(s).innerHTML = '');
    const counts = { backlog: 0, todo: 0, doing: 0, done: 0 };

    tasks.forEach(t => {
        const col = document.getElementById(t.status);
        if (!col) return;
        col.appendChild(renderCard(t));
        counts[t.status] = (counts[t.status] || 0) + 1;
    });

    ['backlog', 'todo', 'doing', 'done'].forEach(s => {
        document.getElementById('count-' + s).textContent = counts[s];
    });

    // Deep-link: chegou via notificação com ?task=<id>? Abre o modal daquela task.
    const taskId = DeepLink.consumir('task');
    if (taskId) {
        const alvo = tasks.find(t => String(t.id) === String(taskId));
        if (alvo) abrirModal(alvo);
        else toast('Task não encontrada (pode ter sido excluída).', 'error');
    }
}

function renderCard(t) {
    const div = document.createElement('div');
    div.className = 'task-card';
    div.draggable = true;
    div.dataset.id = t.id;

    const papelHtml = t.responsavel?.papel
        ? `<span class="papel-badge papel-${t.responsavel.papel.toLowerCase()}">${escapeHtml(t.responsavel.papel)}</span>`
        : '';
    const respHtml = t.responsavel
        ? `<span class="resp-badge">${escapeHtml(t.responsavel.nome)}</span>${papelHtml}`
        : `<span class="resp-badge sem-resp">Sem responsável</span>`;
    const spHtml = t.storyPoints != null
        ? `<span class="sp-badge" title="Story Points">${t.storyPoints} SP</span>`
        : '';
    const tipoCls = t.tipo || 'tarefa';
    const tipoHtml = `<span class="tipo-badge tipo-${tipoCls}">${TIPO_LABEL[tipoCls]}</span>`;
    const prioHtml = t.prioridade
        ? `<span class="prio-badge prio-${t.prioridade}">${PRIORIDADE_LABEL[t.prioridade]}</span>`
        : '';
    const sprintHtml = t.sprint
        ? `<span class="sprint-badge">${escapeHtml(t.sprint.nome)}</span>`
        : '';
    const prazoInfo = formatarPrazo(t.prazo);
    const prazoHtml = prazoInfo
        ? `<span class="prazo-badge prazo-${prazoInfo.classe}" title="Prazo">📅 ${prazoInfo.texto}</span>`
        : '';

    div.innerHTML = `
        <div class="card-meta-top">${tipoHtml}${prioHtml}${prazoHtml}</div>
        ${sprintHtml ? `<div class="card-sprint">${sprintHtml}</div>` : ''}
        <div class="title">${escapeHtml(t.titulo)}</div>
        ${t.descricao ? `<div class="desc">${escapeHtml(t.descricao)}</div>` : ''}
        <div class="resp-row">${respHtml}</div>
        <div class="foot">
            <span class="when">${formatData(t.criadoEm)}</span>
            ${spHtml}
            <button class="del" title="Excluir" aria-label="Excluir">🗑</button>
        </div>
    `;

    div.addEventListener('dragstart', e => {
        div.classList.add('dragging');
        e.dataTransfer.setData('text/plain', t.id);
        e.dataTransfer.effectAllowed = 'move';
    });
    div.addEventListener('dragend', () => div.classList.remove('dragging'));
    div.querySelector('.del').addEventListener('click', e => { e.stopPropagation(); excluir(t); });
    div.addEventListener('click', () => abrirModal(t));
    return div;
}

document.querySelectorAll('.dropzone').forEach(zone => {
    zone.addEventListener('dragover', e => {
        e.preventDefault();
        zone.classList.add('drag-over');
    });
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
            toast('Falha ao mover: ' + err.message, 'error');
        }
    });
});

function atualizarContadores() {
    ['backlog', 'todo', 'doing', 'done'].forEach(s => {
        document.getElementById('count-' + s).textContent =
            document.getElementById(s).querySelectorAll('.task-card').length;
    });
}

document.getElementById('btn-nova').addEventListener('click', () => abrirModal());
modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModal));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('show')) fecharModal(); });

async function abrirModal(task) {
    taskEditando = task || null;
    document.getElementById('modal-titulo').textContent = task ? 'Editar task' : 'Nova task';
    document.getElementById('modal-submit').textContent = task ? 'Salvar' : 'Criar task';
    document.getElementById('form-task').reset();

    if (task) {
        document.getElementById('titulo').value = task.titulo;
        document.getElementById('descricao').value = task.descricao || '';
        document.getElementById('criterio').value = task.criterioAceitacao || '';
        document.getElementById('tipo').value = task.tipo || 'tarefa';
        document.getElementById('prioridade').value = task.prioridade || '';
        document.getElementById('story-points').value = task.storyPoints != null ? task.storyPoints : '';
        document.getElementById('prazo').value = task.prazo || '';
    }

    const sprintSelect = document.getElementById('sprint');
    sprintSelect.innerHTML = '<option value="">Sem sprint</option>';
    sprintsCache.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.nome + (s.status === 'ativa' ? ' ★' : '');
        if (task && task.sprintId === s.id) opt.selected = true;
        sprintSelect.appendChild(opt);
    });

    const select = document.getElementById('responsavel');
    select.innerHTML = '<option value="">Sem responsável</option>';
    try {
        const membros = await api(`/projetos/${projetoId}/membros`);
        membros.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m.id;
            opt.textContent = m.nome + (m.usuario ? ` (@${m.usuario})` : '');
            if (task && task.responsavelId === m.id) opt.selected = true;
            select.appendChild(opt);
        });
    } catch { /* mantém só "Sem responsável" se falhar */ }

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
        sprintId:          document.getElementById('sprint').value || null,
        responsavelId:     document.getElementById('responsavel').value || null,
        storyPoints:       spRaw !== '' ? parseInt(spRaw, 10) : null,
        prazo:             document.getElementById('prazo').value || null,
        ...(taskEditando ? {} : { status: 'backlog' })
    };
    if (!body.titulo) return;
    try {
        if (taskEditando) {
            await api('/tasks/' + taskEditando.id, { method: 'PUT', body });
            toast('Task atualizada.', 'success');
        } else {
            await api(`/projetos/${projetoId}/tasks`, { method: 'POST', body });
            toast('Task criada.', 'success');
        }
        fecharModal();
        carregar();
    } catch (err) {
        toast('Falha ao salvar: ' + err.message, 'error');
    }
});

async function excluir(t) {
    if (!(await confirmar(`Excluir a task "${t.titulo}"?`, { tipo: 'danger', confirmar: 'Excluir' }))) return;
    try {
        await api('/tasks/' + t.id, { method: 'DELETE' });
        toast('Task excluída.', 'success');
        carregar();
    } catch (err) {
        toast('Falha ao excluir: ' + err.message, 'error');
    }
}

function formatData(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

carregar();
