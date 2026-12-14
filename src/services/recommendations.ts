import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocalEvent } from '../types/Event';
import type { UserPlan } from '../types/Preferences';
import { apiFetch } from './api';
import { isOnline } from './network';
import { getActiveUser, storageKey } from './session';

export interface SimilarEventItem {
  evento: {
    id: number | null;
    localId?: string;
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

export interface SimilarEventsResult {
  recomendaciones: SimilarEventItem[];
  fuente: 'local' | 'mixta' | 'dispositivo';
  offlineFallback: boolean;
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

function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a.map((t) => t.toLowerCase()));
  const setB = new Set(b.map((t) => t.toLowerCase()));
  let inter = 0;
  for (const tag of setA) {
    if (setB.has(tag)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

export function computeLocalRecommendations(
  target: LocalEvent,
  candidates: LocalEvent[],
  plan: UserPlan,
  now = new Date()
): SimilarEventItem[] {
  const limit = plan === 'premium' ? 10 : 3;
  const nowMs = now.getTime();

  const scored: SimilarEventItem[] = [];
  for (const cand of candidates) {
    if (cand.id === target.id || (target.remoteId && cand.remoteId === target.remoteId)) {
      continue;
    }
    if (cand.estado !== 'publicado' || cand.visibilidad !== 'publico') {
      continue;
    }
    if (new Date(cand.startsAt).getTime() <= nowMs) {
      continue;
    }

    let puntaje = 0;
    const motivos: string[] = [];

    if (cand.categoria === target.categoria) {
      puntaje += 3;
      motivos.push('Misma categoría');
    }

    const sim = jaccard(target.etiquetas, cand.etiquetas);
    if (sim > 0) {
      puntaje += Math.round(sim * 3 * 100) / 100;
      motivos.push('Etiquetas en común');
    }

    if (
      target.latitude !== null &&
      target.longitude !== null &&
      cand.latitude !== null &&
      cand.longitude !== null
    ) {
      const km = haversineKm(target.latitude, target.longitude, cand.latitude, cand.longitude);
      if (km <= 25) {
        puntaje += Math.round((1 - km / 25) * 2 * 100) / 100;
        motivos.push('Cerca de la ubicación');
      }
    }

    const diffDays =
      Math.abs(new Date(cand.startsAt).getTime() - new Date(target.startsAt).getTime()) /
      (24 * 3600 * 1000);
    if (diffDays <= 30) {
      puntaje += Math.round((1 - diffDays / 30) * 100) / 100;
      motivos.push('Fecha cercana');
    }

    if (puntaje > 0) {
      scored.push({
        evento: {
          id: cand.remoteId ?? null,
          localId: cand.id,
          titulo: cand.titulo,
          descripcion: cand.descripcion,
          categoria: cand.categoria,
          etiquetas: cand.etiquetas,
          startsAt: cand.startsAt,
          endsAt: cand.endsAt,
          lugar: cand.lugar,
          latitude: cand.latitude,
          longitude: cand.longitude,
        },
        puntaje: Math.round(puntaje * 100) / 100,
        motivos,
      });
    }
  }

  return scored.sort((a, b) => b.puntaje - a.puntaje).slice(0, limit);
}

export async function fetchSimilarEvents(
  target: LocalEvent,
  localPool: LocalEvent[],
  plan: UserPlan
): Promise<SimilarEventsResult> {
  const cacheKey = getActiveUser() ? `${storageKey('similar')}:${target.id}` : null;

  if (isOnline() && target.remoteId) {
    try {
      const res = await apiFetch<{
        recomendaciones: SimilarEventItem[];
        fuente: 'local' | 'mixta';
      }>(`/events/${target.remoteId}/recomendaciones`);

      if (cacheKey) {
        await AsyncStorage.setItem(cacheKey, JSON.stringify(res.recomendaciones));
      }
      return {
        recomendaciones: res.recomendaciones,
        fuente: res.fuente,
        offlineFallback: false,
      };
    } catch {
      // Caer al cálculo local del dispositivo
    }
  }

  const localComputed = computeLocalRecommendations(target, localPool, plan);
  if (localComputed.length > 0) {
    return {
      recomendaciones: localComputed,
      fuente: 'dispositivo',
      offlineFallback: true,
    };
  }

  if (cacheKey) {
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as SimilarEventItem[];
        if (Array.isArray(parsed)) {
          return {
            recomendaciones: parsed,
            fuente: 'dispositivo',
            offlineFallback: true,
          };
        }
      }
    } catch {
      // Ignorar caché corrupta
    }
  }

  return {
    recomendaciones: [],
    fuente: 'dispositivo',
    offlineFallback: true,
  };
}
