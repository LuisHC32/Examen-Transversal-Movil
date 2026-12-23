# Examen - DESARROLLO DE APLICACIONES MÓVILES

**Alumno:** Luis Hernandez
**Profesor:** Boris Belmar. 
**Institución:** IPSS.

Aplicación móvil y web construida con Expo, React Native y TypeScript, respaldada por una API REST y WebSocket propia en Express y PostgreSQL. Permite gestionar eventos con funcionamiento local primero (sin conexión), sincronización en tiempo real entre dispositivos, notificaciones push y recordatorios, integración con Google Calendar, Outlook Calendar y archivos `.ics`, búsqueda de ubicaciones, recomendaciones de eventos similares, planes `free` / `premium` y soporte integral de accesibilidad WCAG 2.1 nivel AA.

---

## Cobertura de requisitos

| Requisito | Cómo quedó implementado | Pruebas principales |
|---|---|---|
| Gestión completa de eventos (crear, editar, eliminar, listar y filtrar) | API `/events` con validaciones estrictas, filtros seguros (`ambito`, `estado`, `categoria`, `etiqueta`, `q`, `desde`, `hasta`, paginación) y borrado lógico; pantallas `EventListScreen`, `ExploreScreen`, `EventFormScreen` y `EventDetailScreen`. | `api/__tests__/events.test.ts`, `__tests__/EventListScreen.test.tsx`, `__tests__/EventFormScreen.test.tsx` |
| Estados del evento y transiciones válidas | Matriz pura `canTransition(desde, hacia)` (`borrador`, `publicado`, `en_curso`, `suspendido`, `cancelado`, `finalizado`), reglas de tiempo (`en_curso` desde 60 min antes con `EN_CURSO_ANTICIPACION_MIN`, `finalizado` solo si el evento ya empezó), `POST /events/:id/status`, estado `suspendido` editable y reanudable (visible con insignia sin nuevos RSVP ni recordatorios), bloqueo de edición en estados finales y protección al volver a borrador con asistentes. | `api/__tests__/status.test.ts`, `__tests__/EventDetailScreen.test.tsx` |
| Confirmación de asistencia (RSVP) | `PUT/DELETE /events/:id/attendance` con control transaccional de cupo (`CUPO_LLENO`), visibilidad, `GET /events/:id/attendees` exclusivo del dueño y componente `RsvpSelector`. | `api/__tests__/attendance.test.ts`, `__tests__/EventDetailScreen.test.tsx` |
| Notificaciones push y recordatorios por proximidad | `expo-notifications`, canales Android (`recordatorios`, `cambios_estado`), registro/baja de tokens en `/devices`, planificador `reminderScheduler.ts` con `dedupe_key`, texto calculado con el tiempo real restante en la zona horaria del usuario, omisión de antelaciones vencidas redundantes, límite de 1 antelación en plan `free` (preferencias y por evento), ventana de gracia, horas de silencio, cliente Expo Push (lotes de 100 y limpieza de `DeviceNotRegistered`) y modo simulado, además de programación local offline. | `api/__tests__/reminders.test.ts`, `api/__tests__/push.test.ts`, `__tests__/notifications.test.ts`, `__tests__/reminders.test.ts`, `__tests__/NotificationsScreen.test.tsx` |
| Sincronización e importación con Google Calendar, Outlook y `.ics` | Interfaz común `CalendarProvider` con adaptadores reales (`GoogleCalendarProvider`, `OutlookCalendarProvider`) y modo demostración (`SandboxCalendarProvider`), cifrado AES-256-GCM de tokens, reintentos con `Retry-After` y refresco 401, exportación/importación sin duplicados, auto-sync premium y generador/lector RFC 5545 (`.ics`) sin librerías externas. | `api/__tests__/ics.test.ts`, `api/__tests__/calendar.sync.test.ts`, `api/__tests__/calendar.import.test.ts`, `__tests__/calendars.test.ts`, `__tests__/CalendarsScreen.test.tsx` |
| Modo sin conexión, cola y resolución de conflictos | Almacenamiento local aislado por usuario (`storage.ts`), cola compactada y persistente (`queue.ts`), `SyncBanner`, detección de red con NetInfo, retroceso exponencial, mezcla por campo ante `409 CONFLICTO_VERSION` (`merge.ts`) y reconciliación por `/events/changes`. | `__tests__/storage.test.ts`, `__tests__/queue.test.ts`, `__tests__/sync.test.ts`, `__tests__/merge.test.ts`, `__tests__/offline.test.tsx` |
| Sincronización en tiempo real entre dispositivos | Servidor WebSocket `/realtime` (`ws`) autenticado por primer mensaje, límites de tamaño/tasa/conexiones, `seq` incremental, cliente con reconexión exponencial y respaldo automático por sondeo. | `api/__tests__/realtime.test.ts`, `__tests__/realtime.test.ts` |
| Autenticación, perfil y planes `free` / `premium` | Registro, login, recuperación con código de 6 dígitos (15 min, 5 intentos), JWT HS256 almacenado solo en `expo-secure-store`, middleware `requirePremium` (`403 PREMIUM_REQUERIDO`), perfil con contadores, capacidades y preferencias. | `api/__tests__/auth.test.ts`, `api/__tests__/passwordReset.test.ts`, `api/__tests__/premium.test.ts`, `api/__tests__/profile.test.ts`, `__tests__/authContext.test.tsx`, `__tests__/ProfileScreen.test.tsx` |
| APIs externas y compartir en redes sociales | Proxy a OpenStreetMap Nominatim con `User-Agent` del proyecto, `NOMINATIM_EMAIL` opcional, advertencia al arrancar si quedan dominios de ejemplo, registro en log de respuestas 403/429, cola 1 req/s, caché PostgreSQL de 7 días y caída limpia; motor de recomendaciones por categoría, etiquetas, Haversine y fecha con respaldo offline; compartir con hoja nativa, X, WhatsApp, LinkedIn, portapapeles y vista pública HTML con Open Graph (incluye eventos suspendidos con insignia). | `api/__tests__/geo.test.ts`, `api/__tests__/recommendations.test.ts`, `api/__tests__/public.test.ts`, `__tests__/geo.test.ts`, `__tests__/recommendations.test.ts`, `__tests__/share.test.ts` |
| Accesibilidad WCAG 2.1 AA y usabilidad | Etiquetas, roles, estados, regiones vivas, anillo de foco, atajos de teclado desactivables, temas normal y alto contraste verificados (54/54 pares), escalas de texto, objetivos táctiles ≥ 44×44, script `a11y:audit` y protocolo SUS en `docs/pruebas-usabilidad.md`. | `__tests__/a11y.*`, `scripts/a11y-audit.ts`, `docs/auditoria-accesibilidad.md`, `docs/pruebas-usabilidad.md` |
| Seguridad y auditorías periódicas | Helmet, CORS por lista blanca, rate limits, límites de cuerpo, protección IDOR/SQLi/XSS/SSRF, workflow semanal en GitHub Actions y Dependabot. | `api/__tests__/security.test.ts`, `api/__tests__/config.test.ts`, `__tests__/session.security.test.ts`, `docs/auditoria-seguridad.md` |

