import type { PushClient, PushMessage, PushSendResult } from './types';

const MAX_BATCH_SIZE = 100;

export interface ExpoPushClientOptions {
  pushUrl?: string;
  accessToken?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface ExpoTicket {
  status?: 'ok' | 'error';
  details?: {
    error?: string;
  };
}

export class ExpoPushClient implements PushClient {
  private readonly pushUrl: string;
  private readonly accessToken: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(opts: ExpoPushClientOptions = {}) {
    this.pushUrl =
      opts.pushUrl ?? process.env.EXPO_PUSH_URL ?? 'https://exp.host/--/api/v2/push/send';
    this.accessToken = (opts.accessToken ?? process.env.EXPO_ACCESS_TOKEN ?? '').trim();
    this.timeoutMs = opts.timeoutMs ?? 10000;
    this.fetchFn = opts.fetchFn ?? fetch;
  }

  async send(messages: PushMessage[]): Promise<PushSendResult> {
    if (messages.length === 0) {
      return { sentCount: 0, unregisteredTokens: [], failedTokens: [] };
    }

    let sentCount = 0;
    const unregisteredTokens: string[] = [];
    const failedTokens: string[] = [];

    for (let i = 0; i < messages.length; i += MAX_BATCH_SIZE) {
      const batch = messages.slice(i, i + MAX_BATCH_SIZE);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        };
        if (this.accessToken) {
          headers.Authorization = `Bearer ${this.accessToken}`;
        }

        const response = await this.fetchFn(this.pushUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(batch),
          signal: controller.signal,
        });

        if (!response.ok) {
          for (const msg of batch) {
            failedTokens.push(msg.to);
          }
          continue;
        }

        const payload = (await response.json()) as { data?: ExpoTicket[] };
        const tickets = Array.isArray(payload.data) ? payload.data : [];

        for (let idx = 0; idx < batch.length; idx += 1) {
          const msg = batch[idx];
          const ticket = tickets[idx];
          if (!ticket || ticket.status === 'ok') {
            sentCount += 1;
          } else if (ticket.details?.error === 'DeviceNotRegistered') {
            unregisteredTokens.push(msg.to);
          } else {
            failedTokens.push(msg.to);
          }
        }
      } catch {
        for (const msg of batch) {
          failedTokens.push(msg.to);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    return { sentCount, unregisteredTokens, failedTokens };
  }
}
