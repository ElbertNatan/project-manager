if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

const modal = document.getElementById('modal');
let sprintEditando = null;

async function carregar() {
    let sprints;
    try { sprints = await api(`/projetos/${projetoId}/sprints`); }
    catch (err) { toast('Falha ao carregar: ' + err.message, 'error'); return; }

    const lista = document.getElementById('lista-sprints');
    if (!sprints.length) {
        lista.innerHTML = '<div class="empty-state">Nenhuma sprint criada ainda. Crie a primeira sprint do projeto.</div>';
        return;
    }

    lista.innerHTML = '';
    const grupos = [
        { status: 'ativa',        label: 'Sprint Ativa' },
        { status: 'planejamento', label: 'Em Planejamento' },
        { status: 'concluida',    label: 'Concluídas' },
    ];

    grupos.forEach(g => {
        const grupo = sprints.filter(s => s.status === g.status);
        if (!grupo.length) return;
        const section = document.createElement('div');
        section.className = 'sprint-group';
        section.innerHTML = `<div class="sprint-group-label">${g.label}</div>`;
        grupo.forEach(s => section.appendChild(renderCard(s)));
        lista.appendChild(section);
    });
}

function renderCard(s) {
    const div = document.createElement('div');
    div.className = 'glass sprint-card';
    const STATUS_LABEL = { planejamento: 'Planejamento', ativa: 'Ativa', concluida: 'Concluída' };
    const fmt = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR') : null;
    const ini = fmt(s.dataInicio), fim = fmt(s.dataFim);
    const datas = ini && fim ? `${ini} → ${fim}` : ini || fim || '';

    div.innerHTML = `
        <div class="sprint-card-head">
            <div class="sprint-card-left">
                <span class="sprint-status sprint-status-${s.status}">${STATUS_LABEL[s.status]}</span>
                <h3 class="sprint-card-nome">${escapeHtml(s.nome)}</h3>
                ${datas ? `<span class="sprint-card-datas">${datas}</span>` : ''}
                ${s.objetivo ? `<p class="sprint-card-objetivo">${escapeHtml(s.objetivo)}</p>` : ''}
            </div>
            <div class="sprint-card-actions">
                ${s.status === 'planejamento' ? `<button class="btn btn-sm btn-primary btn-ativar">▶ Ativar</button>` : ''}
                ${s.status === 'ativa' ? `<button class="btn btn-sm btn-ghost btn-concluir">✓ Concluir sprint</button>` : ''}
                <button class="btn btn-sm btn-ghost btn-editar">Editar</button>
                ${s.status !== 'ativa' ? `<button class="btn btn-sm btn-ghost btn-del" title="Excluir">🗑</button>` : ''}
            </div>
        </div>
    `;

    div.querySelector('.btn-editar').addEventListener('click', () => abrirModal(s));
    div.querySelector('.btn-del')?.addEventListener('click', () => excluir(s));
    div.querySelector('.btn-ativar')?.addEventListener('click', () => alterarStatus(s, 'ativa'));
    div.querySelector('.btn-concluir')?.addEventListener('click', () => alterarStatus(s, 'concluida'));

    return div;
}

async function alterarStatus(s, status) {
    const msgs = {
        ativa:    `Ativar a sprint "${s.nome}"? A sprint ativa atual será concluída automaticamente.`,
        concluida: `Concluir a sprint "${s.nome}"?`,
    };
    const rotulos = { ativa: 'Ativar', concluida: 'Concluir' };
    if (!(await confirmar(msgs[status], { confirmar: rotulos[status] }))) return;
    try {
        await api('/sprints/' + s.id, { method: 'PUT', body: { status } });
        toast(status === 'ativa' ? 'Sprint ativada!' : 'Sprint concluída!', 'success');
        carregar();
    } catch (err) { toast(err.message, 'error'); }
}

async function excluir(s) {
    if (!(await confirmar(`Excluir a sprint "${s.nome}"? Os itens associados voltarão ao backlog.`, { tipo: 'danger', confirmar: 'Excluir' }))) return;
    try {
        await api('/sprints/' + s.id, { method: 'DELETE' });
        toast('Sprint excluída.', 'success');
        carregar();
    } catch (err) { toast(err.message, 'error'); }
}

document.getElementById('btn-nova').addEventListener('click', () => abrirModal());
modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModal));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('show')) fecharModal(); });

function abrirModal(sprint) {
    sprintEditando = sprint || null;
    document.getElementById('modal-titulo').textContent = sprint ? 'Editar sprint' : 'Nova sprint';
    document.getElementById('modal-submit').textContent = sprint ? 'Salvar' : 'Criar sprint';
    document.getElementById('form-sprint').reset();
    if (sprint) {
        document.getElementById('nome').value = sprint.nome;
        document.getElementById('objetivo').value = sprint.objetivo || '';
        document.getElementById('dataInicio').value = sprint.dataInicio || '';
        document.getElementById('dataFim').value = sprint.dataFim || '';
    }
    modal.classList.add('show');
    setTimeout(() => document.getElementById('nome').focus(), 50);
}

function fecharModal() { modal.classList.remove('show'); sprintEditando = null; }

document.getElementById('form-sprint').addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = {
        nome:       document.getElementById('nome').value.trim(),
        objetivo:   document.getElementById('objetivo').value.trim() || null,
        dataInicio: document.getElementById('dataInicio').value || null,
        dataFim:    document.getElementById('dataFim').value || null,
    };
    if (!body.nome) return;
    try {
        if (sprintEditando) {
            await api('/sprints/' + sprintEditando.id, { method: 'PUT', body });
        } else {
            await api(`/projetos/${projetoId}/sprints`, { method: 'POST', body });
        }
        toast(sprintEditando ? 'Sprint atualizada.' : 'Sprint criada.', 'success');
        fecharModal();
        carregar();
    } catch (err) { toast(err.message, 'error'); }
});

carregar();
