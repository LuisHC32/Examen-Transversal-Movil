import { assertConfig, getAllowedOrigins } from '../src/config';

describe('Configuración de entorno (assertConfig)', () => {
  const validBaseEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'development',
    JWT_SECRET: 'secreto-valido-de-mas-de-treinta-y-dos-caracteres-1234',
    CORS_ORIGIN: 'http://localhost:8081,http://192.168.1.10:8081',
    TOKEN_ENCRYPTION_KEY: Buffer.from('0123456789abcdef0123456789abcdef', 'utf8').toString('base64'),
    PUSH_MODE: 'simulado',
    ENABLE_PLAN_TOGGLE: 'true',
    ENABLE_DEV_ENDPOINTS: 'true',
  };

  it('acepta una configuración válida en desarrollo', () => {
    expect(() => assertConfig(validBaseEnv)).not.toThrow();
    expect(getAllowedOrigins(validBaseEnv.CORS_ORIGIN)).toEqual([
      'http://localhost:8081',
      'http://192.168.1.10:8081',
    ]);
  });

  it('rechaza JWT_SECRET ausente, corto o de ejemplo', () => {
    expect(() => assertConfig({ ...validBaseEnv, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
    expect(() => assertConfig({ ...validBaseEnv, JWT_SECRET: 'corto-12345' })).toThrow(
      /JWT_SECRET/
    );
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        JWT_SECRET: 'cambia-esto-por-un-secreto-de-al-menos-32-caracteres',
      })
    ).toThrow(/JWT_SECRET/);
  });

  it('rechaza CORS_ORIGIN con comodín "*" y exige origen en producción', () => {
    expect(() => assertConfig({ ...validBaseEnv, CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
    expect(() =>
      assertConfig({ ...validBaseEnv, CORS_ORIGIN: 'http://localhost:8081,*' })
    ).toThrow(/CORS_ORIGIN/);
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'production',
        CORS_ORIGIN: '',
        ENABLE_PLAN_TOGGLE: 'false',
        ENABLE_DEV_ENDPOINTS: 'false',
      })
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rechaza flags de demostración o desarrollo activos en producción', () => {
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'production',
        ENABLE_PLAN_TOGGLE: 'true',
        ENABLE_DEV_ENDPOINTS: 'false',
      })
    ).toThrow(/ENABLE_PLAN_TOGGLE/);

    expect(() =>
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'production',
        ENABLE_PLAN_TOGGLE: 'false',
        ENABLE_DEV_ENDPOINTS: 'true',
      })
    ).toThrow(/ENABLE_DEV_ENDPOINTS/);
  });

  it('rechaza clave de cifrado ausente, ejemplo o distinta de 32 bytes', () => {
    expect(() => assertConfig({ ...validBaseEnv, TOKEN_ENCRYPTION_KEY: '' })).toThrow(
      /TOKEN_ENCRYPTION_KEY/
    );
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        TOKEN_ENCRYPTION_KEY: 'cambia-esto-por-32-bytes-en-base64',
      })
    ).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        TOKEN_ENCRYPTION_KEY: Buffer.from('solo-16-bytes!!!', 'utf8').toString('base64'),
      })
    ).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('rechaza modo de push desconocido o expo sin URL', () => {
    expect(() => assertConfig({ ...validBaseEnv, PUSH_MODE: 'otro' })).toThrow(/PUSH_MODE/);
    expect(() =>
      assertConfig({ ...validBaseEnv, PUSH_MODE: 'expo', EXPO_PUSH_URL: '' })
    ).toThrow(/EXPO_PUSH_URL/);
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        PUSH_MODE: 'expo',
        EXPO_PUSH_URL: 'https://exp.host/--/api/v2/push/send',
      })
    ).not.toThrow();
  });

  it('exige https en RECOMMENDATIONS_URL cuando corre en producción', () => {
    expect(() =>
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'production',
        ENABLE_PLAN_TOGGLE: 'false',
        ENABLE_DEV_ENDPOINTS: 'false',
        RECOMMENDATIONS_URL: 'http://inseguro.local/recs',
      })
    ).toThrow(/RECOMMENDATIONS_URL/);
  });

  it('advierte con console.warn si NOMINATIM_USER_AGENT o NOMINATIM_EMAIL usa un dominio de ejemplo fuera de test', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'development',
        NOMINATIM_USER_AGENT: 'EventosApp/1.0 (contacto@example.com)',
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain('NOMINATIM_USER_AGENT');

      warnSpy.mockClear();
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'development',
        NOMINATIM_EMAIL: 'soporte@example.com',
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);

      // En entorno de test no debe emitir la advertencia
      warnSpy.mockClear();
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'test',
        NOMINATIM_USER_AGENT: 'EventosApp/1.0 (contacto@example.com)',
        NOMINATIM_EMAIL: 'soporte@example.com',
      });
      expect(warnSpy).not.toHaveBeenCalled();

      // Con User-Agent real sin dominio de ejemplo no advierte
      warnSpy.mockClear();
      assertConfig({
        ...validBaseEnv,
        NODE_ENV: 'development',
        NOMINATIM_USER_AGENT:
          'EventosHernandezLuis/1.0 (+https://github.com/LuisHC32/Examen-Transversal-Movil)',
      });
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
