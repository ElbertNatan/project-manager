// Configuração e helpers globais — usado por todas as páginas.
window.API = 'http://localhost:3000';

const Auth = {
    get: () => {
        try { return JSON.parse(localStorage.getItem('tt_user') || 'null'); }
        catch { return null; }
    },
    set: (u) => localStorage.setItem('tt_user', JSON.stringify(u)),
    clear: () => localStorage.removeItem('tt_user'),
    requireLogin() {
        if (!this.get()) { window.location.href = 'index.html'; return false; }
        return true;
    },
    redirectIfLogged() {
        if (this.get()) { window.location.href = 'projetos.html'; }
    }
};
window.Auth = Auth;

// Retorna o valor de um query param e o remove da URL (para não reagir de novo em F5).
const DeepLink = {
    consumir(param) {
        const url = new URL(window.location.href);
        const valor = url.searchParams.get(param);
        if (valor) {
            url.searchParams.delete(param);
            window.history.replaceState({}, '', url.toString());
        }
        return valor;
    }
};
window.DeepLink = DeepLink;

const ProjetoCtx = {
    id() {
        const url = new URL(window.location.href);
        const id = url.searchParams.get('projeto');
        return id || null;
    },
    require() {
        const id = this.id();
        if (!id) { window.location.href = 'projetos.html'; return null; }
        return id;
    },
    link(page) {
        const id = this.id();
        return id ? `${page}?projeto=${id}` : page;
    }
};
window.ProjetoCtx = ProjetoCtx;

const PAPEL_LABEL = { PO: 'Product Owner', SM: 'Scrum Master', DEV: 'Desenvolvedor' };
window.PAPEL_LABEL = PAPEL_LABEL;

function showAlert(msg, type) {
    const el = document.getElementById('alerta');
    if (!el) return;
    el.className = 'alert alert-' + (type || 'danger') + ' show';
    el.textContent = msg;
}
function hideAlert() {
    const el = document.getElementById('alerta');
    if (el) el.className = 'alert';
}
window.showAlert = showAlert;
window.hideAlert = hideAlert;

