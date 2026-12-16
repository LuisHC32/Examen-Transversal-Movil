import type { EventStatus } from '../eventStatus';

export class IcsParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IcsParseError';
  }
}

export interface IcsExportEvent {
  id: number;
  titulo: string;
  descripcion: string;
  categoria: string;
  startsAt: string;
  endsAt: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  estado: EventStatus;
  externalId: string | null;
  provider: string | null;
}

export interface ParsedIcsEvent {
  uid: string;
  titulo: string;
  descripcion: string;
  lugar: string | null;
  startsAt: string;
  endsAt: string;
  hasRecurrence: boolean;
}

const MAX_ICS_EVENTS = 500;

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\\n')
    .replace(/\r/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function unescapeIcsText(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '\\' && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === 'n' || next === 'N') {
        out += '\n';
        i += 1;
        continue;
      }
      if (next === '\\' || next === ';' || next === ',') {
        out += next;
        i += 1;
        continue;
      }
    }
    out += value[i];
  }
  return out;
}

export function foldIcsLine(line: string): string {
  // Neutralizar cualquier salto de línea inyectado en el nombre/valor
  const safeLine = line.replace(/\r|\n/g, ' ');
  if (Buffer.byteLength(safeLine, 'utf8') <= 75) {
    return safeLine;
  }

  const chunks: string[] = [];
  let current = '';
  let maxOctets = 75;

  for (const ch of safeLine) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (Buffer.byteLength(current, 'utf8') + chBytes > maxOctets) {
      chunks.push(current);
      current = ch;
      // Las líneas continuadas comienzan con un espacio (1 octeto), dejando 74 octetos de contenido
      maxOctets = 74;
    } else {
      current += ch;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join('\r\n ');
}

export function unfoldIcsLines(content: string): string[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalized.replace(/\n[ \t]/g, '');
  return unfolded.split('\n').filter((line) => line.length > 0);
}

function formatUtcIcsDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function mapStatusToIcs(estado: EventStatus): 'TENTATIVE' | 'CONFIRMED' | 'CANCELLED' {
  if (estado === 'borrador' || estado === 'suspendido') return 'TENTATIVE';
  if (estado === 'cancelado') return 'CANCELLED';
  return 'CONFIRMED';
}

export function generateIcs(
  events: IcsExportEvent[],
  remindersByEventId?: Map<number, number[]>
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'PRODID:-//Eventos Hernandez Luis//ES',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const dtstamp = formatUtcIcsDate(new Date().toISOString());

  for (const ev of events) {
    const uid =
      ev.provider && ev.externalId
        ? ev.externalId.replace(/\r|\n/g, '')
        : `evento-${ev.id}@eventos-hernandez-luis`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART:${formatUtcIcsDate(ev.startsAt)}`);
    lines.push(`DTEND:${formatUtcIcsDate(ev.endsAt)}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.titulo)}`);
    if (ev.descripcion) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.descripcion)}`);
    }
    if (ev.lugar) {
      lines.push(`LOCATION:${escapeIcsText(ev.lugar)}`);
    }
    if (ev.latitude !== null && ev.longitude !== null) {
      lines.push(`GEO:${ev.latitude};${ev.longitude}`);
    }
    if (ev.categoria) {
      lines.push(`CATEGORIES:${escapeIcsText(ev.categoria.toUpperCase())}`);
    }
    lines.push(`STATUS:${mapStatusToIcs(ev.estado)}`);

    const reminders = remindersByEventId?.get(ev.id) ?? [];
    for (const min of reminders) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`TRIGGER:-PT${min}M`);
      lines.push(`DESCRIPTION:${escapeIcsText(`Recordatorio: ${ev.titulo}`)}`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

function getTimeZoneOffsetMs(utcGuessMs: number, timeZone: string): number {
  const date = new Date(utcGuessMs);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') % 24;
  const minute = get('minute');
  const second = get('second');

  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return asUtc - utcGuessMs;
}

function zonedDateTimeToUtcIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): string {
  let tz = timeZone;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    tz = 'America/Santiago';
  }

  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset1 = getTimeZoneOffsetMs(wallAsUtc, tz);
  const adjusted1 = wallAsUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(adjusted1, tz);
  return new Date(wallAsUtc - offset2).toISOString();
}

