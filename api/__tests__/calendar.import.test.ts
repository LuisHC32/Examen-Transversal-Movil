import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { setCalendarRetrySleepForTest } from '../src/services/calendar/calendarSync';
import { setCalendarProviderOverrideForTest } from '../src/services/calendar/registry';
import { CalendarProvider, ExternalEvent } from '../src/services/calendar/types';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre: 'Importador',
    email,
    password: 'Password123!',
  });
  return { token: res.body.token as string, userId: res.body.user.id as number };
}

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  setCalendarProviderOverrideForTest('google', null);
  setCalendarProviderOverrideForTest('outlook', null);
  setCalendarRetrySleepForTest(async () => undefined);
});

afterAll(async () => {
  setCalendarProviderOverrideForTest('google', null);
  setCalendarProviderOverrideForTest('outlook', null);
  setCalendarRetrySleepForTest(undefined);
  await closeTestPool();
});

describe('Importación desde calendarios externos y .ics (calendar.import.test.ts)', () => {
  it('importa desde sandbox sin duplicar, actualiza cambios, omite copias exportadas y valida rango máximo de 366 días', async () => {
    const user = await registerUser('imp@ejemplo.cl');

    await request(app)
      .post('/calendars/google/connect')
      .set('Authorization', `Bearer ${user.token}`);

    const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const hasta = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

    // Rango inválido (> 366 días) -> 400
    const badRange = await request(app)
      .post('/calendars/google/import')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        desde,
        hasta: new Date(Date.now() + 400 * 24 * 3600 * 1000).toISOString(),
      });
    expect(badRange.status).toBe(400);

    // Exportar un evento propio primero para verificar que no se re-importe
    const own = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        titulo: 'Evento propio exportado',
        startsAt: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 3 * 24 * 3600 * 1000 + 3600 * 1000).toISOString(),
      });
    expect(own.status).toBe(201);

    await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({});

    // Primera importación: 3 de sandbox creados, 1 copia propia omitida
    const imp1 = await request(app)
      .post('/calendars/google/import')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ desde, hasta });
    expect(imp1.status).toBe(200);
    expect(imp1.body).toEqual({ creados: 3, actualizados: 0, omitidos: 1, errores: 0 });

    // Modificar uno en sandbox y volver a importar -> 1 actualizado, 3 omitidos, 0 creados
    await pool.query(
      `UPDATE sandbox_calendar_events SET titulo = 'Título cambiado en Google' WHERE external_id = 'sandbox-google-1'`
    );
    const imp2 = await request(app)
      .post('/calendars/google/import')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ desde, hasta });
    expect(imp2.status).toBe(200);
    expect(imp2.body).toEqual({ creados: 0, actualizados: 1, omitidos: 3, errores: 0 });
  });

  it('importa desde proveedor Outlook simulado y mantiene aislamiento entre usuarios con el mismo external_id', async () => {
    const u1 = await registerUser('o1@ejemplo.cl');
    const u2 = await registerUser('o2@ejemplo.cl');

    const sharedExternal: ExternalEvent[] = [
      {
        externalId: 'outlook-shared-uid',
        titulo: 'Reunión corporativa',
        descripcion: 'Desde Outlook',
        lugar: 'Teams',
        startsAt: '2026-12-22T15:00:00.000Z',
        endsAt: '2026-12-22T16:00:00.000Z',
        etag: 'v1',
      },
    ];

    const fakeOutlook: CalendarProvider = {
      nombre: 'outlook',
      modo: 'sandbox',
      getAuthUrl: () => null,
      exchangeCode: async () => {
        throw new Error('no');
      },
      listEvents: async () => sharedExternal,
      createEvent: async (_c, e) => ({ externalId: 'x', ...e }),
      updateEvent: async (_c, id, e) => ({ externalId: id, ...e }),
      deleteEvent: async () => undefined,
    };
    setCalendarProviderOverrideForTest('outlook', fakeOutlook);

    await request(app).post('/calendars/outlook/connect').set('Authorization', `Bearer ${u1.token}`);
    await request(app).post('/calendars/outlook/connect').set('Authorization', `Bearer ${u2.token}`);

    const range = { desde: '2026-12-01T00:00:00.000Z', hasta: '2026-12-31T23:59:59.000Z' };
    const r1 = await request(app)
      .post('/calendars/outlook/import')
      .set('Authorization', `Bearer ${u1.token}`)
      .send(range);
    const r2 = await request(app)
      .post('/calendars/outlook/import')
      .set('Authorization', `Bearer ${u2.token}`)
      .send(range);

    expect(r1.body.creados).toBe(1);
    expect(r2.body.creados).toBe(1);
  });

  it('importa archivo .ics manejando duplicados internos, reimportación sin duplicar y RRULE omitido con motivo', async () => {
    const u1 = await registerUser('ics@ejemplo.cl');

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:ev-ics-1',
      'DTSTART:20261220T150000Z',
      'DTEND:20261220T160000Z',
      'SUMMARY:Evento ICS 1',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:ev-ics-1',
      'DTSTART:20261220T150000Z',
      'DTEND:20261220T160000Z',
      'SUMMARY:Duplicado interno',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:ev-ics-rec',
      'DTSTART:20261221T150000Z',
      'DTEND:20261221T160000Z',
      'SUMMARY:Semanal recurrente',
      'RRULE:FREQ=WEEKLY;COUNT=4',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const first = await request(app)
      .post('/calendars/import/ics')
      .set('Authorization', `Bearer ${u1.token}`)
      .set('Content-Type', 'text/calendar')
      .send(ics);
    expect(first.status).toBe(200);
    expect(first.body.creados).toBe(2);
    expect(first.body.omitidos).toBe(2); // 1 duplicado interno + 1 aviso RRULE
    expect(
      first.body.detallesOmitidos.some((d: { motivo: string }) => d.motivo === 'recurrencia no soportada')
    ).toBe(true);

    // Volver a importar el mismo archivo no duplica eventos en la BD
    const second = await request(app)
      .post('/calendars/import/ics')
      .set('Authorization', `Bearer ${u1.token}`)
      .set('Content-Type', 'text/calendar')
      .send(ics);
    expect(second.status).toBe(200);
    expect(second.body.creados).toBe(0);
  });
});
