Auth.redirectIfLogged();

document.getElementById('form-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    hideAlert();
    const login = document.getElementById('login').value.trim();
    const senha = document.getElementById('senha').value;
    const btn = document.getElementById('btn-login');
    btn.disabled = true; btn.textContent = 'Entrando...';

    try {
        const user = await api('/login', { method: 'POST', body: { login, senha } });
        Auth.set(user);
        window.location.href = 'projetos.html';
    } catch (err) {
        showAlert(err.message);
    } finally {
        btn.disabled = false; btn.textContent = 'Entrar';
    }
});