---

## Estructura del proyecto

```text
├── App.tsx                       # Proveedores globales y navegación
├── app.json                      # Configuración Expo (slug, scheme, plugins, web lang="es")
├── scripts/a11y-audit.ts         # Auditoría estática de accesibilidad y contraste
├── src/
│   ├── a11y/                     # Contraste WCAG, anuncios, foco visible y atajos de teclado
│   ├── components/               # AppText, AppButton, EventCard, StatusChip, RsvpSelector, SyncBanner, ShareSheet, SimilarEvents, etc.
│   ├── constants/messages.ts     # Todos los textos de interfaz en español
│   ├── context/                  # PreferencesContext, AuthContext, EventsContext, RealtimeContext
│   ├── screens/                  # Login, Registro, Recuperar, Mis eventos, Explorar, Detalle, Formulario, Notificaciones, Calendarios, Perfil
│   ├── services/                 # api, auth, session, storage, queue, sync, merge, network, realtime, notifications, reminders, calendars, geo, recommendations, share, dates, preferences
│   ├── theme/                    # Paleta normal y de alto contraste + escalado tipográfico MD3
│   └── types/                    # Tipos de eventos, preferencias y navegación
├── __tests__/                    # Pruebas funcionales, de seguridad y de accesibilidad de la app
├── api/
│   ├── src/
│   │   ├── db/                   # schema.sql, pool.ts, migrate.ts, seed.ts
│   │   ├── middleware/           # requireAuth, requirePremium, rateLimit
│   │   ├── routes/               # auth, users, events, devices, notifications, calendars, geo, public, dev
│   │   ├── controllers/          # Validación manual y controladores REST
│   │   ├── repository/           # Consultas parametrizadas PostgreSQL
│   │   └── services/             # eventStatus, push, notificationDispatcher, reminderScheduler, calendar, geo, recommendations, realtime
│   └── __tests__/                # Pruebas de integración contra eventos_test y seguridad
├── docs/
│   ├── brief.md                  # Especificación completa
│   ├── guia-demo.md              # Guía para probar push, calendarios y tiempo real en local
│   ├── pruebas-usabilidad.md     # Protocolo de evaluación con tareas T1–T10 y SUS
│   ├── auditoria-seguridad.md    # Informe de seguridad y riesgos aceptados
│   └── auditoria-accesibilidad.md# Informe de accesibilidad WCAG 2.1 AA
└── .github/
    ├── dependabot.yml
    └── workflows/security-and-a11y.yml
```

