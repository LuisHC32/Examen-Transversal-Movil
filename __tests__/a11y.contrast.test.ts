import { checkContrastPairs, contrastRatio } from '../src/a11y/contrast';
import { getThemeContrastPairs, highContrastTheme, normalTheme } from '../src/theme/theme';

describe('Accesibilidad: contraste de colores WCAG 2.1 AA', () => {
  it('calcula ratios de referencia conocidos con precisión', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 2);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 2);
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 1);
  });

  it('todos los pares de color del tema normal cumplen AA (4.5:1 texto, 3:1 componentes)', () => {
    const results = checkContrastPairs(getThemeContrastPairs(normalTheme));
    const failing = results.filter((r) => !r.pass);
    expect(failing).toEqual([]);
  });

  it('todos los pares de color del tema de alto contraste cumplen AA y texto principal >= 12:1', () => {
    const results = checkContrastPairs(getThemeContrastPairs(highContrastTheme));
    const failing = results.filter((r) => !r.pass);
    expect(failing).toEqual([]);

    expect(
      contrastRatio(highContrastTheme.colors.onBackground, highContrastTheme.colors.background)
    ).toBeGreaterThanOrEqual(12);
    expect(
      contrastRatio(highContrastTheme.colors.onSurface, highContrastTheme.colors.surface)
    ).toBeGreaterThanOrEqual(12);
  });
});
