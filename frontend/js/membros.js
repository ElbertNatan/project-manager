if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

let papelDoUsuario = null;
let membrosCache = [];
let buscaTimer = null;

async function carregar() {
    let membros;
    try { membros = await api('/projetos/' + projetoId + '/membros'); }
    catch (err) { toast('Falha ao carregar: ' + err.message, 'error'); return; }

    membrosCache = membros;
    const meuId = Auth.get().id;
    const eu = membros.find(m => m.id == meuId);
    papelDoUsuario = eu ? eu.papel : null;
    aplicarPermissao();

    document.getElementById('contagem-membros').textContent =
        membros.length + (membros.length === 1 ? ' pessoa' : ' pessoas');

    atualizarBadgesPapeis(new Set(membros.map(m => m.papel)));

    const podeAlterar = papelDoUsuario === 'PO' || papelDoUsuario === 'SM';
    const host = document.getElementById('lista-membros');
    host.innerHTML = membros.map(m => {
        const ehEu = m.id == meuId;
        const select = podeAlterar
            ? `<select class="role-select" data-id="${m.id}" data-papel-atual="${m.papel}">
                 ${['PO','SM','DEV'].map(p => `<option value="${p}" ${m.papel===p?'selected':''}>${p}</option>`).join('')}
               </select>`
            : `<span class="role-badge ${m.papel.toLowerCase()}">${m.papel}</span>`;
        const removerBtn = podeAlterar && !ehEu
            ? `<button class="btn btn-ghost btn-sm" data-remover="${m.id}" title="Remover membro">Remover</button>`
            : '';
        return `
            <div class="membro-row">
                <span class="drag-handle" title="Arrastar">⠿</span>
                <div class="avatar">${escapeHtml((m.nome || m.usuario || '?').charAt(0).toUpperCase())}</div>
                <div class="membro-info">
                    <div class="nome">${escapeHtml(m.nome || '—')} ${ehEu ? '<span class="muted">(você)</span>' : ''}</div>
                    <div class="meta">${m.usuario ? '@' + escapeHtml(m.usuario) + ' · ' : ''}${escapeHtml(m.email || '')}</div>
                </div>
                <div class="membro-actions">
                    ${select}
                    ${removerBtn}
                </div>
            </div>
        `;
    }).join('');

    host.querySelectorAll('.role-select').forEach(sel => {
        sel.addEventListener('change', () => alterarPapel(sel));
    });
    host.querySelectorAll('[data-remover]').forEach(btn => {
        btn.addEventListener('click', () => remover(btn.dataset.remover, btn.closest('.membro-row')));
    });

    iniciarDragDrop(host);
}

function iniciarDragDrop(host) {
    let arrastando = null;

    host.querySelectorAll('.membro-row').forEach(row => {
        row.draggable = true;

        row.addEventListener('dragstart', () => {
            arrastando = row;
            setTimeout(() => row.classList.add('dragging'), 0);
        });

        row.addEventListener('dragend', () => {
            row.classList.remove('dragging');
            host.querySelectorAll('.membro-row').forEach(r => r.classList.remove('drag-over'));
            arrastando = null;
        });

        row.addEventListener('dragover', e => {
            e.preventDefault();
            if (!arrastando || arrastando === row) return;
            row.classList.add('drag-over');
            const rows = [...host.querySelectorAll('.membro-row')];
            const fromIdx = rows.indexOf(arrastando);
            const toIdx = rows.indexOf(row);
            if (fromIdx < toIdx) row.after(arrastando);
            else row.before(arrastando);
        });

        row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
        row.addEventListener('drop', e => { e.preventDefault(); row.classList.remove('drag-over'); });
    });
}

function aplicarPermissao() {
    const podeAdicionar = papelDoUsuario === 'PO' || papelDoUsuario === 'SM';
    document.getElementById('busca').disabled = !podeAdicionar;
    document.getElementById('aviso-permissao').style.display = podeAdicionar ? 'none' : '';
}

function atualizarBadgesPapeis(papeis) {
    const conjunto = papeis instanceof Set ? papeis
        : new Set([...document.querySelectorAll('.role-select')].map(s => s.value));
    document.getElementById('badge-po').style.display = conjunto.has('PO') ? 'none' : '';
    document.getElementById('badge-sm').style.display = conjunto.has('SM') ? 'none' : '';
}

