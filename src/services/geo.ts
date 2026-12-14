import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';
import { isOnline } from './network';
import { getActiveUser, storageKey } from './session';

export interface GeoPlace {
  nombre: string;
  latitude: number;
  longitude: number;
}

export interface GeoSearchResult {
  resultados: GeoPlace[];
  fuente: 'nominatim' | 'cache' | 'no_disponible';
}

function geoCacheKey(normalizedQuery: string): string {
  return `${storageKey('geo')}:${normalizedQuery}`;
}

export async function searchLocations(query: string): Promise<GeoSearchResult> {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized.length < 3) {
    return { resultados: [], fuente: 'cache' };
  }

  if (getActiveUser()) {
    try {
      const cachedRaw = await AsyncStorage.getItem(geoCacheKey(normalized));
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { resultados?: GeoPlace[]; savedAt?: number };
        if (
          Array.isArray(parsed.resultados) &&
          typeof parsed.savedAt === 'number' &&
          Date.now() - parsed.savedAt < 7 * 24 * 3600 * 1000
        ) {
          return { resultados: parsed.resultados, fuente: 'cache' };
        }
      }
    } catch {
      // Ignorar caché corrupta
    }
  }

  if (!isOnline()) {
    return { resultados: [], fuente: 'no_disponible' };
  }

  try {
    const res = await apiFetch<GeoSearchResult>(
      `/geo/search?q=${encodeURIComponent(query.trim())}`
    );
    if (getActiveUser() && res.resultados.length > 0) {
      await AsyncStorage.setItem(
        geoCacheKey(normalized),
        JSON.stringify({ resultados: res.resultados, savedAt: Date.now() })
      );
    }
    return res;
  } catch {
    return { resultados: [], fuente: 'no_disponible' };
  }
}

export async function reverseGeocode(lat: number, lon: number): Promise<GeoSearchResult> {
  if (!isOnline()) {
    return { resultados: [], fuente: 'no_disponible' };
  }
  try {
    return await apiFetch<GeoSearchResult>(
      `/geo/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
    );
  } catch {
    return { resultados: [], fuente: 'no_disponible' };
  }
}

export function mapLinks(
  latitude: number,
  longitude: number,
  nombre?: string | null
): { osmUrl: string; geoUri: string } {
  const latStr = latitude.toFixed(6);
  const lonStr = longitude.toFixed(6);
  const osmUrl = `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lonStr}#map=16/${latStr}/${lonStr}`;
  const label = nombre ? `(${encodeURIComponent(nombre)})` : '';
  const geoUri = `geo:${latStr},${lonStr}?q=${latStr},${lonStr}${label}`;
  return { osmUrl, geoUri };
}
