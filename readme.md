# Aplicación Móvil de Gestión de Eventos y Actividades

**Alumno:** Luis Hernandez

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

## Cómo ejecutar en local

### 1. Levantar PostgreSQL 16

```bash
docker run -d --name eventos-pg -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16-alpine
```

### 2. Configurar y ejecutar la API

```bash
cd api
cp .env.example .env
# Edita api/.env y configura JWT_SECRET (>= 32 caracteres) y TOKEN_ENCRYPTION_KEY (32 bytes en base64)
npm install
npm run migrate
npm run seed
npm run dev
```

### 3. Configurar y ejecutar la app

```bash
cp .env.example .env
# Edita .env con la IP local del equipo en EXPO_PUBLIC_API_URL y EXPO_PUBLIC_WS_URL
npm install
npm start       # Expo Dev Server
npm run android # Emulador / dispositivo Android
npm run web     # Versión web
```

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

Para detalles sobre cómo probar notificaciones push (modo simulado y *development build*), credenciales OAuth de Google/Microsoft (o modo demostración) y sincronización en tiempo real, consulta [docs/guia-demo.md](docs/guia-demo.md).
