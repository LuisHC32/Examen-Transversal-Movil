import { pool } from '../db/pool';

export interface PasswordResetRow {
  id: number;
  userId: number;
  codeHash: string;
  expiresAt: Date;
  used: boolean;
  attempts: number;
  createdAt: Date;
}

interface RawPasswordResetRow {
  id: number;
  user_id: number;
  code_hash: string;
  expires_at: Date;
  used: boolean;
  attempts: number;
  created_at: Date;
}

function mapRow(row: RawPasswordResetRow): PasswordResetRow {
  return {
    id: row.id,
    userId: row.user_id,
    codeHash: row.code_hash,
    expiresAt: row.expires_at,
    used: row.used,
    attempts: row.attempts,
    createdAt: row.created_at,
  };
}

export async function createPasswordReset(
  userId: number,
  codeHash: string,
  expiresAt: Date
): Promise<PasswordResetRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE password_resets
       SET used = true
       WHERE user_id = $1 AND used = false`,
      [userId]
    );
    const res = await client.query<RawPasswordResetRow>(
      `INSERT INTO password_resets (user_id, code_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, code_hash, expires_at, used, attempts, created_at`,
      [userId, codeHash, expiresAt]
    );
    await client.query('COMMIT');
    return mapRow(res.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function findLatestActiveReset(userId: number): Promise<PasswordResetRow | null> {
  const res = await pool.query<RawPasswordResetRow>(
    `SELECT id, user_id, code_hash, expires_at, used, attempts, created_at
     FROM password_resets
     WHERE user_id = $1 AND used = false
     ORDER BY created_at DESC, id DESC
     LIMIT 1`,
    [userId]
  );
  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function recordFailedAttempt(id: number): Promise<PasswordResetRow> {
  const res = await pool.query<RawPasswordResetRow>(
    `UPDATE password_resets
     SET attempts = attempts + 1,
         used = CASE WHEN attempts + 1 >= 5 THEN true ELSE used END
     WHERE id = $1
     RETURNING id, user_id, code_hash, expires_at, used, attempts, created_at`,
    [id]
  );
  return mapRow(res.rows[0]);
}

export async function markResetUsed(id: number): Promise<void> {
  await pool.query('UPDATE password_resets SET used = true WHERE id = $1', [id]);
}
