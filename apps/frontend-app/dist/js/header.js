(() => {
    const navbar = document.querySelector('.inner-navbar');
    if (localStorage.getItem('logeado') !== 'true') return;

    navbar.querySelector('.inner-navbar-guest').hidden = true;
    navbar.querySelectorAll('[data-signed-in]').forEach(action => { action.hidden = false; });

    navbar.querySelector('[data-own-profile]').addEventListener('click', () => {
        for (const [key, sessionKey] of [['id', 'idLogeado'], ['nombre', 'nombreLogeado'], ['email', 'emailLogeado']]) {
            const value = localStorage.getItem(sessionKey);
            if (value !== null) localStorage.setItem(key, value);
        }
    });

    navbar.querySelector('[data-sign-out]').addEventListener('click', async () => {
        try {
            await endAccountSession();
        } catch {
            window.alert('No se pudo cerrar la sesión. Inténtalo de nuevo.');
        }
    });
})();
