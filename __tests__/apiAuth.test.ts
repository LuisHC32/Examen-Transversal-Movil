import {
  ApiError,
  apiFetch,
  resetUnauthorizedGuard,
  setUnauthorizedHandler,
} from '../src/services/api';
import { clearSession, saveSession } from '../src/services/session';

describe('Cliente HTTP y manejo de autenticación (apiFetch)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    await clearSession();
    resetUnauthorizedGuard();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setUnauthorizedHandler(null);
  });

  it('envía cabecera Authorization Bearer cuando existe token activo', async () => {
    await saveSession('jwt-valido-123', {
      id: 1,
      nombre: 'Luis',
      email: 'luis@ejemplo.cl',
      plan: 'free',
    });

    const mockFetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ ok: true }),
    }));
    global.fetch = mockFetch as unknown as typeof fetch;

    const res = await apiFetch<{ ok: boolean }>('/auth/me');
    expect(res).toEqual({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-valido-123');
  });

  it('ejecuta el cierre de sesión por 401 una sola vez ante múltiples respuestas 401', async () => {
    await saveSession('jwt-vencido', {
      id: 1,
      nombre: 'Luis',
      email: 'luis@ejemplo.cl',
      plan: 'free',
    });

    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);

    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' }),
    })) as unknown as typeof fetch;

    await Promise.allSettled([apiFetch('/auth/me'), apiFetch('/users/me/profile')]);

    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    // Al reiniciar la guardia tras un nuevo login vuelve a dispararse
    resetUnauthorizedGuard();
    await expect(apiFetch('/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
  });
});
