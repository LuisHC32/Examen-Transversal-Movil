import { useEffect } from 'react';
import { Platform } from 'react-native';

export type ShortcutTabTarget =
  | 'MisEventos'
  | 'Explorar'
  | 'Notificaciones'
  | 'Calendarios'
  | 'Perfil';

export interface KeyboardShortcutHandlers {
  onNewEvent?: () => void;
  onFocusSearch?: () => void;
  onGoTab?: (tab: ShortcutTabTarget) => void;
  onOpenHelp?: () => void;
  onEscape?: () => void;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: {
    tagName?: string;
    isContentEditable?: boolean;
  } | null;
  preventDefault?: () => void;
}

export function isEditableTarget(target?: KeyEventLike['target']): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function createKeyboardShortcutDispatcher(
  handlers: KeyboardShortcutHandlers,
  opts?: { enabled?: boolean; sequenceTimeoutMs?: number }
): { handleKeyDown: (ev: KeyEventLike) => boolean; reset: () => void } {
  const sequenceTimeoutMs = opts?.sequenceTimeoutMs ?? 1000;
  let pendingG = false;
  let pendingSince = 0;

  const reset = () => {
    pendingG = false;
    pendingSince = 0;
  };

  const handleKeyDown = (ev: KeyEventLike): boolean => {
    // Escape siempre permite cerrar diálogos incluso cuando los atajos de una letra están apagados
    if (ev.key === 'Escape') {
      reset();
      if (handlers.onEscape) {
        ev.preventDefault?.();
        handlers.onEscape();
        return true;
      }
      return false;
    }

    if (opts?.enabled === false) {
      return false;
    }

    if (ev.ctrlKey || ev.metaKey || ev.altKey) {
      return false;
    }

    if (isEditableTarget(ev.target)) {
      return false;
    }

    const key = ev.key;
    const lower = key.toLowerCase();
    const now = Date.now();

    if (pendingG && now - pendingSince <= sequenceTimeoutMs) {
      reset();
      const map: Record<string, ShortcutTabTarget | undefined> = {
        m: 'MisEventos',
        e: 'Explorar',
        n: 'Notificaciones',
        c: 'Calendarios',
        p: 'Perfil',
      };
      const tab = map[lower];
      if (tab && handlers.onGoTab) {
        ev.preventDefault?.();
        handlers.onGoTab(tab);
        return true;
      }
      return false;
    }

    reset();

    if (lower === 'g') {
      pendingG = true;
      pendingSince = now;
      return true;
    }

    if (lower === 'n' && handlers.onNewEvent) {
      ev.preventDefault?.();
      handlers.onNewEvent();
      return true;
    }

    if (key === '/' && handlers.onFocusSearch) {
      ev.preventDefault?.();
      handlers.onFocusSearch();
      return true;
    }

    if (key === '?' && handlers.onOpenHelp) {
      ev.preventDefault?.();
      handlers.onOpenHelp();
      return true;
    }

    return false;
  };

  return { handleKeyDown, reset };
}

export function useKeyboardShortcuts(
  handlers: KeyboardShortcutHandlers,
  enabled = true
): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    const dispatcher = createKeyboardShortcutDispatcher(handlers, { enabled });
    const listener = (event: KeyboardEvent) => {
      dispatcher.handleKeyDown(event as unknown as KeyEventLike);
    };

    window.addEventListener('keydown', listener);
    return () => {
      dispatcher.reset();
      window.removeEventListener('keydown', listener);
    };
  }, [handlers, enabled]);
}
