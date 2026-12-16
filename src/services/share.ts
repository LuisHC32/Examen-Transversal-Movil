import * as Clipboard from 'expo-clipboard';
import { Linking, Share } from 'react-native';
import type { LocalEvent } from '../types/Event';
import { getApiBaseUrl } from './api';
import { formatDateTimeCL } from './dates';

export function canSharePublicLink(event: LocalEvent): boolean {
  return (
    event.visibilidad === 'publico' &&
    (event.estado === 'publicado' ||
      event.estado === 'en_curso' ||
      event.estado === 'suspendido') &&
    typeof event.remoteId === 'number' &&
    event.remoteId > 0
  );
}

export function getPublicEventUrl(event: LocalEvent): string | null {
  if (!canSharePublicLink(event) || !event.remoteId) {
    return null;
  }
  return `${getApiBaseUrl()}/public/eventos/${event.remoteId}`;
}

export function buildShareMessage(event: LocalEvent): string {
  const fecha = formatDateTimeCL(event.startsAt, event.zonaHoraria);
  const lugar = event.lugar ? `Lugar: ${event.lugar}` : 'Lugar: Por confirmar';
  const publicUrl = getPublicEventUrl(event);

  const lines = [event.titulo, `Fecha: ${fecha}`, lugar];
  if (publicUrl) {
    lines.push(`Más detalles: ${publicUrl}`);
  }
  return lines.join('\n');
}

export function buildSocialShareUrls(event: LocalEvent): {
  x: string;
  whatsapp: string;
  linkedin: string;
} | null {
  const url = getPublicEventUrl(event);
  if (!url) return null;

  const summary = buildShareMessage(event);
  const shortText = `${event.titulo} - ${formatDateTimeCL(event.startsAt, event.zonaHoraria)}`;

  return {
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shortText)}&url=${encodeURIComponent(url)}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(summary)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  };
}

export async function shareEventNative(event: LocalEvent): Promise<void> {
  const message = buildShareMessage(event);
  const url = getPublicEventUrl(event) ?? undefined;
  await Share.share({
    title: event.titulo,
    message,
    ...(url ? { url } : {}),
  });
}

export async function openSocialShareUrl(url: string): Promise<void> {
  await Linking.openURL(url);
}

export async function copyEventSummary(event: LocalEvent): Promise<string> {
  const message = buildShareMessage(event);
  await Clipboard.setStringAsync(message);
  return message;
}
