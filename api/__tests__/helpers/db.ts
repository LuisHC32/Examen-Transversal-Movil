import { pool } from '../../src/db/pool';
import { migrate } from '../../src/db/migrate';

let migrated = false;

export async function ensureTestDatabase(): Promise<void> {
  if (!migrated) {
    await migrate(pool);
    migrated = true;
  }
}

export async function resetDatabase(): Promise<void> {
  await pool.query(`
    TRUNCATE TABLE
      geo_cache,
      sandbox_calendar_events,
      calendar_links,
      calendar_connections,
      notifications,
      device_tokens,
      event_reminders,
      user_preferences,
      attendances,
      events,
      password_resets,
      users
    RESTART IDENTITY CASCADE
  `);
}

export async function closeTestPool(): Promise<void> {
  await pool.end();
}
