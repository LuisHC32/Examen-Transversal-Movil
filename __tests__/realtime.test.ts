import { setOnline } from '../src/services/network';
import {
  computeReconnectDelayMs,
  RealtimeClient,
  RealtimeEnvelope,
  RealtimeMode,
  WebSocketLike,
} from '../src/services/realtime';
import { clearSession, saveSession } from '../src/services/session';

class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev?: unknown) => void) | null = null;
  onclose: ((ev?: { code?: number }) => void) | null = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closed = true;
    this.readyState = 3;
    this.onclose?.({ code });
  }

  triggerOpen(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  triggerMessage(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }

  triggerClose(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

describe('Cliente WebSocket de tiempo real (realtime.ts)', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await clearSession();
    setOnline(true);
    await saveSession('jwt-rt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('envía auth al abrir, reconcilia al conectar y detecta saltos de seq', () => {
    const sockets: FakeSocket[] = [];
    const received: RealtimeEnvelope[] = [];
    const modes: RealtimeMode[] = [];
    const onReconcile = jest.fn();

    const client = new RealtimeClient({
      wsUrl: 'ws://localhost:3000/realtime',
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      random: () => 0,
      onModeChange: (m) => modes.push(m),
      onMessage: (e) => received.push(e),
      onReconcileNeeded: onReconcile,
    });

    client.connect();
    expect(sockets).toHaveLength(1);

    sockets[0].triggerOpen();
    expect(JSON.parse(sockets[0].sent[0])).toEqual({ type: 'auth', token: 'jwt-rt-1' });

    sockets[0].triggerMessage({ type: 'auth.ok', seq: 0, ts: new Date().toISOString() });
    expect(client.getMode()).toBe('realtime');
    expect(onReconcile).toHaveBeenCalledTimes(1);

    // Mensaje seq=1 normal
    sockets[0].triggerMessage({
      type: 'event.created',
      data: { event: { id: 1 } },
      seq: 1,
      ts: new Date().toISOString(),
    });
    expect(received).toHaveLength(1);
    expect(onReconcile).toHaveBeenCalledTimes(1);

    // Salto de seq (1 -> 4) dispara reconciliación
    sockets[0].triggerMessage({
      type: 'event.updated',
      data: { event: { id: 1 } },
      seq: 4,
      ts: new Date().toISOString(),
    });
    expect(onReconcile).toHaveBeenCalledTimes(2);

    client.disconnect();
  });

  it('reconecta con retroceso exponencial 1s, 2s, 4s (hasta 30s), activa sondeo tras 3 fallos y no reconecta tras logout', async () => {
    expect(computeReconnectDelayMs(1, () => 0)).toBe(1000);
    expect(computeReconnectDelayMs(2, () => 0)).toBe(2000);
    expect(computeReconnectDelayMs(3, () => 0)).toBe(4000);
    expect(computeReconnectDelayMs(10, () => 0)).toBe(30000);

    const sockets: FakeSocket[] = [];
    const onReconcile = jest.fn();

    const client = new RealtimeClient({
      wsUrl: 'ws://localhost:3000/realtime',
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      random: () => 0,
      pollingIntervalMs: 30000,
      maxFailuresBeforePoll: 3,
      onReconcileNeeded: onReconcile,
    });

    client.connect();
    expect(sockets).toHaveLength(1);

    // Fallo 1 -> espera 1s
    sockets[0].triggerClose(1006);
    jest.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);

    // Fallo 2 -> espera 2s
    sockets[1].triggerClose(1006);
    jest.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(3);

    // Fallo 3 -> cambia a modo sondeo y espera 4s para el siguiente intento WS
    sockets[2].triggerClose(1006);
    expect(client.getMode()).toBe('polling');
    expect(onReconcile).toHaveBeenCalledTimes(1);

    // Sondeo cada 30s
    jest.advanceTimersByTime(30000);
    expect(onReconcile.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Al cerrar sesión se desconecta y no vuelve a reconectar
    const countBeforeLogout = sockets.length;
    await clearSession();
    client.disconnect();
    jest.advanceTimersByTime(60000);
    expect(sockets).toHaveLength(countBeforeLogout);
    expect(client.getMode()).toBe('disconnected');
  });
});
