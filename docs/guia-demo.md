# Guía de demostración local

Esta guía explica cómo levantar el entorno local y cómo demostrar las funcionalidades que dependen de servicios externos (notificaciones push, calendarios OAuth y sincronización en tiempo real).

---

## 1. Base de datos PostgreSQL y API local

1. Inicia PostgreSQL 16 con Docker:

```bash
docker run -d --name eventos-pg -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16-alpine
```

2. Copia `api/.env.example` a `api/.env` y configura un `JWT_SECRET` propio de al menos 32 caracteres y una clave `TOKEN_ENCRYPTION_KEY` de 32 bytes en base64 (puedes generarla con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`).
3. Ejecuta migraciones, datos de demostración y servidor:

```bash
cd api
npm run migrate
npm run seed
npm run dev
```

Usuarios de demostración creados por `npm run seed`:
- Plan gratuito (`free`): `free@eventos.cl` / `DemoFree123!`
- Plan premium (`premium`): `premium@eventos.cl` / `DemoPremium123!`

---

## 2. Notificaciones push y recordatorios

### Limitación de Expo Go en Android
Las notificaciones push remotas requieren una **development build** en Android (`npx expo run:android` o EAS Build), ya que Expo Go no soporta push remoto en los SDK recientes de Expo. En Expo Go y en la web la app funciona con **recordatorios locales** (`expo-notifications`) y con el **centro de notificaciones** en pantalla.

### Probar todo el flujo en modo simulado (`PUSH_MODE=simulado`)
1. Deja `PUSH_MODE=simulado` y `ENABLE_DEV_ENDPOINTS=true` en `api/.env`.
2. Inicia sesión en la app y abre la pestaña **Notificaciones**.
3. Pulsa **Enviar notificación de prueba** (`POST /notifications/test`). La API registra el envío en consola (sin datos sensibles), crea el registro en `notifications` y lo emite por WebSocket.
4. Para disparar el planificador de recordatorios con un reloj controlado sin esperar horas reales, llama a:

```bash
curl -X POST http://localhost:3000/internal/reminders/run \
  -H "Authorization: Bearer <TU_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"now":"2026-12-20T17:45:00.000Z"}'
```

5. Para probar **horas de silencio** (por ejemplo `22:00` a `07:00`), configúralas en **Perfil → Preferencias de notificación**. Un tick dentro de la ventana marca el envío como `diferida`; un tick posterior fuera del silencio la entrega automáticamente siempre que el evento no haya comenzado.

### Push real con Expo Push API (`PUSH_MODE=expo`)
1. Compila una *development build* con `eas build --profile development` y configura `extra.eas.projectId` en `app.json`.
2. Define `PUSH_MODE=expo`, `EXPO_PUSH_URL=https://exp.host/--/api/v2/push/send` y opcionalmente `EXPO_ACCESS_TOKEN` en `api/.env`.
3. Inicia sesión desde un dispositivo físico: la app pedirá permiso, creará los canales `recordatorios` y `cambios_estado` y registrará su `ExpoPushToken` en `POST /devices`. Al cerrar sesión, lo eliminará con `DELETE /devices/:deviceId`.

---

## 3. Sincronización en tiempo real y modo sin conexión

1. Configura `.env` en la raíz copiando `.env.example`. Ese archivo ya apunta a la API pública. Si estás usando la API local, cambia `EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_WS_URL` a la IP de tu equipo.
2. Abre dos sesiones con el mismo usuario (por ejemplo, un emulador Android y `npm run web`).
3. Crea, edita, cambia estado o elimina un evento en una sesión: el cambio aparecerá en la otra en menos de 2 segundos mediante `/realtime`.
4. Activa el modo avión en una sesión, crea o edita un evento y vuelve a conectar: verás el aviso de guardado local, el ícono de pendiente y luego la confirmación `"N cambios sincronizados"`. Si el mismo evento cambió en otro dispositivo mientras estabas sin red, la mezcla conserva tus campos editados (salvo si el evento fue cancelado, finalizado o eliminado en el servidor).

---

## 4. Calendarios externos (Google Calendar, Outlook Calendar y `.ics`)

### Modo demostración (sandbox) sin credenciales OAuth
Si en `api/.env` las variables `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` o `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` están vacías, la API activa automáticamente el **modo sandbox** para ese proveedor:
- Usa la misma interfaz `CalendarProvider` y el mismo flujo de exportación, importación y prevención de duplicados sobre la tabla `sandbox_calendar_events`.
- Al pulsar **Conectar**, siembra 3 eventos externos de ejemplo (idempotente) y la pantalla muestra claramente **"Conectado en modo demostración (sin cuenta real)."**
- Se puede probar **Sincronizar ahora**, **Importar**, el bloqueo de **Sincronización automática** en plan `free`, y la importación/exportación real de archivos `.ics` (RFC 5545) sin cuentas de terceros.

### Cómo configurar credenciales reales de Google Cloud
1. Entra a [Google Cloud Console](https://console.cloud.google.com/) y crea o selecciona un proyecto.
2. En **APIs y servicios → Biblioteca**, habilita **Google Calendar API**.
3. Configura la **Pantalla de consentimiento OAuth** (tipo Externo, agrega tu correo como usuario de prueba) e incluye el alcance `https://www.googleapis.com/auth/calendar.events`.
4. En **Credenciales → Crear credenciales → ID de cliente de OAuth**, elige **Aplicación web**.
5. Agrega como URI de redirección autorizada el valor exacto de `GOOGLE_REDIRECT_URI` (en local: `http://localhost:3000/calendars/google/callback`).
6. Copia el **ID de cliente** y el **Secreto de cliente** en `api/.env` (`GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`) y reinicia la API.

### Cómo configurar credenciales reales de Microsoft Entra (Outlook)
1. Entra al [Centro de administración de Microsoft Entra](https://entra.microsoft.com/) → **Registros de aplicaciones → Nuevo registro**.
2. Elige tipos de cuenta admitidos (cuentas organizativas y personales de Microsoft) y configura el URI de redirección tipo **Web** igual a `MICROSOFT_REDIRECT_URI` (en local: `http://localhost:3000/calendars/outlook/callback`).
3. En **Certificados y secretos**, crea un nuevo secreto de cliente y cópialo en `MICROSOFT_CLIENT_SECRET`; copia el ID de aplicación en `MICROSOFT_CLIENT_ID`.
4. En **Permisos de API → Agregar permiso → Microsoft Graph → Permisos delegados**, agrega `Calendars.ReadWrite`, `offline_access` y `User.Read`.
5. Reinicia la API: `GET /calendars/connections` pasará automáticamente a informar `modo: "real"`, la app abrirá el navegador OAuth con `WebBrowser.openAuthSessionAsync` y la API almacenará los tokens cifrados con AES-256-GCM en `calendar_connections`.

---

## 5. Ubicación, recomendaciones y compartir

- **Ubicación (Nominatim):** la API actúa como proxy hacia OpenStreetMap Nominatim respetando 1 petición por segundo, cabecera `User-Agent` propia y caché de 7 días en `geo_cache`. Si Nominatim no responde, devuelve `200` con `fuente: "no_disponible"` para que siempre puedas escribir la dirección manualmente.
- **Recomendaciones:** combina categoría, etiquetas, distancia (Haversine ≤ 25 km) y cercanía de fecha; si se configura `RECOMMENDATIONS_URL` (obligatorio `https://` en producción) en plan `premium`, mezcla resultados externos. Sin conexión, la app calcula sugerencias locales con los datos guardados en el dispositivo.
- **Compartir:** los eventos `publico` + `publicado`/`en_curso` generan un enlace público HTML con Open Graph en `PUBLIC_BASE_URL/public/eventos/:id` (con escape HTML contra XSS) y accesos directos para la hoja nativa, X, WhatsApp, LinkedIn y copiar resumen. Los eventos privados o borradores solo permiten copiar el resumen.

