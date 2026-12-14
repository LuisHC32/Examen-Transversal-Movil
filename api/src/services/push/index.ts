import { getPushMode } from '../../config';
import { ExpoPushClient } from './expoPushClient';
import { SimulatedPushClient } from './simulatedPushClient';
import type { PushClient } from './types';

export type { PushChannelId, PushClient, PushMessage, PushSendResult } from './types';
export { ExpoPushClient } from './expoPushClient';
export { SimulatedPushClient } from './simulatedPushClient';

const simulatedInstance = new SimulatedPushClient();
const expoInstance = new ExpoPushClient();

export function getPushClient(): PushClient {
  return getPushMode() === 'expo' ? expoInstance : simulatedInstance;
}

export function getSimulatedPushClient(): SimulatedPushClient {
  return simulatedInstance;
}