function parseIcsDateValue(
  rawValue: string,
  params: Record<string, string>,
  defaultTimeZone: string,
  isEndDate: boolean
): { iso: string; isAllDay: boolean } {
  const val = rawValue.trim();

  // VALUE=DATE o YYYYMMDD (evento de todo el día -> 00:00 a 23:59 de la zona del usuario)
  if (params.VALUE === 'DATE' || /^\d{8}$/.test(val)) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(val);
    if (!match) {
      throw new IcsParseError(`Fecha .ics inválida: ${val}`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const tz = params.TZID || defaultTimeZone;
    if (isEndDate) {
      // En RFC 5545 DTEND con VALUE=DATE es exclusivo (día siguiente); ajustar a 23:59 del día anterior si corresponde
      const prevDay = new Date(Date.UTC(year, month - 1, day - 1));
      return {
        iso: zonedDateTimeToUtcIso(
          prevDay.getUTCFullYear(),
          prevDay.getUTCMonth() + 1,
          prevDay.getUTCDate(),
          23,
          59,
          0,
          tz
        ),
        isAllDay: true,
      };
    }
    return {
      iso: zonedDateTimeToUtcIso(year, month, day, 0, 0, 0, tz),
      isAllDay: true,
    };
  }

  // YYYYMMDDTHHMMSSZ (UTC) o YYYYMMDDTHHMMSS (TZID o flotante)
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(val);
  if (!match) {
    throw new IcsParseError(`Fecha y hora .ics inválida: ${val}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const isUtc = match[7] === 'Z';

  if (isUtc) {
    return {
      iso: new Date(Date.UTC(year, month - 1, day, hour, minute, second)).toISOString(),
      isAllDay: false,
    };
  }

  const tz = params.TZID || defaultTimeZone;
  return {
    iso: zonedDateTimeToUtcIso(year, month, day, hour, minute, second, tz),
    isAllDay: false,
  };
}

function parsePropertyLine(line: string): {
  name: string;
  params: Record<string, string>;
  value: string;
} | null {
  const colonIdx = line.indexOf(':');
  if (colonIdx <= 0) return null;
  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);

  const segments = left.split(';');
  const name = segments[0].trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < segments.length; i += 1) {
    const eq = segments[i].indexOf('=');
    if (eq > 0) {
      const k = segments[i].slice(0, eq).trim().toUpperCase();
      const v = segments[i].slice(eq + 1).trim().replace(/^"|"$/g, '');
      params[k] = v;
    }
  }
  return { name, params, value };
}

export function parseIcs(
  content: string,
  defaultTimeZone = 'America/Santiago'
): ParsedIcsEvent[] {
  if (typeof content !== 'string' || content.trim().length === 0) {
    throw new IcsParseError('El archivo .ics está vacío.');
  }

  const lines = unfoldIcsLines(content);
  const hasBeginCal = lines.some((l) => l.trim().toUpperCase() === 'BEGIN:VCALENDAR');
  const hasEndCal = lines.some((l) => l.trim().toUpperCase() === 'END:VCALENDAR');
  if (!hasBeginCal || !hasEndCal) {
    throw new IcsParseError('El archivo no tiene una estructura VCALENDAR válida.');
  }

  const events: ParsedIcsEvent[] = [];
  let inEvent = false;
  let inAlarm = false;
  let current: {
    uid?: string;
    summary?: string;
    description?: string;
    location?: string;
    dtstart?: { value: string; params: Record<string, string> };
    dtend?: { value: string; params: Record<string, string> };
    hasRecurrence: boolean;
  } | null = null;

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      inAlarm = false;
      current = { hasRecurrence: false };
      continue;
    }
    if (upper === 'BEGIN:VALARM') {
      inAlarm = true;
      continue;
    }
    if (upper === 'END:VALARM') {
      inAlarm = false;
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (!inEvent || !current) {
        throw new IcsParseError('Bloque END:VEVENT inesperado.');
      }
      if (!current.summary || !current.dtstart) {
        throw new IcsParseError('Un evento del archivo .ics no tiene título o fecha de inicio.');
      }

      const startParsed = parseIcsDateValue(
        current.dtstart.value,
        current.dtstart.params,
        defaultTimeZone,
        false
      );

      let endIso: string;
      if (current.dtend) {
        const endParsed = parseIcsDateValue(
          current.dtend.value,
          current.dtend.params,
          defaultTimeZone,
          true
        );
        endIso = endParsed.iso;
        if (new Date(endIso).getTime() <= new Date(startParsed.iso).getTime()) {
          // Si DTEND con VALUE=DATE era el mismo día o menor, usar 23:59 del día de inicio
          const startDate = new Date(startParsed.iso);
          endIso = startParsed.isAllDay
            ? new Date(startDate.getTime() + (23 * 60 + 59) * 60 * 1000).toISOString()
            : new Date(startDate.getTime() + 60 * 60 * 1000).toISOString();
        }
      } else {
        const startMs = new Date(startParsed.iso).getTime();
        endIso = startParsed.isAllDay
          ? new Date(startMs + (23 * 60 + 59) * 60 * 1000).toISOString()
          : new Date(startMs + 60 * 60 * 1000).toISOString();
      }

      const uid =
        (current.uid && current.uid.trim()) ||
        `ics-${events.length + 1}-${Math.floor(new Date(startParsed.iso).getTime() / 1000)}`;

      events.push({
        uid: uid.slice(0, 300),
        titulo: unescapeIcsText(current.summary).trim().slice(0, 120) || 'Evento importado',
        descripcion: current.description
          ? unescapeIcsText(current.description).slice(0, 2000)
          : '',
        lugar: current.location ? unescapeIcsText(current.location).trim().slice(0, 200) : null,
        startsAt: startParsed.iso,
        endsAt: endIso,
        hasRecurrence: current.hasRecurrence,
      });

      if (events.length > MAX_ICS_EVENTS) {
        throw new IcsParseError('El archivo .ics supera el límite máximo de 500 eventos.');
      }

      inEvent = false;
      current = null;
      continue;
    }

    if (!inEvent || inAlarm || !current) continue;

    const prop = parsePropertyLine(line);
    if (!prop) continue;

    switch (prop.name) {
      case 'UID':
        current.uid = prop.value;
        break;
      case 'SUMMARY':
        current.summary = prop.value;
        break;
      case 'DESCRIPTION':
        current.description = prop.value;
        break;
      case 'LOCATION':
        current.location = prop.value;
        break;
      case 'DTSTART':
        current.dtstart = { value: prop.value, params: prop.params };
        break;
      case 'DTEND':
        current.dtend = { value: prop.value, params: prop.params };
        break;
      case 'RRULE':
        current.hasRecurrence = true;
        break;
      default:
        break;
    }
  }

  if (inEvent) {
    throw new IcsParseError('Archivo .ics truncado: falta END:VEVENT.');
  }

  return events;
}
