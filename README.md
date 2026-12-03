<div align="center">
  <img src="./apps/frontend-app/dist/img/desigbay.svg" width="104" height="104" alt="Logo de Desigbay">
  <h1>Desigbay</h1>
  <p>Una galería para publicar, descubrir y compartir diseños web.</p>
  <p><strong>Proyecto final de grado</strong> · Docker Compose · Kubernetes</p>
  <p>
    <a href="#funciones">Funciones</a> ·
    <a href="#arranque-rápido-en-windows">Arranque en Windows</a> ·
    <a href="#despliegue-con-docker-compose">Docker Compose</a> ·
    <a href="#despliegue-en-kubernetes-con-minikube">Kubernetes</a>
  </p>
</div>

---

## Qué es Desigbay

Desigbay es una plataforma para compartir y descubrir diseños, componentes, animaciones y otros recursos web. Cada publicación tiene su propia página con portada, descripción, autor, etiquetas y un archivo descargable.

Este fue **mi proyecto final de grado**. En su momento dejé en GitHub una versión incompleta. Retomé el código y corregí la configuración y la comunicación entre el frontend, las API y la base de datos para que el proyecto se pueda arrancar y utilizar desde este repositorio.

## Funciones

- **Publicar y descubrir diseños.** Sube un archivo con su portada, título, descripción y etiquetas. Explora las publicaciones recientes, abre su página de detalle o descarga el archivo.
- **Buscar en tiempo real.** El buscador sugiere coincidencias por título, usuario o etiqueta. Al pulsar una etiqueta puedes explorar las publicaciones que la usan.
- **Crear un perfil.** Regístrate, configura tu foto y banner, y consulta tus publicaciones. Puedes seguir a otros usuarios y dejar de seguirlos desde su perfil.
- **Guardar favoritos.** Marca o desmarca publicaciones con la estrella de las tarjetas. En tu perfil puedes alternar entre **Mis publicaciones** y **Favoritos**.

## Cómo funciona

<table>
  <thead>
    <tr><th>Componente</th><th>Responsabilidad</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Frontend y Nginx</strong></td><td>Sirven la interfaz HTML, CSS y JavaScript y ofrecen una entrada común para la aplicación y las API.</td></tr>
    <tr><td><strong>Spring Boot</strong></td><td>Gestiona el registro y las consultas de su API de publicaciones y etiquetas bajo <code>/api</code>.</td></tr>
    <tr><td><strong>Node.js</strong></td><td>Gestiona las sesiones, búsquedas, publicaciones, subidas, perfiles públicos, seguimiento y favoritos bajo <code>/node</code>.</td></tr>
    <tr><td><strong>MySQL</strong></td><td>Almacena las cuentas, publicaciones, etiquetas, sesiones y favoritos. Las API comparten la misma base de datos.</td></tr>
  </tbody>
</table>

## Arranque rápido en Windows

Clona el repositorio y ejecuta el script desde PowerShell o desde el CMD:

```powershell
git clone https://github.com/ISDaniel-DEV/PFC-k8s.git
cd PFC-k8s
.\desigbay.cmd
```

El script comprueba Docker y Compose. Si faltan, ofrece instalar Docker Desktop mediante WinGet y preparar WSL 2 si hace falta. Si Windows pide reiniciar, ejecuta el script de nuevo después del reinicio. En el primer arranque crea `.env` con contraseñas aleatorias si el archivo aún no existe.

Cuando los servicios están listos, el script muestra la URL y deja la consola abierta. Pulsa **1** y confirma con **sí** para detener Desigbay. Pulsa **0** para salir del menú y dejarlo funcionando. La parada conserva los datos.

| Comando | Uso |
| --- | --- |
| `.\desigbay.cmd Detener` | Detener el proyecto desde otra terminal. |
| `.\desigbay.cmd -Puerto 8090` | Cambiar el puerto para ese arranque. |
| `.\desigbay.cmd -Reconstruir` | Reconstruir las imágenes tras modificar el código. |
| `.\desigbay.cmd -SinMenu` | Arrancar y devolver el control a la terminal. |
| `.\desigbay.cmd -RedLocal` | Escuchar en la IPv4 de la red local y mostrar la URL para otros dispositivos. |

## Despliegue con Docker Compose

**Requisitos:** Git, Docker con contenedores Linux y el complemento Docker Compose. Las imágenes incluyen los entornos de Java, Node.js, Nginx y MySQL.