---

## Cómo ejecutar

La API ya está publicada en `https://examentransversal.novatechnology.site`. Para probar la app no hace falta levantar PostgreSQL ni la API en local.

### 1. Configurar y ejecutar la app

```bash
cp .env.example .env
# .env.example ya apunta a la API pública (HTTPS y WSS)
npm install
npm start       # Expo Dev Server
npm run android # Emulador / dispositivo Android
npm run web     # Versión web
```

`.env` no se sube al repositorio. Las URLs `EXPO_PUBLIC_*` no son secretas: Expo las incluye en el bundle.

### 2. API local (opcional)

Solo si quieres desarrollar contra un servidor propio:

```bash
docker run -d --name eventos-pg -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16-alpine
```

```bash
cd api
cp .env.example .env
# Edita api/.env y configura JWT_SECRET (>= 32 caracteres) y TOKEN_ENCRYPTION_KEY (32 bytes en base64)
npm install
npm run migrate
npm run seed
npm run dev
```

En el `.env` de la raíz, cambia entonces las URLs a la API local: `http://localhost:3000` en web, o la IP de la red local en el celular (`http://192.168.1.10:3000`). En el celular no uses `localhost`.

---

## Comandos de verificación y auditoría

```bash
# En la raíz (app)
npx tsc --noEmit
npx jest
npm run security:test
npm run a11y:test
npx expo export --platform web
npm run a11y:audit
npm run audit

# En api/
cd api
npm run migrate
npx tsc --noEmit
npx jest
npm run security:test
npm run audit
```

## Capturas

A continuación se muestran las capturas reales de la aplicación **Agéndate** ejecutándose en dispositivo Android, conectada a la API desplegada y a Google Calendar.

### Autenticación y recuperación de contraseña

#### Inicio de sesión
Pantalla de acceso principal con validación de correo y contraseña (con botón para mostrar u ocultar la clave), acceso directo a la recuperación de contraseña y enlace para crear una cuenta nueva.

