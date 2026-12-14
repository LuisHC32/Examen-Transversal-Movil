# Informe de auditoría de accesibilidad (WCAG 2.1 nivel AA)

- **Fecha de auditoría:** 2026-12-13
- **Próxima auditoría programada:** 2026-12-20 (semanal los lunes a las 09:00 America/Santiago mediante GitHub Actions)
- **Alcance:** Todas las pantallas (`src/screens/*.tsx`), componentes reutilizables (`src/components/*.tsx`), tema normal y tema de alto contraste (`src/theme/palette.ts`, `src/theme/theme.ts`), atajos de teclado (`src/a11y/useKeyboardShortcuts.ts`) y exportación web (`dist/index.html`).
- **Herramientas utilizadas:**
  - Jest + `@testing-library/react-native` (`npm run a11y:test`, 5 suites `a11y.*`).
  - Auditoría estática con la API del compilador de TypeScript (`npm run a11y:audit` → `scripts/a11y-audit.ts`).
  - Cálculo automatizado de luminancia relativa WCAG 2.1 (`src/a11y/contrast.ts`).
  - Verificación de exportación web (`npx expo export --platform web`).
  - Lista de verificación manual con TalkBack, VoiceOver y teclado externo (ver `docs/pruebas-usabilidad.md`).

---

## 1. Resultados automatizados

### Auditoría estática (`npm run a11y:audit`)

<!-- A11Y_AUDIT_TABLE_START -->
| Métrica | Resultado (2026-12-14) |
|---|---|
| Archivos analizados (`src/screens` y `src/components`) | 23 |
| Pantallas con encabezado `accessibilityRole="header"` | 11 / 11 |
| Pares de contraste WCAG AA aprobados (normal + alto contraste) | 50 / 50 |
| Exportación web (`dist/index.html` con `lang="es"` y `<title>`) | Verificada |
| Incumplimientos detectados por `a11y:audit` | 0 |
<!-- A11Y_AUDIT_TABLE_END -->

### Pruebas automatizadas (`npm run a11y:test`)

- `a11y.contrast.test.ts`: 3 / 3 pruebas aprobadas (ratios de referencia + 50 pares del tema normal y alto contraste).
- `a11y.components.test.tsx`: 4 / 4 pruebas aprobadas (objetivos táctiles ≥ 44×44, `allowFontScaling`, `maxFontSizeMultiplier`, `LiveRegion`, título del detalle sin recorte en escala *Muy grande*).
- `a11y.keyboard.test.tsx`: 3 / 3 pruebas aprobadas (atajos, exclusión en inputs, desactivación, orden de foco visual en formulario, cierre de diálogo con retorno de foco).
- `a11y.preferences.test.tsx`: 1 / 1 prueba aprobada (cambio de alto contraste y escala de texto desde Perfil con persistencia).
- `a11y.screens.test.tsx`: 3 / 3 pruebas aprobadas (encabezados, etiquetas, roles, estados `selected`/`checked` y ocultación de íconos decorativos en las 8 pantallas principales).
- **Total `a11y:test`:** 5 suites, 14 pruebas aprobadas, 0 fallidas.

---

## 2. Tabla de hallazgos y correcciones

| ID | Severidad | Criterio WCAG 2.1 | Pantalla / Archivo | Estado | Corrección aplicada |
|---|---|---|---|---|---|
| A11Y-01 | Media | 1.4.3 Contraste mínimo | `src/theme/palette.ts` | Corregido | Se ajustaron `onSurfaceVariant`, `outline`, `onSurfaceDisabled` y los 5 chips de estado para superar 4.5:1 en texto y 3:1 en bordes en ambos temas (50/50 pares verificados). |
| A11Y-02 | Media | 1.4.4 Cambio de tamaño de texto | `src/components/AppText.tsx`, `src/screens/EventDetailScreen.tsx` | Corregido | Se garantizó `allowFontScaling` activo, `maxFontSizeMultiplier` (2 / 2.5 en *Muy grande*) y eliminación de `numberOfLines` en el título del detalle. |
| A11Y-03 | Media | 2.1.4 Atajos de teclado | `src/a11y/useKeyboardShortcuts.ts`, `src/screens/ProfileScreen.tsx` | Corregido | Los atajos de una letra ignoran entradas de texto (`INPUT`/`TEXTAREA`/`SELECT`) y pueden desactivarse en *Perfil → Accesibilidad*. |
| A11Y-04 | Baja | 3.1.1 Idioma de la página | `app.json` (`web.lang`, `web.name`) | Corregido | Se configuró `lang: "es"` y título descriptivo en español, verificado en `dist/index.html` por `a11y:audit`. |
| A11Y-05 | Baja | 2.4.7 Foco visible | `src/a11y/useFocusRing.ts`, `AppButton`, `EventCard`, `AccessibleChip`, `RsvpSelector` | Corregido | Se incorporó anillo de foco visible de 3 px con contraste ≥ 3:1 en todos los controles interactivos. |

---

## 3. Lista de verificación manual pendiente en dispositivo físico

- [ ] Validar lectura completa con **TalkBack** en dispositivo Android físico.
- [ ] Validar lectura completa con **VoiceOver** en dispositivo iOS físico.
- [ ] Validar navegación con teclado físico conectado por Bluetooth/USB en Android y navegador de escritorio.
- [ ] Validar escalado de fuente del sistema al 200 % combinado con *Alto contraste*.
- [ ] Ejecutar las pruebas con 3 a 5 participantes siguiendo `docs/pruebas-usabilidad.md`.
