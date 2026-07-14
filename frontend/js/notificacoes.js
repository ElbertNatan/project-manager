if (!Auth.requireLogin()) { /* redireciona */ }

const PAGINA = 20;
let offset = 0;
let temMais = true;

async function carregar(reset) {
    if (reset) {
        offset = 0;
        document.getElementById('notif-lista').innerHTML = '<div class="empty-state">Carregando…</div>';
    }
    let resp;
    try { resp = await api(`/notificacoes?offset=${offset}&limit=${PAGINA}`); }
    catch (err) { toast('Falha ao carregar: ' + err.message, 'error'); return; }

    const lista = document.getElementById('notif-lista');
    if (reset) lista.innerHTML = '';
    if (offset === 0 && !(resp.itens || []).length) {
        lista.innerHTML = '<div class="empty-state">Nenhuma notificação por enquanto.</div>';
        document.getElementById('notif-load-more-wrap').style.display = 'none';
        return;
    }
    (resp.itens || []).forEach(n => lista.appendChild(renderItem(n)));
    offset += (resp.itens || []).length;
    temMais = resp.temMais;
    document.getElementById('notif-load-more-wrap').style.display = temMais ? '' : 'none';
}

function renderItem(n) {
    const div = document.createElement('div');
    div.className = 'notif-page-item' + (n.lidaEm ? '' : ' nao-lida');
    div.innerHTML = `
        <div class="notif-page-item-corpo">
            <div class="notif-item-titulo">${escapeHtml(n.titulo)}</div>
            ${n.mensagem ? `<div class="notif-item-msg">${escapeHtml(n.mensagem)}</div>` : ''}
            <div class="notif-item-data">${formatarQuando(n.criadoEm)}</div>
        </div>
        ${n.lidaEm ? '' : '<button class="btn btn-ghost btn-sm btn-marcar-lida">Marcar lida</button>'}
    `;
    div.addEventListener('click', async ev => {
        if (ev.target.classList.contains('btn-marcar-lida')) {
            ev.stopPropagation();
            await api('/notificacoes/marcar-lidas', { method: 'POST', body: { ids: [n.id] } });
            div.classList.remove('nao-lida');
            ev.target.remove();
            if (window.Notificacoes) Notificacoes.refresh();
            return;
        }
        if (!n.lidaEm) {
            await api('/notificacoes/marcar-lidas', { method: 'POST', body: { ids: [n.id] } });
            if (window.Notificacoes) Notificacoes.refresh();
        }
        if (n.link) window.location.href = n.link;
    });
    return div;
}

function formatarQuando(iso) {
    const d = new Date(iso);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return 'agora';
    if (diff < 3600) return `há ${Math.floor(diff/60)} min`;
    if (diff < 86400) return `há ${Math.floor(diff/3600)} h`;
    return d.toLocaleDateString('pt-BR', { day:'2-digit', month:'short' }) + ' ' +
           d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
}

document.getElementById('btn-carregar-mais').addEventListener('click', () => carregar(false));
document.getElementById('btn-marcar-todas').addEventListener('click', async () => {
    try {
        await api('/notificacoes/marcar-lidas', { method: 'POST', body: { todas: true } });
        toast('Todas marcadas como lidas.', 'success');
        if (window.Notificacoes) Notificacoes.refresh();
        carregar(true);
    } catch (err) { toast(err.message, 'error'); }
});

carregar(true);
