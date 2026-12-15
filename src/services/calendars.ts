import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { apiFetch } from './api';

export type CalendarProviderName = 'google' | 'outlook';

export interface CalendarConnectionInfo {
  provider: CalendarProviderName;
  modo: 'real' | 'sandbox';
  conectado: boolean;
  cuenta: string | null;
  autoSync: boolean;
  ultimaSync: string | null;
}

export interface CalendarSyncSummary {
  sincronizados: number;
  errores: number;
}

export interface CalendarImportSummary {
  creados: number;
  actualizados: number;
  omitidos: number;
  errores: number;
  detallesOmitidos?: Array<{ uid: string; motivo: string }>;
}

export async function fetchCalendarConnections(): Promise<CalendarConnectionInfo[]> {
  const data = await apiFetch<{ connections: CalendarConnectionInfo[] }>('/calendars/connections');
  return data.connections;
}

export async function connectCalendarProvider(
  provider: CalendarProviderName
): Promise<{ modo: 'real' | 'sandbox'; connections: CalendarConnectionInfo[] }> {
  const returnUrl = Linking.createURL('calendars');
  const res = await apiFetch<{ modo: 'real' | 'sandbox'; authUrl?: string; conectado?: boolean }>(
    `/calendars/${provider}/connect`,
    { method: 'POST', body: { returnUrl } }
  );

  if (res.modo === 'real' && res.authUrl) {
    await WebBrowser.openAuthSessionAsync(res.authUrl, returnUrl);
  }

  const connections = await fetchCalendarConnections();
  return { modo: res.modo, connections };
}

export async function disconnectCalendarProvider(provider: CalendarProviderName): Promise<void> {
  await apiFetch<void>(`/calendars/${provider}`, { method: 'DELETE' });
}

export async function setCalendarAutoSync(
  provider: CalendarProviderName,
  autoSync: boolean
): Promise<CalendarConnectionInfo> {
  const data = await apiFetch<{ connection: CalendarConnectionInfo }>(`/calendars/${provider}`, {
    method: 'PATCH',
    body: { autoSync },
  });
  return data.connection;
}

export async function syncCalendarProvider(
  provider: CalendarProviderName,
  eventIds?: number[]
): Promise<CalendarSyncSummary> {
  return apiFetch<CalendarSyncSummary>(`/calendars/${provider}/sync`, {
    method: 'POST',
    body: eventIds ? { eventIds } : {},
  });
}

export async function importFromCalendarProvider(
  provider: CalendarProviderName,
  desde: string,
  hasta: string
): Promise<CalendarImportSummary> {
  return apiFetch<CalendarImportSummary>(`/calendars/${provider}/import`, {
    method: 'POST',
    body: { desde, hasta },
  });
}

export async function importIcsContent(icsText: string): Promise<CalendarImportSummary> {
  return apiFetch<CalendarImportSummary>('/calendars/import/ics', {
    method: 'POST',
    headers: { 'Content-Type': 'text/calendar' },
    rawBody: icsText,
  });
}

export async function pickAndImportIcsFile(): Promise<CalendarImportSummary | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['text/calendar', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return null;
  }

  const asset = picked.assets[0];
  let content: string;
  try {
    const file = new File(asset.uri);
    content = await file.text();
  } catch {
    const resp = await fetch(asset.uri);
    content = await resp.text();
  }

  return importIcsContent(content);
}

async function saveAndShareIcs(filename: string, icsText: string): Promise<string> {
  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return filename;
  }

  const file = new File(Paths.cache, filename);
  file.write(icsText);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/calendar',
      dialogTitle: 'Exportar calendario (.ics)',
    });
  }

  return file.uri;
}

export async function exportSingleEventIcs(remoteEventId: number): Promise<string> {
  const icsText = await apiFetch<string>(`/events/${remoteEventId}/export.ics`, {
    responseType: 'text',
  });
  return saveAndShareIcs(`evento-${remoteEventId}.ics`, icsText);
}

export async function exportAllEventsIcs(): Promise<string> {
  const icsText = await apiFetch<string>('/calendars/export.ics', {
    responseType: 'text',
  });
  return saveAndShareIcs('mis-eventos.ics', icsText);
}
