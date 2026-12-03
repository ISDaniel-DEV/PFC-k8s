(async function loadPublication() {
    const id = new URLSearchParams(location.search).get('id');
    const status = document.getElementById('publication-status');

    if (!/^[1-9]\d*$/.test(id ?? '')) {
        status.textContent = 'El enlace no contiene un identificador de publicación válido.';
        return;
    }

    function uploadLink(directory, path) {
        if (typeof path !== 'string' || !path.trim()) return null;
        const url = appUrls.upload(path);
        if (url) return url;
        if (!/^[^/\\]+$/.test(path) || path === '.' || path === '..') return null;
        return appUrls.node(`uploads/${directory}/${encodeURIComponent(path)}`);
    }

    function showCover(title, url) {
        if (!url) return;

        const media = document.getElementById('publication-media');
        const cover = document.getElementById('publication-cover');
        const empty = document.getElementById('publication-no-cover');
        const zoom = document.getElementById('publication-zoom');
        const dialog = document.getElementById('publication-cover-dialog');
        const expanded = document.getElementById('publication-cover-expanded');

        cover.addEventListener('error', () => {
            cover.hidden = true;
            zoom.hidden = true;
            empty.hidden = false;
            media.classList.add('is-empty');
        }, { once: true });

        cover.alt = `Portada de ${title}`;
        cover.src = url;
        cover.hidden = false;
        empty.hidden = true;
        zoom.hidden = false;
        media.classList.remove('is-empty');

        zoom.addEventListener('click', () => {
            expanded.alt = cover.alt;
            expanded.src = cover.src;
            dialog.showModal();
        });
    }

    async function showRelated(authorId) {
        try {
            const response = await fetch(appUrls.node('publicaciones'));
            if (!response.ok) return;

            const matchesAuthor = post => String(post.id_autor) === String(authorId);
            const posts = (await response.json()).filter(post => String(post.id) !== id);
            posts.sort((first, second) => Number(matchesAuthor(second)) - Number(matchesAuthor(first)));
            if (posts.length === 0) return;

            const list = document.getElementById('publication-related-list');
            for (const post of posts.slice(0, 4)) {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.href = `./publicacion.html?id=${encodeURIComponent(post.id)}`;
                if (post.imagen_url) {
                    const image = document.createElement('img');
                    image.alt = '';
                    image.loading = 'lazy';
                    image.src = post.imagen_url;
                    image.addEventListener('error', () => { image.hidden = true; }, { once: true });
                    link.append(image);
                }
                const title = document.createElement('span');
                title.textContent = post.titulo;
                link.append(title);
                item.append(link);
                attachPublicationStar(item, post);
                list.append(item);
            }
            document.getElementById('publication-related').hidden = false;
        } catch (error) {
            console.error('Error al cargar más publicaciones:', error);
        }
    }

    async function setupFavorite() {
        const button = document.getElementById('favorite-button');
        const login = document.getElementById('favorite-login');
        const feedback = document.getElementById('favorite-status');
        const url = appUrls.node(`favoritos/${encodeURIComponent(id)}`);
        let isFavorite = false;
        login.href = loginLink(`/publicacion.html?id=${id}`);

        async function update(method) {
            feedback.hidden = true;
            button.disabled = true;
            try {
                const response = await fetch(url, { method });
                if (response.status === 401) {
                    button.hidden = true;
                    login.hidden = false;
                    return;
                }
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const { favorito } = await response.json();
                isFavorite = favorito;
                button.dataset.favorite = String(favorito);
                button.textContent = favorito ? 'Quitar de favoritos' : 'Guardar en favoritos';
                button.hidden = false;
                if (method !== 'GET') {
                    feedback.textContent = favorito ? 'Guardado en tus favoritos.' : 'Quitado de tus favoritos.';
                    feedback.hidden = false;
                }
            } catch {
                feedback.textContent = 'No se pudo actualizar el favorito. Inténtalo de nuevo.';
                feedback.hidden = false;
                button.hidden = false;
                if (method === 'GET') button.dataset.retry = 'true';
            } finally {
                button.disabled = false;
            }
        }

        button.addEventListener('click', () => {
            const retry = button.dataset.retry === 'true';
            delete button.dataset.retry;
            update(retry ? 'GET' : isFavorite ? 'DELETE' : 'PUT');
        });
        await update('GET');
    }

    try {
        const response = await fetch(appUrls.node(`api/publicaciones/${id}`));
        if (response.status === 404) {
            status.textContent = 'Esta publicación no está disponible.';
            return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const publication = await response.json();

        document.title = `${publication.titulo} · Desigbay`;
        document.getElementById('publication-title').textContent = publication.titulo;
        const description = document.getElementById('publication-description');
        description.textContent = publication.descripcion ?? '';
        description.hidden = !description.textContent.trim();
        showCover(publication.titulo, uploadLink('portadas', publication.imagen_portada));

        if (publication.autor && publication.id_autor) {
            const author = document.getElementById('publication-author');
            const avatar = document.getElementById('publication-avatar');
            const avatarUrl = publication.autor_foto && appUrls.upload(publication.autor_foto);
            if (avatarUrl) avatar.src = avatarUrl;
            document.getElementById('publication-author-name').textContent = publication.autor;
            author.href = `./perfil.html?id_usuario=${encodeURIComponent(publication.id_autor)}`;
            author.hidden = false;
        }

        const tags = document.getElementById('publication-tags');
        for (const tag of publication.tags ?? []) {
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = `./busqueda.html?${new URLSearchParams({ q: tag, tipo: 'etiquetas', exacta: '1' })}`;
            link.className = 'publication-tag';
            link.textContent = tag;
            item.append(link);
            tags.append(item);
        }
        tags.hidden = tags.children.length === 0;

        const files = document.getElementById('publication-files');
        for (const file of publication.archivos ?? []) {
            const url = uploadLink('publicaciones', file.ruta);
            if (!url) continue;

            const name = (file.nombre_archivo || 'archivo').replace(/^\d{13}-\d{1,9}-(?=.)/, '');
            const link = document.createElement('a');
            link.href = url;
            link.download = name;
            const action = document.createElement('strong');
            action.textContent = 'Descargar archivo';
            const label = document.createElement('span');
            label.textContent = name;
            link.append(action, label);
            const item = document.createElement('li');
            item.append(link);
            files.append(item);
        }
        files.hidden = files.children.length === 0;
        document.getElementById('publication-no-files').hidden = !files.hidden;
        status.hidden = true;
        document.getElementById('publication-detail').hidden = false;
        void setupFavorite();
        await showRelated(publication.id_autor);
    } catch (error) {
        console.error('Error al cargar publicación:', error);
        status.textContent = 'No se pudo cargar la publicación. Recarga la página para volver a intentarlo.';
    }
})();
