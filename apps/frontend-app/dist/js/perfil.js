document.addEventListener('DOMContentLoaded', async () => {
    const logeadoLocal = localStorage.getItem("logeado"); // Check if any user is logged in
    const id_logeado = localStorage.getItem("idLogeado"); // ID of the logged-in user (key changed from "id")

    const urlParams = new URLSearchParams(window.location.search);
    let id_usuario_perfil = urlParams.get('id_usuario');

    // DOM Elements for profile page
    const nombrePerfilElement = document.getElementById("nombrePerfil");
    const cantidadSeguidoresElement = document.getElementById("cantidadSeguidores");
    const cantidadSeguidosElement = document.getElementById("cantidadSeguidos");
    const fotoPerfilElement = document.getElementById("foto_perfil");
    const fotoBannerElement = document.getElementById("foto_banner");
    const seguirButton = document.getElementById("seguir");

    // If no user ID in URL and no one is logged in, redirect to index.
    // If there's an ID in URL, or someone is logged in, proceed.
    if (!id_usuario_perfil && !id_logeado) {
        window.location.href = urlParams.get('tab') === 'favoritos'
            ? loginLink('/perfil.html?tab=favoritos')
            : './index.html';
        return; // Stop script execution
    }

    // If no id_usuario in URL, assume it's the logged-in user's own profile
    if (!id_usuario_perfil) {
        if (id_logeado) {
            id_usuario_perfil = id_logeado;
        } else {
            // This case should be caught by the check above, but as a fallback:
            console.error("No se pudo determinar el ID del perfil a cargar y nadie está logeado.");
            if(nombrePerfilElement) nombrePerfilElement.textContent = "Error: Perfil no especificado.";
            if(seguirButton) seguirButton.style.display = 'none';
            return; // Stop further execution
        }
    }

    async function cargarPerfilUsuario(userId) {
        console.log(`Cargando perfil para el usuario ID: ${userId}`);
        try {
            const response = await fetch(appUrls.node(`usuario/${userId}/info`));
            if (!response.ok) {
                let errorMsg = 'Error al cargar el perfil.';
                if (response.status === 404) errorMsg = 'Usuario no encontrado.';
                else errorMsg = `Error del servidor: ${response.status}`;
                throw new Error(errorMsg);
            }
            const data = await response.json();
            if (data.success && data.usuario) {
                const usuario = data.usuario;
                console.log("Datos del perfil recibidos:", usuario);
                if (nombrePerfilElement) nombrePerfilElement.textContent = usuario.nombre;
                if (fotoPerfilElement) fotoPerfilElement.src = usuario.foto_perfil_url ? usuario.foto_perfil_url : './img/perfil/perfil_default.png';
                if (fotoBannerElement) fotoBannerElement.src = usuario.foto_banner_url ? usuario.foto_banner_url : './img/perfil/banner_default.png';
                
                return true;
            } else {
                throw new Error(data.message || 'No se pudieron obtener los datos del usuario.');
            }
        } catch (error) {
            console.error('Error en cargarPerfilUsuario:', error.message);
            if (nombrePerfilElement) nombrePerfilElement.textContent = error.message;
            if (fotoPerfilElement) fotoPerfilElement.src = './img/perfil/perfil_default.png';
            if (fotoBannerElement) fotoBannerElement.src = './img/perfil/banner_default.png';
            return false;
        }
    }

    async function cargarContadoresSeguidores(userId) {
        console.log(`Cargando contadores de seguidores para el usuario ID: ${userId}`);
        try {
            // Assuming the backend endpoint /node/cantidadSeguidores/:id is POST as per original code
            // If it's GET, change method and remove body/headers if not needed
            const response = await fetch(appUrls.node(`cantidadSeguidores/${userId}`), {
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' },
                // body: JSON.stringify({ id: userId }) // Send userId in body if backend expects it
            });
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            const data = await response.json();
            console.log('Respuesta de cantidadSeguidores:', data);
            if (cantidadSeguidoresElement) cantidadSeguidoresElement.textContent = data.cantidadSeguidores !== undefined ? data.cantidadSeguidores : 0;
            if (cantidadSeguidosElement) cantidadSeguidosElement.textContent = data.cantidadSeguidos !== undefined ? data.cantidadSeguidos : 0;
        } catch (error) {
            console.error('Error al cargar contadores de seguidores:', error);
            if (cantidadSeguidoresElement) cantidadSeguidoresElement.textContent = 0;
            if (cantidadSeguidosElement) cantidadSeguidosElement.textContent = 0;
        }
    }
    
    async function configurarSeguimiento(userId) {
        if (!seguirButton || String(id_logeado) === String(userId)) return;
        const feedback = document.getElementById('profile-follow-status');
        const login = loginLink(`/perfil.html?id_usuario=${userId}`);
        const endpoint = appUrls.node(`usuario/${userId}/seguimiento`);
        let following = false;
        let needsLogin = !id_logeado;
        let loaded = needsLogin;

        async function update(method) {
            seguirButton.disabled = true;
            feedback.hidden = true;
            try {
                const response = await fetch(endpoint, { method });
                if (response.status === 401) {
                    needsLogin = true;
                    if (method !== 'GET') location.href = login;
                    return;
                }
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = await response.json();
                loaded = true;
                following = data.siguiendo;
                seguirButton.textContent = following ? 'Dejar de seguir' : 'Seguir';
                seguirButton.dataset.following = String(following);
                cantidadSeguidoresElement.textContent = data.cantidadSeguidores;
            } catch {
                feedback.textContent = 'No se pudo actualizar el seguimiento. Inténtalo de nuevo.';
                feedback.hidden = false;
            } finally {
                seguirButton.disabled = false;
            }
        }

        if (!needsLogin) await update('GET');
        seguirButton.hidden = false;
        seguirButton.addEventListener('click', () => {
            if (needsLogin) location.href = login;
            else void update(!loaded ? 'GET' : following ? 'DELETE' : 'PUT');
        });
    }

    async function cargarPublicacionesUsuario(userId) {
        const container = document.getElementById('publicaciones-container');
        const status = document.getElementById('profile-publications-status');
        if (!container || !status) return;

        const ownProfile = String(id_logeado) === String(userId);
        const favorites = ownProfile && urlParams.get('tab') === 'favoritos';
        if (ownProfile) {
            document.querySelector('.profile-library-tabs').hidden = false;
            document.getElementById(favorites ? 'profile-favorites-tab' : 'profile-posts-tab')
                .setAttribute('aria-current', 'page');
            document.getElementById('profile-publications-title').textContent = favorites ? 'Favoritos' : 'Mis publicaciones';
        }
        const resource = favorites ? 'favoritos' : `usuario/${userId}/publicaciones`;
        if (favorites) status.textContent = 'Cargando favoritos…';

        try {
            const response = await fetch(appUrls.node(resource));
            if (favorites && response.status === 401) {
                const login = document.createElement('a');
                login.href = loginLink('/perfil.html?tab=favoritos');
                login.textContent = 'Inicia sesión para ver tus favoritos.';
                status.replaceChildren(login);
                return;
            }
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const data = await response.json();
            if (!Array.isArray(data.publicaciones) ||
                (favorites ? String(data.usuario_id) !== String(userId) : !data.success)) {
                throw new Error(data.message || 'No se pudieron obtener las publicaciones del usuario.');
            }
            if (data.publicaciones.length === 0) {
                status.textContent = favorites
                    ? 'Aún no has guardado ninguna publicación.'
                    : ownProfile ? 'Aún no tienes publicaciones.' : 'Este usuario aún no tiene publicaciones.';
                return;
            }

            for (const publication of data.publicaciones) {
                const card = renderPublicationCard(publication, { showAuthor: favorites });
                if (favorites) {
                    card.addEventListener('favoritechange', event => {
                        if (event.detail) return;
                        const nextButton = (card.nextElementSibling || card.previousElementSibling)
                            ?.querySelector('.publication-star');
                        card.remove();
                        (nextButton || document.getElementById('profile-favorites-tab')).focus();
                        if (!container.childElementCount) {
                            status.textContent = 'Aún no has guardado ninguna publicación.';
                            status.hidden = false;
                        }
                    });
                }
                container.append(card);
            }
            status.hidden = true;
        } catch (error) {
            console.error('Error en cargarPublicacionesUsuario:', error.message);
            status.textContent = favorites
                ? 'No se pudieron cargar tus favoritos. Inténtalo de nuevo.'
                : 'Error al cargar las publicaciones. Inténtalo de nuevo más tarde.';
        }
    }

    // Initial data load for the profile page
    if (id_usuario_perfil) {
        const profileLoaded = await cargarPerfilUsuario(id_usuario_perfil);
        await Promise.all([
            cargarPublicacionesUsuario(id_usuario_perfil),
            cargarContadoresSeguidores(id_usuario_perfil)
                .then(() => profileLoaded && configurarSeguimiento(id_usuario_perfil))
        ]);
    } else {
        // This case should ideally not be reached if logic above is correct
        console.error("ID de perfil de usuario no determinado para la carga inicial.");
        if(nombrePerfilElement) nombrePerfilElement.textContent = "Error al cargar perfil.";
    }

    // The old commented-out fetch call is removed.
});
