(async function search() {
    const params = new URLSearchParams(location.search);
    const query = (params.get('q') ?? '').trim();
    const tabs = [...document.querySelectorAll('[data-search-type]')];
    const requestedType = params.get('tipo');
    const type = tabs.some(tab => tab.dataset.searchType === requestedType) ? requestedType : 'todos';
    const exact = type === 'etiquetas' && params.get('exacta') === '1';
    const requestedPage = Number(params.get('pagina'));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const status = document.getElementById('search-status');

    function searchUrl(term, filter, number = 1, exactTag = false) {
        const values = new URLSearchParams({ q: term, tipo: filter });
        if (number > 1) values.set('pagina', number);
        if (exactTag) values.set('exacta', '1');
        return `./busqueda.html?${values}`;
    }

    function imageWithFallback(source, fallback) {
        const image = document.createElement('img');
        image.alt = '';
        image.loading = 'lazy';
        image.addEventListener('error', () => { image.src = fallback; }, { once: true });
        image.src = source || fallback;
        return image;
    }

    function showResults(sectionId, results, render) {
        if (results.length === 0) return;
        const section = document.getElementById(sectionId);
        const list = section.querySelector('ul');
        for (const result of results) {
            const item = document.createElement('li');
            item.append(render(result));
            list.append(item);
        }
        section.hidden = false;
    }

    document.getElementById('search-query').value = query;
    document.getElementById('search-type').value = type;
    if (query) {
        document.getElementById('search-title').textContent = `Resultados para «${query}»`;
    }
    for (const tab of tabs) {
        const filter = tab.dataset.searchType;
        tab.href = searchUrl(query, filter, 1, exact && filter === type);
        if (filter === type) tab.setAttribute('aria-current', 'page');
    }

    if (!query && (type === 'usuarios' || type === 'etiquetas')) {
        status.textContent = type === 'usuarios'
            ? 'Escribe el nombre de un usuario para buscarlo.'
            : 'Escribe una etiqueta para buscar publicaciones.';
        return;
    }

    try {
        const response = await fetch(appUrls.node('busqueda', {
            q: query,
            tipo: type,
            pagina: page,
            exacta: exact ? '1' : '0'
        }));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { usuarios, etiquetas, publicaciones, hayMas } = await response.json();

        showResults('search-users', usuarios, user => {
            const link = document.createElement('a');
            link.className = 'search-user-card';
            link.href = `./perfil.html?id_usuario=${encodeURIComponent(user.id)}`;
            const avatar = imageWithFallback(user.foto_perfil_url, './img/perfil/perfil_default.png');
            avatar.className = 'search-user-avatar';
            const name = document.createElement('span');
            name.className = 'search-user-name';
            name.textContent = user.nombre;
            const arrow = document.createElement('span');
            arrow.className = 'search-user-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            link.append(avatar, name, arrow);
            return link;
        });

        showResults('search-tags', etiquetas, tag => {
            const link = document.createElement('a');
            link.className = 'publication-tag';
            link.href = searchUrl(tag, 'etiquetas', 1, true);
            link.textContent = tag;
            return link;
        });

        showResults('search-publications', publicaciones, renderPublicationCard);

        status.hidden = Boolean(usuarios.length || etiquetas.length || publicaciones.length);
        if (!status.hidden) {
            status.textContent = query ? 'No hay resultados para esta búsqueda.' : 'Todavía no hay publicaciones.';
        }

        if (page > 1 || hayMas) {
            const previous = document.getElementById('search-previous');
            const next = document.getElementById('search-next');
            previous.href = searchUrl(query, type, Math.max(page - 1, 1), exact);
            previous.hidden = page <= 1;
            next.href = searchUrl(query, type, page + 1, exact);
            next.hidden = !hayMas;
            document.getElementById('search-page').textContent = `Página ${page}`;
            document.getElementById('search-pagination').hidden = false;
        }
    } catch (error) {
        console.error('Error al buscar:', error);
        status.textContent = 'No se pudo completar la búsqueda. Recarga la página para volver a intentarlo.';
    }
})();
