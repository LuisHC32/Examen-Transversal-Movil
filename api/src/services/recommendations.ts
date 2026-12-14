import { pool } from '../db/pool';
import type { EventRecord } from '../repository/eventsRepository';
import type { UserPlan } from '../types/express';

export interface EventRecommendation {
  evento: {
    id: number | null;
    titulo: string;
    descripcion: string;
    categoria: string;
    etiquetas: string[];
    startsAt: string;
    endsAt: string;
    lugar: string | null;
    latitude: number | null;
    longitude: number | null;
    externo?: boolean;
  };
  puntaje: number;
  motivos: string[];
}

export interface RecommendationsResult {
  recomendaciones: EventRecommendation[];
  fuente: 'local' | 'mixta';
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function jaccardTags(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a.map((t) => t.toLowerCase()));
  const setB = new Set(b.map((t) => t.toLowerCase()));
  let intersection = 0;
  for (const tag of setA) {
    if (setB.has(tag)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function scoreCandidate(
  target: Pick<EventRecord, 'categoria' | 'etiquetas' | 'latitude' | 'longitude' | 'startsAt'>,
  candidate: {
    categoria: string;
    etiquetas: string[];
    latitude: number | null;
    longitude: number | null;
    startsAt: string;
  },
  detailedMotivos: boolean
): { puntaje: number; motivos: string[] } {
  let puntaje = 0;
  const motivos: string[] = [];

  if (candidate.categoria === target.categoria) {
    puntaje += 3;
    motivos.push(detailedMotivos ? `Misma categoría (${candidate.categoria})` : 'Misma categoría');
  }

  const tagSim = jaccardTags(target.etiquetas, candidate.etiquetas);
  if (tagSim > 0) {
    const pts = Math.round(tagSim * 3 * 100) / 100;
    puntaje += pts;
    motivos.push(
      detailedMotivos
        ? `Etiquetas en común (${Math.round(tagSim * 100)}% de afinidad)`
        : 'Etiquetas en común'
    );
  }

  if (
    target.latitude !== null &&
    target.longitude !== null &&
    candidate.latitude !== null &&
    candidate.longitude !== null
  ) {
    const dist = haversineKm(
      target.latitude,
      target.longitude,
      candidate.latitude,
      candidate.longitude
    );
    if (dist <= 25) {
      const pts = Math.round((1 - dist / 25) * 2 * 100) / 100;
      puntaje += pts;
      motivos.push(
        detailedMotivos ? `A ${dist.toFixed(1)} km de distancia` : 'Cerca de la ubicación'
      );
    }
  }

  const diffDays =
    Math.abs(new Date(candidate.startsAt).getTime() - new Date(target.startsAt).getTime()) /
    (24 * 60 * 60 * 1000);
  if (diffDays <= 30) {
    const pts = Math.round((1 - diffDays / 30) * 100) / 100;
    puntaje += pts;
    motivos.push(
      detailedMotivos ? `Fecha cercana (${Math.round(diffDays)} días)` : 'Fecha cercana'
    );
  }

  return { puntaje: Math.round(puntaje * 100) / 100, motivos };
}

let externalFetchForTest: typeof fetch | null = null;
export function setRecommendationsFetchForTest(fn: typeof fetch | null): void {
  externalFetchForTest = fn;
}

async function fetchExternalRecommendations(
  target: EventRecord,
  detailedMotivos: boolean
): Promise<EventRecommendation[] | null> {
  const rawUrl = (process.env.RECOMMENDATIONS_URL ?? '').trim();
  if (!rawUrl) return null;
  if (process.env.NODE_ENV === 'production' && !rawUrl.startsWith('https://')) {
    return null;
  }

  const fetchFn = externalFetchForTest ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const url = new URL(rawUrl);
    url.searchParams.set('categoria', target.categoria);
    if (target.latitude !== null && target.longitude !== null) {
      url.searchParams.set('lat', String(target.latitude));
      url.searchParams.set('lon', String(target.longitude));
    }
    if (target.etiquetas.length > 0) {
      url.searchParams.set('etiquetas', target.etiquetas.join(','));
    }

    const res = await fetchFn(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as unknown;
    const rawList = Array.isArray(payload)
      ? payload
      : payload && typeof payload === 'object' && Array.isArray((payload as { items?: unknown }).items)
        ? (payload as { items: unknown[] }).items
        : null;
    if (!rawList) return null;

    const validated: EventRecommendation[] = [];
    for (const item of rawList.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (
        typeof obj.titulo !== 'string' ||
        obj.titulo.trim().length === 0 ||
        typeof obj.startsAt !== 'string' ||
        Number.isNaN(new Date(obj.startsAt).getTime()) ||
        typeof obj.endsAt !== 'string' ||
        Number.isNaN(new Date(obj.endsAt).getTime())
      ) {
        continue;
      }

      const candidate = {
        id: null,
        titulo: obj.titulo.trim().slice(0, 120),
        descripcion: typeof obj.descripcion === 'string' ? obj.descripcion.slice(0, 2000) : '',
        categoria: typeof obj.categoria === 'string' ? obj.categoria.slice(0, 40) : target.categoria,
        etiquetas: Array.isArray(obj.etiquetas)
          ? obj.etiquetas.filter((t): t is string => typeof t === 'string').slice(0, 8)
          : [],
        startsAt: new Date(obj.startsAt).toISOString(),
        endsAt: new Date(obj.endsAt).toISOString(),
        lugar: typeof obj.lugar === 'string' ? obj.lugar.slice(0, 200) : null,
        latitude: typeof obj.latitude === 'number' && Number.isFinite(obj.latitude) ? obj.latitude : null,
        longitude: typeof obj.longitude === 'number' && Number.isFinite(obj.longitude) ? obj.longitude : null,
        externo: true,
      };

      const { puntaje, motivos } = scoreCandidate(target, candidate, detailedMotivos);
      validated.push({
        evento: candidate,
        puntaje,
        motivos: [...motivos, 'Sugerencia externa'],
      });
    }

    return validated;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getEventRecommendations(
  target: EventRecord,
  plan: UserPlan
): Promise<RecommendationsResult> {
  const limit = plan === 'premium' ? 10 : 3;
  const detailedMotivos = plan === 'premium';

  const res = await pool.query<{
    id: number;
    titulo: string;
    descripcion: string;
    categoria: string;
    etiquetas: string[];
    starts_at: Date;
    ends_at: Date;
    lugar: string | null;
    latitude: number | null;
    longitude: number | null;
  }>(
    `SELECT id, titulo, descripcion, categoria, etiquetas, starts_at, ends_at,
            lugar, latitude, longitude
     FROM events
     WHERE id <> $1
       AND deleted_at IS NULL
       AND visibilidad = 'publico'
       AND estado = 'publicado'
       AND starts_at > now()`,
    [target.id]
  );

  const localScored: EventRecommendation[] = res.rows
    .map((row) => {
      const candidate = {
        id: row.id,
        titulo: row.titulo,
        descripcion: row.descripcion,
        categoria: row.categoria,
        etiquetas: row.etiquetas ?? [],
        startsAt: row.starts_at.toISOString(),
        endsAt: row.ends_at.toISOString(),
        lugar: row.lugar,
        latitude: row.latitude,
        longitude: row.longitude,
      };
      const { puntaje, motivos } = scoreCandidate(target, candidate, detailedMotivos);
      return { evento: candidate, puntaje, motivos };
    })
    .filter((item) => item.puntaje > 0);

  let fuente: 'local' | 'mixta' = 'local';
  let combined = localScored;

  if (plan === 'premium') {
    const external = await fetchExternalRecommendations(target, true);
    if (external && external.length > 0) {
      fuente = 'mixta';
      combined = [...localScored, ...external];
    }
  }

  combined.sort((a, b) => b.puntaje - a.puntaje);

  return {
    recomendaciones: combined.slice(0, limit),
    fuente,
  };
}
