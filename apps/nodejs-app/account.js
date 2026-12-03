const { createHash, pbkdf2, randomBytes, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const db = require('./db');

const cookieName = 'desigbay_session';
const sessionDays = 7;
const derivePassword = promisify(pbkdf2);
const passwordIterations = 600000;

async function passwordHash(password, salt) {
    return derivePassword(password, salt, passwordIterations, 32, 'sha256');
}

async function initializeAccountTables() {
    await db.query(`CREATE TABLE IF NOT EXISTS sesion_usuario (
        token_hash BINARY(32) PRIMARY KEY,
        usuario_id INT NOT NULL,
        expira DATETIME NOT NULL,
        INDEX (expira),
        FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE
    ) ENGINE=InnoDB`);
    await db.query(`CREATE TABLE IF NOT EXISTS favorito (
        usuario_id INT NOT NULL,
        publicacion_id BIGINT NOT NULL,
        guardado TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (usuario_id, publicacion_id),
        INDEX (usuario_id, guardado, publicacion_id),
        FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE,
        FOREIGN KEY (publicacion_id) REFERENCES publicacion(id) ON DELETE CASCADE
    ) ENGINE=InnoDB`);
}

function hash(value) {
    return createHash('sha256').update(value).digest();
}

function sessionHash(req) {
    const cookie = (req.get('cookie') || '').split(';').map(part => part.trim())
        .find(part => part.startsWith(cookieName + '='));
    const token = cookie?.slice(cookieName.length + 1);
    return /^[a-f0-9]{64}$/.test(token ?? '') ? hash(token) : null;
}

function cookieOptions(req) {
    return { httpOnly: true, sameSite: 'lax', path: '/', secure: req.secure };
}

async function requireAccount(req, res, next) {
    res.set('Cache-Control', 'no-store');
    try {
        const token = sessionHash(req);
        if (token) {
            const [[session]] = await db.execute(
                'SELECT usuario_id FROM sesion_usuario WHERE token_hash = ? AND expira > UTC_TIMESTAMP()',
                [token]
            );
            if (session) {
                req.accountId = session.usuario_id;
                return next();
            }
        }
        return res.status(401).json({ message: 'Inicia sesión para continuar.' });
    } catch (error) {
        next(error);
    }
}

function accountRoutes(router, publicationsWithTags, setFollowing) {
    function route(method, path, handler) {
        const middleware = [handler].flat();
        const callback = middleware.pop();
        router[method](path, ...middleware, (req, res, next) => {
            res.set('Cache-Control', 'no-store');
            Promise.resolve(callback(req, res)).catch(next);
        });
    }

    function authenticated(handler) {
        return [requireAccount, (req, res) => handler(req, res, req.accountId)];
    }

    route('post', '/sesion', async (req, res) => {
        if (!req.is('application/json')) return res.sendStatus(415);
        const { email, password } = req.body;
        if (typeof email !== 'string' || typeof password !== 'string' ||
            !email.trim() || email.length > 50 || !password || password.length > 100) {
            return res.status(400).json({ message: 'Introduce tu correo y contraseña.' });
        }

        const [[user]] = await db.execute(
            `SELECT id, email, nombre, password, NPublicaciones AS npublicaciones,
                    foto_perfil, foto_banner, primera_vez
             FROM usuario WHERE email = ? LIMIT 1`,
            [email.trim()]
        );
        const encoded = /^pbkdf2\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/.exec(user?.password ?? '');
        const salt = encoded ? Buffer.from(encoded[1], 'base64url') : randomBytes(16);
        const derived = await passwordHash(password, salt);
        const matches = encoded
            ? timingSafeEqual(derived, Buffer.from(encoded[2], 'base64url'))
            : user && timingSafeEqual(hash(user.password), hash(password));
        if (!matches) {
            return res.status(401).json({ message: 'Correo o contraseña incorrectos.' });
        }
        if (!encoded) {
            await db.execute('UPDATE usuario SET password = ? WHERE id = ? AND BINARY password = ?',
                [`pbkdf2$${salt.toString('base64url')}$${derived.toString('base64url')}`, user.id, user.password]);
        }

        await db.execute('DELETE FROM sesion_usuario WHERE expira <= UTC_TIMESTAMP() OR token_hash = ?', [sessionHash(req)]);
        const token = randomBytes(32).toString('hex');
        await db.execute(
            'INSERT INTO sesion_usuario (token_hash, usuario_id, expira) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 7 DAY)',
            [hash(token), user.id]
        );
        res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionDays * 86400 * 1000 });
        const { password: storedPassword, ...account } = user;
        res.json(account);
    });

    route('delete', '/sesion', async (req, res) => {
        const token = sessionHash(req);
        if (token) await db.execute('DELETE FROM sesion_usuario WHERE token_hash = ?', [token]);
        res.clearCookie(cookieName, cookieOptions(req));
        res.sendStatus(204);
    });

    route('put', '/sesion/perfil-inicial', authenticated(async (req, res, userId) => {
        const { foto_perfil, foto_banner } = req.body;
        const validImage = value => value == null ||
            (typeof value === 'string' && value.length <= 255 && !/^[a-z][a-z\d+.-]*:|^\/\//i.test(value));
        if (!validImage(foto_perfil) || !validImage(foto_banner)) return res.sendStatus(400);

        await db.execute(
            `UPDATE usuario SET primera_vez = FALSE, foto_perfil = COALESCE(?, foto_perfil),
                    foto_banner = COALESCE(?, foto_banner) WHERE id = ?`,
            [foto_perfil ?? null, foto_banner ?? null, userId]
        );
        res.sendStatus(204);
    }));

    route('get', '/favoritos', authenticated(async (_req, res, userId) => {
        const [publications] = await db.execute(
            `SELECT p.id, p.titulo, p.descripcion, p.imagen_portada, p.id_autor, u.nombre AS autor_nombre
             FROM favorito f
             JOIN publicacion p ON p.id = f.publicacion_id
             JOIN usuario u ON u.id = p.id_autor
             WHERE f.usuario_id = ? ORDER BY f.guardado DESC, f.publicacion_id DESC`,
            [userId]
        );
        res.json({ usuario_id: userId, publicaciones: await publicationsWithTags(publications) });
    }));

    route('get', '/favoritos/ids', authenticated(async (_req, res, userId) => {
        const [rows] = await db.execute('SELECT publicacion_id FROM favorito WHERE usuario_id = ?', [userId]);
        res.json(rows.map(row => row.publicacion_id));
    }));

    for (const [method, following] of [['get', undefined], ['put', true], ['delete', false]]) {
        route(method, '/usuario/:id/seguimiento', authenticated(async (req, res, viewerId) => {
            const id = req.params.id;
            if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647 || String(viewerId) === id) {
                return res.sendStatus(400);
            }
            if (following !== undefined) {
                const [[user]] = await db.execute('SELECT 1 FROM usuario WHERE id = ?', [id]);
                if (!user) return res.sendStatus(404);
            }
            res.json(setFollowing(id, String(viewerId), following));
        }));
    }

    function withPublication(handler) {
        return authenticated((req, res, userId) => {
            const id = req.params.id;
            if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) return res.sendStatus(400);
            return handler(res, userId, id);
        });
    }

    route('get', '/favoritos/:id', withPublication(async (res, userId, id) => {
        const [[favorite]] = await db.execute(
            'SELECT 1 FROM favorito WHERE usuario_id = ? AND publicacion_id = ?', [userId, id]
        );
        res.json({ favorito: Boolean(favorite) });
    }));

    route('put', '/favoritos/:id', withPublication(async (res, userId, id) => {
        try {
            await db.execute(
                `INSERT INTO favorito (usuario_id, publicacion_id) VALUES (?, ?)
                 ON DUPLICATE KEY UPDATE guardado = guardado`,
                [userId, id]
            );
        } catch (error) {
            if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.sendStatus(404);
            throw error;
        }
        res.json({ favorito: true });
    }));

    route('delete', '/favoritos/:id', withPublication(async (res, userId, id) => {
        await db.execute('DELETE FROM favorito WHERE usuario_id = ? AND publicacion_id = ?', [userId, id]);
        res.json({ favorito: false });
    }));
}

module.exports = { initializeAccountTables, accountRoutes, requireAccount };
