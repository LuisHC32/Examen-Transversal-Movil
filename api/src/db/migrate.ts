import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { Client, Pool } from 'pg';

dotenv.config({ quiet: true });

export async function ensureDatabaseExists(databaseUrl: string): Promise<void> {
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Nombre de base de datos inválido: ${dbName}`);
  }
  parsed.pathname = '/postgres';
  const client = new Client({ connectionString: parsed.toString() });
  await client.connect();
  try {
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }
}

export async function migrate(targetPool?: Pool): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5433/eventos';
  await ensureDatabaseExists(databaseUrl);

  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const activePool = targetPool ?? new Pool({ connectionString: databaseUrl });
  try {
    for (const statement of statements) {
      await activePool.query(statement);
    }
  } finally {
    if (!targetPool) {
      await activePool.end();
    }
  }
}

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('Migración completada correctamente.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Error al ejecutar la migración:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
