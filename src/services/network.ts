import NetInfo, { NetInfoState } from '@react-native-community/netinfo';

type OnlineListener = (online: boolean) => void;

let onlineState = true;
const listeners = new Set<OnlineListener>();

function computeOnline(state: NetInfoState): boolean {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

export function isOnline(): boolean {
  return onlineState;
}

export function setOnline(next: boolean): void {
  if (onlineState === next) return;
  onlineState = next;
  listeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Un oyente con error no debe detener a los demás
    }
  });
}

export function subscribeOnline(listener: OnlineListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function listenNetInfo(): () => void {
  return NetInfo.addEventListener((state) => {
    setOnline(computeOnline(state));
  });
}
