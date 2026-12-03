const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const app = express();
const PORT = process.env.PORT || 3000;

const cors = require('cors');
const publicacionController = require('./controllers/publicacionController');
const db = require('./db'); // Database connection pool, used for /node/publicaciones and other direct DB interactions
const { initializeAccountTables, accountRoutes, requireAccount } = require('./account');

const allowedOrigins = (process.env.APP_CORS_ORIGINS || '').split(',').map(origin => origin.trim());
const publicNodeBase = (process.env.PUBLIC_NODE_BASE || '/node').replace(/\/+$/, '');
const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, 'uploads'));
const publicacionesDir = path.join(uploadDir, 'publicaciones');
const portadasDir = path.join(uploadDir, 'portadas');
const followersDir = path.resolve(process.env.FOLLOWERS_DIR || path.join(__dirname, 'followers'));

for (const directory of [publicacionesDir, portadasDir, followersDir]) {
    fs.mkdirSync(directory, { recursive: true });
}

function uploadUrl(subdirectory, filename) {
    if (!filename) return null;
    if (/^https?:\/\//i.test(filename)) return filename;
    const prefix = filename.match(/^(?:\/?node\/)?\/?uploads\/(portadas|publicaciones)\//);
    const directory = prefix ? prefix[1] : subdirectory;
    const name = prefix ? filename.slice(prefix[0].length) : filename.replace(/^\/+/, '');
    return `${publicNodeBase}/uploads/${directory ? directory + '/' : ''}${encodeURIComponent(name)}`;
}

function profileImageUrl(value) {
    if (!value || /^(?:\.\/|\/)?img\/perfil\//.test(value)) return null;
    if (/^https?:\/\//i.test(value)) return value;
    return uploadUrl('', value.replace(/^(?:\/?node\/)?\/?uploads\//, ''));
}

function publicationSummary(publication) {
    return {
        id: publication.id,
        titulo: publication.titulo,
        descripcion: publication.descripcion,
        autor_nombre: publication.autor_nombre,
        id_autor: publication.id_autor,
        imagen_url: uploadUrl('portadas', publication.imagen_portada)
    };
}

async function publicationsWithTags(publications) {
    if (publications.length === 0) return [];

    const ids = publications.map(publication => publication.id);
    const [tags] = await db.query(
        `SELECT pt.publicacion_id, t.nombre
         FROM publicacion_tag pt JOIN tag t ON t.id = pt.tag_id
         WHERE pt.publicacion_id IN (?)
         ORDER BY pt.publicacion_id, pt.tag_id`,
        [ids]
    );
    const tagsById = new Map(ids.map(id => [id, []]));
    for (const tag of tags) {
        tagsById.get(tag.publicacion_id)?.push(tag.nombre);
    }

    return publications.map(publication => ({
        ...publicationSummary(publication),
        etiquetas: tagsById.get(publication.id)
    }));
}

app.use(cors({
    origin: (origin, callback) => callback(null, allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));
app.use(express.json({ limit: '128kb' }));
app.set('trust proxy', 1);

const uploadHeaders = {
    setHeaders(res) {
        res.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
        res.setHeader('X-Content-Type-Options', 'nosniff');
    }
};
const serveUploads = express.static(uploadDir, uploadHeaders);
app.use(['/node/uploads', '/uploads'], serveUploads);
app.use('/portadas', express.static(portadasDir, uploadHeaders));

app.get('/node/health', async (req, res) => {
    try {
        await db.query('SELECT 1 FROM publicacion LIMIT 1');
        res.json({ status: 'ok' });
    } catch (error) {
        res.status(503).json({ status: 'unavailable' });
    }
});

const nodeRouter = express.Router();
app.use('/node', nodeRouter);
accountRoutes(nodeRouter, publicationsWithTags, setFollowing);
for (const router of [app, nodeRouter]) {
    router.get('/api/publicaciones', publicacionController.obtenerPublicaciones);
    router.get('/api/publicaciones/:id', publicacionController.obtenerPublicacionPorId);
}

// Configuración común para todos los tipos de archivo
const fileFilter = (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.mimetype)) {
        return cb(null, true);
    }
    cb(Object.assign(new Error('Sube una imagen JPG, PNG, GIF o WebP.'), { status: 400 }));
};

// Specific file filter for publication uploads (main file and cover image)
const publicationFileFilter = (req, file, cb) => {
    const allowedMainFileMimeTypes = [
        'text/html',
        'application/zip',
        'application/x-rar-compressed', 'application/vnd.rar',
        'application/x-7z-compressed',
        'application/x-tar',
        'application/gzip', 'application/x-gzip',
        'application/x-zip-compressed',
        'application/x-compressed'
    ];
    const allowedCoverImageMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

    if (file.fieldname === 'archivos') {
        if (allowedMainFileMimeTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            console.error(`[publicationFileFilter] Rechazado archivo principal '${file.originalname}' (tipo: ${file.mimetype}). Permitidos: HTML, ZIP, RAR, 7z, TAR, GZ`);
            cb(Object.assign(new Error(`Tipo de archivo no permitido para la publicación principal: ${file.mimetype}. Solo se aceptan HTML o archivos comprimidos (zip, rar, 7z, tar, gz).`), { status: 400 }), false);
        }
    } else if (file.fieldname === 'imagenPortada') {
        if (allowedCoverImageMimeTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            console.error(`[publicationFileFilter] Rechazada imagen de portada '${file.originalname}' (tipo: ${file.mimetype}). Permitidos: JPEG, PNG, GIF, WEBP`);
            cb(Object.assign(new Error(`Tipo de archivo no permitido para la imagen de portada: ${file.mimetype}. Solo se aceptan imágenes (jpeg, png, gif, webp).`), { status: 400 }), false);
        }
    } else {
        console.warn(`[publicationFileFilter] Campo de archivo desconocido: ${file.fieldname}`);
        cb(Object.assign(new Error(`Campo de archivo inesperado en publicationFileFilter: ${file.fieldname}`), { status: 400 }), false);
    }
};

// Configuración de almacenamiento para archivos de perfil/banner
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});

// Separate multer for cover image, saving to a different path if needed, or use fields
const uploadPublicationFields = multer({
    storage: multer.diskStorage({ // Define storage inline or use a shared one if appropriate
        destination: function (req, file, cb) {
            if (file.fieldname === "imagenPortada") {
                cb(null, portadasDir); // Save cover images to portadas
            } else if (file.fieldname === "archivos") {
                cb(null, publicacionesDir); // Save main files to publicaciones
            } else {
                cb(new Error('Unexpected fieldname'), null);
            }
        },
        filename: function (req, file, cb) {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            cb(null, uniqueSuffix + '-' + file.originalname);
        }
    }),
    fileFilter: publicationFileFilter, // Use the new specific filter
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit per file
    }
}).fields([
    { name: 'archivos', maxCount: 1 }, // Only 1 main file allowed
    { name: 'imagenPortada', maxCount: 1 }
]);

// Configuración de multer para subir archivos de perfil/banner
const upload = multer({ 
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 50 * 1024 * 1024, // 50MB por archivo
        files: 1 // Solo un archivo por solicitud
    }
});

function handleProfileImageUpload(req, res) {
    if (!req.file) {
        return res.json({ success: true, fileUpdated: false });
    }
    res.json({
        success: true,
        fileUpdated: true,
        filePath: `/node/uploads/${req.file.filename}`
    });
}

nodeRouter.post('/upload/profile', requireAccount, upload.single('profileImage'), handleProfileImageUpload);
nodeRouter.post('/upload/banner', requireAccount, upload.single('bannerImage'), handleProfileImageUpload);

// Middleware para manejar errores de Multer
const handleMulterErrors = (err, req, res, next) => {
    if (err instanceof multer.MulterError || err.status === 400) {
        console.error('Multer error:', err);
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                success: false,
                error: `El archivo es demasiado grande. Tamaño máximo permitido: ${err.limit / (1024 * 1024)}MB`
            });
        } else if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({
                success: false,
                error: `Demasiados archivos. Máximo permitido: ${err.limit}`
            });
        } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({
                success: false,
                error: `Campo de archivo inesperado: ${err.field}`
            });
        } else if (err.message) {
            return res.status(400).json({
                success: false,
                error: err.message
            });
        }
        
        return res.status(500).json({
            success: false,
            error: 'Error al procesar el archivo'
        });
    }
    next(err);
};

