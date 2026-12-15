# Despliegue de la API en Dokploy

Esta guía explica cómo desplegar la API de **Agéndate** (`api/`) en un VPS con **Dokploy** usando la rama `dokploy`.

---

## 1. Crear la base de datos PostgreSQL en Dokploy

1. En tu proyecto de Dokploy, pulsa **Create Service → Database → PostgreSQL**.
2. Usa imagen `postgres:16-alpine` (o la versión 16 por defecto), define nombre de base de datos (por ejemplo `eventos`), usuario y contraseña, y pulsa **Deploy**.
3. Copia la **Internal Connection URL** que genera Dokploy (tendrá el formato `postgres://usuario:clave@nombre-servicio-postgres:5432/eventos`).

---

## 2. Crear la aplicación de la API en Dokploy

1. En el mismo proyecto de Dokploy, pulsa **Create Service → Application**.
2. En **Provider → GitHub**, selecciona el repositorio `Examen-Transversal-Movil` y la rama **`dokploy`**.
3. En **Build Type**, selecciona **Dockerfile**:
   - Con configuración por defecto: **Build Path** `/` y **Dockerfile** `Dockerfile`.
   - *(Alternativa)*: también funciona con **Build Path** `/api` y **Dockerfile** `Dockerfile`.
4. En **Domains**, agrega tu dominio o subdominio con HTTPS activado (Let's Encrypt), por ejemplo `https://api.tudominio.com`, apuntando al **Container Port `3000`**.

---

## 3. Variables de entorno en Dokploy (pestaña Environment)

Configura estas variables (sin secretos reales en el repositorio):

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=true

# URL interna del PostgreSQL creado en Dokploy
DATABASE_URL=postgres://usuario:clave@servicio-postgres:5432/eventos

# Genera valores aleatorios seguros:
# JWT_SECRET: mínimo 32 caracteres
# TOKEN_ENCRYPTION_KEY: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
JWT_SECRET=reemplaza-con-un-secreto-de-al-menos-32-caracteres
JWT_EXPIRES_IN=7d
TOKEN_ENCRYPTION_KEY=reemplaza-con-32-bytes-en-base64

# Dominio público de la API y orígenes permitidos para la web (sin "*")
PUBLIC_BASE_URL=https://api.tudominio.com
CORS_ORIGIN=https://api.tudominio.com,http://localhost:8081
AUTH_RATE_LIMIT_MAX=10

# En producción deben permanecer desactivados (assertConfig los bloquea en true)
ENABLE_PLAN_TOGGLE=false
ENABLE_DEV_ENDPOINTS=false

# Push y recordatorios
PUSH_MODE=simulado
EXPO_PUSH_URL=https://exp.host/--/api/v2/push/send
REMINDER_TICK_MS=60000

# Google Calendar (OAuth real)
GOOGLE_CLIENT_ID=tu-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=tu-secreto
GOOGLE_REDIRECT_URI=https://api.tudominio.com/calendars/google/callback

# Outlook Calendar (opcional; vacío = modo demostración)
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
MICROSOFT_REDIRECT_URI=https://api.tudominio.com/calendars/outlook/callback

# Nominatim
NOMINATIM_URL=https://nominatim.openstreetmap.org
NOMINATIM_USER_AGENT=EventosHernandezLuis/1.0 (contacto@tudominio.com)
```

> Al arrancar el contenedor, el `Dockerfile` ejecuta automáticamente `node dist/db/migrate.js` (idempotente) antes de iniciar `node dist/index.js`.
> Si quieres cargar los usuarios y eventos de demostración (`free@eventos.cl` / `premium@eventos.cl`), abre la **Terminal** del contenedor en Dokploy y ejecuta una sola vez:
> ```bash
> npm run seed:prod
> ```

---

## 4. Actualizar Google Cloud Console y la app móvil

1. En **Google Cloud Console → Google Auth Platform → Clientes → Agendate Local**, agrega en **URIs de redireccionamiento autorizados**:
   `https://api.tudominio.com/calendars/google/callback`
2. En el `.env` de la raíz de tu proyecto Expo, apunta a tu VPS con `https://` y `wss://`:
   ```env
   EXPO_PUBLIC_API_URL=https://api.tudominio.com
   EXPO_PUBLIC_WS_URL=wss://api.tudominio.com/realtime
   ```
3. Verifica salud de la API entrando a `https://api.tudominio.com/health` (debe responder `{"status":"ok",...}`).
