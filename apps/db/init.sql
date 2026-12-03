CREATE TABLE IF NOT EXISTS usuario (
    id INT NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(50) NOT NULL,
    email VARCHAR(50) NOT NULL,
    password VARCHAR(100) NOT NULL,
    foto_perfil VARCHAR(255) NOT NULL DEFAULT '',
    foto_banner VARCHAR(255) NOT NULL DEFAULT '',
    NPublicaciones INT NOT NULL DEFAULT 0,
    primera_vez BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS publicacion (
    id BIGINT NOT NULL AUTO_INCREMENT,
    id_autor INT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    titulo VARCHAR(255) NOT NULL,
    descripcion LONGTEXT NOT NULL,
    archivo VARCHAR(255) NOT NULL DEFAULT '',
    imagen_portada VARCHAR(255),
    PRIMARY KEY (id),
    CONSTRAINT fk_publicacion_autor FOREIGN KEY (id_autor) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tag (
    id BIGINT NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(100) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tag_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS publicacion_tag (
    publicacion_id BIGINT NOT NULL,
    tag_id BIGINT NOT NULL,
    PRIMARY KEY (publicacion_id, tag_id),
    CONSTRAINT fk_publicacion_tag_publicacion FOREIGN KEY (publicacion_id) REFERENCES publicacion (id) ON DELETE CASCADE,
    CONSTRAINT fk_publicacion_tag_tag FOREIGN KEY (tag_id) REFERENCES tag (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS archivo (
    id BIGINT NOT NULL AUTO_INCREMENT,
    publicacion_id BIGINT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    url VARCHAR(255) NOT NULL,
    tipo VARCHAR(255),
    PRIMARY KEY (id),
    CONSTRAINT fk_archivo_publicacion FOREIGN KEY (publicacion_id) REFERENCES publicacion (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO tag (nombre) VALUES
    ('tecnologia'), ('programacion'), ('java'), ('spring'), ('desarrollo'),
    ('web'), ('backend'), ('frontend'), ('docker'), ('kubernetes');
