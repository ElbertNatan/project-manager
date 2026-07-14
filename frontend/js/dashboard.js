if (!Auth.requireLogin()) { /* redireciona */ }
const projetoId = ProjetoCtx.require();

const STATUS_LABEL = { todo: 'A fazer', doing: 'Em andamento', done: 'Concluída' };
let chart = null;

const linkKanban = document.getElementById('link-kanban');
if (linkKanban) linkKanban.href = 'kanban.html?projeto=' + projetoId;

async function carregar() {
    let tasks;
    try {
        tasks = await api(`/projetos/${projetoId}/tasks`);
    } catch (err) {
        toast('Falha ao carregar tasks: ' + err.message, 'error');
        return;
    }

    const counts = { todo: 0, doing: 0, done: 0 };
    tasks.forEach(t => { if (counts[t.status] != null) counts[t.status]++; });

    document.getElementById('stat-total').textContent = tasks.length;
    document.getElementById('stat-todo').textContent = counts.todo;
    document.getElementById('stat-doing').textContent = counts.doing;
    document.getElementById('stat-done').textContent = counts.done;

    renderRecentes(tasks);
    renderGrafico(counts);
}

function renderRecentes(tasks) {
    const host = document.getElementById('lista-recentes');
    if (!tasks.length) {
        host.innerHTML = `<div class="empty-state">Nenhuma task ainda. <a href="kanban.html?projeto=${projetoId}">Criar a primeira →</a></div>`;
        return;
    }
    const ordenadas = tasks.slice().sort((a, b) => (b.id || 0) - (a.id || 0)).slice(0, 6);
    host.innerHTML = ordenadas.map(t => `
        <div class="task-item">
            <span class="task-title">${escapeHtml(t.titulo)}</span>
            <span class="badge ${t.status}">${STATUS_LABEL[t.status] || t.status}</span>
        </div>
    `).join('');
}

function renderGrafico(counts) {
    const total = counts.todo + counts.doing + counts.done;
    const empty = document.getElementById('grafico-empty');
    const canvas = document.getElementById('grafico');
    if (total === 0) {
        canvas.style.display = 'none';
        empty.style.display = 'block';
        if (chart) { chart.destroy(); chart = null; }
        return;
    }
    canvas.style.display = '';
    empty.style.display = 'none';

    const data = {
        labels: ['A fazer', 'Em andamento', 'Concluídas'],
        datasets: [{
            data: [counts.todo, counts.doing, counts.done],
            backgroundColor: ['#38bdf8', '#f59e0b', '#10b981'],
            borderColor: 'rgba(15,23,42,0.6)',
            borderWidth: 3,
            hoverOffset: 6
        }]
    };
    const opts = {
        responsive: true,
        cutout: '65%',
        plugins: {
            legend: { position: 'bottom', labels: { color: '#cbd5e1', font: { size: 13 } } }
        }
    };
    if (chart) { chart.data = data; chart.update(); }
    else chart = new Chart(document.getElementById('grafico'), { type: 'doughnut', data, options: opts });
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

carregar();
