# PDF -> Word backend (Node + LibreOffice)

Este servicio convierte archivos PDF a DOCX usando LibreOffice (soffice/libreoffice) mediante una API simple en Express.

## Estado
- Servidor: `server.js` (Express, recibe `multipart/form-data` en `/convert`, campo `file`).
- Dockerfile incluido (imagen con LibreOffice preinstalada).

## Requisitos
- Node 18+ (para ejecutar localmente)
- LibreOffice instalado (`soffice` o `libreoffice`) si ejecutas localmente
- Docker si prefieres evitar instalar LibreOffice localmente

## Instalación y ejecución

Ejecutar localmente (requiere LibreOffice local):

```bash
cd /home/carlos/ToolhubBackend
npm install
npm start
```

El servicio escuchará en `http://localhost:3000` por defecto.

Ejecutar con Docker (no requiere LibreOffice local):

```bash
cd /home/carlos/ToolhubBackend
docker build -t pdf2docx-backend .
docker run --rm -p 3000:3000 pdf2docx-backend
```

## Endpoint
- `POST /convert` — campo `file` (multipart/form-data). Devuelve el `.docx` convertido como descarga.
- `GET /` — información básica de la API.

### Ejemplo con curl

```bash
curl -F "file=@/ruta/a/ejemplo.pdf" http://localhost:3000/convert --output resultado.docx
```

## Integración con tu frontend React

- El servidor ya habilita CORS.
- Envía un `FormData` con el archivo en el campo `file` y recibe un `blob` para descarga.

Ejemplo simple (fetch) — ver `frontend/uploadExample.js`:

- Consejo: maneja errores, límites de tamaño y muestra progreso si el archivo es grande.

## Despliegue rápido con Docker

Se incluye un `Dockerfile` y `docker-compose.yml` para facilitar un despliegue rápido en staging.

Construir y ejecutar con Docker (local):

```bash
cd /home/carlos/ToolhubBackend
docker build -t images-to-pdf:latest .
docker run --rm -p 3000:3000 --name images-to-pdf images-to-pdf:latest
```

O usando docker-compose:

```bash
docker-compose up --build
```

El contenedor expone el endpoint `/health` para comprobaciones de estado.

Nota: el contenedor usa un usuario no-root y monta `./uploads` si quieres inspeccionar archivos temporales.

## Nueva arquitectura: separando API y worker

Para evitar bloquear el servidor y para escalar mejor, el proyecto ahora separa el "enqueue" (API) del proceso de conversión (worker):

- `server.js` ahora acepta el archivo en `/convert` y crea un "job" (un archivo JSON en `jobs/pending/`). Devuelve un `jobId` y una `statusUrl`.
- `worker.js` es un proceso separado que vigila `jobs/pending`, procesa trabajos (ejecuta LibreOffice), y escribe resultados en `jobs/done` o `jobs/error`.
- Endpoints nuevos:
	- `POST /convert` — encola la conversión y devuelve `{ jobId, statusUrl, downloadUrl }`.
	- `GET /status/:id` — devuelve el JSON del job (status: pending/processing/done/error).
	- `GET /download/:id` — descarga el `.docx` si el job ya está en `done`.

Esta aproximación no requiere Redis u otros servicios externos y es fácil de ejecutar localmente.

## Cómo ejecutar

1) Instala dependencias:

```bash
cd /home/carlos/ToolhubBackend
npm install
```

2) Ejecutar el API (backend):

```bash
npm start
```

3) Ejecutar el worker (en otra terminal):

```bash
npm run worker
```

4) (Opcional) ejecutar ambos con una herramienta como `concurrently` (instálala si la necesitas):

```bash
npm install -D concurrently
npm run start:all
```

## Flujo desde el frontend

1. El frontend `POST /convert` con `FormData` -> recibe `jobId`.
2. El frontend consulta `GET /status/:jobId` cada 1-2s hasta que `status` sea `done` o `error`.
3. Si `done`, el frontend redirige a `GET /download/:jobId` para la descarga o usa fetch para obtener el blob.

## Notas
- Puedes cambiar la implementación del worker para usar una API externa en lugar de LibreOffice editando `worker.js` (por ejemplo, llamar a un servicio que devuelva un docx).
- Para producción deberías usar una cola real (Redis/Bull, RabbitMQ) y almacenamiento persistente (S3) si tienes muchos archivos o múltiples instancias.

## Notas de seguridad y límites
- El servidor actual admite archivos hasta 50MB (configurable). Ajusta `multer` y el tiempo de conversión si es necesario.
- Validar el tipo MIME si quieres más seguridad.
- Considera escanear archivos por malware si el servicio será público.
- LibreOffice puede consumir recursos (CPU, RAM) para archivos grandes o muchas solicitudes simultáneas. Para producción, agrega cola de trabajos y límites concurrentes.

## Alternativas
- Usar APIs comerciales (por ejemplo, Aspose, Cloudmersive) si necesitas alta fidelidad o soporte a gran escala.

## Siguientes pasos sugeridos
- Añadir tests automatizados y un script que suba un PDF de ejemplo y verifique la respuesta.
- Integrar en tu frontend React (ejemplo incluido) y añadir UI/UX para subida y descarga.
