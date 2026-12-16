# Brief: Aplicación móvil de gestión de eventos y actividades

## 0. Cómo usar este brief

Este documento es autosuficiente. Se puede entregar de dos maneras:

- **Todo en uno:** pasarle el archivo completo al agente con la instrucción: "Lee el brief completo y constrúyelo siguiendo las Fases 1 a 6 en orden. Al terminar cada fase corre los comandos de su sección 13 y no pases a la siguiente si algo falla."
- **Por fases:** pasar el archivo y pedir una sola fase por vez: "Ejecuta solo la Fase N del brief. No adelantes trabajo de otras fases." Cada fase termina con `npx tsc --noEmit` y `npx jest` en verde (app y `api/`) y un commit.

Antes de empezar, copiar este archivo a `docs/brief.md` dentro del proyecto nuevo, para que el agente lo tenga en el repositorio.

Si el agente se queda sin contexto, basta con decirle qué fase terminó y cuál sigue. Las secciones 1 a 12 son la referencia común; la sección 13 es el plan de trabajo.

---

## 1. Objetivo

Construir desde cero la **Aplicación Móvil de Gestión de Eventos y Actividades**: una app Expo / React Native con TypeScript y una API propia en Express + PostgreSQL, que permita:

1. Crear, editar, eliminar, listar y filtrar eventos, cambiar su estado y confirmar asistencia (RSVP).
2. Recibir notificaciones push y recordatorios según la cercanía del evento.
3. Sincronizar eventos con Google Calendar y Outlook Calendar, e importar eventos desde esos calendarios o desde un archivo `.ics`.
4. Cumplir medidas de accesibilidad y usabilidad (lectores de pantalla, teclado, escalado de fuente, contraste).
5. Guardar datos en el dispositivo (modo sin conexión) y sincronizarlos en tiempo real entre varios dispositivos del mismo usuario.
6. Autenticar usuarios, con planes `free` y `premium` y un perfil completo.
7. Consumir APIs externas (ubicación y mapa, recomendaciones de eventos similares) y compartir eventos en redes sociales.
8. Tener pruebas automatizadas de funcionalidad, seguridad y accesibilidad, con auditorías periódicas.

El proyecto parte de cero, pero **hereda el stack, las convenciones y los controles de seguridad del proyecto EVU1** (sección 2 y 3). No hay que explicar ni documentar esa herencia en el README.

---

## 2. Reglas del proyecto

1. **Idioma:** todo texto visible (UI, mensajes de error de la API, notificaciones, documentos, comentarios largos, mensajes de commit opcionales) va en español natural y claro, tuteando al usuario. Los identificadores de código (variables, funciones, tipos) van en inglés o en el español corto que ya usa EVU1 (`titulo`, `descripcion`, `fechaLimite`). Un solo criterio por concepto, no mezclar.
2. **Errores de la API:** siempre `{ "error": "mensaje en español" }`. Para casos que la app debe distinguir se agrega `"codigo"` (por ejemplo `PREMIUM_REQUERIDO`, `CONFLICTO_VERSION`). El 500 devuelve solo `{ "error": "Error interno del servidor" }`, sin stack ni rutas.
3. **Un solo lugar para los textos de la app:** `src/constants/messages.ts` (como en EVU1), agrupados por área (`AUTH_MESSAGES`, `EVENT_MESSAGES`, `SYNC_MESSAGES`, `NOTIFICATION_MESSAGES`, `CALENDAR_MESSAGES`, `A11Y_LABELS`).
4. **Local primero:** toda acción del usuario sobre un evento se guarda al instante en AsyncStorage y la UI no espera a la red (patrón de EVU1: `storage.ts` + `queue.ts` + `sync.ts`).
5. **Ids:** la API usa `SERIAL` (enteros), igual que EVU1. En la app cada evento tiene `id` local (string) y `remoteId` (number) una vez sincronizado. Para que un reintento no duplique, cada creación envía un `clientId` (UUID v4) y la API lo trata como idempotente.
6. **Fechas:** en la API y en el almacenamiento, ISO 8601 en UTC (`TIMESTAMPTZ`). En pantalla, formato chileno `DD-MM-AAAA HH:mm` con `Intl.DateTimeFormat('es-CL')` y zona del dispositivo; la zona por defecto de preferencias es `America/Santiago`.
7. **Validación manual en el controlador** (sin librerías de esquemas), con funciones pequeñas tipo `readPhotoUri` de EVU1 que devuelven el valor o `{ error }`. Las consultas siempre van parametrizadas (`$1, $2…`).
8. **Dependencias:** instalar las de Expo con `npx expo install <paquete>` (fija la versión compatible con el SDK). Las de la API con `npm install`. No usar `--force` ni `--legacy-peer-deps`. No bajar Expo ni Jest para arreglar `npm audit`.
9. **Nada de secretos en el repo.** Solo `.env.example` con valores de ejemplo. El `.env` real va en `.gitignore`.
10. **No inventar APIs de Expo:** si una función de un paquete no existe en la versión instalada, consultar la documentación de ese SDK o el código en `node_modules` antes de escribir el uso. Verificar siempre con `npx tsc --noEmit`.
11. **Commits:** uno por fase como mínimo, mensaje en español o inglés corto, como en EVU1.
12. **Cobertura obligatoria:** ningún requisito de la sección 16 puede quedar sin implementación y sin al menos una prueba.

---

## 3. Stack

Misma base que EVU1 (versiones tomadas de su `package.json`). Si `npx expo install` propone una versión distinta compatible con el SDK, usar la que propone.

### 3.1 App (raíz del proyecto)

| Necesidad | Herramienta |
|---|---|
| Framework | `expo ~58.0.x`, `react 19.3.0`, `react-native 0.88.0` |
| Lenguaje | TypeScript `~6.0.3`, `strict: true`, `tsconfig` que extiende `expo/tsconfig.base` y excluye `api` |
| UI | `react-native-paper ^5.15.3` (Material Design 3, `MD3LightTheme` personalizado), `@expo/vector-icons` |
| Navegación | `@react-navigation/native ^7`, `@react-navigation/native-stack ^7`, `@react-navigation/bottom-tabs ^7` |
| Seguridad de sesión | `expo-secure-store` (único lugar del JWT) |
| Almacenamiento local | `@react-native-async-storage/async-storage 2.2.0` |
| Red | `@react-native-community/netinfo 12.0.1` |
| Notificaciones | `expo-notifications`, `expo-device`, `expo-constants` |
| Archivos `.ics` | `expo-document-picker` (importar), `expo-file-system` y `expo-sharing` (exportar) |
| OAuth de calendarios | `expo-web-browser` y `expo-linking` (el intercambio del código lo hace la API) |
| Fechas | `@react-native-community/datetimepicker 9.2.1` |
| Compartir | `Share` de React Native + `Linking` |
| Pruebas | `jest ~30.5.2`, `jest-expo ~58.0.x`, `@testing-library/react-native ^14`, `@types/jest 30` |
| Scripts de auditoría | `tsx` (devDependency) para `scripts/a11y-audit.ts` |

### 3.2 API (carpeta `api/`)

| Necesidad | Herramienta |
|---|---|
| Servidor | Node.js 24, `express ^5.3.0`, TypeScript `^5.9.3` (como EVU1), `module: commonjs`, `target: ES2022`, `strict` |
| Base de datos | PostgreSQL 16, `pg ^8` con `Pool` (`src/db/pool.ts`) |
| Autenticación | `jsonwebtoken ^9` (siempre `algorithms: ['HS256']`), `bcrypt ^6` |
| Endurecimiento | `helmet ^8`, `cors ^2` con lista blanca, `express-rate-limit ^8`, `express.json({ limit: '50kb' })` |
| Tiempo real | `ws ^8` + `@types/ws` (WebSocket autenticado) |
| Configuración | `dotenv ^18` con `quiet: true` |
| HTTP saliente | `fetch` nativo de Node con `AbortController` y timeout (sin axios) |
| Desarrollo | `tsx` (`npm run dev` con `tsx watch`) |
| Pruebas | `jest ^30.5.2`, `ts-jest ^29.4.15`, `supertest ^7.3.1`, `@types/supertest`, `maxWorkers: 1` |

Scripts de `api/package.json`: `dev`, `build`, `start`, `test`, `audit` (`npm audit --audit-level=high`), `security:test` (`jest --testPathPatterns=security`), `migrate`, `seed`.

Scripts de la app: `start`, `android`, `ios`, `web`, `test`, `audit`, `security:test` (`jest --testPathPatterns=security`), `a11y:test` (`jest --testPathPatterns=a11y`), `a11y:audit` (`tsx scripts/a11y-audit.ts`).

Configuración de Jest de la app (igual a EVU1): preset `jest-expo`, `setupFiles: ['<rootDir>/jest.setup.js']`, `testPathIgnorePatterns: ['/node_modules/', '/api/']`. En la API: preset `ts-jest`, `testEnvironment: node`, `maxWorkers: 1`, `setupFiles` con `jest.setup.js`.

### 3.3 Base de datos local para desarrollo y pruebas

```
docker run -d --name eventos-pg -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16-alpine
```

Las pruebas de la API usan `postgres://postgres:postgres@localhost:5433/eventos_test` y la base se crea sola si no existe (función `ensureTestDatabase()` de EVU1 en cada archivo de prueba que toque la BD; extraerla a `api/__tests__/helpers/db.ts` para no repetirla). En CI el servicio usa el puerto 5432.

---

## 4. Estructura del proyecto

Nombre de la carpeta: `EXAMEN_EVENTOS_HERNANDEZ_LUIS/`. Slug de Expo `eventos-hernandez-luis`, esquema de enlaces profundos `eventos` (`"scheme": "eventos"` en `app.json`).

```
EXAMEN_EVENTOS_HERNANDEZ_LUIS/
├── App.tsx
├── app.json
├── index.ts
├── jest.setup.js
├── package.json
├── tsconfig.json
├── .env.example
├── readme.md
├── scripts/
│   └── a11y-audit.ts
├── docs/
│   ├── brief.md                       # este brief
│   ├── pruebas-usabilidad.md
│   ├── auditoria-seguridad.md
│   ├── auditoria-accesibilidad.md
│   └── guia-demo.md                   # cómo probar push, calendarios y tiempo real en local
├── .github/
│   ├── dependabot.yml
│   └── workflows/security-and-a11y.yml
├── src/
│   ├── a11y/
│   │   ├── contrast.ts                # ratio WCAG, pares de colores del tema
│   │   ├── announce.ts                # AccessibilityInfo.announceForAccessibility + región viva
│   │   └── useKeyboardShortcuts.ts    # atajos (solo web / teclado externo)
│   ├── components/
│   │   ├── AppText.tsx                # Text de Paper con maxFontSizeMultiplier
│   │   ├── AppButton.tsx              # área táctil >= 44x44, foco visible
│   │   ├── EventCard.tsx
│   │   ├── StatusChip.tsx
│   │   ├── RsvpSelector.tsx
│   │   ├── SyncBanner.tsx             # estado de conexión y pendientes
│   │   ├── EmptyState.tsx
│   │   ├── LiveRegion.tsx             # avisos dinámicos (accessibilityLiveRegion)
│   │   ├── ShareSheet.tsx
│   │   └── SimilarEvents.tsx
│   ├── constants/messages.ts
│   ├── context/
│   │   ├── AuthContext.tsx
│   │   ├── EventsContext.tsx
│   │   ├── PreferencesContext.tsx     # preferencias de notificación y accesibilidad
│   │   └── RealtimeContext.tsx
│   ├── screens/
│   │   ├── LoginScreen.tsx
│   │   ├── RegisterScreen.tsx
│   │   ├── ForgotPasswordScreen.tsx
│   │   ├── ResetPasswordScreen.tsx
│   │   ├── EventListScreen.tsx        # pestaña "Mis eventos" (filtros, búsqueda)
│   │   ├── ExploreScreen.tsx          # pestaña "Explorar" (eventos públicos publicados)
│   │   ├── EventDetailScreen.tsx      # RSVP, estado, compartir, mapa, similares, calendarios
│   │   ├── EventFormScreen.tsx        # crear y editar
│   │   ├── NotificationsScreen.tsx    # centro de notificaciones
│   │   ├── CalendarsScreen.tsx        # conectar Google / Outlook, importar, exportar .ics
│   │   └── ProfileScreen.tsx          # perfil, plan, preferencias, accesibilidad
│   ├── services/
│   │   ├── api.ts                     # fetch con timeout, Bearer, 401 -> cierre de sesión
│   │   ├── auth.ts
│   │   ├── session.ts                 # SecureStore + claves por usuario
│   │   ├── storage.ts                 # events:{userId}
│   │   ├── queue.ts                   # queue:{userId}
│   │   ├── sync.ts                    # processQueue, reconciliación
│   │   ├── merge.ts                   # mezcla local/remoto y conflictos
│   │   ├── network.ts                 # NetInfo
│   │   ├── realtime.ts                # cliente WebSocket con reconexión
│   │   ├── notifications.ts           # permisos, canales, registro de token, handler
│   │   ├── reminders.ts               # programación local y cancelación
│   │   ├── calendars.ts               # conexiones, sync, importación, .ics
│   │   ├── geo.ts                     # búsqueda de ubicación y enlaces de mapa
│   │   ├── recommendations.ts         # similares (remoto + motor local)
│   │   ├── share.ts                   # plantillas y enlaces
│   │   ├── dates.ts
│   │   └── preferences.ts
│   ├── theme/theme.ts                 # tema normal y de alto contraste
│   └── types/
│       ├── Event.ts
│       ├── Preferences.ts
│       └── navigation.ts
├── __tests__/                         # ver sección 12
└── api/
    ├── package.json
    ├── tsconfig.json
    ├── jest.setup.js
    ├── .env.example
    ├── src/
    │   ├── app.ts
    │   ├── index.ts                   # assertConfig, app.listen, WebSocket y planificador
    │   ├── config.ts
    │   ├── db/ (pool.ts, migrate.ts, schema.sql, seed.ts)
    │   ├── middleware/ (requireAuth.ts, rateLimit.ts, requirePremium.ts)
    │   ├── routes/ (auth, users, events, attendance, devices, notifications, calendars, geo, public, dev)
    │   ├── controllers/
    │   ├── repository/ (users, passwordResets, events, attendance, devices, notifications, preferences, calendarConnections, calendarLinks, geoCache)
    │   ├── services/
    │   │   ├── eventStatus.ts         # matriz de transiciones
    │   │   ├── reminderScheduler.ts   # runReminderTick(now) + setInterval
    │   │   ├── notificationDispatcher.ts
    │   │   ├── push/ (expoPushClient.ts, simulatedPushClient.ts, index.ts)
    │   │   ├── calendar/
    │   │   │   ├── types.ts           # interfaz CalendarProvider
    │   │   │   ├── googleProvider.ts
    │   │   │   ├── outlookProvider.ts
    │   │   │   ├── sandboxProvider.ts
    │   │   │   ├── registry.ts        # elige real o sandbox según .env
    │   │   │   ├── calendarSync.ts    # exportar, importar, sin duplicados
    │   │   │   ├── ics.ts             # generar y leer iCalendar
    │   │   │   ├── tokenCrypto.ts     # AES-256-GCM
    │   │   │   └── retry.ts           # withRetry
    │   │   ├── geo/ (nominatim.ts)
    │   │   ├── recommendations.ts
    │   │   └── realtime/ (hub.ts, server.ts)
    │   └── types/
    └── __tests__/                     # ver sección 12
```

