if (!Auth.requireLogin()) { /* redireciona */ }

const modal = document.getElementById('modal');
let projetosCache = [];
let projetoEditandoId = null;

async function carregar() {
    let lista;
    try { lista = await api('/projetos'); }
    catch (err) { toast('Falha ao carregar: ' + err.message, 'error'); return; }
    projetosCache = lista;

    const host = document.getElementById('lista');
    if (!lista.length) {
        host.innerHTML = `
            <div class="empty-state" style="grid-column: 1/-1;">
                Você ainda não tem projetos. <a href="#" id="empty-novo">Criar o primeiro →</a>
            </div>`;
        document.getElementById('empty-novo').addEventListener('click', e => { e.preventDefault(); abrirModal(); });
        return;
    }
    host.innerHTML = lista.map(p => {
        const total = p.totalTasks || 0;
        const pct = total ? Math.round((p.concluidas / total) * 100) : 0;
        const podeEditar = p.papel === 'PO';
        return `
            <div class="glass projeto-card" data-id="${p.id}">
                <div class="head">
                    <h3 class="nome">${escapeHtml(p.nome)}</h3>
                    <div class="head-actions">
                        <span class="role-badge ${p.papel.toLowerCase()}">${p.papel}</span>
                        ${podeEditar ? `<button class="btn btn-ghost btn-sm" data-editar="${p.id}" title="Editar projeto">✎</button>` : ''}
                    </div>
                </div>
                <div class="desc">${escapeHtml(p.descricao) || '<span class="muted">Sem descrição</span>'}</div>
                <div class="progress" title="${pct}% concluído"><div class="bar" style="width:${pct}%"></div></div>
                <div class="stats">
                    <div><strong>${total}</strong> tasks</div>
                    <div><strong>${p.concluidas || 0}</strong> concluídas</div>
                    <div><strong>${p.membros}</strong> membros</div>
                </div>
            </div>
        `;
    }).join('');

    host.querySelectorAll('.projeto-card').forEach(card => {
        card.addEventListener('click', () => {
            window.location.href = 'kanban.html?projeto=' + card.dataset.id;
        });
    });
    host.querySelectorAll('[data-editar]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const proj = projetosCache.find(p => p.id == btn.dataset.editar);
            if (proj) abrirModal(proj);
        });
    });
}

document.getElementById('btn-novo').addEventListener('click', abrirModal);
modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', fecharModal));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('show')) fecharModal(); });

function abrirModal(projeto) {
    modal.classList.add('show');
    document.getElementById('form-projeto').reset();
    if (projeto) {
        projetoEditandoId = projeto.id;
        document.getElementById('modal-titulo').textContent = 'Editar projeto';
        document.getElementById('btn-salvar').textContent = 'Salvar';
        document.getElementById('nome').value = projeto.nome || '';
        document.getElementById('descricao').value = projeto.descricao || '';
    } else {
        projetoEditandoId = null;
        document.getElementById('modal-titulo').textContent = 'Novo projeto';
        document.getElementById('btn-salvar').textContent = 'Criar projeto';
    }
    setTimeout(() => document.getElementById('nome').focus(), 50);
}
function fecharModal() {
    modal.classList.remove('show');
    projetoEditandoId = null;
}

document.getElementById('form-projeto').addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = {
        nome: document.getElementById('nome').value.trim(),
        descricao: document.getElementById('descricao').value.trim()
    };
    if (!body.nome) return;
    const editando = projetoEditandoId;
    try {
        if (editando) {
            await api('/projetos/' + editando, { method: 'PUT', body });
            fecharModal();
            toast('Projeto atualizado.', 'success');
            carregar();
        } else {
            const novo = await api('/projetos', { method: 'POST', body });
            fecharModal();
            toast('Projeto criado.', 'success');
            window.location.href = 'kanban.html?projeto=' + novo.id;
        }
    } catch (err) {
        toast('Falha ao ' + (editando ? 'atualizar' : 'criar') + ': ' + err.message, 'error');
    }
});

function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

carregar();