nodeRouter.get('/publicaciones', async (req, res) => {
    console.log('=== Solicitud para obtener todas las publicaciones ===');
    try {
        const query = `
            SELECT
                p.id,
                p.titulo,
                p.descripcion,
                p.archivo,         -- Main file filename
                p.imagen_portada,  -- Cover image filename
                u.nombre AS autor_nombre,
                p.id_autor
            FROM
                publicacion p
            JOIN
                usuario u ON p.id_autor = u.id
            ORDER BY
                p.id DESC;
        `;
        const [publicaciones] = await db.query(query);

        res.json(await publicationsWithTags(publicaciones));
    } catch (error) {
        console.error('Error al obtener las publicaciones:', error);
        res.status(500).json({ message: 'Error interno del servidor al obtener publicaciones.' });
    }
});

nodeRouter.get('/busqueda', async (req, res) => {
    const { q = '', tipo = 'todos', pagina = '1', exacta, sugerencias } = req.query;
    const page = typeof pagina === 'string' ? Number(pagina) : NaN;
    const isSuggestions = sugerencias === '1';
    const pageSize = isSuggestions ? 3 : 24;
    const descriptionField = isSuggestions ? 'NULL AS descripcion' : 'p.descripcion';
    if (typeof q !== 'string' || q.length > 100 ||
        !['todos', 'titulo', 'usuarios', 'etiquetas'].includes(tipo) ||
        typeof pagina !== 'string' || !/^[1-9]\d*$/.test(pagina) ||
        !Number.isSafeInteger(page * pageSize)) {
        return res.status(400).json({ message: 'La consulta de búsqueda no es válida.' });
    }

    const term = q.trim();
    const pattern = `%${term.replace(/[!%_]/g, character => '!' + character)}%`;
    // mysql2 binds JS numbers as doubles. LIMIT and OFFSET require integer SQL values.
    const pagination = `LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}`;
    const match = column => `${column} COLLATE utf8mb4_0900_ai_ci LIKE ? ESCAPE '!'`;
    const titleMatch = `(${match('p.titulo')} OR ${match('p.nombre')})`;
    const authorMatch = match('u.nombre');
    const exactTag = tipo === 'etiquetas' && exacta === '1';
    const tagMatch = exactTag ? 't.nombre COLLATE utf8mb4_0900_ai_ci = ?' : match('t.nombre');
    const tagValue = exactTag ? term : pattern;
    const publicationTagMatch = `EXISTS (
        SELECT 1 FROM publicacion_tag pt JOIN tag t ON t.id = pt.tag_id
        WHERE pt.publicacion_id = p.id AND ${tagMatch}
    )`;

    const publicationFilters = {
        todos: [`(${titleMatch} OR ${authorMatch} OR ${publicationTagMatch})`, pattern, pattern, pattern, tagValue],
        titulo: [titleMatch, pattern, pattern],
        etiquetas: [publicationTagMatch, tagValue]
    };
    const [where, ...parameters] = term ? publicationFilters[tipo] ?? [] : [];

    try {
        const [publications, users, tags] = await Promise.all([
            (tipo === 'usuarios' || (!term && tipo === 'etiquetas')) ? [] :
                db.execute(
                    `SELECT p.id, p.titulo, ${descriptionField}, p.imagen_portada, u.nombre AS autor_nombre, p.id_autor
                     FROM publicacion p JOIN usuario u ON u.id = p.id_autor
                     ${where ? 'WHERE ' + where : ''}
                     ORDER BY p.id DESC ${pagination}`,
                    parameters
                ).then(([rows]) => rows),
            term && ['todos', 'usuarios'].includes(tipo) ?
                db.execute(
                    `SELECT u.id, u.nombre, u.foto_perfil FROM usuario u
                     WHERE ${authorMatch} ORDER BY u.nombre, u.id ${pagination}`,
                    [pattern]
                ).then(([rows]) => rows) : [],
            term && ['todos', 'etiquetas'].includes(tipo) ?
                db.execute(
                    `SELECT t.nombre FROM tag t
                     WHERE ${tagMatch} ORDER BY t.nombre, t.id ${pagination}`,
                    [tagValue]
                ).then(([rows]) => rows) : []
        ]);

        const pagePublications = publications.slice(0, pageSize);

        res.json({
            publicaciones: isSuggestions
                ? pagePublications.map(publicationSummary)
                : await publicationsWithTags(pagePublications),
            usuarios: users.slice(0, pageSize).map(user => ({
                id: user.id,
                nombre: user.nombre,
                foto_perfil_url: profileImageUrl(user.foto_perfil)
            })),
            etiquetas: tags.slice(0, pageSize).map(tag => tag.nombre),
            hayMas: [publications, users, tags].some(rows => rows.length > pageSize)
        });
    } catch (error) {
        console.error('Error en la búsqueda:', error);
        res.status(500).json({ message: 'No se pudo completar la búsqueda.' });
    }
});

