const db = require('../db');

// Obtener todas las publicaciones
const obtenerPublicaciones = async (req, res) => {
    try {
        const [publicaciones] = await db.query(`
            SELECT p.*, u.nombre as autor, u.foto_perfil as autor_foto
            FROM publicacion p
            LEFT JOIN usuario u ON p.id_autor = u.id
            LEFT JOIN publicacion_tag pt ON p.id = pt.publicacion_id
            LEFT JOIN tag t ON pt.tag_id = t.id
            GROUP BY p.id
            ORDER BY p.id DESC
        `);

        // Procesar los resultados para convertir el string de tags en un array
        const publicacionesConTags = publicaciones.map(pub => ({
            ...pub,
            tags: pub.tags ? pub.tags.split(',').filter(tag => tag) : []
        }));

        res.json(publicacionesConTags);
    } catch (error) {
        console.error('Error al obtener publicaciones:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error al obtener publicaciones'
        });
    }
};

// Obtener una publicación por ID
const obtenerPublicacionPorId = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Obtener la publicación con información del autor y tags
        const [publicaciones] = await db.query(`
            SELECT p.*, u.nombre as autor, u.foto_perfil as autor_foto,
                   GROUP_CONCAT(DISTINCT t.nombre) as tags
            FROM publicacion p
            LEFT JOIN usuario u ON p.id_autor = u.id
            LEFT JOIN publicacion_tag pt ON p.id = pt.publicacion_id
            LEFT JOIN tag t ON pt.tag_id = t.id
            WHERE p.id = ?
            GROUP BY p.id
        `, [id]);
        
        if (publicaciones.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Publicación no encontrada'
            });
        }
        
        const publicacion = publicaciones[0];
        
        // Convertir el string de tags en un array
        publicacion.tags = publicacion.tags ? publicacion.tags.split(',').filter(tag => tag) : [];
        
        // Si hay un archivo, incluirlo en la respuesta
        if (publicacion.archivo) {
            publicacion.archivos = [{
                ruta: publicacion.archivo,
                nombre_archivo: publicacion.archivo.split('/').pop()
            }];
        } else {
            publicacion.archivos = [];
        }
        
        res.json(publicacion);
    } catch (error) {
        console.error('Error al obtener la publicación:', error);
        res.status(500).json({
            success: false,
            message: 'Error al obtener la publicación'
        });
    }
};

module.exports = { obtenerPublicaciones, obtenerPublicacionPorId };