---

## 5. Variables de entorno

**API (`api/.env.example`):**

```
PORT=3000
DATABASE_URL=postgres://postgres:postgres@localhost:5433/eventos
JWT_SECRET=cambia-esto-por-un-secreto-de-al-menos-32-caracteres
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:8081
AUTH_RATE_LIMIT_MAX=10
PUBLIC_BASE_URL=http://localhost:3000

# Planes y utilidades de demo (nunca activar en producción)
ENABLE_PLAN_TOGGLE=true
ENABLE_DEV_ENDPOINTS=true

# Push: "simulado" no llama a Expo (registra en consola y en la tabla notifications); "expo" envía de verdad
PUSH_MODE=simulado
EXPO_PUSH_URL=https://exp.host/--/api/v2/push/send
EXPO_ACCESS_TOKEN=
REMINDER_TICK_MS=60000

# Calendarios: si faltan las credenciales de un proveedor, ese proveedor usa el modo sandbox
TOKEN_ENCRYPTION_KEY=cambia-esto-por-32-bytes-en-base64
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/calendars/google/callback
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
MICROSOFT_REDIRECT_URI=http://localhost:3000/calendars/outlook/callback

# APIs externas
NOMINATIM_URL=https://nominatim.openstreetmap.org
NOMINATIM_USER_AGENT=EventosHernandezLuis/1.0 (+https://github.com/LuisHC32/Examen-Transversal-Movil)
NOMINATIM_EMAIL=
RECOMMENDATIONS_URL=
```

**App (`.env.example`):**

```
# IP de la red local del computador. En el celular no uses localhost.
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000
EXPO_PUBLIC_WS_URL=ws://192.168.1.10:3000/realtime
```

Reglas de `assertConfig()` (extiende la de EVU1): `JWT_SECRET` obligatorio, ≥ 32 caracteres y distinto de los valores de ejemplo; `CORS_ORIGIN` sin `*` y obligatorio en producción; en producción `ENABLE_PLAN_TOGGLE` y `ENABLE_DEV_ENDPOINTS` deben ser `false` o faltar, `TOKEN_ENCRYPTION_KEY` debe decodificar a 32 bytes, y `PUSH_MODE` solo puede ser `simulado` o `expo`. Si `PUSH_MODE=expo` y no hay `EXPO_PUSH_URL`, falla al arrancar. Fuera de `NODE_ENV=test`, si `NOMINATIM_USER_AGENT` o `NOMINATIM_EMAIL` conservan un dominio de ejemplo (`example.com`, etc.), emite una advertencia con `console.warn`.

---

## 6. Modelo de datos (`api/src/db/schema.sql`)

`migrate.ts` de EVU1 separa el archivo por `;` y ejecuta cada sentencia. Por eso el esquema **no puede usar bloques `DO $$`, funciones ni triggers con `;` internos ni `;` dentro de textos**. Todo `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` / `ALTER TABLE … ADD COLUMN IF NOT EXISTS` para que `migrate` sea idempotente. `updated_at` se actualiza desde el repositorio, no con triggers.

```sql
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(80)  NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,
  plan          VARCHAR(10)  NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used       BOOLEAN NOT NULL DEFAULT false,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS events (
  id            SERIAL PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id     UUID,
  titulo        VARCHAR(120) NOT NULL CHECK (titulo <> ''),
  descripcion   TEXT NOT NULL DEFAULT '' CHECK (char_length(descripcion) <= 2000),
  categoria     VARCHAR(40) NOT NULL DEFAULT 'general',
  etiquetas     TEXT[] NOT NULL DEFAULT '{}',
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ NOT NULL,
  zona_horaria  VARCHAR(60) NOT NULL DEFAULT 'America/Santiago',
  lugar         VARCHAR(200),
  latitude      DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90),
  longitude     DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180),
  estado        VARCHAR(12) NOT NULL DEFAULT 'borrador'
                CHECK (estado IN ('borrador', 'publicado', 'en_curso', 'suspendido', 'cancelado', 'finalizado')),
  visibilidad   VARCHAR(10) NOT NULL DEFAULT 'privado' CHECK (visibilidad IN ('privado', 'publico')),
  cupo          INTEGER CHECK (cupo IS NULL OR cupo > 0),
  provider      VARCHAR(10) CHECK (provider IN ('google', 'outlook', 'ics')),
  external_id   VARCHAR(300),
  version       INTEGER NOT NULL DEFAULT 1,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK ((provider IS NULL) = (external_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_events_owner ON events(owner_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_public ON events(visibilidad, estado, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_updated ON events(updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_client ON events(owner_id, client_id) WHERE client_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_external ON events(owner_id, provider, external_id) WHERE provider IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS attendances (
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  estado     VARCHAR(12) NOT NULL CHECK (estado IN ('asistire', 'quizas', 'no_asistire')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_attendances_user ON attendances(user_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id               INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_activado         BOOLEAN NOT NULL DEFAULT true,
  canal_recordatorios   BOOLEAN NOT NULL DEFAULT true,
  canal_cambios_estado  BOOLEAN NOT NULL DEFAULT true,
  recordatorios_min     INTEGER[] NOT NULL DEFAULT '{60}',
  silencio_desde        VARCHAR(5),
  silencio_hasta        VARCHAR(5),
  zona_horaria          VARCHAR(60) NOT NULL DEFAULT 'America/Santiago',
  alto_contraste        BOOLEAN NOT NULL DEFAULT false,
  escala_texto          VARCHAR(10) NOT NULL DEFAULT 'normal' CHECK (escala_texto IN ('normal', 'grande', 'muy_grande')),
  reducir_movimiento    BOOLEAN NOT NULL DEFAULT false,
  atajos_teclado        BOOLEAN NOT NULL DEFAULT true,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_reminders (
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutos     INTEGER[] NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS device_tokens (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expo_push_token  TEXT NOT NULL UNIQUE,
  device_id        VARCHAR(100) NOT NULL,
  plataforma       VARCHAR(10) NOT NULL CHECK (plataforma IN ('android', 'ios', 'web')),
  nombre           VARCHAR(100),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id      INTEGER REFERENCES events(id) ON DELETE CASCADE,
  tipo          VARCHAR(20) NOT NULL CHECK (tipo IN ('recordatorio', 'cambio_estado', 'prueba')),
  titulo        VARCHAR(120) NOT NULL,
  cuerpo        VARCHAR(300) NOT NULL,
  dedupe_key    VARCHAR(160) NOT NULL,
  leida         BOOLEAN NOT NULL DEFAULT false,
  push_estado   VARCHAR(12) NOT NULL DEFAULT 'pendiente'
                CHECK (push_estado IN ('pendiente', 'enviada', 'error', 'diferida', 'omitida')),
  push_intentos INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS calendar_connections (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider           VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  modo               VARCHAR(10) NOT NULL CHECK (modo IN ('real', 'sandbox')),
  cuenta             VARCHAR(160),
  access_token_enc   TEXT,
  refresh_token_enc  TEXT,
  expires_at         TIMESTAMPTZ,
  auto_sync          BOOLEAN NOT NULL DEFAULT false,
  last_sync_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS calendar_links (
  id            SERIAL PRIMARY KEY,
  event_id      INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  external_id   VARCHAR(300) NOT NULL,
  etag          VARCHAR(200),
  sync_estado   VARCHAR(10) NOT NULL DEFAULT 'ok' CHECK (sync_estado IN ('ok', 'error', 'pendiente')),
  ultimo_error  VARCHAR(300),
  intentos      INTEGER NOT NULL DEFAULT 0,
  synced_at     TIMESTAMPTZ,
  UNIQUE (event_id, user_id, provider),
  UNIQUE (user_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS sandbox_calendar_events (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider     VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  external_id  VARCHAR(300) NOT NULL,
  titulo       VARCHAR(200) NOT NULL,
  descripcion  TEXT NOT NULL DEFAULT '',
  lugar        VARCHAR(200),
  starts_at    TIMESTAMPTZ NOT NULL,
  ends_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS geo_cache (
  clave       VARCHAR(300) PRIMARY KEY,
  respuesta   JSONB NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL
);
```

Notas del modelo:

- `events.deleted_at` (borrado lógico) permite que los otros dispositivos reciban la eliminación en la reconciliación. Todas las consultas normales filtran `deleted_at IS NULL`.
- `events.version` sube en 1 con cada cambio y es la base del control de conflictos (sección 7.6).
- `events.provider` + `external_id` identifican un evento importado de Google, Outlook o `.ics`; el índice único parcial `uq_events_external` evita duplicados al importar.
- `notifications.dedupe_key` + `UNIQUE (user_id, dedupe_key)` garantiza que un recordatorio o aviso de estado se cree una sola vez, aunque el planificador corra dos veces o haya dos procesos.
- `calendar_links` une un evento propio con su copia en el calendario externo (exportación) para actualizar y borrar la copia correcta.
- El valor mínimo de `recordatorios_min` es 5 y el máximo 10080 (7 días); se valida en el controlador.

---

## 7. Reglas de negocio

### 7.1 Estados del evento

Matriz de transiciones (`api/src/services/eventStatus.ts`, función pura `canTransition(desde, hacia)`):

| Desde \ Hacia | borrador | publicado | en_curso | suspendido | cancelado | finalizado |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| borrador | — | sí | no | no | sí | no |
| publicado | sí | — | sí | sí | sí | sí |
| en_curso | no | no | — | sí | sí | sí |
| suspendido | no | sí | sí | — | sí | no |
| cancelado | no | no | no | no | — | no |
| finalizado | no | no | no | no | no | — |

- `suspendido` representa un evento pausado que puede editarse y reanudarse (`publicado` o `en_curso`, o cancelarse). No es un estado final; no permite volver a `borrador` ni pasar directo a `finalizado`.
- **Regla de tiempo:** pasar a `finalizado` solo se permite si el evento ya empezó (`now >= startsAt`); pasar a `en_curso` solo desde 60 minutos antes del inicio (`EN_CURSO_ANTICIPACION_MIN`, configurable). Si no se cumple, responde `409 { error: "<motivo claro>", codigo: "TRANSICION_INVALIDA" }`.
- Volver de `publicado` a `borrador` solo si no hay asistentes confirmados (si los hay, 409 con mensaje claro).
- `cancelado` y `finalizado` son finales: el evento queda de solo lectura (no se edita, solo se elimina).
- Transición inválida: `409 { error: "No se puede pasar de «publicado» a «borrador»", codigo: "TRANSICION_INVALIDA" }`.
- `PUT/PATCH /events/:id` **no** puede cambiar `estado` (ignorarlo no es válido: responder 400 si viene). El estado solo cambia con `POST /events/:id/status`.
- Cada cambio de estado emite `event.status_changed` por tiempo real y crea notificaciones (sección 7.4).

### 7.2 Visibilidad y permisos (aislamiento por usuario)

| Acción | Quién puede |
|---|---|
| Ver un evento `privado` | Solo el dueño (otro usuario recibe 404) |
| Ver un evento `publico` | El dueño; los demás solo si está `publicado`, `en_curso`, `suspendido` o `finalizado` |
| Editar, cambiar estado, eliminar, ver lista de asistentes | Solo el dueño (otro usuario: 404, nunca 403, para no revelar existencia) |
| RSVP | Cualquier usuario autenticado sobre un evento que puede ver y que esté `publicado` o `en_curso` (el dueño también puede confirmar el suyo); un evento `suspendido` sigue visible pero rechaza nuevas confirmaciones con `409` |
| Ver sus notificaciones, dispositivos, preferencias, conexiones de calendario | Solo el propio usuario |

- `ambito=mios`: eventos donde `owner_id = userId`. `ambito=asistire`: eventos con RSVP del usuario en `asistire` o `quizas` (incluyendo `suspendido`). `ambito=explorar`: eventos `publico` en estado `publicado`, `en_curso` o `suspendido` (estos últimos con insignia "Suspendido" y sin nuevos RSVP).
- Un cupo lleno rechaza nuevos `asistire` con 409 `CUPO_LLENO` (los `quizas` y `no_asistire` no cuentan para el cupo).
- Al cancelar o suspender un evento, las asistencias se conservan (para avisar) pero ya no se permiten nuevas confirmaciones de RSVP (sí se permite quitar la asistencia existente).

### 7.3 Planes `free` y `premium`

Middleware `requirePremium`: responde `403 { error: "Esta función es solo para el plan premium.", codigo: "PREMIUM_REQUERIDO" }`.