<img src="Imgs/Login.jpeg" alt="Pantalla de inicio de sesión" width="280" />

#### Crear cuenta
Formulario de registro con nombre completo, correo electrónico y contraseña de al menos 8 caracteres, manteniendo la estética accesible y el enlace de retorno al inicio de sesión.

<img src="Imgs/Crear%20Cuenta.jpeg" alt="Pantalla de crear cuenta" width="280" />

#### Recuperar contraseña
Flujo para solicitar un código de recuperación de 6 dígitos válido por 15 minutos, con acceso directo para quienes ya cuentan con un código (`¿Ya tienes un código?`) y enlace para volver a iniciar sesión.

<img src="Imgs/Recuperar%20contrasena.jpeg" alt="Pantalla de recuperar contraseña" width="280" />

#### Nueva contraseña
Formulario para completar el restablecimiento ingresando el correo electrónico, el código de 6 dígitos recibido y la nueva contraseña.

<img src="Imgs/Nueva%20contrasena.jpeg" alt="Pantalla de nueva contraseña" width="280" />

---

### Gestión de eventos y exploración

#### Mis eventos
Vista principal con selector de participación (`Todos`, `Creados por mí`, `Asistiré`), filtros desplegables por `Fechas`, `Estados` y `Categorías`, búsqueda por texto, tarjetas con estado, categoría e indicador de sincronización, y botón `+ Crear`.

<img src="Imgs/Mis%20eventos.jpeg" alt="Pantalla de Mis eventos" width="280" />

#### Explorar eventos públicos
Listado de eventos públicos con búsqueda, carrusel horizontal de categorías y selector de confirmación de asistencia (`Asistiré`, `Quizás`, `No asistiré`) directo en cada tarjeta.

<img src="Imgs/Eventos%20Publicos.jpeg" alt="Pantalla de explorar eventos públicos" width="280" />

#### Detalle del evento
Vista completa del evento: estado, visibilidad, fechas de inicio y término, dirección geocodificada con coordenadas y acceso `Abrir en el mapa`, descripción, controles de estado y visibilidad, botones para compartir y exportar `.ics`, selector de asistencia (RSVP), recordatorios por evento (`24 h`, `1 h`, `15 min`), tarjeta `Gestión del evento` (`Cambiar estado`, `Editar evento`, `Eliminar evento`), lista de asistentes y eventos similares.

<img src="Imgs/Detalles%20Evento.jpeg" alt="Pantalla de detalle del evento" width="280" />

#### Editar evento
Formulario de creación y edición con campos de título, descripción, categoría, etiquetas, selectores de fecha y hora con vista previa, búsqueda de ubicación o GPS (`Usar mi ubicación`), estado del evento, visibilidad y cupo máximo opcional.

<img src="Imgs/Editar%20Evento.jpeg" alt="Pantalla de editar evento" width="280" />

---

### Notificaciones push y del sistema

#### Centro de notificaciones
Historial de avisos recientes con estado `Nueva` / `Leída`, botón `Enviar notificación de prueba`, acción `Marcar todas como leídas`, contador de no leídas en la barra de navegación inferior y alerta emergente recibida en tiempo real.

<img src="Imgs/Notificaciones.jpeg" alt="Centro de notificaciones con notificación entrante" width="280" />

#### Notificación en Android
Notificación entregada en la bandeja nativa del sistema Android, validando los canales configurados y el funcionamiento en dispositivo físico.

<img src="Imgs/Notificacion%20Android.jpeg" alt="Notificación recibida en el panel de Android" width="280" />

---

### Calendario y sincronización externa

#### Calendario mensual
Vista de calendario con navegación por mes, puntos indicadores en los días con actividades, contador mensual y listado de eventos del periodo, junto al botón de configuración (engranaje) para acceder a sincronización y exportación.

