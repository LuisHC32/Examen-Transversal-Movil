import { pool } from '../db/pool';

export type TextScale = 'normal' | 'grande' | 'muy_grande';

export interface UserPreferences {
  pushActivado: boolean;
  canalRecordatorios: boolean;
  canalCambiosEstado: boolean;
  recordatoriosMin: number[];
  silencioDesde: string | null;
  silencioHasta: string | null;
  zonaHoraria: string;
  altoContraste: boolean;
  escalaTexto: TextScale;
  reducirMovimiento: boolean;
  atajosTeclado: boolean;
  updatedAt: string;
}

export type UserPreferencesPatch = Partial<Omit<UserPreferences, 'updatedAt'>>;

interface RawPreferencesRow {
  user_id: number;
  push_activado: boolean;
  canal_recordatorios: boolean;
  canal_cambios_estado: boolean;
  recordatorios_min: number[];
  silencio_desde: string | null;
  silencio_hasta: string | null;
  zona_horaria: string;
  alto_contraste: boolean;
  escala_texto: TextScale;
  reducir_movimiento: boolean;
  atajos_teclado: boolean;
  updated_at: Date;
}

function mapPreferences(row: RawPreferencesRow): UserPreferences {
  return {
    pushActivado: row.push_activado,
    canalRecordatorios: row.canal_recordatorios,
    canalCambiosEstado: row.canal_cambios_estado,
    recordatoriosMin: row.recordatorios_min,
    silencioDesde: row.silencio_desde,
    silencioHasta: row.silencio_hasta,
    zonaHoraria: row.zona_horaria,
    altoContraste: row.alto_contraste,
    escalaTexto: row.escala_texto,
    reducirMovimiento: row.reducir_movimiento,
    atajosTeclado: row.atajos_teclado,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function getOrCreatePreferences(userId: number): Promise<UserPreferences> {
  const existing = await pool.query<RawPreferencesRow>(
    `SELECT user_id, push_activado, canal_recordatorios, canal_cambios_estado,
            recordatorios_min, silencio_desde, silencio_hasta, zona_horaria,
            alto_contraste, escala_texto, reducir_movimiento, atajos_teclado, updated_at
     FROM user_preferences
     WHERE user_id = $1`,
    [userId]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    return mapPreferences(existing.rows[0]);
  }

  const created = await pool.query<RawPreferencesRow>(
    `INSERT INTO user_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING user_id, push_activado, canal_recordatorios, canal_cambios_estado,
               recordatorios_min, silencio_desde, silencio_hasta, zona_horaria,
               alto_contraste, escala_texto, reducir_movimiento, atajos_teclado, updated_at`,
    [userId]
  );
  return mapPreferences(created.rows[0]);
}

export async function updatePreferences(
  userId: number,
  patch: UserPreferencesPatch
): Promise<UserPreferences> {
  await getOrCreatePreferences(userId);

  const sets: string[] = [];
  const values: unknown[] = [userId];

  const add = (column: string, val: unknown): void => {
    values.push(val);
    sets.push(`${column} = $${values.length}`);
  };

  if (patch.pushActivado !== undefined) add('push_activado', patch.pushActivado);
  if (patch.canalRecordatorios !== undefined) add('canal_recordatorios', patch.canalRecordatorios);
  if (patch.canalCambiosEstado !== undefined) add('canal_cambios_estado', patch.canalCambiosEstado);
  if (patch.recordatoriosMin !== undefined) add('recordatorios_min', patch.recordatoriosMin);
  if (patch.silencioDesde !== undefined) add('silencio_desde', patch.silencioDesde);
  if (patch.silencioHasta !== undefined) add('silencio_hasta', patch.silencioHasta);
  if (patch.zonaHoraria !== undefined) add('zona_horaria', patch.zonaHoraria);
  if (patch.altoContraste !== undefined) add('alto_contraste', patch.altoContraste);
  if (patch.escalaTexto !== undefined) add('escala_texto', patch.escalaTexto);
  if (patch.reducirMovimiento !== undefined) add('reducir_movimiento', patch.reducirMovimiento);
  if (patch.atajosTeclado !== undefined) add('atajos_teclado', patch.atajosTeclado);

  sets.push('updated_at = now()');

  const res = await pool.query<RawPreferencesRow>(
    `UPDATE user_preferences
     SET ${sets.join(', ')}
     WHERE user_id = $1
     RETURNING user_id, push_activado, canal_recordatorios, canal_cambios_estado,
               recordatorios_min, silencio_desde, silencio_hasta, zona_horaria,
               alto_contraste, escala_texto, reducir_movimiento, atajos_teclado, updated_at`,
    values
  );

  return mapPreferences(res.rows[0]);
}
