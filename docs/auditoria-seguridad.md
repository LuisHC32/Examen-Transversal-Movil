# Informe de auditoría de seguridad

- **Fecha de auditoría:** 2026-12-13
- **Próxima revisión programada:** 2026-12-20 (ejecución semanal automatizada en `.github/workflows/security-and-a11y.yml` y actualización con `.github/dependabot.yml`)
- **Alcance:** Aplicación móvil/web Expo (`src/`) y API REST + WebSocket (`api/src/`), configuración de entorno, almacenamiento de credenciales y dependencias npm.
- **Herramientas utilizadas:**
  - `npm run security:test` en la raíz (`__tests__/session.security.test.ts`).
  - `npm run security:test` en `api/` (`api/__tests__/security.test.ts`).
  - `npm run audit` (`npm audit --audit-level=high`) en la raíz y en `api/`.
  - Revisión estática de configuración (`api/__tests__/config.test.ts`).

---

## 1. Resultados de pruebas y auditoría de dependencias

### Pruebas de seguridad automatizadas
- **App (`npm run security:test`):** 1 suite aprobada, 5 / 5 pruebas en verde.
- **API (`cd api && npm run security:test`):** 1 suite aprobada, 13 / 13 pruebas en verde (autenticación JWT, IDOR, mass assignment, SQL injection, Helmet, CORS, límites de tamaño 50 KB / 512 KB, rate limit, 500 sin stack, WebSocket sin auth, OAuth state y XSS).

### Auditoría de dependencias (`npm audit`)
- **Raíz (`npm run audit` — umbral `high`):** código de salida `0` (**0 vulnerabilidades críticas, 0 altas**, 22 moderadas en dependencias transitivas de tooling).
- **API (`cd api && npm run audit` — umbral `high`):** código de salida `0` (**0 vulnerabilidades críticas, 0 altas**, 18 moderadas en dependencias transitivas de Jest).
- No se ejecutó `npm audit fix --force` porque degradaría `jest` (a 30.4.2) o `expo`, incumpliendo la política de estabilidad del stack.

---

## 2. Tabla de hallazgos

| ID | Severidad | Componente | Hallazgo | Estado | Corrección / Mitigación |
|---|---|---|---|---|---|
| SEC-01 | Crítica (preventiva) | API Auth / JWT | Rechazo de algoritmos débiles (`alg: none`) y secretos por defecto | Corregido y verificado | `jwt.verify` y `jwt.sign` fuerzan `HS256`; `assertConfig()` exige `JWT_SECRET` ≥ 32 caracteres distinto de ejemplos. |
| SEC-02 | Alta (preventiva) | API Eventos / Notificaciones / Calendarios | Riesgo de acceso horizontal (IDOR) y mass assignment | Corregido y verificado | Todas las consultas filtran por `req.user.id` devolviendo `404` ante recursos ajenos; campos sensibles (`owner_id`, `plan`, `provider`, `external_id`, `version`, `estado`) nunca se asignan masivamente. |
| SEC-03 | Alta (preventiva) | API Calendarios OAuth | Exposición de tokens OAuth o reutilización de `state` | Corregido y verificado | Tokens cifrados en reposo con AES-256-GCM (IV aleatorio); `state` firmado HS256 con vencimiento de 10 min y un solo uso; los tokens nunca se devuelven a la app. |
| SEC-04 | Alta (preventiva) | API HTML público y `.ics` | Riesgo de XSS en vistas HTML e inyección CRLF en `.ics` | Corregido y verificado | Escape de `& < > " '` en `/public/eventos/:id` y `/calendars/:provider/callback`; escape RFC 5545 y neutralización de `\r\n` en `ics.ts`. |
| SEC-05 | Media | Tooling (raíz y `api/`) | Vulnerabilidades moderadas en `glob <=14.0.5` y `minimatch 7–11.0.7` dentro de `jest` y `@expo/fingerprint` | Riesgo aceptado temporalmente | Solo afectan herramientas de pruebas/build en desarrollo, no se ejecutan con entradas no confiables en producción. Revisión programada: 2026-12-20. |