Si aún no tienes un `.env`, copia [`.env.example`](.env.example). En PowerShell puedes usar `if (!(Test-Path .env)) { Copy-Item .env.example .env }`. Cambia `MYSQL_PASSWORD` y `MYSQL_ROOT_PASSWORD` por contraseñas propias antes de arrancar una base nueva. Git ignora `.env`.

```bash
git clone https://github.com/ISDaniel-DEV/PFC-k8s.git
cd PFC-k8s
test -f .env || cp .env.example .env
# Edita .env con tus credenciales locales antes de continuar.
docker compose --env-file .env -f apps/docker-compose.yml up --build --wait
```

Abre [Desigbay en localhost](http://localhost:8080). Si cambiaste `FRONTEND_PORT`, abre el puerto que elegiste. Registra una cuenta desde la web para publicar, seguir usuarios o guardar favoritos.

```bash
# Ver el estado de los servicios
docker compose --env-file .env -f apps/docker-compose.yml ps

# Comprobar el acceso a ambas API por Nginx
curl -fsS http://localhost:8080/api/tags
curl -fsS http://localhost:8080/node/health

# Detener el proyecto y conservar los datos
docker compose --env-file .env -f apps/docker-compose.yml down
```

<details>
<summary><strong>Variables de entorno y datos persistentes</strong></summary>

| Variables | Qué configuran |
| --- | --- |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER` y las contraseñas | La conexión de las API con MySQL. Conserva `mysql:3306` si usas la base incluida. |
| `SPRING_UPSTREAM`, `NODE_UPSTREAM` | Los destinos internos de Nginx en formato `host:puerto`. |
| `PUBLIC_SPRING_BASE`, `PUBLIC_NODE_BASE` | Los prefijos públicos. Conserva `/api` y `/node` para que las peticiones del navegador usen el mismo origen. |
| `FRONTEND_PORT`, `FRONTEND_BIND_ADDRESS` | El puerto de Compose y la dirección de escucha. De forma predeterminada es `127.0.0.1:8080`. |
| `APP_CORS_ORIGINS`, `PUBLIC_ICONS_CSS_URL` | Orígenes autorizados para llamadas directas y URL de la hoja de estilos de iconos. |

MySQL ejecuta [el SQL de inicialización](apps/db/init.sql) al crear un volumen vacío. Compose conserva la base, los archivos y los datos de seguimiento en volúmenes separados. Para reutilizar un volumen de esta versión, conserva el nombre de la base y sus credenciales en `.env`. Si vienes del Compose original, exporta la base antes de migrar sus tablas al esquema actual.

</details>

## Despliegue en Kubernetes con Minikube

**Requisitos:** Docker con Compose, Minikube y `kubectl`. Ejecuta los comandos desde la raíz y prepara primero el mismo `.env` descrito en la sección de Compose. Escribe una entrada `CLAVE=valor` por línea, sin comillas, para que ambos entornos lean los valores igual.

```bash
minikube start
docker compose --env-file .env -f apps/docker-compose.yml build
minikube image load pfc-frontend:local
minikube image load pfc-nodejs:local
minikube image load pfc-springboot:local

kubectl --context minikube apply -k .
kubectl --context minikube rollout status deployment/frontend --timeout=180s
kubectl --context minikube rollout status deployment/springboot-app --timeout=180s
kubectl --context minikube rollout status deployment/nodejs-app --timeout=180s
kubectl --context minikube port-forward svc/frontend 8080:80
```

Abre [Desigbay en localhost](http://localhost:8080) mientras el `port-forward` esté activo. Si Compose ya ocupa ese puerto, usa `8081:80` y abre el puerto 8081. Para cerrar el acceso desde tu equipo, pulsa **Ctrl+C**. Para parar Minikube conservando el clúster y sus volúmenes, ejecuta `minikube stop`.

[Kustomize](kustomization.yaml) genera un Secret a partir de `.env` y monta el SQL de inicialización de MySQL. Los volúmenes persistentes de Minikube son independientes de los de Compose. Para aplicar cambios de código, reconstruye y vuelve a cargar las imágenes y ejecuta:

```bash
kubectl --context minikube rollout restart deployment/frontend deployment/springboot-app deployment/nodejs-app
```

El [Ingress opcional](infra/k8s/ingress/ingress.yaml) usa el host `pfc.local`. Habilita el controlador con `minikube addons enable ingress`, aplica el manifiesto con `kubectl --context minikube apply -f infra/k8s/ingress/ingress.yaml` y configura la resolución local de `pfc.local` hacia la dirección del controlador.

[Web original del proyecto](https://desigbay.es/)
