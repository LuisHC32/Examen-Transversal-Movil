import type { PushClient, PushMessage, PushSendResult } from './types';

export class SimulatedPushClient implements PushClient {
  private readonly sent: PushMessage[] = [];

  async send(messages: PushMessage[]): Promise<PushSendResult> {
    for (const msg of messages) {
      this.sent.push(msg);
      if (process.env.NODE_ENV === 'development') {
        console.info(
          `[Push simulado] canal=${msg.channelId} tipo=${msg.data.tipo} evento=${msg.data.eventId ?? 'ninguno'} titulo="${msg.title}"`
        );
      }
    }
    return {
      sentCount: messages.length,
      unregisteredTokens: [],
      failedTokens: [],
    };
  }

  getRecordedMessages(): PushMessage[] {
    return [...this.sent];
  }

  clearRecordedMessages(): void {
    this.sent.length = 0;
  }
}
