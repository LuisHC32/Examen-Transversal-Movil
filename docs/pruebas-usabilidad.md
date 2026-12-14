# Protocolo y registro de pruebas de usabilidad

> **Nota:** Esta plantilla define el protocolo completo para ejecutar pruebas moderadas con entre 3 y 5 participantes reales. Las celdas marcadas como *A completar* deben llenarse durante las sesiones reales sin inventar datos.

---

## 1. Información general de la evaluación

- **Objetivo:** Evaluar la eficacia, eficiencia y satisfacción de los usuarios al gestionar eventos, notificaciones, calendarios externos, modo sin conexión y ajustes de accesibilidad en la aplicación móvil y web.
- **Fecha de ejecución:** *A completar*
- **Facilitador:** Luis Hernández
- **Dispositivos de prueba:** *A completar (ej. Android físico con TalkBack, iOS con VoiceOver, navegador de escritorio con teclado)*
- **Perfil de participantes (3 a 5 personas):** incluir al menos una persona usuaria de lector de pantalla o texto aumentado si está disponible.

| Participante | Perfil / experiencia móvil | Tecnología de apoyo usada | Dispositivo | Fecha |
|---|---|---|---|---|
| P1 | *A completar* | *Ninguna / TalkBack / Letra grande* | *A completar* | *A completar* |
| P2 | *A completar* | *A completar* | *A completar* | *A completar* |
| P3 | *A completar* | *A completar* | *A completar* | *A completar* |
| P4 (opcional) | *A completar* | *A completar* | *A completar* | *A completar* |
| P5 (opcional) | *A completar* | *A completar* | *A completar* | *A completar* |

---

## 2. Escenarios y tareas evaluadas

| ID | Tarea | Criterio de éxito | Tiempo máximo esperado |
|---|---|---|---|
| **T1** | Registrarse e iniciar sesión | Crea cuenta nueva, accede a *Mis eventos*, cierra sesión y vuelve a entrar. | 90 s |
| **T2** | Crear un evento con fecha y lugar | Completa título, fecha/hora de inicio y término, busca o ingresa un lugar y guarda el evento. | 120 s |
| **T3** | Filtrar por estado y buscar | Encuentra un evento específico usando la barra de búsqueda y el chip de filtro por estado. | 45 s |
| **T4** | Cambiar el estado a publicado | Abre el detalle del evento en borrador, selecciona *Cambiar estado* y lo pasa a *Publicado*. | 45 s |
| **T5** | Confirmar asistencia en un evento ajeno | Entra a *Explorar*, selecciona un evento público de otro usuario y marca *Asistiré*. | 60 s |
| **T6** | Configurar un recordatorio de 15 minutos | Abre *Perfil → Preferencias de notificación* (o el detalle del evento) y activa la antelación de 15 min. | 60 s |
| **T7** | Conectar un calendario e importar un evento | En *Calendarios*, conecta Google o Outlook (real o demostración) y pulsa *Importar* verificando el resumen. | 90 s |
| **T8** | Usar la app sin conexión y comprobar sincronización | Activa modo avión, crea o edita un evento, observa el aviso offline y al reconectar verifica que se sincroniza. | 120 s |
| **T9** | Compartir un evento | Desde el detalle de un evento público publicado, abre *Compartir evento* y copia el resumen o elige una red. | 45 s |
| **T10** | Activar alto contraste y letra grande | En *Perfil → Accesibilidad*, activa *Tema de alto contraste* y cambia el tamaño del texto a *Muy grande*. | 45 s |

---

## 3. Registro de métricas por tarea

| Tarea | Tasa de éxito (%) | Tiempo promedio (s) | Errores observados | Observaciones |
|---|---|---|---|---|
| T1 | *A completar* | *A completar* | *A completar* | *A completar* |
| T2 | *A completar* | *A completar* | *A completar* | *A completar* |
| T3 | *A completar* | *A completar* | *A completar* | *A completar* |
| T4 | *A completar* | *A completar* | *A completar* | *A completar* |
| T5 | *A completar* | *A completar* | *A completar* | *A completar* |
| T6 | *A completar* | *A completar* | *A completar* | *A completar* |
| T7 | *A completar* | *A completar* | *A completar* | *A completar* |
| T8 | *A completar* | *A completar* | *A completar* | *A completar* |
| T9 | *A completar* | *A completar* | *A completar* | *A completar* |
| T10 | *A completar* | *A completar* | *A completar* | *A completar* |

