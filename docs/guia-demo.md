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

1. Configura `.env` en la raíz copiando `.env.example` y colocando la IP local de tu equipo en `EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_WS_URL`.
2. Abre dos sesiones con el mismo usuario (por ejemplo, un emulador Android y `npm run web`).
3. Crea, edita, cambia estado o elimina un evento en una sesión: el cambio aparecerá en la otra en menos de 2 segundos mediante `/realtime`.
4. Activa el modo avión en una sesión, crea o edita un evento y vuelve a conectar: verás el aviso de guardado local, el ícono de pendiente y luego la confirmación `"N cambios sincronizados"`. Si el mismo evento cambió en otro dispositivo mientras estabas sin red, la mezcla conserva tus campos editados (salvo si el evento fue cancelado, finalizado o eliminado en el servidor).
