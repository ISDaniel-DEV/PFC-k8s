const searchSuggestionKinds = {
    user: { label: 'Usuario', icon: '<circle cx="8" cy="5" r="2.5"/><path d="M3 14v-1a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v1"/>' },
    tag: { label: 'Etiqueta', icon: '<path d="M2.5 2.5h5.3l5.7 5.7a1 1 0 0 1 0 1.4l-3.9 3.9a1 1 0 0 1-1.4 0L2.5 7.8z"/><circle cx="5.6" cy="5.6" r=".65"/>' },
    post: { label: 'Publicación', icon: '<rect x="2.2" y="3" width="11.6" height="10" rx="1.5"/><path d="m3 11 3-3 2 2 2-2 3 3"/><circle cx="10.9" cy="6" r=".6"/>' }
};

function attachSearchSuggestions(form, index) {
    const input = form.querySelector('input[name="q"]');
    const popup = document.createElement('aside');
    popup.className = 'search-suggestions';
    popup.hidden = true;

    const status = document.createElement('p');
    status.className = 'search-suggestions-status';
    status.setAttribute('role', 'status');
    status.hidden = true;

    const list = document.createElement('ul');
    list.id = `search-options-${index}`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Sugerencias de búsqueda');
    popup.append(status, list);
    form.append(popup);

    // The combobox handles Escape. Native search fields may clear their value on that key.
    input.type = 'text';
    input.inputMode = 'search';
    input.enterKeyHint = 'search';
    input.autocomplete = 'off';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');

    let active = -1;
    let options = [];
    let timer;
    let request;

    function select(index, scroll = false) {
        if (active >= 0) options[active].setAttribute('aria-selected', 'false');
        active = index;
        if (active < 0) {
            input.removeAttribute('aria-activedescendant');
            return;
        }
        const option = options[active];
        option.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', option.id);
        if (scroll) option.scrollIntoView({ block: 'nearest' });
    }

    function close() {
        clearTimeout(timer);
        request?.abort();
        request = undefined;
        select(-1);
        options = [];
        list.replaceChildren();
        status.hidden = true;
        popup.hidden = true;
        input.setAttribute('aria-expanded', 'false');
    }

    function show(message = '') {
        status.textContent = message;
        status.hidden = !message;
        popup.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    }

    function addOption(label, type, url) {
        const item = document.createElement('li');
        item.setAttribute('role', 'presentation');
        const link = document.createElement('a');
        link.id = `${list.id}-${options.length}`;
        link.href = url;
        link.tabIndex = -1;
        link.setAttribute('role', 'option');
        link.setAttribute('aria-selected', 'false');

        const name = document.createElement('span');
        name.className = 'search-suggestion-name';
        name.textContent = label;
        link.append(name);
        if (type) {
            const category = document.createElement('small');
            category.className = 'search-suggestion-category';
            category.dataset.kind = type;
            const { label, icon } = searchSuggestionKinds[type];
            category.innerHTML = `<svg aria-hidden="true" viewBox="0 0 16 16">${icon}</svg>`;
            category.append(label);
            link.append(category);
        } else {
            link.classList.add('search-suggestions-all');
        }

        item.append(link);
        list.append(item);
        options.push(link);
    }

    async function lookup(query) {
        const controller = new AbortController();
        request = controller;
        const filter = form.querySelector('input[name="tipo"]')?.value || 'todos';
        const params = { q: query, tipo: filter };
        show('Buscando…');

        try {
            const response = await fetch(appUrls.node('busqueda', { ...params, sugerencias: '1' }), {
                signal: controller.signal
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const { publicaciones, usuarios, etiquetas } = await response.json();
            if (request !== controller) return;

            for (const user of usuarios) {
                addOption(user.nombre, 'user', `./perfil.html?id_usuario=${encodeURIComponent(user.id)}`);
            }
            for (const tag of etiquetas) {
                const tagParams = new URLSearchParams({ q: tag, tipo: 'etiquetas', exacta: '1' });
                addOption(tag, 'tag', `./busqueda.html?${tagParams}`);
            }
            for (const post of publicaciones) {
                addOption(post.titulo, 'post', `./publicacion.html?id=${encodeURIComponent(post.id)}`);
            }
            if (options.length === 0) {
                show('No hay coincidencias.');
                return;
            }
            addOption('Ver todos los resultados', '', `./busqueda.html?${new URLSearchParams(params)}`);
            show();
        } catch {
            if (request === controller) show('No se pudieron cargar las sugerencias.');
        }
    }

    function queue() {
        close();
        const query = input.value.trim();
        if (query) timer = setTimeout(() => lookup(query), 180);
    }

    input.addEventListener('input', event => { if (!event.isComposing) queue(); });
    input.addEventListener('compositionend', queue);
    input.addEventListener('focus', queue);
    input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            if (!popup.hidden || request) event.preventDefault();
            close();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (options.length === 0) return;
            event.preventDefault();
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const next = active < 0 && direction < 0 ? options.length - 1 : active + direction;
            select((next + options.length) % options.length, true);
        } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault();
            location.assign(options[active].href);
        }
    });

    // Keep focus on the combobox while clicking an option so the popup survives until navigation.
    list.addEventListener('pointerdown', event => {
        if (event.target.closest('a')) event.preventDefault();
    });
    form.addEventListener('focusout', event => {
        if (!form.contains(event.relatedTarget)) close();
    });
    document.addEventListener('pointerdown', event => {
        if (!form.contains(event.target)) close();
    });
    window.addEventListener('pagehide', close);
}

document.querySelectorAll('.site-search').forEach(attachSearchSuggestions);