| Función | free | premium |
|---|---|---|
| Crear y gestionar eventos, RSVP, push, compartir | Sí | Sí |
| Recordatorios por evento y preferencias | 1 antelación (selección única; enviar más de 1 responde `403 PREMIUM_REQUERIDO`) | Sin límite de antelaciones simultáneas (ej. 24 h, 1 h, 15 min) |
| Calendarios conectados | 1 proveedor, sincronización manual | Google y Outlook a la vez, **sincronización automática** al crear, editar o eliminar |
| Exportar `.ics` | Un evento a la vez | **Exportación masiva** de todos sus eventos |
| Recomendaciones de eventos similares | Hasta 3 | Hasta 10, con motivos detallados y fuente externa si está configurada |

Cambio de plan para pruebas y demo: `PUT /users/me/plan { plan: "free" | "premium" }` funciona **solo** si `ENABLE_PLAN_TOGGLE=true` y `NODE_ENV !== 'production'`; si no, 404. En la app, `ProfileScreen` muestra el interruptor "Activar plan premium (modo demo)" únicamente cuando la API respondió que el cambio está habilitado (`GET /users/me/profile` devuelve `capacidades.cambioPlanDemo`). Al bajar de `premium` a `free` se desactiva `auto_sync` y se conservan las antelaciones recortándolas únicamente a la más cercana (menor cantidad de minutos); lo mismo hace la migración idempotente para cuentas `free` que tuvieran varias antelaciones guardadas.

### 7.4 Notificaciones y recordatorios

**Tipos:** `recordatorio` (por cercanía) y `cambio_estado` (publicado, en curso, suspendido, cancelado, finalizado, y cambios de fecha u hora relevantes). Cada tipo respeta su canal en `user_preferences`.

**Destinatarios del cambio de estado:** asistentes con RSVP `asistire` o `quizas` y el dueño, excepto quien hizo el cambio. **Destinatarios de recordatorio:** el dueño y los asistentes con `asistire` o `quizas` de eventos `publicado` o `en_curso` aún no iniciados (excluye `borrador`, `suspendido`, `cancelado` y `finalizado`).

**Antelación:** minutos antes del inicio. Valor por evento (`event_reminders`) si existe; si no, el de `user_preferences.recordatorios_min` (por defecto 60). Los usuarios `free` solo pueden guardar 1 antelación (más de 1 responde `403 PREMIUM_REQUERIDO`) y ante valores heredados siempre se aplica la más cercana (menor minutos). Opciones sugeridas en la UI: 24 h (1440), 1 h (60), 15 min (15), además de un campo libre de 5 a 10080 minutos.

**Planificador (`reminderScheduler.ts`):**

```ts
export async function runReminderTick(opts?: { now?: Date; push?: PushClient }): Promise<{ creadas: number; enviadas: number }>;
export function startReminderScheduler(intervalMs?: number): () => void; // devuelve la función para detenerlo
```

1. Cada `REMINDER_TICK_MS` (60 000 por defecto) busca, para cada par (evento, usuario destinatario, antelación), los casos donde `starts_at - minutos <= now < starts_at` (ventana de gracia hasta el inicio, para no perder recordatorios si el servidor estuvo caído).
2. El texto del recordatorio se arma siempre con el tiempo **real** restante en la zona horaria del usuario (`"en 50 minutos"`, `"en 1 hora"`, `"en 2 horas"`, `"mañana a las HH:mm"`, `"el DD-MM a las HH:mm"`). Si varias antelaciones están vencidas simultáneamente, se envía solo la más cercana y las restantes se insertan con `push_estado = 'omitida'` para que no salgan después, manteniendo el formato exacto de `dedupe_key = "recordatorio:{eventId}:{minutos}:{epochSegundosDeStartsAt}"` y `ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`. Solo si la inserción devuelve fila se envía el push. Si el evento cambia de fecha, el `dedupe_key` cambia y el recordatorio se vuelve a generar.
3. El envío usa `PushClient` (interfaz) con dos implementaciones: `ExpoPushClient` (POST a `EXPO_PUSH_URL` en lotes de hasta 100, cabecera `Authorization: Bearer EXPO_ACCESS_TOKEN` si existe, lee los tickets y marca `DeviceNotRegistered` borrando ese token de `device_tokens`) y `SimulatedPushClient` (registra en memoria para las pruebas y en consola, sin datos sensibles).
4. Horas de silencio (`silencio_desde` / `silencio_hasta` en `HH:mm`, en la zona del usuario, pueden cruzar medianoche): si el instante cae dentro, `push_estado = 'diferida'` y se envía en el primer tick fuera del silencio si el evento aún no empezó; si ya empezó pasa a `omitida`. La notificación sigue visible en el centro de notificaciones.
5. Los push `error` se reintentan en ticks posteriores hasta 3 intentos (`push_intentos`).
6. Se respeta `push_activado = false`: se crea la notificación en el centro pero `push_estado = 'omitida'`.
7. Carga útil del push: `{ title, body, data: { tipo, eventId, dedupeKey }, channelId: 'recordatorios' | 'cambios_estado', sound: 'default' }`. Sin datos personales de otros usuarios.

**Programación local en la app (`reminders.ts`):** además del push, la app programa recordatorios locales con `Notifications.scheduleNotificationAsync` (trigger por fecha) para los eventos próximos del usuario, de modo que funcionen sin conexión. Los identificadores se guardan en AsyncStorage (`reminders:{userId}`), se cancelan y reprograman al editar, cambiar de estado, cambiar de fecha, eliminar o cambiar preferencias, y se limpian al cerrar sesión. Para no duplicar con el push del servidor, el manejador de notificaciones (`setNotificationHandler`) ignora cualquier notificación cuyo `data.dedupeKey` ya se mostró (conjunto en memoria y en AsyncStorage con tope de 200 claves) y cancela la local equivalente cuando llega el push. La clave local usa el mismo formato que la del servidor.

**Registro de dispositivo:** al iniciar sesión, la app pide permiso, crea los canales de Android (`recordatorios` y `cambios_estado`, importancia alta, vibración), obtiene el `ExpoPushToken` (`Notifications.getExpoPushTokenAsync({ projectId })` con el `projectId` de `Constants.expoConfig?.extra?.eas?.projectId`) y llama a `POST /devices`. Al cerrar sesión llama a `DELETE /devices/:deviceId`. Si no es un dispositivo físico, no hay permiso o no hay `projectId`, la app sigue funcionando con recordatorios locales y muestra un aviso claro (no un error).

> Nota para la demo: las notificaciones push remotas requieren una *development build* en Android (Expo Go no las soporta en los SDK recientes). En Expo Go y en la web la app usa notificaciones locales y el centro de notificaciones; `PUSH_MODE=simulado` permite probar todo el flujo del servidor sin credenciales. Dejarlo escrito en `docs/guia-demo.md`.

### 7.5 Calendarios externos

**Interfaz (`calendar/types.ts`):**

```ts
export type ExternalEvent = {
  externalId: string; titulo: string; descripcion: string; lugar: string | null;
  startsAt: string; endsAt: string; etag?: string;
};
export interface CalendarProvider {
  readonly nombre: 'google' | 'outlook';
  readonly modo: 'real' | 'sandbox';
  getAuthUrl(state: string): string | null;                       // null en sandbox
  exchangeCode(code: string): Promise<ProviderTokens>;            // lanza en sandbox
  listEvents(conn: ConnectionContext, desde: Date, hasta: Date): Promise<ExternalEvent[]>;
  createEvent(conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent>;
  updateEvent(conn: ConnectionContext, externalId: string, e: ExternalEventInput): Promise<ExternalEvent>;
  deleteEvent(conn: ConnectionContext, externalId: string): Promise<void>;
}
```