---

## 3. Controles de seguridad verificados

- [x] **Consultas parametrizadas (`$1, $2…`)** en todos los repositorios y lista blanca estricta de columnas/valores en filtros y `ORDER BY` fijo.
- [x] **Hash de contraseñas con `bcrypt` (costo 10)**, mínimo 8 caracteres y `password_hash` nunca expuesto en respuestas.
- [x] **Aislamiento por `user_id` con respuesta `404`** en eventos, asistentes, notificaciones, dispositivos, preferencias y conexiones de calendario.
- [x] **Mensaje único de login** (`"Email o contraseña incorrectos"`) y **`/auth/forgot` sin enumeración de usuarios**.
- [x] **Recuperación de contraseña** con código de 6 dígitos hasheado, vigencia de 15 minutos y tope estricto de 5 intentos.
- [x] **Cabeceras de seguridad (`helmet`)**, **CORS por lista blanca** (sin `*`), **límite global JSON de 50 KB** (`413`) y **512 KB** específico para `.ics`.
- [x] **Rate limiting** en `/auth/login`, `/auth/forgot`, `/geo/*` y `/notifications/test`.
- [x] **Error 500 genérico** (`{ "error": "Error interno del servidor" }`) sin stack ni rutas internas.
- [x] **Token JWT y usuario solo en `expo-secure-store`** (`auth-token` / `auth-user`), nunca en `AsyncStorage`; claves locales aisladas por `userId`; sin secretos ni tokens en `console.*`.
- [x] **Cifrado de tokens OAuth en reposo** con AES-256-GCM y `TOKEN_ENCRYPTION_KEY` validada de 32 bytes.
- [x] **WebSocket `/realtime` autenticado por primer mensaje**, sin token en URL, tope de 4 KB, 20 mensajes/s y 5 conexiones por usuario.
- [x] **Rutas de demostración (`/internal/*`, `PUT /users/me/plan`) deshabilitadas en producción** y rechazadas por `assertConfig()`.
- [x] **Protección SSRF:** la API solo llama a hosts fijos o configurados en `.env`, exigiendo `https://` para `RECOMMENDATIONS_URL` en producción.

---

## 4. Riesgos aceptados y decisiones documentadas

| Riesgo / Decisión | Severidad | Motivo de aceptación | Fecha de revisión |
|---|---|---|---|
| Código de recuperación de contraseña mostrado en consola solo cuando `NODE_ENV=development` | Baja | Sin servicio SMTP en entorno académico local; nunca se imprime en producción ni en pruebas. | 2026-12-20 |
| Modo sandbox de calendarios y cambio de plan demo (`ENABLE_PLAN_TOGGLE`, `ENABLE_DEV_ENDPOINTS`) | Baja | Permiten evaluar todos los flujos sin cuentas OAuth ni pasarela de pago; bloqueados en producción por `assertConfig()` y respondidos con `404`. | 2026-12-20 |
| Push remoto en Expo Go no disponible en Android | Informativa | Limitación de Expo Go; se usa *development build* para push real y `PUSH_MODE=simulado` + recordatorios locales para desarrollo. | 2026-12-20 |
| `glob` / `minimatch` (severidad `moderate`) en `jest` y `@expo/fingerprint` | Moderada | Dependencias exclusivas de desarrollo/testing; corregirlas hoy requiere `--force` degradando `jest` o `expo`. Se revisará con las PR semanales de Dependabot. | 2026-12-20 |
| Nominatim público con límite de 1 req/s | Baja | Mitigado con cola interna de 1 req/s, caché PostgreSQL de 7 días y caída limpia (`no_disponible`). En producción migrar a instancia propia. | 2026-12-20 |
| Hub WebSocket en memoria (instancia única) | Baja | Suficiente para despliegue de una instancia; la reconciliación por `GET /events/changes` cubre cualquier mensaje perdido. | 2026-12-20 |
