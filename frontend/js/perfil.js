if (!Auth.requireLogin()) { /* redireciona */ }

const FOTO_TAMANHO   = 256;   // px (quadrado)
const FOTO_QUALIDADE = 0.85;  // JPEG quality
const FOTO_MAX_BYTES = 500 * 1024;

let fotoAtual = null;   // data URL base64 ou null
let fotoAlterada = false;

const previewEl = document.getElementById('foto-preview');
const inputFoto = document.getElementById('input-foto');

// ===== Carrega dados do usuário logado =====
// Como o backend não tem GET /perfil, os dados vêm do Auth.get() (setado no login).
// Depois de salvar, atualizamos o Auth.set() com o retorno do PUT /perfil.
function preencherFormulario() {
    const u = Auth.get();
    document.getElementById('nome').value    = u.nome    || '';
    document.getElementById('usuario').value = u.usuario || '';
    document.getElementById('email').value   = u.email   || '';
    fotoAtual = u.foto || null;
    renderPreview();
}

function renderPreview() {
    previewEl.innerHTML = '';
    if (fotoAtual) {
        const img = document.createElement('img');
        img.src = fotoAtual;
        img.alt = 'Foto de perfil';
        previewEl.appendChild(img);
        previewEl.classList.add('has-img');
    } else {
        const u = Auth.get();
        const letra = ((u && (u.nome || u.usuario || u.email)) || '?').trim().charAt(0).toUpperCase();
        previewEl.textContent = letra;
        previewEl.classList.remove('has-img');
    }
}

// ===== Upload e redimensionamento no canvas =====
inputFoto.addEventListener('change', async ev => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
        toast('Formato inválido. Use PNG, JPG ou WebP.', 'error');
        inputFoto.value = '';
        return;
    }
    try {
        const dataUrl = await redimensionar(file);
        if (dataUrl.length > FOTO_MAX_BYTES) {
            toast('Não foi possível reduzir a foto para o tamanho máximo. Tente outra imagem.', 'error');
            return;
        }
        fotoAtual = dataUrl;
        fotoAlterada = true;
        renderPreview();
        toast('Foto pronta. Clique em Salvar para confirmar.', 'success');
    } catch (err) {
        toast('Falha ao processar a imagem: ' + err.message, 'error');
    } finally {
        inputFoto.value = '';
    }
});

document.getElementById('btn-remover-foto').addEventListener('click', async () => {
    if (!fotoAtual) return;
    if (!(await confirmar('Remover sua foto de perfil?', { tipo: 'danger', confirmar: 'Remover' }))) return;
    fotoAtual = null;
    fotoAlterada = true;
    renderPreview();
});

function redimensionar(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'));
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = FOTO_TAMANHO;
                canvas.height = FOTO_TAMANHO;
                const ctx = canvas.getContext('2d');
                // Cover: recorta o centro da imagem em um quadrado
                const src = Math.min(img.width, img.height);
                const sx  = (img.width  - src) / 2;
                const sy  = (img.height - src) / 2;
                ctx.drawImage(img, sx, sy, src, src, 0, 0, FOTO_TAMANHO, FOTO_TAMANHO);
                resolve(canvas.toDataURL('image/jpeg', FOTO_QUALIDADE));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

// ===== Submit =====
document.getElementById('form-perfil').addEventListener('submit', async ev => {
    ev.preventDefault();
    const u = Auth.get();

    const nome         = document.getElementById('nome').value.trim();
    const usuario      = document.getElementById('usuario').value.trim();
    const senhaAtual   = document.getElementById('senha-atual').value;
    const senhaNova    = document.getElementById('senha-nova').value;

    if (!nome) return toast('Informe seu nome.', 'error');
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(usuario))
        return toast('Nome de usuário inválido (3–20 caracteres, letras, números, _ ou .).', 'error');
    if (senhaNova && !senhaAtual)
        return toast('Para trocar a senha, informe a senha atual.', 'error');
    if (senhaNova && senhaNova.length < 4)
        return toast('A nova senha deve ter ao menos 4 caracteres.', 'error');

    const body = {};
    if (nome    !== (u.nome    || '')) body.nome    = nome;
    if (usuario !== (u.usuario || '')) body.usuario = usuario;
    if (fotoAlterada)                  body.foto    = fotoAtual;   // null pra remover
    if (senhaNova) { body.senhaAtual = senhaAtual; body.senhaNova = senhaNova; }

    if (Object.keys(body).length === 0) {
        toast('Nada a alterar.', 'success');
        return;
    }

    const btn = document.getElementById('btn-salvar');
    btn.disabled = true;
    try {
        const atualizado = await api('/perfil', { method: 'PUT', body });
        Auth.set(atualizado);
        fotoAlterada = false;
        document.getElementById('senha-atual').value = '';
        document.getElementById('senha-nova').value  = '';
        // Rerenderiza cabeçalho da navbar (nome + avatar)
        aplicarAoHeader(atualizado);
        toast('Perfil atualizado.', 'success');
    } catch (err) {
        toast('Falha ao salvar: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
    }
});

function aplicarAoHeader(u) {
    const nomeEl = document.getElementById('nome-usuario');
    const avEl   = document.getElementById('avatar');
    const rotulo = u.nome || u.usuario || u.email;
    if (nomeEl) nomeEl.textContent = u.usuario ? `${rotulo} (@${u.usuario})` : rotulo;
    if (avEl) {
        avEl.innerHTML = '';
        if (u.foto) {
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

preencherFormulario();
