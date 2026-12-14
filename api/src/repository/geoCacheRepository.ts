import { pool } from '../db/pool';

export interface GeoResultItem {
  nombre: string;
  latitude: number;
  longitude: number;
}

export async function getGeoCache(key: string): Promise<GeoResultItem[] | null> {
  const res = await pool.query<{ respuesta: GeoResultItem[] }>(
    `SELECT respuesta
     FROM geo_cache
     WHERE clave = $1 AND expires_at > now()`,
    [key]
  );
  if (res.rowCount === 0) return null;
  return res.rows[0].respuesta;
}

export async function setGeoCache(
  key: string,
  resultados: GeoResultItem[],
  ttlDays = 7
): Promise<void> {
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO geo_cache (clave, respuesta, expires_at)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (clave)
     DO UPDATE SET respuesta = EXCLUDED.respuesta, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(resultados), expiresAt.toISOString()]
  );
}