---

## 4. Cuestionario SUS (System Usability Scale)

Escala de 1 (*Totalmente en desacuerdo*) a 5 (*Totalmente de acuerdo*).

1. Creo que me gustaría utilizar esta aplicación con frecuencia.
2. Encontré la aplicación innecesariamente compleja.
3. Pensé que la aplicación era fácil de usar.
4. Creo que necesitaría el apoyo de una persona técnica para poder utilizar esta aplicación.
5. Encontré que las diversas funciones de la aplicación estaban bien integradas.
6. Pensé que había demasiada inconsistencia en esta aplicación.
7. Imagino que la mayoría de las personas aprenderían a usar esta aplicación muy rápidamente.
8. Encontré la aplicación muy engorrosa de usar.
9. Me sentí muy seguro al usar la aplicación.
10. Necesité aprender muchas cosas antes de poder empezar a usar esta aplicación.

### Fórmula de cálculo SUS
- **Ítems impares (1, 3, 5, 7, 9):** `puntaje = respuesta - 1`
- **Ítems pares (2, 4, 6, 8, 10):** `puntaje = 5 - respuesta`
- **Puntaje SUS total:** `(suma de los 10 puntajes) × 2.5` (rango 0 a 100)

### Tabla de interpretación

| Rango SUS | Calificación | Interpretación |
|---|---|---|
| ≥ 85 | Excelente | Experiencia sobresaliente |
| 68 – 84 | Aceptable / Buena | Cumple el estándar de usabilidad (umbral ≥ 68) |
| 51 – 67 | Marginal | Requiere mejoras focalizadas |
| ≤ 50 | Inaceptable | Requiere rediseño de flujos críticos |

### Resultados SUS por participante

| Participante | P1..P10 (respuestas) | Puntaje SUS |
|---|---|---|
| P1 | *A completar* | *A completar* |
| P2 | *A completar* | *A completar* |
| P3 | *A completar* | *A completar* |
| **Promedio general** | — | *A completar* |

---

## 5. Tabla de hallazgos

| ID | Tarea | Problema detectado | Severidad (alta/media/baja) | Recomendación | Estado |
|---|---|---|---|---|---|
| H-01 | *A completar* | *A completar* | *A completar* | *A completar* | *Pendiente* |

---

## 6. Lista de verificación manual con lectores de pantalla y teclado externo

### TalkBack (Android) y VoiceOver (iOS)
- [ ] Recorrido completo en *Login*, *Registro*, *Recuperar* y *Nueva contraseña* anuncia etiquetas y errores de formulario.
- [ ] En *Mis eventos*, cada tarjeta se lee como una sola unidad con título, estado, fecha, lugar, RSVP y estado de sincronización; los íconos decorativos no interrumpen la lectura.
- [ ] Los filtros por ámbito, estado y categoría anuncian *seleccionado / no seleccionado*.
- [ ] En *Detalle del evento*, el selector RSVP anuncia estado seleccionado y los diálogos de estado/eliminación retienen el foco (`accessibilityViewIsModal`).
- [ ] En *Notificaciones*, *Calendarios* y *Perfil*, todos los interruptores anuncian *activado / desactivado* y las regiones vivas anuncian confirmaciones y errores.
- [ ] Con texto del sistema aumentado y escala *Muy grande*, el título del detalle y las tarjetas permanecen legibles sin recortes críticos.

### Teclado externo (web / Android)
- [ ] Navegación completa con `Tab` y `Shift+Tab` siguiendo el orden visual, con anillo de foco visible de alto contraste.
- [ ] Activación de botones, chips y tarjetas con `Enter` y `Espacio`.
- [ ] Atajos `N` (nuevo evento), `/` (búsqueda), `G` + `M/E/N/C/P` (pestañas), `?` (ayuda) y `Esc` (cerrar diálogo y devolver foco) funcionan y no interfieren al escribir en campos de texto.
- [ ] Desactivar *Atajos de teclado* en *Perfil → Accesibilidad* deshabilita inmediatamente los atajos de una letra.