async function alterarPapel(sel) {
    const id = sel.dataset.id;
    const novoPapel = sel.value;
    const anterior = sel.dataset.papelAtual;
    if (novoPapel === anterior) return;

    // Confirmação especial: promover para PO/SM vai rebaixar o atual para DEV.
    if (novoPapel === 'PO' || novoPapel === 'SM') {
        const atual = membrosCache.find(m => m.papel === novoPapel && String(m.id) !== String(id));
        if (atual) {
            const meuId = Auth.get().id;
            const eusouEle = String(atual.id) === String(meuId);
            const nomeAtual = atual.nome || atual.usuario || 'o(a) atual';
            const alvo = membrosCache.find(m => String(m.id) === String(id));
            const nomeAlvo = (alvo && (alvo.nome || alvo.usuario)) || 'esse membro';
            const rotulo = novoPapel === 'PO' ? 'Product Owner' : 'Scrum Master';
            const msg = eusouEle
                ? `Você é o ${rotulo} atual. Ao promover ${nomeAlvo} a ${novoPapel}, VOCÊ será rebaixado para DEV e perderá as permissões de ${novoPapel}. Confirmar?`
                : `${nomeAtual} é o ${rotulo} atual. Ao promover ${nomeAlvo} a ${novoPapel}, ${nomeAtual} será rebaixado para DEV. Confirmar?`;
            const ok = await confirmar(msg, { titulo: 'Transferir papel', confirmar: 'Sim, transferir' });
            if (!ok) {
                sel.value = anterior;
                return;
            }
        }
    }

    try {
        const resp = await api(`/projetos/${projetoId}/membros/${id}`, { method: 'PUT', body: { papel: novoPapel } });
        if (resp.rebaixado) {
            const meuId = Auth.get().id;
            if (String(resp.rebaixado.usuarioId) === String(meuId))
                toast(`Você agora é DEV — outro membro assumiu ${novoPapel}.`, 'success');
            else
                toast(`Papel transferido: quem era ${novoPapel} agora é DEV.`, 'success');
        } else {
            toast('Papel atualizado para ' + novoPapel + '.', 'success');
        }
        await carregar();
    } catch (err) {
        toast('Falha: ' + err.message, 'error');
        sel.value = anterior;
    }
}

async function remover(id, row) {
    if (!(await confirmar('Remover este membro do projeto?', { tipo: 'danger', confirmar: 'Remover' }))) return;
    try {
        await api(`/projetos/${projetoId}/membros/${id}`, { method: 'DELETE' });
        row.remove();
        toast('Membro removido.', 'success');
        carregar();
    } catch (err) {
        toast('Falha: ' + err.message, 'error');
    }
}

// Busca de usuários (debounce)
const inputBusca = document.getElementById('busca');
const resultadosEl = document.getElementById('resultados');

inputBusca.addEventListener('focus', () => {
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => buscar(inputBusca.value.trim()), 200);
});
inputBusca.addEventListener('input', () => {
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => buscar(inputBusca.value.trim()), 200);
});
document.addEventListener('click', e => {
    if (!e.target.closest('.search-dropdown')) resultadosEl.classList.remove('show');
});

async function buscar(q) {
    let users;
    try { users = await api('/usuarios?busca=' + encodeURIComponent(q)); }
    catch (err) { toast('Falha na busca: ' + err.message, 'error'); return; }

    let jaMembros;
    try { jaMembros = await api('/projetos/' + projetoId + '/membros'); }
    catch { jaMembros = []; }
    const idsExistentes = new Set(jaMembros.map(m => m.id));

    const candidatos = users.filter(u => !idsExistentes.has(u.id));
    if (!candidatos.length) {
        resultadosEl.innerHTML = '<div class="empty">Nenhum usuário disponível.</div>';
    } else {
        resultadosEl.innerHTML = candidatos.map(u => `
            <div class="item" data-id="${u.id}">
                <span class="nome">${escapeHtml(u.nome || '—')}</span>
                <span class="meta">${u.usuario ? '@' + escapeHtml(u.usuario) + ' · ' : ''}${escapeHtml(u.email || '')}</span>
            </div>
        `).join('');
        resultadosEl.querySelectorAll('.item').forEach(it => {
            it.addEventListener('click', () => adicionar(it.dataset.id, it.querySelector('.nome').textContent));
        });
    }
    resultadosEl.classList.add('show');
}

async function adicionar(usuarioId, nome) {
    try {
        await api(`/projetos/${projetoId}/membros`, { method: 'POST', body: { usuarioId, papel: 'DEV' } });
        toast(nome + ' foi adicionado como DEV.', 'success');
        inputBusca.value = '';
        resultadosEl.classList.remove('show');
        carregar();
    } catch (err) {
        toast('Falha: ' + err.message, 'error');
    }
}

function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

carregar();
