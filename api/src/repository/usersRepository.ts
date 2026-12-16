import { pool } from '../db/pool';
import { AuthUser, UserPlan } from '../types/express';

export interface UserWithHash extends AuthUser {
  passwordHash: string;
}

interface UserRow {
  id: number;
  nombre: string;
  email: string;
  password_hash?: string;
  plan: UserPlan;
  created_at: Date;
}

function mapUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    nombre: row.nombre,
    email: row.email,
    plan: row.plan,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createUser(input: {
  nombre: string;
  email: string;
  passwordHash: string;
}): Promise<AuthUser> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<UserRow>(
      `INSERT INTO users (nombre, email, password_hash, plan)
       VALUES ($1, $2, $3, 'free')
       RETURNING id, nombre, email, plan, created_at`,
      [input.nombre, input.email, input.passwordHash]
    );
    const user = mapUser(res.rows[0]);
    await client.query(
      `INSERT INTO user_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    await client.query('COMMIT');
    return user;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function findUserByEmailWithHash(email: string): Promise<UserWithHash | null> {
  const res = await pool.query<UserRow>(
    `SELECT id, nombre, email, password_hash, plan, created_at
     FROM users
     WHERE lower(email) = lower($1)`,
    [email]
  );
  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  return {
    ...mapUser(row),
    passwordHash: row.password_hash ?? '',
  };
}

export async function findUserById(id: number): Promise<AuthUser | null> {
  const res = await pool.query<UserRow>(
    `SELECT id, nombre, email, plan, created_at
     FROM users
     WHERE id = $1`,
    [id]
  );
  if (res.rowCount === 0) return null;
  return mapUser(res.rows[0]);
}

export async function updateUserName(id: number, nombre: string): Promise<AuthUser | null> {
  const res = await pool.query<UserRow>(
    `UPDATE users
     SET nombre = $2
     WHERE id = $1
     RETURNING id, nombre, email, plan, created_at`,
    [id, nombre]
  );
  if (res.rowCount === 0) return null;
  return mapUser(res.rows[0]);
}

export async function updateUserPlan(id: number, plan: UserPlan): Promise<AuthUser | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<UserRow>(
      `UPDATE users
       SET plan = $2
       WHERE id = $1
       RETURNING id, nombre, email, plan, created_at`,
      [id, plan]
    );
    if (res.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }
    if (plan === 'free') {
      await client.query(
        `UPDATE calendar_connections
         SET auto_sync = false
         WHERE user_id = $1`,
        [id]
      );
      await client.query(
        `UPDATE user_preferences
         SET recordatorios_min = ARRAY[(SELECT MIN(m) FROM unnest(recordatorios_min) AS m)],
             updated_at = now()
         WHERE user_id = $1
           AND cardinality(recordatorios_min) > 1`,
        [id]
      );
      await client.query(
        `UPDATE event_reminders
         SET minutos = ARRAY[(SELECT MIN(m) FROM unnest(minutos) AS m)]
         WHERE user_id = $1
           AND cardinality(minutos) > 1`,
        [id]
      );
    }
    await client.query('COMMIT');
    return mapUser(res.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateUserPassword(id: number, passwordHash: string): Promise<void> {
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
}

export async function getUserProfileSummary(
  userId: number
): Promise<{ eventosCreados: number; eventosAsistidos: number }> {
  const [createdRes, attendedRes] = await Promise.all([
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM events
       WHERE owner_id = $1 AND deleted_at IS NULL`,
      [userId]
    ),
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM attendances a
       INNER JOIN events e ON e.id = a.event_id
       WHERE a.user_id = $1 AND a.estado = 'asistire' AND e.deleted_at IS NULL`,
      [userId]
    ),
  ]);

  return {
    eventosCreados: Number(createdRes.rows[0]?.total ?? 0),
    eventosAsistidos: Number(attendedRes.rows[0]?.total ?? 0),
  };
}
