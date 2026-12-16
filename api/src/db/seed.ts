import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { pool } from './pool';
import { migrate } from './migrate';

dotenv.config({ quiet: true });

async function seed(): Promise<void> {
  await migrate(pool);

  const freePassword = 'DemoFree123!';
  const premiumPassword = 'DemoPremium123!';

  const freeHash = await bcrypt.hash(freePassword, 10);
  const premiumHash = await bcrypt.hash(premiumPassword, 10);

  const freeUserRes = await pool.query<{ id: number }>(
    `INSERT INTO users (nombre, email, password_hash, plan)
     VALUES ($1, $2, $3, 'free')
     ON CONFLICT (email) DO UPDATE SET nombre = EXCLUDED.nombre
     RETURNING id`,
    ['Camila Rojas', 'free@eventos.cl', freeHash]
  );
  const freeUserId = freeUserRes.rows[0].id;

  const premiumUserRes = await pool.query<{ id: number }>(
    `INSERT INTO users (nombre, email, password_hash, plan)
     VALUES ($1, $2, $3, 'premium')
     ON CONFLICT (email) DO UPDATE SET nombre = EXCLUDED.nombre, plan = 'premium'
     RETURNING id`,
    ['Luis Hernández', 'premium@eventos.cl', premiumHash]
  );
  const premiumUserId = premiumUserRes.rows[0].id;

  await pool.query(
    `INSERT INTO user_preferences (user_id, recordatorios_min)
     VALUES ($1, '{60}'), ($2, '{1440,60,15}')
     ON CONFLICT (user_id) DO NOTHING`,
    [freeUserId, premiumUserId]
  );

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;

  const sampleEvents = [
    {
      ownerId: freeUserId,
      clientId: '11111111-1111-4111-8111-111111111101',
      titulo: 'Taller de fotografía urbana',
      descripcion: 'Recorrido práctico por el centro histórico con cámara o celular.',
      categoria: 'cultura',
      etiquetas: ['fotografia', 'urbano', 'taller'],
      startsAt: new Date(now + 2 * day).toISOString(),
      endsAt: new Date(now + 2 * day + 3 * hour).toISOString(),
      lugar: 'Plaza de Armas, Santiago',
      latitude: -33.4378,
      longitude: -70.6504,
      estado: 'publicado',
      visibilidad: 'publico',
      cupo: 20,
    },
    {
      ownerId: freeUserId,
      clientId: '11111111-1111-4111-8111-111111111102',
      titulo: 'Reunión de planificación vecinal',
      descripcion: 'Borrador de agenda para mejoras de áreas verdes.',
      categoria: 'comunidad',
      etiquetas: ['barrio', 'planificacion'],
      startsAt: new Date(now + 5 * day).toISOString(),
      endsAt: new Date(now + 5 * day + 2 * hour).toISOString(),
      lugar: 'Sede comunitaria Ñuñoa',
      latitude: -33.4569,
      longitude: -70.5979,
      estado: 'borrador',
      visibilidad: 'privado',
      cupo: null,
    },
    {
      ownerId: premiumUserId,
      clientId: '11111111-1111-4111-8111-111111111103',
      titulo: 'Concierto acústico al atardecer',
      descripcion: 'Presentación en vivo de bandas locales independientes.',
      categoria: 'musica',
      etiquetas: ['musica', 'acustico', 'envivo'],
      startsAt: new Date(now + 3 * day).toISOString(),
      endsAt: new Date(now + 3 * day + 2 * hour).toISOString(),
      lugar: 'Parque Bustamante, Providencia',
      latitude: -33.4426,
      longitude: -70.6317,
      estado: 'publicado',
      visibilidad: 'publico',
      cupo: 100,
    },
    {
      ownerId: premiumUserId,
      clientId: '11111111-1111-4111-8111-111111111104',
      titulo: 'Charla de accesibilidad móvil',
      descripcion: 'Buenas prácticas de WCAG 2.1 para aplicaciones React Native.',
      categoria: 'educacion',
      etiquetas: ['accesibilidad', 'movil', 'charla'],
      startsAt: new Date(now - 30 * 60 * 1000).toISOString(),
      endsAt: new Date(now + 90 * 60 * 1000).toISOString(),
      lugar: 'Auditorio Central, Providencia',
      latitude: -33.4255,
      longitude: -70.6149,
      estado: 'en_curso',
      visibilidad: 'publico',
      cupo: 50,
    },
    {
      ownerId: premiumUserId,
      clientId: '11111111-1111-4111-8111-111111111105',
      titulo: 'Corrida nocturna 5K',
      descripcion: 'Suspendida por condiciones climáticas.',
      categoria: 'deporte',
      etiquetas: ['running', 'deporte'],
      startsAt: new Date(now + 4 * day).toISOString(),
      endsAt: new Date(now + 4 * day + 2 * hour).toISOString(),
      lugar: 'Parque Bicentenario, Vitacura',
      latitude: -33.4044,
      longitude: -70.6012,
      estado: 'cancelado',
      visibilidad: 'publico',
      cupo: 80,
    },
    {
      ownerId: premiumUserId,
      clientId: '11111111-1111-4111-8111-111111111106',
      titulo: 'Encuentro de emprendedores locales',
      descripcion: 'Espacio de conversación y redes realizado la semana pasada.',
      categoria: 'negocios',
      etiquetas: ['emprendimiento', 'redes'],
      startsAt: new Date(now - 3 * day).toISOString(),
      endsAt: new Date(now - 3 * day + 2 * hour).toISOString(),
      lugar: 'Centro Cultural Gabriela Mistral',
      latitude: -33.4391,
      longitude: -70.6397,
      estado: 'finalizado',
      visibilidad: 'publico',
      cupo: 40,
    },
    {
      ownerId: premiumUserId,
      clientId: '11111111-1111-4111-8111-111111111107',
      titulo: 'Feria de diseño independiente',
      descripcion: 'Pausada temporalmente mientras se confirma el nuevo recinto.',
      categoria: 'cultura',
      etiquetas: ['diseno', 'feria', 'local'],
      startsAt: new Date(now + 6 * day).toISOString(),
      endsAt: new Date(now + 6 * day + 4 * hour).toISOString(),
      lugar: 'Centro Cultural Estación Mapocho',
      latitude: -33.4331,
      longitude: -70.6537,
      estado: 'suspendido',
      visibilidad: 'publico',
      cupo: 150,
    },
  ];

  const insertedIds: number[] = [];
  for (const ev of sampleEvents) {
    const res = await pool.query<{ id: number }>(
      `INSERT INTO events (
        owner_id, client_id, titulo, descripcion, categoria, etiquetas,
        starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
        estado, visibilidad, cupo
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, 'America/Santiago', $9, $10, $11,
        $12, $13, $14
      )
      ON CONFLICT (owner_id, client_id) WHERE client_id IS NOT NULL
      DO UPDATE SET titulo = EXCLUDED.titulo
      RETURNING id`,
      [
        ev.ownerId,
        ev.clientId,
        ev.titulo,
        ev.descripcion,
        ev.categoria,
        ev.etiquetas,
        ev.startsAt,
        ev.endsAt,
        ev.lugar,
        ev.latitude,
        ev.longitude,
        ev.estado,
        ev.visibilidad,
        ev.cupo,
      ]
    );
    insertedIds.push(res.rows[0].id);
  }

  // Asistencias de ejemplo
  await pool.query(
    `INSERT INTO attendances (event_id, user_id, estado)
     VALUES ($1, $2, 'asistire'), ($3, $4, 'asistire'), ($5, $4, 'quizas')
     ON CONFLICT (event_id, user_id) DO NOTHING`,
    [insertedIds[0], premiumUserId, insertedIds[2], freeUserId, insertedIds[3]]
  );

  console.log('Datos de demostración cargados correctamente:');
  console.log(`  Usuario free:    free@eventos.cl / ${freePassword}`);
  console.log(`  Usuario premium: premium@eventos.cl / ${premiumPassword}`);
}

seed()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Error al cargar datos de demostración:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
