import { WebSocket } from 'ws';
import { listInterestedAttendeeIds } from '../../repository/attendanceRepository';
import type { EventRecord } from '../../repository/eventsRepository';

export type RealtimeEventType =
  | 'event.created'
  | 'event.updated'
  | 'event.deleted'
  | 'event.status_changed'
  | 'attendance.updated'
  | 'notification.created'
  | 'explore.updated';

export interface ClientConnection {
  socket: WebSocket;
  userId: number;
  seq: number;
  alive: boolean;
}

const MAX_CONNECTIONS_PER_USER = 5;

class RealtimeHub {
  private readonly connections = new Map<number, Set<ClientConnection>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  register(userId: number, socket: WebSocket): ClientConnection {
    let userSet = this.connections.get(userId);
    if (!userSet) {
      userSet = new Set<ClientConnection>();
      this.connections.set(userId, userSet);
    }

    // Máximo 5 conexiones simultáneas por usuario: cerrar la más antigua con 4409
    while (userSet.size >= MAX_CONNECTIONS_PER_USER) {
      const oldest = userSet.values().next().value as ClientConnection | undefined;
      if (!oldest) break;
      userSet.delete(oldest);
      try {
        oldest.socket.close(4409, 'Demasiadas conexiones simultáneas.');
      } catch {
        // Ignorar si ya está cerrada
      }
    }

    const conn: ClientConnection = {
      socket,
      userId,
      seq: 0,
      alive: true,
    };
    userSet.add(conn);
    return conn;
  }

  unregister(conn: ClientConnection): void {
    const userSet = this.connections.get(conn.userId);
    if (!userSet) return;
    userSet.delete(conn);
    if (userSet.size === 0) {
      this.connections.delete(conn.userId);
    }
  }

  getConnectionCount(userId?: number): number {
    if (userId !== undefined) {
      return this.connections.get(userId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.connections.values()) {
      total += set.size;
    }
    return total;
  }

  publishToUser(userId: number, type: RealtimeEventType, data: unknown): void {
    const userSet = this.connections.get(userId);
    if (!userSet || userSet.size === 0) return;

    const ts = new Date().toISOString();
    for (const conn of userSet) {
      if (conn.socket.readyState !== WebSocket.OPEN) continue;
      conn.seq += 1;
      const payload = JSON.stringify({
        type,
        data,
        seq: conn.seq,
        ts,
      });
      try {
        conn.socket.send(payload);
      } catch {
        // La limpieza ocurrirá en el evento close o en el siguiente latido
      }
    }
  }

  publishToUsers(userIds: Iterable<number>, type: RealtimeEventType, data: unknown): void {
    const unique = new Set<number>();
    for (const id of userIds) {
      if (Number.isInteger(id) && id > 0) {
        unique.add(id);
      }
    }
    for (const id of unique) {
      this.publishToUser(id, type, data);
    }
  }

  broadcastExcept(excludedUserIds: ReadonlySet<number>, type: RealtimeEventType, data: unknown): void {
    for (const userId of this.connections.keys()) {
      if (!excludedUserIds.has(userId)) {
        this.publishToUser(userId, type, data);
      }
    }
  }

  startHeartbeat(intervalMs = 30000): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      for (const userSet of this.connections.values()) {
        for (const conn of userSet) {
          if (!conn.alive) {
            userSet.delete(conn);
            try {
              conn.socket.terminate();
            } catch {
              // Ignorar
            }
            continue;
          }
          conn.alive = false;
          try {
            conn.socket.ping();
          } catch {
            // Ignorar
          }
        }
      }
    }, intervalMs);
    this.heartbeatTimer.unref?.();
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  closeAll(): void {
    this.stopHeartbeat();
    for (const userSet of this.connections.values()) {
      for (const conn of userSet) {
        try {
          conn.socket.close(1001, 'Servidor cerrándose.');
        } catch {
          // Ignorar
        }
      }
    }
    this.connections.clear();
  }
}

export const realtimeHub = new RealtimeHub();

export async function publishEventChange(
  tipo: Exclude<RealtimeEventType, 'notification.created' | 'explore.updated'>,
  evento: EventRecord,
  actorId: number,
  extra?: Record<string, unknown>
): Promise<void> {
  const recipients = new Set<number>([evento.ownerId]);

  const othersCanView =
    evento.visibilidad === 'publico' &&
    (evento.estado === 'publicado' ||
      evento.estado === 'en_curso' ||
      evento.estado === 'suspendido' ||
      evento.estado === 'finalizado' ||
      evento.estado === 'cancelado' ||
      tipo === 'event.deleted');

  if (othersCanView) {
    try {
      const attendeeIds = await listInterestedAttendeeIds(evento.id);
      for (const id of attendeeIds) {
        recipients.add(id);
      }
    } catch {
      // Si falla la consulta de asistentes, al menos notificar al dueño
    }
  }

  realtimeHub.publishToUsers(recipients, tipo, {
    event: evento,
    actorId,
    ...(extra ?? {}),
  });

  const affectsExplore =
    (evento.visibilidad === 'publico' &&
      (evento.estado === 'publicado' ||
        evento.estado === 'en_curso' ||
        evento.estado === 'suspendido' ||
        tipo === 'event.deleted' ||
        (tipo === 'event.status_changed' &&
          (extra?.previousStatus === 'publicado' ||
            extra?.previousStatus === 'en_curso' ||
            extra?.previousStatus === 'suspendido')))) ||
    (tipo === 'event.updated' && extra?.previousVisibility === 'publico');

  if (affectsExplore) {
    realtimeHub.broadcastExcept(recipients, 'explore.updated', {
      eventId: evento.id,
    });
  }
}