// Modal de confirmação — substitui o confirm() nativo (feio) por um modal do
// design system. Retorna Promise<boolean>. Uso:
//     if (!(await confirmar('Excluir a task?'))) return;
//     if (!(await confirmar('Fechar sem salvar?', { tipo: 'danger', confirmar: 'Fechar' }))) return;
function confirmar(mensagem, opts) {
    opts = opts || {};
    const titulo       = opts.titulo    || 'Confirmar';
    const txtConfirmar = opts.confirmar || 'Confirmar';
    const txtCancelar  = opts.cancelar  || 'Cancelar';
    const tipo         = opts.tipo      || 'primary';   // 'primary' | 'danger'

    return new Promise(resolve => {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop confirm-backdrop show';
        backdrop.innerHTML = `
            <div class="glass modal-card confirm-card">
                <div class="modal-header">
                    <h3 class="modal-title">${escapeHtml(titulo)}</h3>
                </div>
                <div class="confirm-mensagem">${escapeHtml(mensagem).replace(/\n/g, '<br>')}</div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-ghost" data-confirm-no>${escapeHtml(txtCancelar)}</button>
                    <button type="button" class="btn btn-${tipo === 'danger' ? 'danger' : 'primary'}" data-confirm-yes>${escapeHtml(txtConfirmar)}</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);

        function finalizar(resposta) {
            document.removeEventListener('keydown', onKey);
            backdrop.remove();
            resolve(resposta);
        }
        function onKey(e) {
            if (e.key === 'Escape') finalizar(false);
            else if (e.key === 'Enter') finalizar(true);
        }
        backdrop.querySelector('[data-confirm-yes]').addEventListener('click', () => finalizar(true));
        backdrop.querySelector('[data-confirm-no]').addEventListener('click', () => finalizar(false));
        backdrop.addEventListener('click', e => { if (e.target === backdrop) finalizar(false); });
        document.addEventListener('keydown', onKey);
        setTimeout(() => backdrop.querySelector('[data-confirm-yes]').focus(), 30);
    });
}
window.confirmar = confirmar;

function toast(msg, type) {
    const host = document.getElementById('toast-host');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => {
        el.style.transition = 'opacity .25s, transform .25s';
        el.style.opacity = '0';
        el.style.transform = 'translateX(20px)';
        setTimeout(() => el.remove(), 250);
    }, 3000);
}
window.toast = toast;

async function api(path, opts) {
    opts = opts || {};
    const u = Auth.get();
    const headers = { 'Content-Type': 'application/json' };
    if (u && u.id) headers['X-User-Id'] = u.id;

    const res = await fetch(API + path, {
        method: opts.method || 'GET',
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch { /* sem corpo */ }
    if (res.status === 401) {
        Auth.clear();
        window.location.href = 'index.html';
        throw new Error('Sessão expirada.');
    }
    if (!res.ok) {
        const err = new Error((data && data.erro) || ('Erro ' + res.status));
        err.status = res.status;
        throw err;
    }
    return data;
}
window.api = api;

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
window.escapeHtml = escapeHtml;

function formatData(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
window.formatData = formatData;

// Retorna null ou { classe, texto, diffDias } para exibir badge de prazo.
// classe: 'atrasado' | 'urgente' (<=3d) | 'proximo' (<=7d) | 'ok'
function formatarPrazo(prazo) {
    if (!prazo) return null;
    const partes = String(prazo).split('-');
    if (partes.length !== 3) return null;
    const [ano, mes, dia] = partes.map(n => parseInt(n, 10));
    if (!ano || !mes || !dia) return null;
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const p = new Date(ano, mes - 1, dia);
    const diffDias = Math.floor((p.getTime() - hoje.getTime()) / 86400000);
    let classe = 'ok';
    if (diffDias < 0)       classe = 'atrasado';
    else if (diffDias <= 3) classe = 'urgente';
    else if (diffDias <= 7) classe = 'proximo';
    return {
        classe,
        texto: p.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        diffDias
    };
}
window.formatarPrazo = formatarPrazo;

// Formato relativo pra timestamps ISO — usado por notificações e comentários.
function formatarQuandoRelativo(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60)    return 'agora';
    if (diff < 3600)  return `há ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) + ' ' +
           d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
window.formatarQuandoRelativo = formatarQuandoRelativo;

// Comentários de task — usado pelos modais do Kanban, Backlog e Sprint Board.
// Depende dos IDs #comentarios-section, #comentarios-lista, #comentario-texto e #btn-comentar
// que já existem em cada HTML.
const Comentarios = {
    _taskId: null,
    _handler: null,
    async abrir(taskId) {
        const section = document.getElementById('comentarios-section');
        const lista   = document.getElementById('comentarios-lista');
        const btn     = document.getElementById('btn-comentar');
        const texto   = document.getElementById('comentario-texto');
        if (!section || !lista) return;
        this._taskId = taskId;
        section.style.display = '';
        this._instalarSincronia(section);
        if (texto) texto.value = '';
        lista.innerHTML = '<div class="empty-state-sm">Carregando comentários...</div>';
        if (btn) {
            if (this._handler) btn.removeEventListener('click', this._handler);
            this._handler = () => this._enviar();
            btn.addEventListener('click', this._handler);
        }
        try {
            const itens = await api(`/tasks/${taskId}/comentarios`);
            this._renderizar(itens);
        } catch (err) {
            lista.innerHTML = '<div class="empty-state-sm">Falha ao carregar comentários.</div>';
        }
    },
    fechar() {
        const section = document.getElementById('comentarios-section');
        if (section) {
            section.style.display = 'none';
            section.style.top = '';
            section.style.left = '';
            section.style.height = '';
        }
        this._removerSincronia();
        this._taskId = null;
    },
    // Alinha o aside com o modal principal: mesmo top, mesma altura, encostado à direita.
    _alinharAside() {
        const section = document.getElementById('comentarios-section');
        if (!section || section.style.display === 'none') return;
        const backdrop = section.parentNode;
        const modalCard = backdrop && backdrop.querySelector('.modal-card:not(.modal-card-comentarios)');
        if (!modalCard) return;
        const wide = window.matchMedia('(min-width: 1201px)').matches;
        if (!wide) {
            section.style.top = '';
            section.style.left = '';
            section.style.height = '';
            return;
        }
        const rect = modalCard.getBoundingClientRect();
        section.style.top    = rect.top + 'px';
        section.style.left   = (rect.right + 20) + 'px';
        section.style.height = rect.height + 'px';
    },
    _instalarSincronia(section) {
        this._removerSincronia();
        const backdrop = section.parentNode;
        const modalCard = backdrop && backdrop.querySelector('.modal-card:not(.modal-card-comentarios)');
        if (!modalCard) return;
        this._handlerResize = () => this._alinharAside();
        window.addEventListener('resize', this._handlerResize);
        if (typeof ResizeObserver !== 'undefined') {
            this._observer = new ResizeObserver(() => this._alinharAside());
            this._observer.observe(modalCard);
        }
        requestAnimationFrame(() => this._alinharAside());
    },
    _removerSincronia() {
        if (this._handlerResize) {
            window.removeEventListener('resize', this._handlerResize);
            this._handlerResize = null;
        }
        if (this._observer) {
            this._observer.disconnect();
            this._observer = null;
        }
    },
    _renderizar(itens) {
        const lista = document.getElementById('comentarios-lista');
        if (!lista) return;
        if (!itens.length) {
            lista.innerHTML = '<div class="empty-state-sm">Ainda sem comentários.</div>';
            return;
        }
        const eu = Auth.get();
        lista.innerHTML = '';
        itens.forEach(c => {
            const podeExcluir = eu && String(c.autorId) === String(eu.id);
            const div = document.createElement('div');
            div.className = 'comentario';
            const avatarHtml = c.autor?.foto
                ? `<div class="comentario-avatar has-img"><img src="${c.autor.foto}" alt=""></div>`
                : `<div class="comentario-avatar">${escapeHtml(((c.autor?.nome || '?').trim().charAt(0)).toUpperCase())}</div>`;
            div.innerHTML = `
                ${avatarHtml}
                <div class="comentario-corpo">
                    <div class="comentario-topo">
                        <span class="comentario-autor">${escapeHtml(c.autor?.nome || '—')}</span>
                        <span class="comentario-data">${formatarQuandoRelativo(c.criadoEm)}</span>
                        ${podeExcluir ? '<button type="button" class="btn-comentario-del" title="Excluir" aria-label="Excluir">×</button>' : ''}
                    </div>
                    <div class="comentario-texto">${escapeHtml(c.texto).replace(/\n/g, '<br>')}</div>
                </div>`;
            if (podeExcluir) {
                div.querySelector('.btn-comentario-del')
                    .addEventListener('click', () => this._excluir(c.id));
            }
            lista.appendChild(div);
        });
    },
    async _enviar() {
        const texto = (document.getElementById('comentario-texto')?.value || '').trim();
        if (!texto || !this._taskId) return;
        const btn = document.getElementById('btn-comentar');
        if (btn) btn.disabled = true;
        try {
            await api(`/tasks/${this._taskId}/comentarios`, { method: 'POST', body: { texto } });
            document.getElementById('comentario-texto').value = '';
            const itens = await api(`/tasks/${this._taskId}/comentarios`);
            this._renderizar(itens);
        } catch (err) {
            toast('Falha ao comentar: ' + err.message, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },
    async _excluir(id) {
        if (!(await confirmar('Excluir este comentário?', { tipo: 'danger', confirmar: 'Excluir' }))) return;
        try {
            await api('/comentarios/' + id, { method: 'DELETE' });
            const itens = await api(`/tasks/${this._taskId}/comentarios`);
            this._renderizar(itens);
        } catch (err) { toast(err.message, 'error'); }
    }
};
window.Comentarios = Comentarios;

// Renderiza nome/avatar/logout + tabs do projeto na navbar.
document.addEventListener('DOMContentLoaded', async () => {
    // Logo + "TeamTrack" da navbar → volta para a lista de projetos
    const brandEl = document.querySelector('.navbar-brand');
    if (brandEl) {
        brandEl.style.cursor = 'pointer';
        brandEl.title = 'Ir para meus projetos';
        brandEl.addEventListener('click', () => { window.location.href = 'projetos.html'; });
    }
    const u = Auth.get();
    if (u) {
        const nomeEl = document.getElementById('nome-usuario');
        const avEl = document.getElementById('avatar');
        const rotulo = u.nome || u.usuario || u.email;
        const irParaPerfil = () => { window.location.href = 'perfil.html'; };
        if (nomeEl) {
            nomeEl.textContent = u.usuario ? `${rotulo} (@${u.usuario})` : rotulo;
            nomeEl.style.cursor = 'pointer';
            nomeEl.title = 'Editar perfil';
            nomeEl.addEventListener('click', irParaPerfil);
        }
        if (avEl) {
            avEl.style.cursor = 'pointer';
            avEl.title = 'Editar perfil';
            avEl.addEventListener('click', irParaPerfil);
            if (u.foto) {
                avEl.innerHTML = '';
                const img = document.createElement('img');
                img.src = u.foto;
                img.alt = '';
                avEl.appendChild(img);
                avEl.classList.add('has-img');
            } else {
                avEl.textContent = (rotulo || '?').trim().charAt(0).toUpperCase();
                avEl.classList.remove('has-img');
            }
        }
    }
    const btnLogout = document.getElementById('logout');
    if (btnLogout) {
        btnLogout.addEventListener('click', () => {
            Auth.clear();
            window.location.href = 'index.html';
        });
    }
    // Pinta nome do projeto na navbar (quando há contexto de projeto).
    // Usa cache em sessionStorage para pintar antes do fetch e evitar layout shift.
    const ctxEl = document.getElementById('nav-context');
    const projId = ProjetoCtx.id();
    if (ctxEl && projId) {
        const CACHE_KEY = 'tt_projeto_cache';
        const lerCache = () => {
            try { return JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}'); }
            catch { return {}; }
        };
        const cache = lerCache();
        const cached = cache[projId];
        if (cached && cached.nome) {
            ctxEl.querySelector('.proj-name').textContent = cached.nome;
            ctxEl.style.display = '';
            window.__projetoAtual = cached;
        }
        try {
            const p = await api('/projetos/' + projId);
            ctxEl.querySelector('.proj-name').textContent = p.nome;
            ctxEl.style.display = '';
            window.__projetoAtual = p;
            const atual = lerCache();
            atual[projId] = { id: p.id, nome: p.nome, papelDoUsuario: p.papelDoUsuario };
            sessionStorage.setItem(CACHE_KEY, JSON.stringify(atual));
        } catch (err) {
            if (!cached) toast('Falha ao carregar projeto: ' + err.message, 'error');
        }
    }
    // Reescreve os links scoped da navbar.
    document.querySelectorAll('[data-tab-link]').forEach(a => {
        a.href = ProjetoCtx.link(a.dataset.tabLink);
    });
    // Notificações: só se estiver logado.
    if (u) Notificacoes.init();
});

// ==========================================================================
// Sistema de notificações — polling + toasts empilhados + bell dropdown
// ==========================================================================
const Notificacoes = (() => {
    const POLL_MS = 10000;
    const TOAST_MS = 3000;      // tempo claro
    const FADE_MS  = 2000;      // duração do fade-out
    const STORAGE_KEY = 'tt_notif_mostradas';

    let inited = false;
    let pollTimer = null;
    let mostradas = new Set(); // ids já exibidos como toast
    let ultimaListaNaoLidas = [];

    function carregarMostradas() {
        try {
            const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            mostradas = new Set(arr);
        } catch { mostradas = new Set(); }
    }
    function salvarMostradas() {
        // guarda no máximo 200 pra não crescer sem limite
        const arr = Array.from(mostradas).slice(-200);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
    }

    async function poll() {
        try {
            const naoLidas = await api('/notificacoes/nao-lidas');
            ultimaListaNaoLidas = naoLidas;
            atualizarBadge(naoLidas.length);
            atualizarDropdown(naoLidas);
            // Toast só das novas (ordem cronológica ascendente pra empilhar bonito)
            const novas = naoLidas.filter(n => !mostradas.has(n.id));
            novas.slice().reverse().forEach(n => {
                mostrarToast(n);
                mostradas.add(n.id);
            });
            if (novas.length) salvarMostradas();
        } catch (err) {
            // silencioso — pode ser 401 (deslogou) ou rede.
            if (err.status === 401) return;
        }
    }

    function atualizarBadge(n) {
        const badge = document.getElementById('notif-badge');
        if (!badge) return;
        if (n > 0) {
            badge.textContent = n > 99 ? '99+' : String(n);
            badge.style.display = '';
        } else {
            badge.style.display = 'none';
        }
    }

    function atualizarDropdown(itens) {
        const lista = document.getElementById('notif-dropdown-lista');
        if (!lista) return;
        if (!itens.length) {
            lista.innerHTML = '<div class="empty-state-sm">Sem notificações novas.</div>';
            return;
        }
        lista.innerHTML = '';
        itens.slice(0, 10).forEach(n => {
            const item = document.createElement('a');
            item.className = 'notif-item nao-lida';
            item.href = n.link || '#';
            item.innerHTML = `
                <div class="notif-item-titulo">${escapeHtml(n.titulo)}</div>
                ${n.mensagem ? `<div class="notif-item-msg">${escapeHtml(n.mensagem)}</div>` : ''}
                <div class="notif-item-data">${formatarQuando(n.criadoEm)}</div>
            `;
            item.addEventListener('click', async ev => {
                ev.preventDefault();
                await api('/notificacoes/marcar-lidas', { method: 'POST', body: { ids: [n.id] } });
                if (n.link) window.location.href = n.link;
            });
            lista.appendChild(item);
        });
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

    function mostrarToast(n) {
        let host = document.getElementById('notif-toast-host');
        if (!host) {
            host = document.createElement('div');
            host.id = 'notif-toast-host';
            host.className = 'notif-toast-host';
            document.body.appendChild(host);
        }
        const card = document.createElement('div');
        card.className = 'notif-toast';
        card.innerHTML = `
            <button class="notif-toast-close" type="button" aria-label="Fechar">×</button>
            <div class="notif-toast-titulo">${escapeHtml(n.titulo)}</div>
            ${n.mensagem ? `<div class="notif-toast-msg">${escapeHtml(n.mensagem)}</div>` : ''}
        `;
        host.appendChild(card);

        let claroTimer, fadeTimer;
        const iniciarCiclo = () => {
            card.classList.remove('fading');
            card.style.opacity = '1';
            clearTimeout(claroTimer);
            clearTimeout(fadeTimer);
            claroTimer = setTimeout(() => {
                card.classList.add('fading');
                fadeTimer = setTimeout(() => card.remove(), FADE_MS + 100);
            }, TOAST_MS);
        };
        iniciarCiclo();

        card.addEventListener('mouseenter', iniciarCiclo);
        card.addEventListener('click', async ev => {
            if (ev.target.classList.contains('notif-toast-close')) {
                ev.stopPropagation();
                card.remove();
                return;
            }
            await api('/notificacoes/marcar-lidas', { method: 'POST', body: { ids: [n.id] } });
            if (n.link) window.location.href = n.link;
        });
    }

    async function marcarTodasLidas() {
        try {
            await api('/notificacoes/marcar-lidas', { method: 'POST', body: { todas: true } });
            atualizarBadge(0);
            atualizarDropdown([]);
        } catch (err) { toast(err.message, 'error'); }
    }

    function toggleDropdown() {
        const dd = document.getElementById('notif-dropdown');
        if (!dd) return;
        dd.classList.toggle('show');
    }

    function init() {
        if (inited) return;
        inited = true;
        carregarMostradas();
        montarSino();
        poll();
        pollTimer = setInterval(poll, POLL_MS);
        // Fecha dropdown ao clicar fora
        document.addEventListener('click', ev => {
            const dd = document.getElementById('notif-dropdown');
            const bell = document.getElementById('notif-bell');
            if (!dd || !bell) return;
            if (!dd.contains(ev.target) && !bell.contains(ev.target)) dd.classList.remove('show');
        });
    }

    function montarSino() {
        const nav = document.querySelector('.navbar-user');
        if (!nav || document.getElementById('notif-bell')) return;
        const wrap = document.createElement('div');
        wrap.className = 'notif-wrap';
        wrap.innerHTML = `
            <button id="notif-bell" class="notif-bell" type="button" title="Notificações" aria-label="Notificações">
                <span class="notif-bell-icon">🔔</span>
                <span id="notif-badge" class="notif-badge" style="display:none;">0</span>
            </button>
            <div id="notif-dropdown" class="notif-dropdown glass">
                <div class="notif-dropdown-head">
                    <span>Notificações</span>
                    <button type="button" id="notif-marcar-todas" class="btn btn-ghost btn-sm">Marcar todas</button>
                </div>
                <div id="notif-dropdown-lista" class="notif-dropdown-lista">
                    <div class="empty-state-sm">Carregando…</div>
                </div>
                <a href="notificacoes.html" class="notif-dropdown-ver-todas">Ver todas →</a>
            </div>
        `;
        nav.insertBefore(wrap, nav.firstChild);
        document.getElementById('notif-bell').addEventListener('click', ev => { ev.stopPropagation(); toggleDropdown(); });
        document.getElementById('notif-marcar-todas').addEventListener('click', marcarTodasLidas);
    }

    return { init, refresh: poll, marcarTodasLidas };
})();
window.Notificacoes = Notificacoes;
