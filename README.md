# Desigbay · PFC-k8s

Proyecto final de grado. Desigbay permite crear perfiles, publicar diseños con una portada y un archivo, añadir etiquetas y seguir a otros usuarios.

| Componente | Responsabilidad |
| --- | --- |
| Nginx | Sirve el frontend HTML/CSS/JavaScript y enruta las peticiones del navegador. |
| Spring Boot | Gestiona el registro, la consulta y actualización de usuarios, las etiquetas y su API de publicaciones. |
| Node.js | Gestiona el feed, las publicaciones desde el navegador, los perfiles públicos, los archivos y los seguidores. |
| MySQL | Base de datos compartida por Spring Boot y Node.js. |

## Arranque y parada en Windows

Desde PowerShell, en la raíz del proyecto:

```powershell
.\desigbay.cmd
.\desigbay.cmd Detener
```

Al arrancar, el script comprueba Docker y Compose. Si falta Docker, ofrece instalar Docker Desktop con WinGet y preparar WSL 2 cuando haga falta. Si Windows pide reiniciar tras la instalación, vuelve a ejecutar el script después del reinicio. Docker compila y ejecuta Java, Node.js, Nginx y MySQL en contenedores.

El script crea `.env` con contraseñas aleatorias si falta, espera a que arranquen los cuatro servicios y muestra la URL. La ventana queda abierta con un menú. Pulsa `1` y confirma con `sí` para detener el proyecto, o pulsa `0` para salir del menú y dejarlo funcionando. La parada conserva la base de datos, los archivos y los seguidores. También puedes usar `Detener` desde otra terminal.

- `.\desigbay.cmd -Puerto 8090` cambia el puerto para ese arranque.
- `.\desigbay.cmd -Reconstruir` reconstruye las imágenes tras cambiar el código.
- `.\desigbay.cmd -SinMenu` arranca el proyecto y vuelve a la terminal sin mostrar el menú.
- `.\desigbay.cmd -RedLocal` publica el frontend en la IPv4 de la interfaz con puerta de enlace, para acceder desde otros equipos de la red. Usa una red de confianza, ya que el inicio de sesión heredado compara la contraseña en el navegador.

## Configuración

Ejecuta los comandos desde la raíz. Si todavía no tienes un `.env`, créalo a partir de [`.env.example`](.env.example) y cambia las dos contraseñas de MySQL por valores locales propios.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Compose y Kubernetes leen el mismo archivo. Escribe una entrada `CLAVE=valor` por línea, sin comillas, y utiliza contraseñas alfanuméricas para evitar diferencias de interpretación entre ambos. Git ignora `.env`.

- `MYSQL_HOST`, `MYSQL_PORT` y `MYSQL_DATABASE` definen la conexión de ambas API a MySQL. Conserva `mysql:3306` si usas la base incluida.
- `SPRING_UPSTREAM` y `NODE_UPSTREAM` definen los destinos internos de Nginx en formato `host:puerto`.
- Nginx genera `/config.js` al arrancar. `PUBLIC_SPRING_BASE` y `PUBLIC_NODE_BASE` valen `/api` y `/node` por defecto. Conserva estos valores para usar Nginx como entrada común. Para una API en otro origen, indica su URL completa con el prefijo correspondiente y añade el origen del frontend a `APP_CORS_ORIGINS`.
- `PUBLIC_ICONS_CSS_URL` permite cambiar la hoja de estilos de los iconos de la página de publicación.
- `FRONTEND_PORT` controla el puerto local publicado por Compose.
- `FRONTEND_BIND_ADDRESS` controla la IP de escucha al ejecutar Compose directamente. Su valor predeterminado es `127.0.0.1`.

## Docker Compose

```powershell
docker compose --env-file .env -f apps/docker-compose.yml up --build --wait
```

Abre [Desigbay en localhost](http://localhost:8080) o usa el puerto definido en `FRONTEND_PORT`. Los puertos de MySQL y de las API quedan en la red de Compose. La compilación de la imagen Java genera el JAR mediante Maven.

Puedes comprobar los cuatro servicios desde el mismo puerto de entrada.

```powershell
docker compose --env-file .env -f apps/docker-compose.yml ps
curl.exe -fsS http://localhost:8080/config.js
curl.exe -fsS http://localhost:8080/api/tags
curl.exe -fsS http://localhost:8080/node/health
curl.exe -fsS http://localhost:8080/node/publicaciones
```

Para detenerlos y conservar la base, los archivos y los seguidores, usa `docker compose --env-file .env -f apps/docker-compose.yml down`.

## Kubernetes con Minikube

Usa el contexto de Minikube y carga las mismas imágenes que construye Compose.

```powershell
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

Abre [Desigbay en localhost](http://localhost:8080). Kustomize crea el Secret con los valores de `.env` y monta el mismo SQL de inicialización que usa Compose. Para aplicar cambios de código tras volver a construir y cargar las imágenes locales, reinicia los tres deployments de aplicación con `kubectl --context minikube rollout restart deployment/frontend deployment/nodejs-app deployment/springboot-app`.

El [Ingress opcional](infra/k8s/ingress/ingress.yaml) mantiene el host `pfc.local`. Habilita el controlador con `minikube addons enable ingress`, aplica el manifiesto con `kubectl --context minikube apply -f infra/k8s/ingress/ingress.yaml` y apunta el nombre local a la dirección del controlador. Si ya tenías desplegado el Ingress anterior `nodejs-ingress`, elimínalo para que Nginx del frontend reciba también el tráfico de archivos.

### Datos existentes

MySQL ejecuta [el SQL de inicialización](apps/db/init.sql) al crear un volumen vacío. Incluye la estructura y etiquetas iniciales. Las cuentas se crean en la pantalla de registro. Para reutilizar un volumen previo, conserva en `.env` el nombre de la base y las credenciales de ese volumen. El Compose antiguo usaba un esquema distinto. Si reutilizas sus datos, exporta la base antes de migrar las tablas al esquema compartido. Los volúmenes de Compose y los PVC de Minikube almacenan sus propios datos.

El despliegue de Minikube admite acceso mediante port-forward. El detalle de publicación carga el diseño correspondiente al identificador de la URL.

[Web original del proyecto](https://desigbay.es/)
