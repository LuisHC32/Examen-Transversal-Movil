import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  buildLocalReminderDedupeKey,
  cancelAllLocalReminders,
  rescheduleLocalReminders,
} from '../src/services/reminders';
import { clearSession, saveSession } from '../src/services/session';
import type { LocalEvent } from '../src/types/Event';
import { DEFAULT_PREFERENCES } from '../src/types/Preferences';

function makeEvent(overrides: Partial<LocalEvent> = {}): LocalEvent {
  return {
    id: 'ev-1',
    remoteId: 10,
    ownerId: 1,
    titulo: 'Concierto',
    descripcion: '',
    categoria: 'musica',
    etiquetas: [],
    startsAt: '2026-12-20T18:00:00.000Z',
    endsAt: '2026-12-20T20:00:00.000Z',
    zonaHoraria: 'UTC',
    lugar: 'Teatro',
    latitude: null,
    longitude: null,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: null,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 0,
    pendingSync: false,
    ...overrides,
  };
}

describe('Recordatorios locales (reminders.ts)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'premium' });
  });

  it('programa recordatorios con fecha exacta, coincide con dedupeKey del servidor y omite pasados/cancelados/finalizados', async () => {
    let seq = 0;
    (Notifications.scheduleNotificationAsync as jest.Mock).mockImplementation(async () => {
      seq += 1;
      return `notif-${seq}`;
    });

    const now = new Date('2026-12-19T10:00:00.000Z');
    const events: LocalEvent[] = [
      makeEvent({ id: 'ok', remoteId: 10, estado: 'publicado' }),
      makeEvent({ id: 'susp', remoteId: 14, estado: 'suspendido' }),
      makeEvent({ id: 'cancel', remoteId: 11, estado: 'cancelado' }),
      makeEvent({ id: 'final', remoteId: 12, estado: 'finalizado' }),
      makeEvent({
        id: 'past',
        remoteId: 13,
        estado: 'publicado',
        startsAt: '2026-12-18T10:00:00.000Z',
        endsAt: '2026-12-18T12:00:00.000Z',
      }),
    ];

    const res = await rescheduleLocalReminders({
      events,
      preferences: {
        ...DEFAULT_PREFERENCES,
        zonaHoraria: 'UTC',
        recordatoriosMin: [1440, 60, 15],
      },
      plan: 'premium',
      now,
    });

    expect(res.scheduled).toBe(3);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(3);

    const expectedKey60 = buildLocalReminderDedupeKey(10, 60, '2026-12-20T18:00:00.000Z');
    expect(expectedKey60).toBe(
      `recordatorio:10:60:${Math.floor(new Date('2026-12-20T18:00:00.000Z').getTime() / 1000)}`
    );
    expect(res.keys).toContain(expectedKey60);

    // Verificar fecha exacta del trigger de 60 minutos antes
    const calls = (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls;
    const call60 = calls.find((c) => c[0].content.data.dedupeKey === expectedKey60);
    expect(call60[0].trigger.date.toISOString()).toBe('2026-12-20T17:00:00.000Z');

    // Al reprogramar o cerrar sesión cancela los anteriores
    await cancelAllLocalReminders();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(3);
  });

  it('respeta push apagado, horas de silencio y límite de 1 recordatorio en plan free', async () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const ev = makeEvent({
      startsAt: '2026-12-20T07:00:00.000Z',
      endsAt: '2026-12-20T09:00:00.000Z',
    });

    // Push apagado -> 0 programados
    const off = await rescheduleLocalReminders({
      events: [ev],
      preferences: { ...DEFAULT_PREFERENCES, pushActivado: false },
      plan: 'premium',
      now,
    });
    expect(off.scheduled).toBe(0);

    // Horario de silencio 22:00 a 07:00 UTC -> recordatorio a las 06:00 UTC se omite
    const quiet = await rescheduleLocalReminders({
      events: [ev],
      preferences: {
        ...DEFAULT_PREFERENCES,
        zonaHoraria: 'UTC',
        recordatoriosMin: [60],
        silencioDesde: '22:00',
        silencioHasta: '07:00',
      },
      plan: 'premium',
      now,
    });
    expect(quiet.scheduled).toBe(0);

    // Plan free con 3 preferencias programa solo la más cercana (15 min)
    const freeRes = await rescheduleLocalReminders({
      events: [makeEvent()],
      preferences: {
        ...DEFAULT_PREFERENCES,
        zonaHoraria: 'UTC',
        recordatoriosMin: [1440, 60, 15],
      },
      plan: 'free',
      now,
    });
    expect(freeRes.scheduled).toBe(1);
    expect(freeRes.keys[0]).toContain(':15:');

    // Plan premium programa más de 4 recordatorios sin tope
    const premUnlimited = await rescheduleLocalReminders({
      events: [makeEvent()],
      preferences: {
        ...DEFAULT_PREFERENCES,
        zonaHoraria: 'UTC',
        recordatoriosMin: [1440, 360, 120, 60, 30, 15, 5],
      },
      plan: 'premium',
      now,
    });
    expect(premUnlimited.scheduled).toBe(7);
  });
});
