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

function resolveSchemaPath(): string {
  const sameDir = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(sameDir)) {
    return sameDir;
  }
  const srcFallback = path.resolve(__dirname, '../../src/db/schema.sql');
  if (fs.existsSync(srcFallback)) {
    return srcFallback;
  }
  throw new Error(`No se encontró schema.sql en ${sameDir} ni en ${srcFallback}`);
}

async function canConnectToDatabase(databaseUrl: string): Promise<boolean> {
  const client = new Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === '3D000') {
      return false;
    }
    throw err;
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function migrate(targetPool?: Pool): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5433/eventos';
  if (!targetPool) {
    const alreadyExists = await canConnectToDatabase(databaseUrl);
    if (!alreadyExists) {
      await ensureDatabaseExists(databaseUrl);
    }
  } else {
    try {
      await targetPool.query('SELECT 1');
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === '3D000') {
        await ensureDatabaseExists(databaseUrl);
      } else {
        throw err;
      }
    }
  }

  const schemaPath = resolveSchemaPath();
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

async function migrateCliWithRetry(maxAttempts = 5): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await migrate();
      return;
    } catch (err) {
      if (attempt >= maxAttempts) {
        throw err;
      }
      const waitMs = attempt * 1500;
      console.warn(
        `Esperando conexión a PostgreSQL (intento ${attempt}/${maxAttempts}), reintentando en ${waitMs} ms...`
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

if (require.main === module) {
  migrateCliWithRetry()
    .then(() => {
      console.log('Migración completada correctamente.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Error al ejecutar la migración:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