// Endpoint para subir publicación con portada y archivos
nodeRouter.post('/upload/publicacion', requireAccount, (req, res) => {
    console.log('=== Iniciando subida de publicación con portada y archivos ===');

    uploadPublicationFields(req, res, async function(err) {
        if (err) {
            console.error('Error de Multer al subir archivos:', err);
            let errorMessage = 'Error al subir archivos.';
            if (err.code === 'LIMIT_FILE_SIZE') {
                errorMessage = 'El archivo es demasiado grande.';
            } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
                errorMessage = 'Tipo de archivo inesperado o demasiados archivos.';
            } else if (err.message) {
                errorMessage = err.message;
            }
            return res.status(400).json({
                success: false,
                error: errorMessage
            });
        }

        const { nombre, titulo, descripcion } = req.body;
        const id_autor = req.accountId;

        // Validar datos del body
        if (typeof titulo !== 'string' || !titulo.trim() || titulo.length > 255 ||
            typeof descripcion !== 'string' || !descripcion.trim() || descripcion.length > 10000 ||
            (nombre !== undefined && (typeof nombre !== 'string' || nombre.length > 255))) {
            // Limpiar archivos subidos si faltan datos del body
            if (req.files) {
                if (req.files.archivos) req.files.archivos.forEach(f => fs.unlink(f.path, e => e && console.error(`Error eliminando archivo ${f.path}:`, e)));
                if (req.files.imagenPortada) req.files.imagenPortada.forEach(f => fs.unlink(f.path, e => e && console.error(`Error eliminando portada ${f.path}:`, e)));
            }
            return res.status(400).json({
                success: false,
                error: 'Introduce un título y una descripción válidos.'
            });
        }
        
        const archivosPrincipales = req.files && req.files.archivos ? req.files.archivos : [];
        const archivoPortadaFile = req.files && req.files.imagenPortada ? req.files.imagenPortada[0] : null;

        const archivoRuta = archivosPrincipales[0]?.filename || '';
        const portadaRuta = archivoPortadaFile ? archivoPortadaFile.filename : null;
        
        let connection;
        try {
            connection = await db.getConnection();
            await connection.beginTransaction();

            const publicacionNombre = nombre || titulo;

            const [result] = await connection.execute(
                'INSERT INTO publicacion (id_autor, nombre, titulo, descripcion, archivo, imagen_portada) VALUES (?, ?, ?, ?, ?, ?)',
                [id_autor, publicacionNombre, titulo, descripcion, archivoRuta, portadaRuta]
            );
            const publicacionId = result.insertId;

            await connection.commit();
            res.status(201).json({
                success: true,
                message: 'Publicación creada y archivos subidos correctamente.',
                publicacion: {
                    id: publicacionId,
                    id_autor: parseInt(id_autor),
                    nombre: publicacionNombre,
                    titulo: titulo,
                    descripcion: descripcion,
                    archivo_url: uploadUrl('publicaciones', archivoRuta),
                    imagen_portada_url: uploadUrl('portadas', portadaRuta)
                }
            });

        } catch (error) {
            if (connection) await connection.rollback();
            console.error('Error al guardar la publicación en la base de datos:', error);
            // Limpiar archivos subidos en caso de error en DB
            if (req.files) {
                if (req.files.archivos) req.files.archivos.forEach(f => fs.unlink(f.path, e => e && console.error(`Error eliminando archivo ${f.path} tras error DB:`, e)));
                if (req.files.imagenPortada) req.files.imagenPortada.forEach(f => fs.unlink(f.path, e => e && console.error(`Error eliminando portada ${f.path} tras error DB:`, e)));
            }
            // Evitar enviar detalles del error de SQL al cliente en producción
            res.status(500).json({ success: false, error: 'Error al guardar la publicación.' });
        } finally {
            if (connection) connection.release();
        }
    });
});

