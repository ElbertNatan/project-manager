Auth.redirectIfLogged();

document.getElementById('form-register').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    hideAlert();

    const nome    = document.getElementById('nome').value.trim();
    const usuario = document.getElementById('usuario').value.trim();
    const email   = document.getElementById('email').value.trim();
    const senha   = document.getElementById('senha').value;
    const senha2  = document.getElementById('senha2').value;

    if (senha !== senha2) {
        showAlert('As senhas não conferem.');
        return;
    }

    const btn = document.getElementById('btn-register');
    btn.disabled = true; btn.textContent = 'Criando conta...';

    try {
        const user = await api('/register', { method: 'POST', body: { nome, usuario, email, senha } });
        Auth.set(user);
        toast('Conta criada! Bem-vindo, ' + user.nome + '.', 'success');
        setTimeout(() => window.location.href = 'projetos.html', 600);
    } catch (err) {
        showAlert(err.message);
        btn.disabled = false; btn.textContent = 'Criar conta';
    }
});
