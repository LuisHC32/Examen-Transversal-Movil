import { isOnline } from './network';
import { getToken } from './session';

export type RealtimeMode = 'disconnected' | 'connecting' | 'realtime' | 'polling' | 'offline';

export interface RealtimeEnvelope {
  type: string;
  data?: Record<string, unknown>;
  seq: number;
  ts: string;
}

export interface WebSocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onclose: ((ev?: { code?: number }) => void) | null;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface RealtimeClientOptions {
  wsUrl?: string;
  createSocket?: WebSocketFactory;
  random?: () => number;
  pollingIntervalMs?: number;
  maxFailuresBeforePoll?: number;
  onModeChange?: (mode: RealtimeMode) => void;
  onMessage?: (envelope: RealtimeEnvelope) => void;
  onReconcileNeeded?: () => void | Promise<void>;
}

export function getWsBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_WS_URL) {
    return process.env.EXPO_PUBLIC_WS_URL;
  }
  const api = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
  return api.replace(/^http/, 'ws').replace(/\/+$/, '') + '/realtime';
}

export function computeReconnectDelayMs(attempt: number, randomFn: () => number = Math.random): number {
  const base = Math.min(30000, 1000 * Math.pow(2, Math.max(0, attempt - 1)));
  const jitter = Math.floor(randomFn() * 1000);
  return base + jitter;
}

export class RealtimeClient {
  private readonly wsUrl: string;
  private readonly createSocket: WebSocketFactory;
  private readonly random: () => number;
  private readonly pollingIntervalMs: number;
  private readonly maxFailuresBeforePoll: number;
  private readonly onModeChange?: (mode: RealtimeMode) => void;
  private readonly onMessage?: (envelope: RealtimeEnvelope) => void;
  private readonly onReconcileNeeded?: () => void | Promise<void>;

  private socket: WebSocketLike | null = null;
  private mode: RealtimeMode = 'disconnected';
  private shouldReconnect = false;
  private reconnectAttempts = 0;
  private consecutiveFailures = 0;
  private lastSeq = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RealtimeClientOptions = {}) {
    this.wsUrl = options.wsUrl ?? getWsBaseUrl();
    this.createSocket =
      options.createSocket ??
      ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    this.random = options.random ?? Math.random;
    this.pollingIntervalMs = options.pollingIntervalMs ?? 30000;
    this.maxFailuresBeforePoll = options.maxFailuresBeforePoll ?? 3;
    this.onModeChange = options.onModeChange;
    this.onMessage = options.onMessage;
    this.onReconcileNeeded = options.onReconcileNeeded;
  }

  getMode(): RealtimeMode {
    return this.mode;
  }

  private setMode(next: RealtimeMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.onModeChange?.(next);
  }

  connect(): void {
    const token = getToken();
    if (!token) {
      this.disconnect();
      return;
    }
    if (!isOnline()) {
      this.stopTimers();
      this.closeSocketOnly();
      this.setMode('offline');
      return;
    }

    this.shouldReconnect = true;
    this.stopPolling();
    this.clearReconnectTimer();
    this.openSocket(token);
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.reconnectAttempts = 0;
    this.consecutiveFailures = 0;
    this.lastSeq = 0;
    this.stopTimers();
    this.closeSocketOnly();
    this.setMode('disconnected');
  }

  pause(): void {
    this.shouldReconnect = false;
    this.stopTimers();
    this.closeSocketOnly();
    this.setMode(isOnline() ? 'disconnected' : 'offline');
  }

  resume(): void {
    this.connect();
  }

  handleConnectivityChange(online: boolean): void {
    if (!online) {
      this.stopTimers();
      this.closeSocketOnly();
      this.setMode('offline');
      return;
    }
    if (getToken()) {
      this.reconnectAttempts = 0;
      this.consecutiveFailures = 0;
      this.connect();
    }
  }

  private openSocket(token: string): void {
    this.closeSocketOnly();
    this.setMode('connecting');

    let ws: WebSocketLike;
    try {
      ws = this.createSocket(this.wsUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.socket = ws;
    let authedThisSocket = false;

    ws.onopen = () => {
      if (this.socket !== ws) return;
      this.lastSeq = 0;
      ws.send(JSON.stringify({ type: 'auth', token }));
    };

    ws.onmessage = (ev) => {
      if (this.socket !== ws) return;
      let parsed: RealtimeEnvelope;
      try {
        parsed = JSON.parse(ev.data) as RealtimeEnvelope;
      } catch {
        return;
      }

      if (parsed.type === 'auth.ok') {
        authedThisSocket = true;
        this.reconnectAttempts = 0;
        this.consecutiveFailures = 0;
        this.lastSeq = 0;
        this.stopPolling();
        this.setMode('realtime');
        void this.onReconcileNeeded?.();
        return;
      }

      if (typeof parsed.seq === 'number' && parsed.seq > 0) {
        if (parsed.seq > this.lastSeq + 1) {
          void this.onReconcileNeeded?.();
        }
        this.lastSeq = Math.max(this.lastSeq, parsed.seq);
      }

      this.onMessage?.(parsed);
    };

    ws.onerror = () => {
      // El evento close gestiona la reconexión
    };

    ws.onclose = (ev) => {
      if (this.socket !== ws) return;
      this.socket = null;

      // 4401 = token inválido/vencido -> no reconectar en bucle
      if (ev?.code === 4401 || !this.shouldReconnect || !getToken()) {
        this.setMode(isOnline() ? 'disconnected' : 'offline');
        return;
      }

      if (!authedThisSocket) {
        this.consecutiveFailures += 1;
      } else {
        this.consecutiveFailures = 1;
      }

      if (this.consecutiveFailures >= this.maxFailuresBeforePoll) {
        this.startPolling();
      }

      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect || !getToken() || !isOnline()) {
      return;
    }
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    const delay = computeReconnectDelayMs(this.reconnectAttempts, this.random);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const token = getToken();
      if (this.shouldReconnect && token && isOnline()) {
        this.openSocket(token);
      }
    }, delay);
  }

  private startPolling(): void {
    this.setMode('polling');
    if (this.pollingTimer) return;
    void this.onReconcileNeeded?.();
    this.pollingTimer = setInterval(() => {
      if (isOnline() && getToken()) {
        void this.onReconcileNeeded?.();
      }
    }, this.pollingIntervalMs);
  }

  private stopPolling(): void {
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private stopTimers(): void {
    this.clearReconnectTimer();
    this.stopPolling();
  }

  private closeSocketOnly(): void {
    if (!this.socket) return;
    const old = this.socket;
    this.socket = null;
    old.onopen = null;
    old.onmessage = null;
    old.onerror = null;
    old.onclose = null;
    try {
      old.close(1000, 'Cierre controlado');
    } catch {
      // Ignorar
    }
  }
}