- **GoogleProvider:** OAuth 2.0 (autorización en `https://accounts.google.com/o/oauth2/v2/auth` con `access_type=offline`, `prompt=consent`, scope `https://www.googleapis.com/auth/calendar.events`; canje y refresco en `https://oauth2.googleapis.com/token`) y REST de Calendar API v3 (`https://www.googleapis.com/calendar/v3/calendars/primary/events`).
- **OutlookProvider:** OAuth 2.0 de Microsoft identity platform (`https://login.microsoftonline.com/common/oauth2/v2.0/authorize` y `/token`, scopes `Calendars.ReadWrite offline_access User.Read`) y Microsoft Graph (`https://graph.microsoft.com/v1.0/me/events` y `/me/calendarView`).
- **SandboxProvider:** misma interfaz sobre la tabla `sandbox_calendar_events`. Al "conectar" en sandbox se siembran 3 eventos externos de ejemplo (idempotente por `external_id`) para poder probar la importación sin cuentas reales. Es un modo funcional y documentado, no un mock de pruebas.
- **Registro (`registry.ts`):** para cada proveedor, si existen `CLIENT_ID`, `CLIENT_SECRET` y `REDIRECT_URI` en el entorno usa el adaptador real; si no, el sandbox. `GET /calendars/connections` informa el `modo` de cada proveedor para que la UI lo muestre ("Conectado en modo demostración").
- **Flujo OAuth real:** `POST /calendars/:provider/connect` devuelve `{ modo: 'real', authUrl }` con un `state` firmado (HS256, `sub` = userId, `provider`, vence en 10 min, un solo uso). La app abre la URL con `WebBrowser.openAuthSessionAsync`. El `redirect_uri` apunta a la API (`GET /calendars/:provider/callback`, ruta pública, valida el `state`, canjea el código, guarda los tokens cifrados y responde una página HTML mínima en español "Cuenta conectada. Ya puedes volver a la aplicación." con escape de cualquier valor). Al volver, la app consulta `GET /calendars/connections`. Los tokens nunca llegan a la app.
- **Tokens en reposo:** AES-256-GCM con `TOKEN_ENCRYPTION_KEY` (`tokenCrypto.ts`, IV aleatorio por valor, formato `iv:tag:cifrado` en base64). Nunca se registran ni se devuelven.
- **Reintentos (`retry.ts`):** `withRetry(fn, { intentos: 3, baseMs: 500, sleep })` con retroceso exponencial y jitter; reintenta errores de red, timeouts (10 s), 429 (respetando `Retry-After`) y 5xx; no reintenta otros 4xx. Un 401 del proveedor intenta una vez refrescar el token. `sleep` es inyectable para que las pruebas no esperen. Si se agotan los intentos, el `calendar_link` queda en `sync_estado = 'error'` con `ultimo_error` legible, la API responde `502 { error: "No se pudo sincronizar con Google Calendar. Inténtalo más tarde.", codigo: "PROVEEDOR_NO_DISPONIBLE" }` (para sincronización manual) y el planificador reintenta los enlaces en error o pendientes en cada tick (máximo 5 intentos).
- **Exportar (sincronizar hacia el calendario):** para cada evento propio (no eliminado, no importado desde ese mismo proveedor) crea o actualiza la copia usando `calendar_links`. Evento `cancelado` elimina o marca la copia como cancelada; evento eliminado borra la copia; evento `suspendido` conserva la copia externa sin borrarla. Es idempotente: sincronizar dos veces no duplica.
- **Importar:** `POST /calendars/:provider/import { desde, hasta }` (rango máximo 366 días, máximo 500 eventos). Cada evento externo se guarda en `events` con `provider` y `external_id`, estado `publicado`, visibilidad `privado`. Si ya existe (mismo `owner_id + provider + external_id`) se **actualiza** si cambió el `etag` o los datos, y no se crea otro. Un evento que ya es copia exportada por la propia app (existe en `calendar_links` con ese `external_id`) se omite para no volver a importarlo. Respuesta: `{ creados, actualizados, omitidos, errores }`.
- **Auto-sync premium:** al crear, editar, cambiar estado o eliminar un evento propio, si el usuario es premium y tiene conexiones con `auto_sync = true`, se encola la sincronización de ese evento sin bloquear la respuesta (la respuesta HTTP no espera al proveedor). Si el usuario baja a `free` deja de ejecutarse.
- **.ics (`ics.ts`, sin librerías externas, RFC 5545):** generar `VCALENDAR` (`PRODID:-//Eventos Hernandez Luis//ES`, `VERSION:2.0`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`) con un `VEVENT` por evento: `UID:evento-{id}@eventos-hernandez-luis` (o el `external_id` si es importado), `DTSTAMP`, `DTSTART` y `DTEND` en UTC con `Z`, `SUMMARY`, `DESCRIPTION`, `LOCATION`, `GEO` si hay coordenadas, `CATEGORIES`, `STATUS` (`TENTATIVE` borrador y suspendido, `CONFIRMED` publicado/en curso/finalizado, `CANCELLED` cancelado) y un `VALARM` por antelación configurada. Escape de `\`, `;`, `,` y saltos de línea; pliegue de líneas a 75 octetos; saltos `\r\n`. Leer: desplegar líneas, des-escapar, soportar `DTSTART` en UTC, en hora local flotante, `VALUE=DATE` (todo el día → 00:00 a 23:59 de la zona del usuario) y `TZID` de zonas IANA (usando `Intl.DateTimeFormat` para calcular el desfase). `RRULE` no se expande: se importa solo la primera ocurrencia y se cuenta en `omitidos` con motivo `"recurrencia no soportada"`. Máximo 500 eventos y 512 KB por archivo (ruta `POST /calendars/import/ics` con `express.text({ type: 'text/calendar', limit: '512kb' })` propio; el límite global sigue en 50 kb). Un `UID` repetido dentro del mismo archivo o ya importado no crea duplicados (`provider = 'ics'`, `external_id = UID`).

### 7.6 Almacenamiento local, cola y conflictos

- **Claves por usuario** (como EVU1): `events:{userId}`, `queue:{userId}`, `reminders:{userId}`, `cursor:{userId}` (última marca de sincronización), `geo:{userId}:…` (caché de ubicaciones) y `similar:{userId}:{eventId}`. Sin sesión activa `storageKey()` lanza error. Cerrar sesión no borra los datos del usuario (se conservan los pendientes), pero sí borra token, usuario y programación de recordatorios.
- **Cola de mutaciones (`queue.ts`):** operaciones `create`, `update`, `delete`, `status` y `attendance` con `opId`, `eventId` local, `payload`, `baseVersion`, `createdAt` e `intentos`. Reglas de EVU1: compactar (un `update` sobre un `create` pendiente reemplaza su payload; un `delete` de algo que nunca llegó a la API borra sus operaciones), enviar en orden y de a una, una sola ejecución a la vez (`withStorage`), los 4xx salen de la cola y se registran sin datos sensibles, los errores de red y 5xx detienen el proceso y se reintenta al reconectar, al abrir la app, al volver a primer plano y tras iniciar sesión.
- **Reintentos con retroceso:** además de reintentar al reconectar, una operación fallida por 5xx o 429 reintenta con espera 2 s, 4 s, 8 s… hasta 60 s mientras la app está en primer plano, y tras 8 intentos se marca `bloqueada` y se muestra en el banner con botón "Reintentar".
- **Detección de conectividad:** `network.ts` con `@react-native-community/netinfo` (patrón EVU1: `isOnline`, `setOnline`, `subscribeOnline`, `listenNetInfo`).
- **Resolución de conflictos al reconectar:** cada evento remoto trae `version`. Cada `update` en cola guarda la `baseVersion` con la que se editó. La API acepta `baseVersion` en `PUT/PATCH`; si no coincide con la versión actual responde `409 { codigo: "CONFLICTO_VERSION", actual: <evento> }`. La app resuelve automáticamente así: (1) se aplica el cambio local sobre los campos que el usuario modificó (la regla de EVU1: **lo pendiente local gana** en esos campos) y el resto de campos toma el valor remoto; (2) se reintenta una vez con la versión nueva; (3) si el evento remoto está `cancelado` o `finalizado`, o fue eliminado, el cambio local se descarta y se avisa al usuario con un mensaje claro ("El evento cambió en otro dispositivo; se conservó la versión del servidor"). El cambio de `estado` nunca se pisa: el servidor decide por la matriz de transiciones. La mezcla vive en `services/merge.ts` como funciones puras con pruebas.
- **Reconciliación:** `GET /events/changes?since=<ISO>` devuelve `{ eventos, eliminados, asistencias, ahora }` con todo lo cambiado desde `since` (incluye borrados lógicos y asistencias propias). La app lo usa al abrir, al reconectar el WebSocket y cada vez que se pierde un mensaje (detectado por `seq`). Guarda `ahora` como nuevo cursor.

### 7.7 Tiempo real entre dispositivos

- WebSocket con `ws` en la ruta `/realtime`, montado sobre el mismo servidor HTTP que Express (`index.ts` crea `http.createServer(app)`; `app.ts` sigue exportando `app` para `supertest`). Se exporta `attachRealtime(server)`.
- **Autenticación:** la conexión se abre sin credenciales en la URL (para que el token no quede en logs); el primer mensaje debe ser `{ "type": "auth", "token": "<jwt>" }` en menos de 5 s, verificado con `jwt.verify(..., { algorithms: ['HS256'] })`. Si falla o vence el tiempo, se cierra con código 4401. Mensajes de más de 4 KB o JSON inválido cierran con 4400. Máximo 5 conexiones simultáneas por usuario (la más antigua se cierra con 4409). Tope de 20 mensajes por segundo por conexión.
- **Hub (`hub.ts`):** `Map<userId, Set<WebSocket>>` con `publishToUser(userId, mensaje)`, `publishToUsers(ids, mensaje)`, latidos `ping` cada 30 s y limpieza de conexiones muertas.
- **Eventos del servidor** (sobre `{ type, data, seq, ts }` con `seq` incremental por conexión): `event.created`, `event.updated`, `event.deleted`, `event.status_changed`, `attendance.updated`, `notification.created`. Los reciben **todas las sesiones activas del mismo usuario** (dueño y asistentes involucrados; el dispositivo que originó el cambio también, y lo ignora por `opId`/versión). Nunca se emite a un usuario que no puede ver el evento.
- **Cliente (`realtime.ts`):** reconexión con retroceso exponencial 1 s, 2 s, 4 s… hasta 30 s más jitter (entre 0 y 1 s); solo conecta si hay sesión y red; al abrir pide `/events/changes?since=cursor` para reconciliar; al cerrar sesión cierra el socket sin reconectar; `AppState` en segundo plano pausa y al volver reconecta. Los mensajes recibidos actualizan AsyncStorage y el estado de `EventsContext` y muestran un aviso no intrusivo (Snackbar con región viva) cuando el cambio vino de otro dispositivo.
- **Fallback:** si el WebSocket no logra conectar tras 3 intentos, la app hace sondeo cada 30 s a `/events/changes` mientras la pantalla de eventos esté activa. El banner de sincronización muestra "Tiempo real" / "Sondeo" / "Sin conexión".

### 7.8 APIs externas

- **Ubicación (`GET /geo/search?q=` y `GET /geo/reverse?lat=&lon=`):** proxy de la API a OpenStreetMap Nominatim (`/search?format=jsonv2&addressdetails=1&limit=5&accept-language=es` y `/reverse`). Cumplir la política de uso: cabecera `User-Agent` propia (`NOMINATIM_USER_AGENT`, por defecto `EventosHernandezLuis/1.0 (+https://github.com/LuisHC32/Examen-Transversal-Movil)`), parámetro `email` opcional (`NOMINATIM_EMAIL`), registro con `console.warn` ante respuestas 403 o 429 con su motivo, máximo 1 petición por segundo (cola interna), caché en `geo_cache` (clave normalizada, vigencia 7 días), timeout de 5 s, `q` de 3 a 120 caracteres. Respuesta normalizada `{ resultados: [{ nombre, latitude, longitude }], fuente: 'nominatim' | 'cache' | 'no_disponible' }`. Si Nominatim falla y no hay caché: `200` con `resultados: []` y `fuente: 'no_disponible'`, para que la app siga permitiendo escribir el lugar a mano o ingresar coordenadas. En la app, `geo.ts` guarda también una caché local y `mapLinks(lat, lon, nombre)` devuelve el enlace de OpenStreetMap (`https://www.openstreetmap.org/?mlat=…&mlon=…#map=16/…`) y el esquema `geo:` para abrir la app de mapas con `Linking.openURL`. No se usa un SDK de mapas.
- **Recomendaciones (`GET /events/:id/recomendaciones`):** el motor local puntúa eventos públicos y publicados futuros (distintos del evento, no eliminados): misma `categoria` (+3), Jaccard de `etiquetas` (hasta +3), distancia (Haversine) ≤ 25 km (hasta +2, decrece linealmente), cercanía de fecha dentro de 30 días (hasta +1). Devuelve `{ evento, puntaje, motivos: string[] }` ordenado y limitado según plan. Si `RECOMMENDATIONS_URL` está definida, consulta esa fuente (`GET ?categoria=&lat=&lon=&etiquetas=`, timeout 4 s, respuesta validada campo por campo) y mezcla con el motor local; si falla, usa solo el local sin error visible (`fuente` en la respuesta). Fallback sin conexión en la app: `recommendations.ts` calcula con los eventos guardados en el dispositivo y muestra "Sugerencias con los datos guardados en tu dispositivo".
- **Compartir (`share.ts`):** `buildShareMessage(evento)` arma un resumen estructurado (título, fecha y hora en `DD-MM-AAAA HH:mm`, lugar, enlace). `shareEvent(evento)` usa `Share.share({ title, message, url })` del núcleo de React Native (la hoja nativa incluye todas las redes instaladas). Además `ShareSheet` ofrece accesos directos con plantillas: X (`https://twitter.com/intent/tweet?text=…&url=…`), WhatsApp (`https://wa.me/?text=…`), LinkedIn (`https://www.linkedin.com/sharing/share-offsite/?url=…`) y "Copiar resumen" (`expo-clipboard`). Todos los parámetros con `encodeURIComponent`. Solo se puede compartir un evento `publicado`, `en_curso` o `suspendido` y `publico` con enlace; los privados o borradores solo ofrecen "Copiar resumen". El enlace público es `PUBLIC_BASE_URL/public/eventos/:id`: página HTML mínima en español con metaetiquetas Open Graph, que **escapa todo valor** y expone solo título, fecha, lugar y descripción de eventos `publico` + `publicado`/`en_curso`/`suspendido` (en estado `suspendido` muestra la insignia "Suspendido"; otros estados: 404).

---

## 8. Contrato de la API

Todas las rutas, salvo las marcadas como públicas, usan `requireAuth` (Bearer JWT, algoritmo HS256). Cuerpos en JSON de hasta 50 KB. Ids de ruta validados con la expresión `/^[1-9]\d*$/` (como EVU1).

| Método y ruta | Descripción | Respuestas principales |
|---|---|---|
| `GET /health` (pública) | Estado | 200 |
| `POST /auth/register` (pública) | `{ nombre, email, password }` (contraseña ≥ 8) | 201 `{ token, user }`, 400, 409 |
| `POST /auth/login` (pública, con rate limit) | Mensaje único `Email o contraseña incorrectos` | 200, 401, 429 |
| `GET /auth/me` | Usuario actual con plan | 200, 401 |
| `POST /auth/forgot` (pública, rate limit) | Siempre 200, mensaje genérico | 200, 429 |
| `POST /auth/reset` (pública) | Código de 6 dígitos, vence a los 15 min, 5 intentos | 200, 400 |
| `GET /users/me/profile` | `{ user, plan, capacidades, preferencias, resumen: { eventosCreados, eventosAsistidos } }` | 200 |
| `PATCH /users/me` | Cambiar `nombre` | 200, 400 |
| `GET /PATCH /users/me/preferences` | Notificaciones, silencio, antelaciones, accesibilidad | 200, 400 |
| `PUT /users/me/plan` | Solo con `ENABLE_PLAN_TOGGLE` | 200, 404 |
| `GET /events` | Filtros: `ambito`, `estado`, `categoria`, `etiqueta`, `q` (título y descripción), `desde`, `hasta`, `page` (1), `limit` (20, máx. 50). Respuesta `{ items, total, page, limit }` | 200, 400 |
| `POST /events` | Crear; acepta `clientId`; estado inicial siempre `borrador` | 201, 400 |
| `GET /events/:id` | Detalle (incluye `miAsistencia`, `asistentesConfirmados`) | 200, 404 |
| `PUT /events/:id` y `PATCH /events/:id` | Editar; `baseVersion` opcional | 200, 400, 404, 409 |
| `DELETE /events/:id` | Borrado lógico | 204, 404 |
| `POST /events/:id/status` | `{ estado }` | 200, 400, 404, 409 |
| `PUT /events/:id/attendance` | `{ estado: asistire / quizas / no_asistire }` | 200, 404, 409 |
| `DELETE /events/:id/attendance` | Quitar mi RSVP | 204 |
| `GET /events/:id/attendees` | Solo el dueño | 200, 404 |
| `GET /PUT /events/:id/reminders` | Antelaciones propias del evento (free: 1, premium: hasta 4) | 200, 400, 403 |
| `GET /events/:id/recomendaciones` | Similares | 200, 404 |
| `GET /events/changes?since=` | Reconciliación | 200, 400 |
| `GET /events/:id/export.ics` | `.ics` de un evento | 200 `text/calendar`, 404 |
| `POST /devices` | `{ expoPushToken, deviceId, plataforma, nombre? }` (valida formato `ExponentPushToken[…]` o `ExpoPushToken[…]`) | 200, 400 |
| `DELETE /devices/:deviceId` | Quita el token | 204 |
| `GET /notifications` | Centro de notificaciones (`page`, `soloNoLeidas`) | 200 |
| `PATCH /notifications/:id/read` y `POST /notifications/read-all` | Marcar leídas | 200, 404 |
| `POST /notifications/test` | Envía un push de prueba a los dispositivos del usuario (máx. 5 por hora) | 200 |
| `GET /calendars/connections` | Estado por proveedor (`modo`, `conectado`, `autoSync`, `ultimaSync`) | 200 |
| `POST /calendars/:provider/connect` | `provider` = `google` / `outlook` | 200 `{ modo, authUrl? }`, 403 (free con otro proveedor ya conectado) |
| `GET /calendars/:provider/callback` (pública) | Cierre del OAuth | 200 HTML, 400 |
| `DELETE /calendars/:provider` | Desconectar (borra tokens) | 204 |
| `PATCH /calendars/:provider` | `{ autoSync }` (premium) | 200, 403 |
| `POST /calendars/:provider/sync` | Exportar `{ eventIds? }` | 200 `{ sincronizados, errores }`, 502 |
| `GET /calendars/:provider/events?desde=&hasta=` | Vista previa de eventos externos | 200, 502 |
| `POST /calendars/:provider/import` | `{ desde, hasta }` | 200 `{ creados, actualizados, omitidos, errores }`, 502 |
| `POST /calendars/import/ics` | Cuerpo `text/calendar` | 200 igual que arriba, 400, 413 |
| `GET /calendars/export.ics` | Exportación masiva (premium) | 200, 403 |
| `GET /geo/search` y `GET /geo/reverse` | Nominatim con caché | 200, 400, 429 |
| `GET /public/eventos/:id` (pública) | HTML para compartir | 200, 404 |
| `POST /internal/reminders/run` | Ejecuta `runReminderTick` con `{ now? }`; existe solo si `ENABLE_DEV_ENDPOINTS=true` y no es producción | 200, 404 |
| `WS /realtime` | Tiempo real (sección 7.7) | — |

Rate limit adicional (con `express-rate-limit`, mismo patrón que EVU1): `/auth/login` y `/auth/forgot` (10 por 15 min, configurable con `AUTH_RATE_LIMIT_MAX`), `/geo/*` (60 por minuto por usuario) y `/notifications/test`. `/auth/register`, `/auth/reset` y `/events` no llevan el limitador de login para no romper la suite.

Validaciones de evento (funciones `readXxx` en el controlador): `titulo` texto 1–120; `descripcion` texto ≤ 2000; `categoria` ∈ `general, musica, deporte, cultura, negocios, educacion, comunidad, otro`; `etiquetas` hasta 8, cada una 1–30 caracteres sin espacios al borde; `startsAt` y `endsAt` ISO válidas con fin > inicio y duración ≤ 30 días; `lugar` ≤ 200; coordenadas en rango y siempre en pareja; `cupo` entero positivo ≤ 100000; `visibilidad` ∈ `privado, publico`; `zonaHoraria` debe ser una zona IANA válida (comprobar con `Intl.DateTimeFormat` dentro de `try/catch`). Ignorar o rechazar campos desconocidos como `ownerId`, `owner_id`, `user_id`, `provider`, `externalId`, `version` en `POST/PUT/PATCH` (el dueño siempre es el del token; `provider` y `external_id` solo los fija la importación). Mismo formato de salida en JSON camelCase (`startsAt`, `endsAt`, `zonaHoraria`, `ownerId`, `createdAt`, `updatedAt`…).

---

## 9. La app: pantallas y comportamiento

**Navegación:** sin sesión, stack con Login, Registro, Recuperar contraseña y Nueva contraseña (igual que EVU1). Con sesión, pestañas inferiores (`@react-navigation/bottom-tabs`): **Mis eventos**, **Explorar**, **Notificaciones** (con insignia de no leídas), **Calendarios** y **Perfil**; encima de las pestañas un stack con **Detalle del evento** y **Formulario de evento**. Al iniciar sesión se llama a `GET /auth/me`; sin red se usa el usuario guardado en SecureStore (patrón EVU1).

**Providers en `App.tsx`:** `SafeAreaProvider` → `PreferencesContext` (tema normal o de alto contraste, escala de texto) → `PaperProvider` → `AuthProvider` → `EventsProvider` → `RealtimeProvider`. El `Root` decide entre las pilas de auth y la app.

| Pantalla | Contenido y comportamiento |
|---|---|
| **Mis eventos** | Lista (`FlatList`) de eventos propios y a los que asisto, con `EventCard` (título, fecha, lugar, `StatusChip`, ícono de sincronizado o pendiente). Barra de búsqueda por texto; filtros por estado, categoría y rango de fechas (chips y diálogo); ordenar por fecha. Deslizar hacia abajo para actualizar. Estado vacío con botón "Crear evento". `FAB` "Nuevo evento". Eliminar con diálogo de confirmación y Snackbar "Evento eliminado" con "Deshacer" durante 5 s. |
| **Explorar** | Eventos públicos publicados, en curso o suspendidos (con insignia "Suspendido" y RSVP bloqueado) con filtros y búsqueda; requiere red, y muestra lo último guardado si no hay. RSVP rápido desde la tarjeta. |
| **Detalle del evento** | Todos los datos; acciones según el rol. Dueño: editar, "Cambiar estado" (diálogo con todas las transiciones válidas, deshabilitando con motivo las bloqueadas por regla de tiempo), "Reanudar" para eventos suspendidos, eliminar, ver asistentes, recordatorios del evento, sincronizar con calendario, exportar `.ics`. Todos: `RsvpSelector` (Asistiré / Quizás / No asistiré), compartir, ubicación con "Abrir en el mapa" y coordenadas, "Eventos similares" y "Agregar a mi calendario" (descarga `.ics`). |
| **Formulario de evento** | Título, descripción, categoría, etiquetas, fecha y hora de inicio y fin (`DateTimePicker`), ubicación con búsqueda en `/geo/search` (lista de sugerencias; alternativa: escribir a mano o usar `expo-location` como en EVU1), visibilidad, cupo. Validación en línea con `HelperText` y mensajes en español. Guarda local primero y encola. |
| **Notificaciones** | Centro de notificaciones (lista, marcar leída, "Marcar todas como leídas"). Al tocar una, abre el evento. Botón "Enviar notificación de prueba". Aviso claro cuando falta permiso, con botón "Abrir ajustes" (`Linking.openSettings()`). |
| **Calendarios** | Tarjeta por proveedor (Google, Outlook): estado (no conectado / conectado / modo demostración), botones Conectar, Sincronizar ahora, Importar, Desconectar; interruptor de sincronización automática (premium; en free se muestra bloqueado con el texto "Disponible en el plan premium"). Sección `.ics`: "Importar archivo .ics" (`expo-document-picker` → `POST /calendars/import/ics`), "Exportar todos mis eventos (.ics)" (premium) y exportación individual en el detalle. Resumen del resultado: "3 creados, 1 actualizado, 2 omitidos". |
| **Perfil** | Datos del usuario y plan (insignia `free` / `premium` y lista de beneficios, interruptor demo si está habilitado); contadores de eventos creados y asistidos con acceso directo a cada lista; **Preferencias de notificación** (push activado, canal de recordatorios, canal de cambios de estado, antelaciones, horas de silencio con selector de hora); **Accesibilidad** (alto contraste, tamaño del texto Normal / Grande / Muy grande, reducir movimiento, atajos de teclado); cerrar sesión (con el diálogo de EVU1 si hay pendientes sin red). |

**Indicador de sincronización (`SyncBanner`):** igual criterio que EVU1 (chip o Banner) con los textos: "Sin conexión. Tus cambios se enviarán al reconectar.", "Sincronizando…", "N cambios sincronizados", "Tiempo real activo", "Actualizando por sondeo", y "N cambios bloqueados · Reintentar".

**Mensajes clave (textos exactos, en `messages.ts`):**

| Situación | Texto |
|---|---|
| Guardado sin conexión | "Sin conexión. El evento se guardó en este dispositivo y se sincronizará al volver la conexión." |
| Evento guardado | "Evento guardado" |
| Evento eliminado | "Evento eliminado" |
| Estado cambiado | "El evento ahora está «{estado}»" |
| RSVP | "Confirmaste tu asistencia" / "Marcaste que quizás asistas" / "Indicaste que no asistirás" |
| Sesión vencida | "Tu sesión expiró. Inicia sesión nuevamente." |
| Sin permiso de notificaciones | "Las notificaciones están desactivadas. Actívalas en los ajustes para recibir recordatorios." |
| Conflicto resuelto | "El evento cambió en otro dispositivo; se conservó la versión del servidor." |
| Premium | "Esta función es solo para el plan premium." |
| Calendario sandbox | "Conectado en modo demostración (sin cuenta real)." |
| Proveedor caído | "No se pudo sincronizar con {proveedor}. Lo intentaremos de nuevo." |

---

## 10. Accesibilidad y usabilidad

Objetivo: cumplir WCAG 2.1 nivel AA en lo que aplica a una app móvil y web.

### 10.1 Lectores de pantalla (TalkBack y VoiceOver)

- Todo elemento interactivo (`Pressable`, `TouchableOpacity`, `IconButton`, `FAB`, `Chip` con `onPress`, `Switch`, `Checkbox`) tiene `accessibilityRole` correcto (`button`, `link`, `switch`, `checkbox`, `radio`, `tab`, `header`, `search`…) y `accessibilityLabel` en español; los `IconButton` sin texto siempre llevan etiqueta ("Editar evento", "Eliminar evento", "Compartir evento"…).
- `accessibilityHint` solo donde la acción no es obvia ("Abre el detalle del evento", "Cambia el estado del evento").
- `accessibilityState` refleja el estado real: `selected` (filtros, pestañas, opción de RSVP), `checked` (interruptores), `disabled`, `busy` (sincronizando), `expanded` (menús).
- Cada `EventCard` es un único elemento accesible con etiqueta compuesta: "Concierto de jazz, publicado, sábado 12 de diciembre a las 20:00, Teatro Municipal, asistirás, pendiente de sincronizar". Los íconos decorativos usan `accessible={false}` y `importantForAccessibility="no"`.
- Títulos de pantalla y de sección con `accessibilityRole="header"`. Al entrar a una pantalla, mover el foco al título con `AccessibilityInfo.setAccessibilityFocus` (hook `useFocusOnMount`).
- **Avisos dinámicos:** componente `LiveRegion` con `accessibilityLiveRegion="polite"` (Android) y `aria-live="polite"` (web); además `announceForAccessibility` (iOS) en `a11y/announce.ts`. Se usan para: Snackbars ("Evento guardado"), resultado de sincronización, cambios que llegan en tiempo real, errores de formulario (`assertive`) y llegada de una notificación.
- Los diálogos usan `accessibilityViewIsModal` (iOS) y devuelven el foco al elemento que los abrió.
- Los campos de formulario tienen `label` visible (nunca solo `placeholder`), el error se asocia con `HelperText type="error"` y se anuncia al aparecer.

### 10.2 Teclado y foco

- Orden lógico de foco igual al orden visual (sin `tabIndex` positivos). Todos los controles son alcanzables y activables con teclado externo en web y Android (Tab, Shift+Tab, Enter, Espacio, Esc para cerrar diálogos).
- Indicador de foco visible en todos los controles: `outlineWidth: 3`, `outlineStyle: 'solid'`, `outlineOffset: 2` y color con contraste ≥ 3:1 sobre el fondo, aplicado en `AppButton` y en un hook `useFocusRing` usado por `EventCard` y los chips.
- Atajos (solo web o teclado físico; `useKeyboardShortcuts`): `N` nuevo evento, `/` enfocar la búsqueda, `G` luego `M` / `E` / `N` / `C` / `P` para ir a cada pestaña, `?` abre la ayuda de atajos, `Esc` cierra el diálogo. No se disparan mientras el foco está en un campo de texto, y se pueden desactivar en Perfil (criterio WCAG 2.1.4). La ayuda de atajos es un diálogo accesible.
- Sin trampas de foco: los diálogos cierran con `Esc` y el foco vuelve al origen.

### 10.3 Texto, contraste y tamaño

- `allowFontScaling` activo en todo texto (valor por defecto de React Native) y `maxFontSizeMultiplier={2}` en `AppText` (valor máximo 2.5 cuando el usuario eligió "Muy grande") para que el diseño no se rompa. Prohibido fijar `height` en contenedores de texto: usar `minHeight`, `flexWrap` y `numberOfLines` con `ellipsizeMode` solo cuando el texto completo esté disponible en el detalle.
- Escala de texto de preferencias: Normal ×1, Grande ×1.15, Muy grande ×1.3; se aplica multiplicando `fontSize` y `lineHeight` de las variantes MD3 al construir el tema (`createTheme({ altoContraste, escalaTexto })` con `configureFonts`).
- Contraste mínimo WCAG AA: 4.5:1 texto normal y 3:1 texto grande (≥ 18.66 px en negrita o ≥ 24 px) y componentes de UI. La función `contrastRatio(hexA, hexB)` en `src/a11y/contrast.ts` sigue la fórmula de luminancia relativa de WCAG 2.1. Un test recorre todos los pares texto/fondo de `theme.ts` (normal y alto contraste) y falla si alguno baja del mínimo. Revisar en especial: texto secundario (`onSurfaceVariant`), chips de estado, texto sobre `primaryContainer` y deshabilitados (informativos).
- **Alto contraste:** segundo tema (`highContrastTheme`) con texto negro sobre blanco (≥ 12:1), bordes de 2 px visibles en tarjetas y campos, colores primarios oscuros, y sin depender solo del color: cada estado del evento tiene ícono y texto además del color (`StatusChip` con ícono propio).
- Áreas táctiles de al menos 44 × 44 pt (constante `MIN_TOUCH=44` en `theme.ts`): `minWidth/minHeight` o `hitSlop` en todo `Pressable` e `IconButton`. Separación mínima de 8 pt entre objetivos adyacentes.
- Reducir movimiento: leer `AccessibilityInfo.isReduceMotionEnabled` y la preferencia del perfil; si está activo, desactivar animaciones propias.
- La información nunca se transmite solo con color, sonido o vibración.

### 10.4 Pruebas de usabilidad documentadas (`docs/pruebas-usabilidad.md`)

Documento para completar con pruebas reales con 3 a 5 personas (el agente deja la estructura y los datos de ejemplo claramente marcados como "a completar", sin inventar resultados). Contenido:

1. Objetivo, perfil de participantes (incluir al menos una persona que use lector de pantalla o letra grande si es posible), dispositivo y fecha.
2. Tareas (cada una con criterio de éxito y tiempo máximo esperado): T1 registrarse e iniciar sesión; T2 crear un evento con fecha y lugar; T3 filtrar por estado y buscar; T4 cambiar el estado a publicado; T5 confirmar asistencia en un evento ajeno; T6 configurar un recordatorio de 15 minutos; T7 conectar un calendario e importar un evento; T8 usar la app sin conexión y comprobar que se sincroniza; T9 compartir un evento; T10 activar alto contraste y letra grande.
3. Métricas: tasa de éxito por tarea, tiempo por tarea, errores, y el cuestionario **SUS** de 10 preguntas con la fórmula de puntaje (impares: respuesta − 1; pares: 5 − respuesta; suma × 2.5) y la tabla de interpretación (≥ 68 es aceptable).
4. Tabla de hallazgos: ID, tarea, problema, severidad (alta/media/baja), recomendación, estado.
5. Lista de verificación manual con TalkBack y VoiceOver (recorrido de las pantallas principales) y con teclado externo.

### 10.5 Pruebas y auditoría automatizada de accesibilidad

Ver sección 12.3 y 14.

---

## 11. Seguridad (heredada de EVU1 y extendida)

Controles obligatorios desde la Fase 1:

| Control | Implementación |
|---|---|
| Cabeceras | `app.use(helmet())` |
| CORS | Lista blanca con `CORS_ORIGIN` (separada por comas, sin `*`); orígenes sin cabecera `Origin` permitidos para clientes nativos; `getAllowedOrigins()` como en EVU1 |
| Rate limit | `createAuthRateLimiter(max?)` en login y forgot, `max` configurable; limitadores propios en `/geo` y `/notifications/test` |
| Cuerpo | `express.json({ limit: '50kb' })`, 413 con `entity.too.large`, 400 con JSON inválido |
| Configuración | `assertConfig()` al arrancar (sección 5) |
| JWT | `HS256` forzado en `jwt.verify` y en `jwt.sign`; sin token: `401 "Autenticación requerida."`; inválido o vencido: `401 "Tu sesión expiró. Inicia sesión nuevamente."`; también al verificar el WebSocket y el `state` de OAuth |
| Contraseñas | `bcrypt` (costo 10 o más), mínimo 8 caracteres, mensaje único de login, `forgot` sin enumeración, código de 6 dígitos con hash, 15 min de vida y tope de 5 intentos |
| Código de recuperación | Se imprime en consola solo si `NODE_ENV !== 'production'` (no hay correo real); riesgo aceptado y documentado |
| Aislamiento (IDOR) | Toda consulta de eventos, asistencias, notificaciones, dispositivos, preferencias, conexiones y enlaces filtra por el usuario del token. Recurso ajeno: 404 |
| Mass assignment | El dueño y los campos de importación nunca se leen del cuerpo |
| SQL injection | Solo consultas parametrizadas; los filtros dinámicos de `GET /events` se arman con una lista blanca de columnas y valores en parámetros; `ORDER BY` solo con valores fijos |
| Validación estricta | Tipos, rangos y longitudes en cada campo; `photoUri` o imágenes no son parte de este proyecto |
| Sesión en la app | Token y usuario **solo** en `expo-secure-store` (claves `auth-token` y `auth-user`); nada de eso en AsyncStorage; un 401 cierra la sesión una sola vez |
| Datos locales | Claves por usuario; los datos de otro usuario nunca se leen |
| Secretos de terceros | Tokens de calendario cifrados en reposo; nunca se devuelven ni se registran; `client_secret` solo en la API |
| Salida | HTML público (`/public/eventos/:id`, callback OAuth) con escape de `& < > " '` y cabecera `Content-Type: text/html; charset=utf-8`; `.ics` con escape RFC 5545 e inyección de líneas (`\r\n` en un título) neutralizada |
| SSRF | La API solo llama a hosts fijos o definidos en `.env` (nunca a una URL enviada por el cliente); `RECOMMENDATIONS_URL` debe ser `https://` en producción |
| Logs | Sin tokens, contraseñas, códigos de recuperación (fuera de desarrollo), tokens de push ni tokens OAuth |
| Errores | 500 genérico; sin stack |
| WebSocket | Auth por primer mensaje, tamaño máximo, límite de mensajes y de conexiones por usuario |
| Dev | `/internal/*` y el cambio de plan no existen en producción |

---

## 12. Pruebas

Convenciones de EVU1: `describe/it` en español, la API con `supertest` contra una base real `eventos_test` (con `migrate()` en `beforeAll` y `pool.end()` en `afterAll`, y limpieza de datos por prueba), la app con `@testing-library/react-native` y módulos nativos simulados en `jest.setup.js` (AsyncStorage con su mock oficial, NetInfo, SecureStore, y ahora también `expo-notifications`, `expo-device`, `expo-constants`, `expo-document-picker`, `expo-file-system`, `expo-sharing`, `expo-web-browser`, `expo-clipboard`). Nada de esperas reales: relojes con `jest.useFakeTimers()` o parámetros `now` y `sleep` inyectables. Las llamadas externas (Expo Push, Google, Microsoft, Nominatim) siempre se simulan: `fetch` falso en la app y cliente inyectado en la API; ninguna prueba toca internet.

### 12.1 API (`api/__tests__/`)

| Archivo | Qué verifica |
|---|---|
| `auth.test.ts` | Registro (201, sin `password_hash`), email duplicado 409, login correcto y mismo mensaje en error, `GET /auth/me`, hash bcrypt en la BD, contraseña corta 400 |
| `passwordReset.test.ts` | Mismas pruebas de EVU1: forgot genérico, código correcto, vencido o usado 400, 5 intentos invalidan |
| `events.test.ts` | Crear (queda en `borrador`, dueño del token aunque el cuerpo traiga otro), idempotencia por `clientId`, listar con cada filtro (`ambito`, `estado`, `categoria`, `etiqueta`, `q`, fechas, paginación), editar (PUT y PATCH), eliminar (lógico, desaparece de la lista y aparece en `changes`), validaciones de cada campo, `baseVersion` vencida → 409 con `actual`, aislamiento (GET, PUT, PATCH, DELETE de evento ajeno → 404) |
| `status.test.ts` | Toda la matriz de transiciones (válidas e inválidas), `PUT` con `estado` → 400, evento final no editable, volver a borrador con asistentes → 409, notificaciones y eventos de tiempo real creados en cada cambio |
| `attendance.test.ts` | RSVP en evento público de otro, en privado ajeno (404), en borrador (409), cupo lleno (409), cambiar y quitar RSVP, `GET attendees` solo del dueño, contador de confirmados |
| `reminders.test.ts` | Con reloj controlado: recordatorio a 24 h, 1 h y 15 min antes (premium) y solo uno en free; no duplica si `runReminderTick` corre dos veces ni en dos llamadas concurrentes; se vuelve a generar si cambia la fecha del evento; recupera un recordatorio perdido dentro de la ventana de gracia; respeta canal apagado, `push_activado=false` y horas de silencio (incluido el cruce de medianoche, con `diferida` → `enviada` al salir del silencio); no notifica eventos cancelados, finalizados ni ya iniciados; destinatarios correctos (dueño y asistentes) |
| `push.test.ts` | `POST /devices` valida formato del token, upsert sin duplicados, un token que cambia de usuario se reasigna, `DELETE /devices/:id`; cliente Expo simulado: lote de hasta 100, `Authorization` si hay token, ticket `DeviceNotRegistered` borra el token, error de red deja `push_estado='error'` y se reintenta hasta 3 veces; carga útil correcta (`title`, `body`, `data.dedupeKey`, `channelId`); no se envían push de un usuario a tokens de otro |
| `ics.test.ts` | Generar: campos obligatorios, escape, pliegue a 75 octetos, `\r\n`, `STATUS` por estado, `VALARM`; leer: UTC, flotante, `VALUE=DATE`, `TZID`, líneas plegadas, `RRULE` omitido con motivo, archivo corrupto → 400, ida y vuelta (generar → leer) conserva los datos, inyección de líneas neutralizada |
| `calendar.sync.test.ts` | Proveedores simulados (real) y sandbox: conectar, exportar crea copia y `calendar_link`; exportar dos veces no duplica; editar actualiza la copia; cancelar o eliminar borra o marca la copia; **reintentos:** 503 dos veces y éxito a la tercera, 429 con `Retry-After`, 401 con refresco de token, agotar intentos → `sync_estado='error'` y 502; sin credenciales usa sandbox; tokens cifrados en la BD (no aparece el texto plano); auto-sync premium se dispara y free no |
| `calendar.import.test.ts` | Importar desde Google, Outlook y sandbox: crea con `provider` y `external_id`; segunda importación no duplica y actualiza si cambió el `etag`; omite los eventos que son copias exportadas por la propia app; rango inválido 400; límite de 500; importar `.ics` (con duplicados internos y con eventos ya importados); aislamiento entre usuarios con el mismo `external_id` |
| `realtime.test.ts` | Servidor HTTP real en puerto 0 y cliente `ws`: conexión sin auth se cierra (4401), token inválido o `alg: none` se cierra, auth correcta; dos sockets del mismo usuario reciben `event.created`, `event.updated`, `event.deleted`, `event.status_changed` y `attendance.updated`; un tercero (otro usuario) no recibe nada de eventos ajenos; mensaje demasiado grande y JSON inválido cierran la conexión; el sexto socket cierra al más antiguo; `seq` incrementa; limpieza al cerrar |
| `premium.test.ts` | Cada función premium responde 403 `PREMIUM_REQUERIDO` en free y funciona en premium; `PUT /users/me/plan` con y sin `ENABLE_PLAN_TOGGLE`; bajar a free desactiva auto-sync |
| `geo.test.ts` | Nominatim simulado: normaliza resultados, usa caché en la segunda llamada, falla limpio (200 con `no_disponible`), valida `q` y coordenadas, envía `User-Agent`, límite de 60 por minuto |
| `recommendations.test.ts` | Puntaje y orden por categoría, etiquetas, distancia y fecha; excluye el propio evento, privados, borradores y cancelados; límite 3 (free) y 10 (premium); fuente externa simulada mezclada; fuente caída → solo local |
| `profile.test.ts` | Perfil con contadores, preferencias (validación de horas `HH:mm`, antelaciones 5–10080, escala de texto), cambio de nombre |
| `public.test.ts` | HTML público solo para eventos públicos publicados, con escape de `<script>` en el título |
| `security.test.ts` | Ver 12.4 |
| `config.test.ts` | `assertConfig` rechaza secreto ausente, corto o de ejemplo, `CORS_ORIGIN='*'`, flags de demo en producción, clave de cifrado inválida y modo de push desconocido |

### 12.2 App (`__tests__/`)

| Archivo | Qué verifica |
|---|---|
| `authContext.test.tsx`, `login.test.tsx`, `resetPassword.test.tsx`, `apiAuth.test.ts` | Como EVU1: login guarda el token en SecureStore (`auth-token`) y logout lo borra; Bearer en las peticiones; un 401 cierra la sesión una sola vez; flujo de recuperación |
| `storage.test.ts` | Guardar y leer eventos por usuario, datos corruptos se descartan, validación al leer |
| `queue.test.ts` | Compactar, orden, una sola ejecución, 4xx se descarta, 5xx y red detienen, reintento con retroceso (reloj falso), bloqueo tras 8 intentos, la cola sobrevive al "reinicio" de la app (releer de AsyncStorage) |
| `sync.test.ts` | `processQueue` al volver la red, al abrir y tras el login; `remoteId` asignado; idempotencia con `clientId`; reconciliación con `/events/changes` |
| `merge.test.ts` | Mezcla por campo, lo pendiente local gana en los campos tocados, remoto eliminado o final descarta el cambio local, `estado` siempre del servidor, 409 → reintento único |
| `offline.test.tsx` | Pantalla de lista y formulario sin red: crear, editar, cambiar estado, RSVP y eliminar funcionan y muestran el aviso y el ícono de pendiente; al volver la red se sincronizan y el banner dice "N cambios sincronizados" |
| `realtime.test.ts` | Cliente WebSocket simulado: envía `auth` al abrir, aplica `event.*` al almacenamiento y al contexto, ignora los mensajes originados por el propio dispositivo, reconecta con 1 s, 2 s, 4 s (hasta 30 s), no reconecta tras cerrar sesión, reconcilia al reconectar, detecta salto de `seq`, cambia a sondeo tras 3 fallos |
| `notifications.test.ts` | Pide permiso, crea canales de Android, registra el token con `POST /devices` (con `projectId`), maneja permiso denegado y dispositivo no físico sin lanzar error, desregistra al cerrar sesión, `setNotificationHandler` ignora una `dedupeKey` ya mostrada, al tocar una notificación navega al evento, y la recepción de un push (simulando el listener) aparece en el centro |
| `reminders.test.ts` | Programa recordatorios locales con la fecha correcta según la antelación, cancela y reprograma al editar, cambiar estado, mover la fecha o eliminar; no programa eventos pasados, cancelados ni finalizados; respeta preferencias (apagado, silencio); limpia al cerrar sesión; la clave local coincide con la del servidor |
| `calendars.test.ts` | Conectar (real: abre `WebBrowser` con la `authUrl` y luego consulta el estado; sandbox: conecta directo), sincronizar, importar y mostrar el resumen, manejo de 502 con mensaje y reintento, `.ics` con `DocumentPicker` y exportación con `Sharing`, bloqueo visible de funciones premium |
| `geo.test.ts`, `recommendations.test.ts`, `share.test.ts` | Búsqueda con caché y falla limpia, enlaces de mapa, motor local de similares, `buildShareMessage` y cada URL de plantilla con codificación correcta, `Share.share` llamado con título, mensaje y enlace, privados solo permiten copiar |
| `EventListScreen.test.tsx`, `EventFormScreen.test.tsx`, `EventDetailScreen.test.tsx`, `ProfileScreen.test.tsx`, `CalendarsScreen.test.tsx`, `NotificationsScreen.test.tsx` | Renderizan, validan, filtran, muestran solo las transiciones de estado válidas, el selector de RSVP, el centro de notificaciones, las preferencias (guardan y reprograman recordatorios) y el plan |
| `preferences.test.ts` | Cargar y guardar preferencias por usuario, tema de alto contraste y escala de texto |

### 12.3 Pruebas automatizadas de accesibilidad (`__tests__/a11y.*`)

Se ejecutan con `npm run a11y:test` (`jest --testPathPatterns=a11y`).

- `a11y.contrast.test.ts`: todos los pares de color del tema normal y del de alto contraste cumplen 4.5:1 (texto) y 3:1 (componentes), y `contrastRatio` da los valores de referencia conocidos (negro sobre blanco = 21, `#767676` sobre blanco ≈ 4.54).
- `a11y.screens.test.tsx`: para cada pantalla principal renderizada con datos de ejemplo: todo elemento con `onPress` tiene rol y etiqueta (recorrer el árbol con `UNSAFE_getAllByType` o `getAllByRole`), los `IconButton` tienen `accessibilityLabel`, los íconos decorativos están ocultos, los títulos tienen rol `header`, los campos tienen etiqueta, `accessibilityState` de filtros y RSVP refleja la selección, el `Switch` de preferencias expone `checked`.
- `a11y.components.test.tsx`: `AppButton` y los `IconButton` tienen `minWidth` y `minHeight` ≥ 44 (o `hitSlop` que lo complete); `AppText` no desactiva `allowFontScaling` y define `maxFontSizeMultiplier`; `LiveRegion` usa `accessibilityLiveRegion`; un texto con escala "Muy grande" se renderiza sin `numberOfLines` forzado en título del detalle.
- `a11y.keyboard.test.tsx`: `useKeyboardShortcuts` dispara cada atajo, no se activa si el foco está en un campo de texto, se puede desactivar; el orden de los elementos enfocables del formulario sigue el orden visual; el diálogo cierra con `Escape` y devuelve el foco.
- `a11y.preferences.test.tsx`: activar alto contraste y escala de texto en el perfil cambia el tema y persiste.

### 12.4 Seguridad (`api/__tests__/security.test.ts` y `__tests__/session.security.test.ts`)

**API:** sin token → 401 `"Autenticación requerida."`; token malformado, vencido, firmado con otro secreto o con `alg: "none"` → 401; IDOR de eventos, asistencias, notificaciones, dispositivos, preferencias y conexiones de calendario → 404 y sin cambios; mass assignment de `owner_id`, `user_id`, `provider`, `external_id`, `version`, `estado`; tipos y longitudes inválidos → 400; cargas de SQL injection (`' OR 1=1 --`, `"; DROP TABLE events; --`) en título, `q`, filtros, `:id`, email y cuerpo de importación sin romper tablas; `GET /events` con `ambito` o `estado` fuera de la lista blanca → 400; el 500 sin `stack`; cabeceras de Helmet (`X-Content-Type-Options: nosniff`); CORS permitido y no permitido; cuerpo > 50 kb → 413 (y el `.ics` de 600 KB → 413 en su ruta); rate limit → 429 en el intento 11; ninguna respuesta incluye `password_hash`, `code_hash`, tokens OAuth ni `expo_push_token` de otros usuarios; el `state` de OAuth falso, vencido o reutilizado se rechaza; XSS escapado en HTML público y en la página del callback; `/internal/reminders/run` y `PUT /users/me/plan` responden 404 cuando están deshabilitados; WebSocket sin autenticar no recibe nada; `assertConfig`.

**App (`session.security.test.ts`):** el token solo se guarda con `SecureStore.setItemAsync('auth-token')` y ninguna clave ni valor de AsyncStorage lo contiene; `clearSession` deja `getToken()` y `getActiveUser()` en `null` y borra `auth-token` y `auth-user` de SecureStore (los datos por usuario se conservan); aislamiento: con el usuario 1 se guardan eventos y cola, con el 2 no se leen; sin datos sensibles en `console.log/error/debug` durante login, sesión, registro de dispositivo y peticiones (ni token JWT, ni contraseña, ni `ExpoPushToken`); la `authUrl` de OAuth y los tokens de calendario nunca se guardan en el dispositivo.

---

## 13. Plan de trabajo por fases

Regla común: cada fase termina con `npx tsc --noEmit` y `npx jest` en verde en la raíz y en `api/` (en `api/` además `npm run migrate` cuando cambie el esquema), y con un commit. No pasar a la siguiente fase con algo en rojo. Las pruebas de cada fase se escriben junto con el código de esa fase (no al final).

### Fase 1: Base del proyecto, API segura y autenticación

**Entregables**

1. Crear la app: `npx create-expo-app@latest EXAMEN_EVENTOS_HERNANDEZ_LUIS --template blank-typescript` (o la plantilla en blanco con TypeScript vigente), configurar `app.json` (nombre, slug, `scheme: "eventos"`, plugins `expo-secure-store`, `expo-notifications` con ícono y color, `@react-native-community/datetimepicker`, `expo-document-picker`), `tsconfig.json` (extiende `expo/tsconfig.base`, `strict`, excluye `api`), `jest` en `package.json`, `jest.setup.js` con los mocks de la sección 12, `.gitignore` (incluye `.env`, `node_modules`, `dist`, `api/dist`), `.env.example` y `git init`.
2. Crear `api/` con `package.json` (sección 3.2), `tsconfig.json` (idéntico al de EVU1), `jest.setup.js` (secreto de prueba ≥ 32 caracteres, `DATABASE_URL` por defecto a `localhost:5433/eventos_test`, `CORS_ORIGIN`, `PORT`, `PUSH_MODE=simulado`, `ENABLE_PLAN_TOGGLE=true`, `ENABLE_DEV_ENDPOINTS=true`, `TOKEN_ENCRYPTION_KEY` de prueba).
3. `schema.sql` completo de la sección 6 y `migrate.ts` (patrón EVU1), `pool.ts`, `seed.ts` (dos usuarios de demostración, uno free y uno premium, con 6 eventos variados en distintos estados y algunas asistencias; imprime las credenciales de demo en consola).
4. `config.ts` (`assertConfig`, `getAllowedOrigins`), `app.ts` (helmet, CORS, límite de 50 kb, `/health`, manejador de errores 400/413/500), `index.ts` (`dotenv`, `assertConfig`, `http.createServer(app)`, `listen`), `middleware/requireAuth.ts` y `rateLimit.ts`, `types/express.d.ts`.
5. Rutas, controladores y repositorios de `auth` (registro, login, me, forgot, reset), con `plan` en la respuesta del usuario, y de `users` (perfil, preferencias con valores por defecto creados en el registro, cambio de nombre, cambio de plan de demostración).
6. App: `theme/theme.ts` (MD3 más `highContrastTheme`), `constants/messages.ts`, `services/session.ts`, `auth.ts`, `api.ts`, `network.ts`, `AuthContext`, pantallas de Login, Registro, Recuperar y Nueva contraseña con accesibilidad desde el inicio (etiquetas, roles, áreas táctiles, `AppText`, `AppButton`, `LiveRegion`), navegación con sesión (pestañas vacías con `EmptyState`) y `ProfileScreen` básica con cierre de sesión.
7. Seguridad inicial: toda la sección 11 que aplique, `api/__tests__/security.test.ts` y `__tests__/session.security.test.ts` con los casos de auth, y `scripts` `audit` y `security:test` en ambos `package.json`.
8. CI mínimo: `.github/workflows/security-and-a11y.yml` y `.github/dependabot.yml` (se completan en la Fase 6).

**Pruebas de la fase:** `auth.test.ts`, `passwordReset.test.ts`, `config.test.ts`, parte de `security.test.ts`, `authContext.test.tsx`, `login.test.tsx`, `resetPassword.test.tsx`, `apiAuth.test.ts`, `session.security.test.ts`, `a11y.contrast.test.ts`.

**Verificación:** registrarse, iniciar sesión y cerrar sesión desde la app contra la API local; `npm run security:test` en verde en ambos proyectos.

### Fase 2: Gestión de eventos, estados, RSVP, perfil y planes

**Entregables**

1. API: `repository/eventsRepository.ts`, `attendanceRepository.ts`, `controllers/eventsController.ts` y `attendanceController.ts`, `services/eventStatus.ts` (matriz), validaciones de la sección 8, filtros y paginación seguros, `version` y `deleted_at`, `baseVersion` con 409, `GET /events/changes`, `requirePremium`, `GET /users/me/profile` con contadores y `capacidades`.
2. App: `types/Event.ts`, `services/storage.ts` (con validación al leer), `EventsContext` (estado en memoria y persistencia), `EventListScreen` (búsqueda, filtros, deshacer eliminación), `ExploreScreen`, `EventDetailScreen` (RSVP, menú de estados válidos, eliminar), `EventFormScreen` (validación en línea, selector de fecha y hora, categoría, etiquetas, visibilidad, cupo), `EventCard`, `StatusChip`, `RsvpSelector`, `ProfileScreen` completa en datos y plan (preferencias de notificación y accesibilidad se completan en fases posteriores, pero el almacenamiento en `PreferencesContext` y la API ya existen).
3. En esta fase las operaciones van directo a la API con actualización optimista; la cola offline llega en la Fase 3, pero `EventsContext` debe estar escrito de forma que las mutaciones pasen por una única función (`applyMutation`) para que la Fase 3 la cambie en un solo lugar.

**Pruebas de la fase:** `events.test.ts`, `status.test.ts`, `attendance.test.ts`, `premium.test.ts`, `profile.test.ts`, ampliar `security.test.ts` (IDOR, mass assignment, SQL injection, validación), `storage.test.ts`, `EventListScreen.test.tsx`, `EventFormScreen.test.tsx`, `EventDetailScreen.test.tsx`, `ProfileScreen.test.tsx` y `preferences.test.ts`.

### Fase 3: Almacenamiento local, modo sin conexión y tiempo real

**Entregables**

1. App: `services/queue.ts`, `sync.ts`, `merge.ts` (reglas de 7.6), `network.ts` con NetInfo, `SyncBanner`, `applyMutation` pasa a "local primero + cola", ícono de pendiente o sincronizado en cada tarjeta, procesamiento de la cola al guardar, al reconectar, al abrir, al volver a primer plano y tras el login, reintentos con retroceso, estado de bloqueo con botón "Reintentar".
2. API: `services/realtime/hub.ts` y `server.ts` (7.7), emisión desde los controladores de eventos y asistencias a través de una función `publishEventChange(tipo, evento, actorId)` que calcula los destinatarios (dueño y asistentes con permiso de ver), y `index.ts` que llama a `attachRealtime(server)`.
3. App: `services/realtime.ts` (cliente con reconexión exponencial, reconciliación, detección de `seq`, sondeo como respaldo), `RealtimeContext`, aviso con región viva cuando el cambio viene de otro dispositivo, y actualización de la lista sin recargar.

**Pruebas de la fase:** `queue.test.ts`, `sync.test.ts`, `merge.test.ts`, `offline.test.tsx`, `realtime.test.ts` (app), `realtime.test.ts` (API), y las pruebas de seguridad del WebSocket.

**Verificación manual:** abrir dos sesiones (dos emuladores o un emulador y la web) con el mismo usuario; crear, editar, cambiar estado y eliminar en una y ver el cambio en la otra en menos de 2 s; cortar la red en una, editar, reconectar y comprobar la sincronización y el manejo del conflicto.

### Fase 4: Notificaciones push y recordatorios

**Entregables**

1. API: `repository/devicesRepository.ts`, `notificationsRepository.ts`, `services/push/` (interfaz `PushClient`, `ExpoPushClient`, `SimulatedPushClient`, selector por `PUSH_MODE`), `services/notificationDispatcher.ts` (crea la notificación con `dedupe_key`, aplica preferencias y silencio, envía, reintenta), `reminderScheduler.ts` (`runReminderTick`, `startReminderScheduler` arrancado desde `index.ts` y detenido al cerrar), rutas `devices`, `notifications`, `events/:id/reminders` y `/internal/reminders/run`, y llamadas al dispatcher al cambiar el estado, la fecha o la hora de un evento.
2. App: `services/notifications.ts` (permisos, canales, token, handler con deduplicación, navegación al tocar), `services/reminders.ts` (programación local), `NotificationsScreen`, preferencias de notificación completas en `ProfileScreen` (push, canales, antelaciones con las opciones 24 h, 1 h, 15 min y personalizada, horas de silencio), recordatorios por evento en `EventDetailScreen`, reprogramación al cambiar cualquier dato relevante, y `docs/guia-demo.md` con los pasos para probar push (modo simulado, endpoint de prueba, *development build* para push real).

**Pruebas de la fase:** `reminders.test.ts` y `push.test.ts` (API), `notifications.test.ts`, `reminders.test.ts` y `NotificationsScreen.test.tsx` (app), más las de `status.test.ts` que verifican la creación de notificaciones por cambio de estado.

### Fase 5: Calendarios externos, `.ics`, ubicación, recomendaciones y compartir

**Entregables**

1. API: `services/calendar/` completo (`types`, `googleProvider`, `outlookProvider`, `sandboxProvider`, `registry`, `calendarSync`, `ics`, `tokenCrypto`, `retry`), repositorios de conexiones y enlaces, rutas `calendars`, auto-sync premium (cola en memoria con reintentos desde el planificador), `/events/:id/export.ics` y exportación masiva premium, `geo` (cliente Nominatim con cola de 1 petición por segundo, caché y fallback), `recommendations.ts`, ruta pública `/public/eventos/:id`.
2. App: `services/calendars.ts`, `CalendarsScreen`, botón y flujo de `.ics` (importar con `DocumentPicker`, exportar con `FileSystem` + `Sharing`), `services/geo.ts` y búsqueda de lugar en el formulario, enlaces de mapa en el detalle, `services/recommendations.ts` y `SimilarEvents`, `services/share.ts` y `ShareSheet`.
3. Documentar en `docs/guia-demo.md` cómo crear credenciales de Google Cloud (OAuth 2.0 tipo aplicación web, API de Calendar habilitada, URI de redirección de `GOOGLE_REDIRECT_URI`) y de Microsoft Entra (registro de aplicación, permisos delegados `Calendars.ReadWrite`, `offline_access`, `User.Read`), y cómo funciona el modo sandbox si no se configuran.

**Pruebas de la fase:** `ics.test.ts`, `calendar.sync.test.ts`, `calendar.import.test.ts`, `geo.test.ts`, `recommendations.test.ts`, `public.test.ts` (API), `calendars.test.ts`, `geo.test.ts`, `recommendations.test.ts`, `share.test.ts` y `CalendarsScreen.test.tsx` (app), y los casos de seguridad de OAuth, HTML y `.ics`.

### Fase 6: Accesibilidad, usabilidad, auditorías y cierre

**Entregables**

1. Revisión de accesibilidad de todas las pantallas según la sección 10: etiquetas, roles, estados, regiones vivas, foco, atajos, escala de texto, alto contraste, áreas táctiles, reducir movimiento. `useKeyboardShortcuts`, `useFocusRing`, `useFocusOnMount` y `PreferencesContext` conectados a la sección "Accesibilidad" del perfil.
2. Pruebas `a11y.*` (sección 12.3).
3. `scripts/a11y-audit.ts` (ejecutado con `npm run a11y:audit`, ver 14.2).
4. Pruebas de seguridad completas (12.4), corrección de hallazgos de `npm audit` (proceso de la sección 14.1).
5. `.github/workflows/security-and-a11y.yml` y `.github/dependabot.yml` definitivos.
6. Documentos: `docs/auditoria-seguridad.md`, `docs/auditoria-accesibilidad.md`, `docs/pruebas-usabilidad.md`, `docs/guia-demo.md` y `readme.md` (con encabezado "Alumno: Luis Hernandez", resumen de requisitos y cómo ejecutar app y API, siguiendo el estilo del README de EVU1: tabla Requisito → Cómo quedó, estructura y comandos).
7. Pasada final de la lista de la sección 15.

---

## 14. Auditorías periódicas

### 14.1 Seguridad

Scripts en ambos `package.json`: `"audit": "npm audit --audit-level=high"` y `"security:test": "jest --testPathPatterns=security"`.

Proceso fijo (para el informe y para el futuro):

1. `npm audit` en la raíz y en `api/`.
2. `npm audit fix` (nunca `--force` si baja Expo o Jest).
3. Actualización puntual de una dependencia directa si el arreglo transitivo no llega.
4. `npx tsc --noEmit` y `npm test`.
5. Lo que no se pueda corregir sin romper el stack se documenta en el informe con paquete, severidad, motivo de aceptación y fecha de revisión.

### 14.2 Accesibilidad

`npm run a11y:audit` ejecuta `scripts/a11y-audit.ts` (TypeScript con `tsx`, usando la API del compilador de TypeScript para recorrer `src/screens` y `src/components`) y termina con código 1 si encuentra incumplimientos. Revisa:

1. Todo `Pressable`, `TouchableOpacity`, `TouchableWithoutFeedback`, `IconButton`, `FAB` y `Switch` con `onPress` / `onValueChange` tiene `accessibilityLabel` (o texto hijo) y `accessibilityRole`.
2. Todo `Image` tiene `accessibilityLabel` o `accessible={false}`.
3. Ningún `Text` ni `AppText` usa `allowFontScaling={false}`; ningún contenedor de texto fija `height` numérico.
4. Los estilos con `width` o `height` numéricos menores de 44 en elementos interactivos se reportan.
5. Los pares de color del tema cumplen contraste (importa `src/a11y/contrast.ts` y `theme.ts`).
6. Cada pantalla registrada en el navegador tiene un título con `accessibilityRole="header"`.
7. Revisión de la exportación web: `npx expo export --platform web` y comprobar que `dist/index.html` declara `lang="es"` y tiene `<title>` (si no, configurarlo en `app.json` → `web.lang` / `web.name` o con una plantilla `public/index.html`).
8. Con la opción `--informe` reescribe la tabla de resultados de `docs/auditoria-accesibilidad.md` con fecha y conteos.

`docs/auditoria-accesibilidad.md`: fecha, alcance, herramientas (Jest + Testing Library, `a11y:audit`, revisión manual con TalkBack y VoiceOver, pruebas de usabilidad), resultados (pruebas pasadas / total, hallazgos del script), tabla de hallazgos (ID, severidad, criterio WCAG, pantalla, estado, corrección), lista de verificación manual y fecha de la próxima auditoría (una semana después, alineada al cron).

`docs/auditoria-seguridad.md`: misma estructura que el informe de EVU1: fecha, alcance, herramientas, resultados de pruebas y de `npm audit` (app y API), tabla de hallazgos con ID, severidad, estado y corrección, controles verificados (consultas parametrizadas, hash bcrypt, aislamiento por `user_id` con 404, mensaje único de login, `forgot` sin enumeración, tope de 5 intentos, 500 genérico, token solo en SecureStore, cifrado de tokens OAuth, WebSocket autenticado) y riesgos aceptados (código de recuperación en consola fuera de producción, modo sandbox y cambio de plan de demostración, vulnerabilidades de tooling sin parche).

### 14.3 GitHub Actions

`.github/workflows/security-and-a11y.yml`, mismo esquema que el `security.yml` de EVU1:

- Disparadores: `push` y `pull_request` a `main`, `workflow_dispatch` y `schedule` semanal `cron: '0 12 * * 1'` (lunes 09:00 America/Santiago, con el comentario correspondiente).
- Job `app` (Node 24, `cache: npm`): `npm ci`, `npx tsc --noEmit`, `npm test`, `npm run a11y:test` (si ya corre en `npm test` se puede omitir), `npm run a11y:audit`, `npm run audit` y `npx expo export --platform web`.
- Job `api` (servicio `postgres:16-alpine` con healthcheck, `DATABASE_URL: postgres://postgres:postgres@localhost:5432/eventos_test`, `JWT_SECRET` largo de prueba, `JWT_EXPIRES_IN: 7d`, `CORS_ORIGIN: http://localhost:8081`, `PUSH_MODE: simulado`, `TOKEN_ENCRYPTION_KEY` de prueba; `working-directory: api`, `cache-dependency-path: api/package-lock.json`): `npm ci`, `npm run migrate`, `npx tsc --noEmit`, `npm test`, `npm run audit`.
- `.github/dependabot.yml`: npm semanal en `/` y en `/api` (lunes 09:00, zona `America/Santiago`, `open-pull-requests-limit: 5`), y `github-actions` semanal en `/`.

---

## 15. Criterios de aceptación (verificables)

Ejecutar en este orden y dejar la salida resumida en el informe final de la última fase.

**Comandos**

- [ ] `npx tsc --noEmit` sin errores (raíz).
- [ ] `npx jest` en verde (raíz; incluye pruebas de accesibilidad y de seguridad de la app).
- [ ] `cd api && npx tsc --noEmit` sin errores.
- [ ] `cd api && npx jest` en verde (con PostgreSQL de prueba levantado).
- [ ] `npm run audit` sin vulnerabilidades altas ni críticas (raíz y `api/`), o con excepciones documentadas en `docs/auditoria-seguridad.md`.
- [ ] `npm run security:test` y `npm run a11y:test` en verde.
- [ ] `npm run a11y:audit` termina con código 0.
- [ ] `npx expo export --platform web` termina sin errores.

**Comportamiento (comprobar a mano o con las pruebas indicadas)**

- [ ] Registrar, iniciar sesión, recuperar contraseña y cerrar sesión; el token solo está en SecureStore.
- [ ] Crear, editar, eliminar, listar y filtrar eventos (estado, categoría, texto, fechas); cada transición de estado válida funciona y las inválidas se rechazan con mensaje.
- [ ] RSVP (asistiré, quizás, no asistiré) con cupo y visibilidad correctos; el dueño ve los asistentes.
- [ ] Sin conexión se puede crear, editar, cambiar estado, confirmar asistencia y eliminar; al volver la red todo se sincroniza sin duplicados y los conflictos se resuelven con mensaje.
- [ ] Con dos dispositivos del mismo usuario, cada cambio aparece en el otro en menos de 2 s; tras una desconexión se reconcilia sola.
- [ ] Se recibe un recordatorio a las antelaciones configuradas (24 h, 1 h, 15 min según plan y preferencias), una sola vez, y un aviso por cada cambio de estado; se respetan canales, push apagado y horas de silencio.
- [ ] Los tokens de dispositivo se registran al iniciar sesión y se eliminan al cerrarla.
- [ ] Conectar Google y Outlook (real si hay credenciales, sandbox si no), exportar sin duplicar, importar sin duplicar, importar y exportar `.ics`, y fallos del proveedor con reintentos y mensaje claro.
- [ ] Funciones premium bloqueadas en free con el mensaje correcto y activas en premium; el perfil muestra eventos creados y asistidos, plan, preferencias de notificación y de accesibilidad.
- [ ] Ubicación con búsqueda, mapa por enlace y caída limpia si el servicio externo no responde; eventos similares con y sin conexión; compartir con la hoja nativa y los enlaces de X, WhatsApp y LinkedIn.
- [ ] Accesibilidad: recorrido completo con TalkBack o VoiceOver, navegación con teclado con foco visible, texto "Muy grande" sin recortes, contraste AA en ambos temas, áreas táctiles ≥ 44 × 44.
- [ ] Existen y están completos: `docs/pruebas-usabilidad.md`, `docs/auditoria-seguridad.md`, `docs/auditoria-accesibilidad.md`, `docs/guia-demo.md`, `readme.md`, el workflow semanal y `dependabot.yml`.
- [ ] En todo el repositorio no quedan textos de interfaz en inglés, claves de API ni secretos reales.

---

## 16. Matriz de cobertura del enunciado

| Requisito del examen | Dónde se implementa | Dónde se prueba |
|---|---|---|
| Crear, editar, eliminar, listar, filtrar eventos | 7.1, 7.2, 8, Fase 2 | `events.test.ts`, `EventListScreen.test.tsx`, `EventFormScreen.test.tsx` |
| Cambiar estado (borrador, publicado, en curso, suspendido, cancelado, finalizado) | 7.1, Fase 2 | `status.test.ts`, `EventDetailScreen.test.tsx` |
| Confirmar asistencia (RSVP) | 7.2, Fase 2 | `attendance.test.ts`, `EventDetailScreen.test.tsx` |
| Notificaciones push (eventos próximos y cambios de estado) con `expo-notifications`, Expo Push API y tokens por dispositivo | 7.4, Fase 4 | `push.test.ts`, `reminders.test.ts`, `notifications.test.ts` |
| Recordatorios por proximidad (24 h, 1 h, 15 min, configurables, sin duplicados) | 7.4, Fase 4 | `reminders.test.ts` (API y app) |
| Sincronización con Google Calendar y Outlook (adaptadores reales + sandbox + `.ics`) | 7.5, Fase 5 | `calendar.sync.test.ts`, `ics.test.ts`, `calendars.test.ts` |
| Importar eventos desde calendarios externos o `.ics` sin duplicados | 7.5, Fase 5 | `calendar.import.test.ts` |
| Pruebas de notificaciones y sincronización de calendarios, con reintentos y fallos | 12.1, 12.2 | Las anteriores más los casos de 503, 429, 401 y agotamiento de intentos |
| Lectores de pantalla, teclado, escalado de fuente, contraste AA, áreas táctiles, alto contraste | 10.1 a 10.3, Fase 6 | `a11y.*`, `a11y:audit` |
| Pruebas de usabilidad documentadas (SUS, tasa de éxito, hallazgos) | 10.4 | `docs/pruebas-usabilidad.md` |
| Almacenamiento local offline por usuario, cola, conectividad, conflictos | 7.6, Fase 3 | `storage.test.ts`, `queue.test.ts`, `sync.test.ts`, `merge.test.ts`, `offline.test.tsx` |
| Sincronización en tiempo real entre dispositivos del mismo usuario | 7.7, Fase 3 | `realtime.test.ts` (API y app) |
| Registro, login, recuperación de contraseña, JWT en SecureStore, aislamiento | 8, 11, Fase 1 | `auth.test.ts`, `passwordReset.test.ts`, `authContext.test.tsx`, `security.test.ts` |
| Roles o planes free y premium con funciones delimitadas | 7.3, Fase 2 | `premium.test.ts` |
| Perfil con eventos creados y asistidos, plan, preferencias de notificación y accesibilidad | 9 (Perfil), Fases 2, 4 y 6 | `profile.test.ts`, `ProfileScreen.test.tsx`, `a11y.preferences.test.tsx` |
| APIs externas: ubicación y geocodificación, recomendaciones | 7.8, Fase 5 | `geo.test.ts`, `recommendations.test.ts` |
| Compartir en redes sociales | 7.8, Fase 5 | `share.test.ts`, `public.test.ts` |
| Pruebas de seguridad | 11, 12.4 | `security.test.ts`, `session.security.test.ts` |
| Pruebas de accesibilidad | 12.3 | `a11y.*` |
| Auditorías periódicas | 14, Fase 6 | Workflow semanal, `npm run audit`, `npm run a11y:audit`, informes en `docs/` |

---

## 17. Decisiones y riesgos aceptados (dejarlos en los informes)

- **Push remoto en Expo Go:** no disponible en Android con los SDK recientes; se usa *development build* para la demostración real y `PUSH_MODE=simulado` + recordatorios locales para el desarrollo.
- **Calendarios reales:** requieren credenciales propias de Google Cloud y Microsoft Entra; sin ellas funciona el modo sandbox, que usa la misma interfaz y el mismo flujo de importación y exportación, y se declara en pantalla como "modo demostración".
- **Recurrencias (`RRULE`):** no se expanden; se importa la primera ocurrencia y se informa.
- **Código de recuperación de contraseña** impreso en consola fuera de producción (sin servicio de correo), igual que en EVU1.
- **Cambio de plan de demostración:** solo existe con `ENABLE_PLAN_TOGGLE=true` fuera de producción; no hay pasarela de pago real.
- **Nominatim:** servicio público con límite de 1 petición por segundo y política de uso; en producción debería usarse una instancia propia o un proveedor de pago.
- **WebSocket en una sola instancia:** el `hub` vive en memoria; para varias instancias haría falta un bus (por ejemplo `LISTEN/NOTIFY` de PostgreSQL o Redis). La reconciliación por `/events/changes` cubre cualquier mensaje perdido.
- **Vulnerabilidades de herramientas de desarrollo** sin parche compatible con Expo o Jest se documentan con paquete, severidad, motivo y fecha de revisión; no se baja Expo ni Jest con `--force`.

---

## 18. Prompt sugerido para el agente

> Lee `docs/brief.md` completo. Construye el proyecto desde cero siguiendo las Fases 1 a 6 de la sección 13, en orden. Escribe las pruebas junto con el código de cada fase. Al terminar cada fase ejecuta `npx tsc --noEmit` y `npx jest` en la raíz y en `api/`, corrige lo que falle y haz un commit. No uses otras librerías para lo que el brief ya resuelve, no inventes funciones de paquetes (revisa los tipos en `node_modules`), no dejes textos en inglés en la interfaz y no guardes secretos en el repositorio. Si algo del brief es ambiguo o imposible en el entorno (por ejemplo, credenciales de Google o Microsoft), usa el comportamiento alternativo que el brief describe y déjalo anotado en `docs/guia-demo.md`. Al final entrega el resumen de la sección 15 con los comandos ejecutados y su resultado.
