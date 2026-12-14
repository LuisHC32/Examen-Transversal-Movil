export type PushChannelId = 'recordatorios' | 'cambios_estado';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: {
    tipo: 'recordatorio' | 'cambio_estado' | 'prueba';
    eventId: number | null;
    dedupeKey: string;
  };
  channelId: PushChannelId;
  sound: 'default';
}

export interface PushSendResult {
  sentCount: number;
  unregisteredTokens: string[];
  failedTokens: string[];
}

export interface PushClient {
  send(messages: PushMessage[]): Promise<PushSendResult>;
}