// Follower endpoints
// Endpoint to associate tags with a publication
nodeRouter.post('/publicaciones/:id/tags', requireAccount, async (req, res) => {
    const publicacionId = req.params.id;
    const { tags } = req.body; // Expecting { "tags": ["tag1", "tag2", ...] }

    console.log(`Attempting to associate tags for publication ID ${publicacionId}:`, tags);

    if (!publicacionId) {
        return res.status(400).json({ error: 'Publication ID is required.' });
    }
    if (!Array.isArray(tags) || tags.length > 20 || tags.some(tag => typeof tag !== 'string' || tag.trim().length > 100)) {
        return res.status(400).json({ error: 'Tags array is required.' });
    }
    // Note: If you want to allow an empty tags array to, for example, clear existing tags,
    // this logic and the SQL operations would need to be adjusted.
    // For now, this assumes we are only adding tags.

    let connection;
    try {
        connection = await db.getConnection(); // Get a connection from the pool
        await connection.beginTransaction();
        const [[owner]] = await connection.execute('SELECT id_autor FROM publicacion WHERE id = ? FOR UPDATE', [publicacionId]);
        if (!owner || String(owner.id_autor) !== String(req.accountId)) {
            await connection.rollback();
            return res.sendStatus(owner ? 403 : 404);
        }
        console.log(`Transaction started for publication ID ${publicacionId} to associate tags.`);

        for (const tagName of tags) {
            if (typeof tagName !== 'string' || tagName.trim() === '') {
                console.warn(`Skipping invalid or empty tag name: '${tagName}' for publication ID ${publicacionId}`);
                continue; // Skip
            }

            const trimmedTagName = tagName.trim();
            // 1. Find or create tag
            let [existingTags] = await connection.execute(
                'SELECT id FROM tag WHERE nombre = ?', // Corrected: id, nombre
                [trimmedTagName]
            );
            let tagId;

            if (existingTags.length > 0) {
                tagId = existingTags[0].id; // Corrected: .id
                console.log(`Found existing tag '${trimmedTagName}' with ID ${tagId}`);
            } else {
                const [result] = await connection.execute(
                    'INSERT INTO tag (nombre) VALUES (?)', // Corrected: nombre
                    [trimmedTagName]
                );
                tagId = result.insertId;
                console.log(`Created new tag '${trimmedTagName}' with ID ${tagId}`);
            }

            // 2. Associate tag with publication
            // Using INSERT IGNORE to prevent errors if the association already exists.
            // This assumes your publicacion_tag table has a UNIQUE constraint on (publicacion_id, tag_id)
            // or that it's acceptable not to error if the link already exists.
            const [assocResult] = await connection.execute(
                'INSERT IGNORE INTO publicacion_tag (publicacion_id, tag_id) VALUES (?, ?)', // Corrected: publicacion_id, tag_id
                [publicacionId, tagId]
            );

            if (assocResult.affectedRows > 0) {
                console.log(`Associated tag ID ${tagId} ('${trimmedTagName}') with publication ID ${publicacionId}`);
            } else {
                console.log(`Association for tag ID ${tagId} ('${trimmedTagName}') and publication ID ${publicacionId} already exists or insert was ignored.`);
            }
        }

        await connection.commit();
        console.log(`Transaction committed successfully for publication ID ${publicacionId} tags.`);
        res.status(201).json({ success: true, message: 'Tags associated successfully with publication.' });

    } catch (error) {
        if (connection) {
            console.error(`Rolling back transaction for publication ID ${publicacionId} (tags) due to error.`);
            await connection.rollback();
        }
        console.error('Error associating tags with publication:', error);
        res.status(500).json({ error: 'No se pudieron guardar las etiquetas.' });
    } finally {
        if (connection) {
            connection.release();
            console.log(`Connection released for publication ID ${publicacionId} (tags).`);
        }
    }
});


