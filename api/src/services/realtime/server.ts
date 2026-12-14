import http from 'http';
import jwt from 'jsonwebtoken';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { getJwtSecret } from '../../config';
import { findUserById } from '../../repository/usersRepository';
import { ClientConnection, realtimeHub } from './hub';

const MAX_MESSAGE_BYTES = 4096;
const MAX_MESSAGES_PER_SECOND = 20;

export interface AttachRealtimeOptions {
  authTimeoutMs?: number;
  heartbeatMs?: number;
}

export interface AttachedRealtime {
  wss: WebSocketServer;
  close: () => Promise<void>;
}

function rawDataByteLength(data: RawData): number {
  if (typeof data === 'string') return Buffer.byteLength(data, 'utf8');
  if (Buffer.isBuffer(data)) return data.byteLength;
  if (Array.isArray(data)) return data.reduce((sum, b) => sum + b.byteLength, 0);
  return data.byteLength;
}

function rawDataToString(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

export function attachRealtime(
  server: http.Server,
  options?: AttachRealtimeOptions
): AttachedRealtime {
  const authTimeoutMs = options?.authTimeoutMs ?? 5000;
  const heartbeatMs = options?.heartbeatMs ?? 30000;

  const wss = new WebSocketServer({
    server,
    path: '/realtime',
    maxPayload: 64 * 1024,
  });

  realtimeHub.startHeartbeat(heartbeatMs);

  wss.on('connection', (socket: WebSocket) => {
    let authenticatedConn: ClientConnection | null = null;
    const messageTimestamps: number[] = [];

    const authTimer = setTimeout(() => {
      if (!authenticatedConn) {
        try {
          socket.close(4401, 'Autenticación requerida.');
        } catch {
          // Ignorar
        }
      }
    }, authTimeoutMs);
    authTimer.unref?.();

    socket.on('pong', () => {
      if (authenticatedConn) {
        authenticatedConn.alive = true;
      }
    });

    socket.on('message', async (raw: RawData) => {
      const now = Date.now();
      while (messageTimestamps.length > 0 && now - messageTimestamps[0] >= 1000) {
        messageTimestamps.shift();
      }
      messageTimestamps.push(now);
      if (messageTimestamps.length > MAX_MESSAGES_PER_SECOND) {
        socket.close(4400, 'Límite de mensajes por segundo superado.');
        return;
      }

      if (rawDataByteLength(raw) > MAX_MESSAGE_BYTES) {
        socket.close(4400, 'Mensaje demasiado grande.');
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawDataToString(raw));
      } catch {
        socket.close(4400, 'JSON inválido.');
        return;
      }

      if (!parsed || typeof parsed !== 'object') {
        socket.close(4400, 'Mensaje inválido.');
        return;
      }

      const msg = parsed as Record<string, unknown>;

      if (!authenticatedConn) {
        if (msg.type !== 'auth' || typeof msg.token !== 'string' || !msg.token.trim()) {
          clearTimeout(authTimer);
          socket.close(4401, 'Autenticación requerida.');
          return;
        }

        try {
          const payload = jwt.verify(msg.token.trim(), getJwtSecret(), {
            algorithms: ['HS256'],
          });
          const sub = typeof payload === 'object' && payload !== null ? payload.sub : undefined;
          const userId = typeof sub === 'string' && /^[1-9]\d*$/.test(sub) ? Number(sub) : NaN;
          if (!Number.isInteger(userId) || userId <= 0) {
            clearTimeout(authTimer);
            socket.close(4401, 'Token inválido.');
            return;
          }

          const user = await findUserById(userId);
          if (!user) {
            clearTimeout(authTimer);
            socket.close(4401, 'Sesión inválida.');
            return;
          }

          clearTimeout(authTimer);
          if (socket.readyState !== WebSocket.OPEN) {
            return;
          }

          authenticatedConn = realtimeHub.register(user.id, socket);
          socket.send(
            JSON.stringify({
              type: 'auth.ok',
              data: { userId: user.id },
              seq: 0,
              ts: new Date().toISOString(),
            })
          );
        } catch {
          clearTimeout(authTimer);
          socket.close(4401, 'Token inválido o expirado.');
        }
        return;
      }

      if (msg.type === 'ping') {
        socket.send(
          JSON.stringify({
            type: 'pong',
            data: {},
            seq: authenticatedConn.seq,
            ts: new Date().toISOString(),
          })
        );
      }
    });

    const cleanup = () => {
      clearTimeout(authTimer);
      if (authenticatedConn) {
        realtimeHub.unregister(authenticatedConn);
        authenticatedConn = null;
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  const close = (): Promise<void> =>
    new Promise((resolve) => {
      realtimeHub.closeAll();
      wss.close(() => resolve());
    });

  return { wss, close };
}
