import AsyncStorage from '@react-native-async-storage/async-storage';
import { setOnline } from '../src/services/network';
import { loadLocalPreferences, savePreferences } from '../src/services/preferences';
import { clearSession, saveSession } from '../src/services/session';
import { createTheme } from '../src/theme/theme';

describe('Preferencias y tema accesible (preferences.ts)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('guarda y carga preferencias aisladas por usuario', async () => {
    await saveSession('jwt-1', { id: 1, nombre: 'Uno', email: 'u1@cl.cl', plan: 'free' });

    const saved = await savePreferences({
      altoContraste: true,
      escalaTexto: 'muy_grande',
      recordatoriosMin: [1440, 15],
    });
    expect(saved.altoContraste).toBe(true);
    expect(saved.escalaTexto).toBe('muy_grande');
    expect(saved.recordatoriosMin).toEqual([1440, 15]);

    const reloaded = await loadLocalPreferences();
    expect(reloaded.altoContraste).toBe(true);
    expect(reloaded.escalaTexto).toBe('muy_grande');

    // Otro usuario obtiene valores por defecto
    await saveSession('jwt-2', { id: 2, nombre: 'Dos', email: 'u2@cl.cl', plan: 'free' });
    const user2Prefs = await loadLocalPreferences();
    expect(user2Prefs.altoContraste).toBe(false);
    expect(user2Prefs.escalaTexto).toBe('normal');
  });

  it('escala fuentes y aplica alto contraste en createTheme', () => {
    const normal = createTheme({ altoContraste: false, escalaTexto: 'normal' });
    const large = createTheme({ altoContraste: true, escalaTexto: 'muy_grande' });

    expect(large.custom.altoContraste).toBe(true);
    expect(large.custom.borderWidth).toBe(2);
    expect(large.fonts.bodyLarge.fontSize).toBeGreaterThan(normal.fonts.bodyLarge.fontSize);
  });
});