nodeRouter.get('/usuario/:id/info', async (req, res, next) => {
    try {
        const [rows] = await db.execute(
            'SELECT id, nombre, foto_perfil, foto_banner FROM usuario WHERE id = ?',
            [req.params.id]
        );
        const user = rows[0];
        if (!user) return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        res.json({
            success: true,
            usuario: {
                id: user.id,
                nombre: user.nombre,
                foto_perfil_url: profileImageUrl(user.foto_perfil),
                foto_banner_url: profileImageUrl(user.foto_banner)
            }
        });
    } catch (error) {
        next(error);
    }
});

nodeRouter.get('/usuario/:id/publicaciones', async (req, res, next) => {
    try {
        const [rows] = await db.execute(
            `SELECT p.id, p.titulo, p.descripcion, p.imagen_portada, p.id_autor, u.nombre AS autor_nombre
             FROM publicacion p JOIN usuario u ON p.id_autor = u.id
             WHERE u.id = ? ORDER BY p.id DESC`,
            [req.params.id]
        );
        const publications = await publicationsWithTags(rows);
        res.json({
            success: true,
            publicaciones: publications.map(publication => ({
                ...publication,
                user_id: publication.id_autor,
                nombre_usuario: publication.autor_nombre,
                foto_portada_url: publication.imagen_url
            }))
        });
    } catch (error) {
        next(error);
    }
});

