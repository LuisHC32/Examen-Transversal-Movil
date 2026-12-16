import { generateIcs, IcsParseError, parseIcs } from '../src/services/calendar/ics';

describe('Generador y lector RFC 5545 (.ics)', () => {
  it('genera VCALENDAR con campos obligatorios, escape, pliegue a 75 octetos, CRLF, STATUS y VALARM', () => {
    const ics = generateIcs(
      [
        {
          id: 42,
          titulo: 'Reunión; con, caracteres\\especiales\ny línea muy larga para probar el plegado automático según RFC 5545 en UTF-8',
          descripcion: 'Primera línea\nSegunda línea; con coma,',
          categoria: 'negocios',
          startsAt: '2026-12-20T18:00:00.000Z',
          endsAt: '2026-12-20T20:00:00.000Z',
          lugar: 'Av. Providencia 123, Santiago',
          latitude: -33.4255,
          longitude: -70.6149,
          estado: 'publicado',
          externalId: null,
          provider: null,
        },
        {
          id: 43,
          titulo: 'Borrador',
          descripcion: '',
          categoria: 'general',
          startsAt: '2026-12-21T10:00:00.000Z',
          endsAt: '2026-12-21T11:00:00.000Z',
          lugar: null,
          latitude: null,
          longitude: null,
          estado: 'borrador',
          externalId: null,
          provider: null,
        },
        {
          id: 44,
          titulo: 'Cancelado',
          descripcion: '',
          categoria: 'general',
          startsAt: '2026-12-22T10:00:00.000Z',
          endsAt: '2026-12-22T11:00:00.000Z',
          lugar: null,
          latitude: null,
          longitude: null,
          estado: 'cancelado',
          externalId: null,
          provider: null,
        },
      ],
      new Map([[42, [60, 15]]])
    );

    expect(ics).toContain('\r\n');
    expect(ics).toContain('PRODID:-//Eventos Hernandez Luis//ES');
    expect(ics).toContain('UID:evento-42@eventos-hernandez-luis');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('GEO:-33.4255;-70.6149');
    expect(ics).toContain('TRIGGER:-PT60M');
    expect(ics).toContain('TRIGGER:-PT15M');

    // Cada línea física debe tener <= 75 octetos UTF-8
    const physicalLines = ics.split('\r\n').filter((l) => l.length > 0);
    for (const line of physicalLines) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }

    // Ida y vuelta (generar -> leer) conserva título, descripción, lugar y fechas
    const parsed = parseIcs(ics, 'America/Santiago');
    expect(parsed).toHaveLength(3);
    expect(parsed[0].uid).toBe('evento-42@eventos-hernandez-luis');
    expect(parsed[0].titulo).toContain('Reunión; con, caracteres\\especiales');
    expect(parsed[0].descripcion).toBe('Primera línea\nSegunda línea; con coma,');
    expect(parsed[0].lugar).toBe('Av. Providencia 123, Santiago');
    expect(parsed[0].startsAt).toBe('2026-12-20T18:00:00.000Z');
  });

  it('neutraliza inyección de propiedades mediante CRLF en el título', () => {
    const ics = generateIcs([
      {
        id: 1,
        titulo: 'Normal\r\nATTENDEE:mailto:atacante@evil.com',
        descripcion: '',
        categoria: 'general',
        startsAt: '2026-12-20T10:00:00.000Z',
        endsAt: '2026-12-20T11:00:00.000Z',
        lugar: null,
        latitude: null,
        longitude: null,
        estado: 'publicado',
        externalId: null,
        provider: null,
      },
    ]);

    const lines = ics.split('\r\n');
    expect(lines.some((l) => l.startsWith('ATTENDEE:'))).toBe(false);
    expect(ics).toContain('\\nATTENDEE:mailto:atacante@evil.com');
  });

  it('exporta un evento suspendido con STATUS:TENTATIVE', () => {
    const ics = generateIcs([
      {
        id: 55,
        titulo: 'Feria pausada',
        descripcion: 'Reprogramación pendiente',
        categoria: 'cultura',
        startsAt: '2026-12-23T15:00:00.000Z',
        endsAt: '2026-12-23T18:00:00.000Z',
        lugar: 'Centro Cultural',
        latitude: null,
        longitude: null,
        estado: 'suspendido',
        externalId: null,
        provider: null,
      },
    ]);

    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).not.toContain('STATUS:CANCELLED');
  });

  it('lee UTC, hora flotante, VALUE=DATE, TZID, líneas plegadas, detecta RRULE y rechaza archivo corrupto', () => {
    const sample = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:uid-utc',
      'DTSTART:20261220T150000Z',
      'DTEND:20261220T160000Z',
      'SUMMARY:Evento plegado ',
      ' en dos líneas',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:uid-allday',
      'DTSTART;VALUE=DATE:20261225',
      'DTEND;VALUE=DATE:20261226',
      'SUMMARY:Navidad',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:uid-tzid',
      'DTSTART;TZID=America/Santiago:20261220T100000',
      'DTEND;TZID=America/Santiago:20261220T110000',
      'SUMMARY:Con zona horaria',
      'RRULE:FREQ=WEEKLY;COUNT=5',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:uid-floating',
      'DTSTART:20261222T090000',
      'DTEND:20261222T100000',
      'SUMMARY:Hora flotante',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const events = parseIcs(sample, 'America/Santiago');
    expect(events).toHaveLength(4);
    expect(events[0].titulo).toBe('Evento plegado en dos líneas');
    expect(events[0].startsAt).toBe('2026-12-20T15:00:00.000Z');
    // Todo el día en América/Santiago (UTC-3 en diciembre): 00:00 local = 03:00Z, 23:59 local = 02:59Z del día siguiente
    expect(events[1].startsAt).toBe('2026-12-25T03:00:00.000Z');
    expect(events[1].endsAt).toBe('2026-12-26T02:59:00.000Z');
    // TZID America/Santiago (UTC-3 en verano) -> 10:00 local = 13:00Z
    expect(events[2].startsAt).toBe('2026-12-20T13:00:00.000Z');
    expect(events[2].hasRecurrence).toBe(true);
    // Flotante usa la zona por defecto (America/Santiago -> 09:00 local = 12:00Z)
    expect(events[3].startsAt).toBe('2026-12-22T12:00:00.000Z');

    expect(() => parseIcs('NO ES UN CALENDARIO')).toThrow(IcsParseError);
    expect(() => parseIcs('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nEND:VCALENDAR')).toThrow(
      IcsParseError
    );
  });
});