<img src="Imgs/Calendario.jpeg" alt="Vista mensual de calendario" width="280" />

#### Sincronización y exportación (sin conectar)
Estado inicial de la pantalla de configuración de calendarios externos: Google Calendar y Outlook Calendar aparecen en estado `Sin conectar` con sus botones para vincular cuenta (`Conectar Google Calendar` y `Conectar Outlook Calendar`), además de las opciones para importar o exportar archivos estándar iCalendar (`.ics`).

<img src="Imgs/Sin%20Sincronizacion%20y%20Exportacion.jpeg" alt="Pantalla de sincronización y exportación sin cuentas conectadas" width="280" />

#### Solicitud de permisos OAuth de Google
Flujo de autenticación OAuth 2.0 real con Google para conceder acceso a Google Calendar desde la API (`novatechnology.site`), manteniendo los tokens cifrados exclusivamente en el servidor.

<img src="Imgs/Solicitud%20uso%20API%20Google.jpeg" alt="Pantalla de consentimiento OAuth de Google" width="280" />

#### Sincronización exitosa
Tras conectar Google Calendar con cuenta real y ejecutar la sincronización, la vista confirma `3 eventos sincronizados`, registra la `Última sincronización` y habilita los controles de `Sincronizar ahora`, `Importar`, `Sincronización automática` y `Desconectar`.

<img src="Imgs/Sincronizacion%20Exitosa.jpeg" alt="Confirmación de sincronización exitosa con Google Calendar" width="280" />

#### Eventos reflejados en Google Calendar
Comprobación directa en la aplicación oficial de Google Calendar en Android, mostrando los eventos sincronizados desde la app (`X2`, `Test`, `Evento publico`).

<img src="Imgs/Calendario%20Google.jpeg" alt="Eventos sincronizados visibles en Google Calendar" width="280" />

---

### Perfil, plan y accesibilidad

#### Mi perfil
Gestión del nombre de usuario, resumen de eventos creados y asistidos, estado del plan (`Plan Premium`), preferencias de notificación (push, canales de recordatorios y cambios de estado, antelaciones predefinidas o personalizada, horario de silencio), opciones de accesibilidad (`Tema de alto contraste`, `Tamaño del texto`, `Reducir movimiento`, `Atajos de teclado`) y cierre de sesión.

<img src="Imgs/Mi%20Perfil.jpeg" alt="Pantalla de perfil, preferencias y accesibilidad" width="280" />

---

## Auth y API

Para probar la autenticación OAuth 2.0 real con **Google Calendar** desde un dispositivo móvil físico (y evitar el bloqueo de redirecciones hacia `localhost`), la API en Express + PostgreSQL se desplegó en un servidor VPS administrado con **Dokploy** (desde la rama `dokploy` mediante `Dockerfile`), publicada bajo el dominio HTTPS `https://examentransversal.novatechnology.site`.

De esta forma:
- El flujo OAuth de Google redirige al callback público de la API (`/calendars/google/callback`), donde el servidor valida el `state`, intercambia el código de autorización y almacena los tokens cifrados con **AES-256-GCM** en PostgreSQL sin exponerlos en el teléfono.
- La app móvil se conecta al servidor tanto por HTTPS (`EXPO_PUBLIC_API_URL`) como por WebSocket seguro (`EXPO_PUBLIC_WS_URL=wss://examentransversal.novatechnology.site/realtime`) para sincronizar eventos y cambios en tiempo real entre dispositivos.
- Al iniciar el contenedor se ejecutan automáticamente las migraciones idempotentes de la base de datos y queda expuesto el endpoint público `/health` para monitoreo.

#### Despliegue y logs de la API en Dokploy
Contenedor en estado `running (healthy)` en Dokploy Server, mostrando la ejecución exitosa de la migración y el servidor escuchando en el puerto `3000`.

<img src="Imgs/ApiDokploy.jpeg" alt="Logs del contenedor de la API desplegada en Dokploy" width="720" />