function followerPath(id) {
    return path.join(followersDir, `${id}.json`);
}

function readFollowers(id) {
    const current = followerPath(id);
    const legacy = path.join(__dirname, 'json', 'perfil', `${id}perfil.json`);
    for (const candidate of [current, legacy]) {
        try {
            return JSON.parse(fs.readFileSync(candidate, 'utf8'));
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
    return { seguidores: [], seguidos: [] };
}

function requireUserIds(req, res, next) {
    if (!/^\d{1,10}$/.test(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Identificador de usuario inválido.' });
    }
    next();
}

function setFollowing(id, idSeguidor, following) {
    const user = readFollowers(id);
    const alreadyFollowing = user.seguidores.some(value => String(value) === idSeguidor);
    if (following === undefined) {
        return { siguiendo: alreadyFollowing, cantidadSeguidores: user.seguidores.length };
    }
    const viewer = readFollowers(idSeguidor);
    function updatedList(ids, member) {
        const unique = ids.filter(value => String(value) !== member);
        if (following) unique.push(member);
        return unique;
    }
    const followers = updatedList(user.seguidores, idSeguidor);
    const followed = updatedList(viewer.seguidos, id);
    fs.writeFileSync(followerPath(id), JSON.stringify({ ...user, seguidores: followers }));
    try {
        fs.writeFileSync(followerPath(idSeguidor), JSON.stringify({ ...viewer, seguidos: followed }));
    } catch (error) {
        fs.writeFileSync(followerPath(id), JSON.stringify(user));
        throw error;
    }
    return { siguiendo: following, cantidadSeguidores: followers.length };
}

function countFollowers(req, res) {
    const data = readFollowers(req.params.id);
    res.json({ cantidadSeguidores: data.seguidores.length, cantidadSeguidos: data.seguidos.length });
}

for (const router of [app, nodeRouter]) {
    router.post('/cantidadSeguidores/:id', requireUserIds, countFollowers);
}

app.use(handleMulterErrors);
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 413) return res.status(413).json({ error: 'La solicitud es demasiado grande.' });
    if (error.status === 400) return res.status(400).json({ error: 'Solicitud inválida.' });
    console.error('Error inesperado en Node:', error.message);
    res.status(500).json({ error: 'Error interno del servidor.' });
});

if (require.main === module) {
    initializeAccountTables().then(() => {
        app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
    }).catch(error => {
        console.error('Error al preparar las tablas de cuenta:', error.message);
        process.exitCode = 1;
        return db.end();
    });
}
module.exports = app;
