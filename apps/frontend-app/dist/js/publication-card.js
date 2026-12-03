let publicationFavoriteIds;

function getPublicationFavoriteIds() {
    publicationFavoriteIds ??= fetch(appUrls.node('favoritos/ids'))
        .then(async response => {
            if (response.status === 401) return null;
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return new Set((await response.json()).map(String));
        })
        .catch(error => {
            publicationFavoriteIds = undefined;
            throw error;
        });
    return publicationFavoriteIds;
}

function attachPublicationStar(card, publication) {
    const id = String(publication.id);
    const login = loginLink(`/publicacion.html?id=${id}`);
    const endpoint = appUrls.node(`favoritos/${encodeURIComponent(id)}`);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'publication-star';
    button.setAttribute('aria-label', `Favorito: ${publication.titulo || 'Publicación'}`);
    button.setAttribute('aria-pressed', 'false');
    button.title = 'Guardar en favoritos';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1 6.3-5.6-3-5.6 3 1-6.3-4.5-4.4 6.3-.9z"/></svg>';
    const status = document.createElement('span');
    status.className = 'publication-star-status';
    status.setAttribute('role', 'status');
    status.hidden = true;
    card.classList.add('publication-star-host');
    card.append(button, status);

    function showState(saved) {
        button.setAttribute('aria-pressed', String(saved));
        button.title = saved ? 'Quitar de favoritos' : 'Guardar en favoritos';
    }

    void getPublicationFavoriteIds().then(ids => showState(ids?.has(id) ?? false)).catch(() => {});
    button.addEventListener('click', async () => {
        button.disabled = true;
        status.hidden = true;
        try {
            const ids = await getPublicationFavoriteIds();
            if (!ids) {
                location.href = login;
                return;
            }
            const response = await fetch(endpoint, { method: ids.has(id) ? 'DELETE' : 'PUT' });
            if (response.status === 401) {
                location.href = login;
                return;
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const { favorito } = await response.json();
            if (favorito) ids.add(id);
            else ids.delete(id);
            showState(favorito);
            card.dispatchEvent(new CustomEvent('favoritechange', { bubbles: true, detail: favorito }));
        } catch {
            status.textContent = 'No se pudo actualizar el favorito.';
            status.hidden = false;
        } finally {
            button.disabled = false;
        }
    });
}

function renderPublicationCard(publication, { showAuthor = true } = {}) {
    const card = document.createElement('div');
    card.className = 'objeto publication-card';

    const link = document.createElement('a');
    link.href = `./publicacion.html?id=${encodeURIComponent(publication.id)}`;
    const content = document.createElement('div');

    const image = document.createElement('img');
    const fallback = './img/ejemplo.png';
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => { image.src = fallback; }, { once: true });
    image.src = publication.imagen_url || fallback;

    const title = document.createElement('h3');
    title.textContent = publication.titulo || 'Sin título';
    content.append(image, title);
    link.append(content);

    card.append(link);

    if (publication.descripcion?.trim()) {
        const description = document.createElement('p');
        description.className = 'publication-card-description';
        description.textContent = publication.descripcion;
        card.append(description);
    }

    const metadata = document.createElement('div');
    metadata.className = 'publication-card-metadata';
    if (showAuthor) {
        const authorLink = document.createElement('a');
        authorLink.href = `./perfil.html?id_usuario=${encodeURIComponent(publication.id_autor)}`;
        authorLink.className = 'publication-card-author';
        authorLink.textContent = `@${publication.autor_nombre || 'Autor desconocido'}`;
        metadata.append(authorLink);
    }

    for (const tag of publication.etiquetas ?? []) {
        const tagLink = document.createElement('a');
        tagLink.className = 'publication-tag';
        const query = new URLSearchParams({ q: tag, tipo: 'etiquetas', exacta: '1' });
        tagLink.href = `./busqueda.html?${query}`;
        tagLink.textContent = tag;
        metadata.append(tagLink);
    }

    if (metadata.childElementCount > 0) card.append(metadata);
    attachPublicationStar(card, publication);
    return card;
}
