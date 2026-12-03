const loginButton = document.getElementById('login');
const loginEmail = document.getElementById('email');
const loginPassword = document.getElementById('password');
const loginError = document.getElementById('error');

function showLoginError(message) {
    loginError.textContent = message;
    loginError.style.display = 'block';
}

document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') loginButton.click();
});

loginButton.addEventListener('click', async () => {
    if (loginButton.disabled) return;
    loginButton.disabled = true;
    try {
        const email = loginEmail.value.trim();
        const response = await fetch(appUrls.node('sesion'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: loginPassword.value })
        });
        if (response.status === 401) return showLoginError('Correo o contraseña incorrectos');
        if (response.status === 400) return showLoginError('Introduce tu correo y contraseña');
        if (!response.ok) return showLoginError('No se pudo iniciar sesión');

        const user = await response.json();

        localStorage.setItem('idLogeado', user.id);
        localStorage.setItem('emailLogeado', email);
        localStorage.setItem('nombreLogeado', user.nombre);
        localStorage.setItem('npubliacionesLogeado', user.npublicaciones);
        localStorage.setItem('foto_perfilLogeado', user.foto_perfil);
        localStorage.setItem('foto_bannerLogeado', user.foto_banner);
        localStorage.setItem('logeado', true);
        const returnPath = accountReturnPath();
        window.location.href = user.primera_vez
            ? './finPerfil.html?' + new URLSearchParams({ volver: returnPath })
            : returnPath;
    } catch (error) {
        showLoginError('No se pudo conectar con el servidor');
    } finally {
        loginButton.disabled = false;
    }
});