#### Verificación del endpoint `/health`
Respuesta pública de `https://examentransversal.novatechnology.site/health` confirmando que la API responde correctamente sobre HTTPS (`{"status":"ok",...}`).

<img src="Imgs/ApiHealth.jpeg" alt="Respuesta del endpoint health de la API desplegada" width="720" />

---

## Auditoria Seguridad

### Resultados principales
- **Pruebas de seguridad automatizadas:** **5/5** en la app (`__tests__/session.security.test.ts`) y **13/13** en la API (`api/__tests__/security.test.ts`), complementadas con la validación de entorno en `api/__tests__/config.test.ts`.
- **Auditoría de dependencias (`npm audit --audit-level=high`):** **0 vulnerabilidades críticas y 0 altas** tanto en la raíz como en `api/` (solo moderadas transitivas en herramientas de desarrollo/pruebas como `jest` y `@expo/fingerprint`; no se usa `--force` para preservar la estabilidad del stack).

### Controles verificados
- **Autenticación y sesión:** JWT firmado y verificado estrictamente con `HS256` (rechazo de `alg: none`), `JWT_SECRET` ≥ 32 caracteres validado al arrancar por `assertConfig()`, contraseñas con `bcrypt` (costo 10), recuperación con código de 6 dígitos hasheado (15 min de vigencia, máx. 5 intentos), login con mensaje único y `/auth/forgot` sin enumeración. En la app, el token y usuario viven exclusivamente en `expo-secure-store`, con datos locales aislados por `userId` y sin secretos en logs.
- **Aislamiento y validación:** todas las consultas a PostgreSQL van parametrizadas (`$1, $2…`) con listas blancas en filtros y `ORDER BY` fijo; protección anti-IDOR devolviendo `404` ante recursos ajenos; prevención de *mass assignment* en campos sensibles; escape de XSS en HTML público y callback OAuth; y neutralización de inyección CRLF en `.ics`.
- **Endurecimiento, OAuth y tiempo real:** cabeceras con `helmet`, CORS por lista blanca (sin `*`), *rate limiting* en `/auth/login`, `/auth/forgot`, `/geo/*` y `/notifications/test`, límites de cuerpo (`50 KB` JSON / `512 KB` `.ics`), error `500` genérico sin trazas, tokens OAuth cifrados en reposo con **AES-256-GCM** y `state` firmado de un solo uso (10 min), WebSocket `/realtime` autenticado por primer mensaje (sin token en la URL, tope de 4 KB, 20 msg/s y 5 conexiones por usuario) y protección SSRF.

### Riesgos aceptados
- Código de recuperación impreso en consola únicamente en `NODE_ENV=development` (nunca en producción ni en pruebas).
- Endpoints de demostración (`/internal/*`) y cambio de plan demo (`ENABLE_PLAN_TOGGLE`) habilitados solo en desarrollo y bloqueados en producción (`404` y `assertConfig()`).
- Vulnerabilidades de severidad `moderate` en dependencias transitivas exclusivas de tooling (`glob` / `minimatch` en `jest` y `@expo/fingerprint`), con seguimiento semanal mediante Dependabot.
- Límite de 1 req/s de Nominatim público (mitigado con cola interna, caché PostgreSQL de 7 días y caída limpia) y hub WebSocket en memoria (respaldado por reconciliación vía `GET /events/changes`).

---

## ¿Por qué React Native con Expo?

Elegí React Native con Expo porque ya lo había usado para desarrollar un Sudoku y la experiencia me dejó con ganas de seguir aprendiéndolo. Me gustó poder crear una aplicación y probarla al instante en el celular, a diferencia de Java, donde hay que esperar la compilación, mover e instalar el APK, y repetir todo el proceso cada vez que algo falla o quiero hacer un cambio. En simples palabras, lo seleccioné para seguir aprendiendo este stack.