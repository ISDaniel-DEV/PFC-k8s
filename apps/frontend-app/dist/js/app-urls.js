const appUrls = (() => {
    const config = window.appConfig || {};

    function build(base, path, query) {
        const url = base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
        return query ? url + '?' + new URLSearchParams(query) : url;
    }

    return Object.freeze({
        spring: (path, query) => build(config.springBase || '/api', path, query),
        node: (path, query) => build(config.nodeBase || '/node', path, query),
        upload(path) {
            if (/^https?:\/\//i.test(path)) return path;
            const match = /^(?:\/?node\/)?\/?uploads\/(.+)$/.exec(path);
            if (!match) return null;
            return this.node('uploads/' + match[1].split('/').map(encodeURIComponent).join('/'));
        }
    });
})();

function loginLink(returnPath) {
    return './login.html?' + new URLSearchParams({ volver: returnPath });
}

function accountReturnPath() {
    const path = new URLSearchParams(location.search).get('volver');
    return /^(?:\/publicacion\.html\?id=|\/perfil\.html\?id_usuario=)[1-9]\d*$/.test(path ?? '') ||
        path === '/perfil.html?tab=favoritos'
        ? path
        : '/index.html';
}

async function endAccountSession() {
    const response = await fetch(appUrls.node('sesion'), { method: 'DELETE' });
    if (!response.ok) throw new Error('No se pudo cerrar la sesión.');
    localStorage.clear();
    window.location.href = './index.html';
}
