import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';
import {
  buildShareMessage,
  buildSocialShareUrls,
  canSharePublicLink,
  copyEventSummary,
  shareEventNative,
} from '../src/services/share';
import type { LocalEvent } from '../src/types/Event';

const PUBLIC_EVENT: LocalEvent = {
  id: 'ev-pub',
  remoteId: 15,
  ownerId: 1,
  titulo: 'Concierto & Café',
  descripcion: 'Música en vivo',
  categoria: 'musica',
  etiquetas: ['jazz'],
  startsAt: '2026-12-20T20:00:00.000Z',
  endsAt: '2026-12-20T22:00:00.000Z',
  zonaHoraria: 'America/Santiago',
  lugar: 'Teatro Municipal',
  latitude: -33.44,
  longitude: -70.65,
  estado: 'publicado',
  visibilidad: 'publico',
  cupo: 50,
  provider: null,
  externalId: null,
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  miAsistencia: null,
  asistentesConfirmados: 2,
  pendingSync: false,
};

describe('Compartir eventos en redes sociales (share.ts)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('arma resumen estructurado, URLs codificadas para X/WhatsApp/LinkedIn y llama a Share.share', async () => {
    expect(canSharePublicLink(PUBLIC_EVENT)).toBe(true);

    const msg = buildShareMessage(PUBLIC_EVENT);
    expect(msg).toContain('Concierto & Café');
    expect(msg).toContain('Teatro Municipal');
    expect(msg).toContain('/public/eventos/15');

    const urls = buildSocialShareUrls(PUBLIC_EVENT);
    expect(urls).not.toBeNull();
    expect(urls!.x).toContain('https://twitter.com/intent/tweet?text=');
    expect(urls!.x).toContain(encodeURIComponent('http://localhost:3000/public/eventos/15'));
    expect(urls!.x).toContain('%26');
    expect(urls!.whatsapp).toContain('https://wa.me/?text=');
    expect(urls!.linkedin).toContain('https://www.linkedin.com/sharing/share-offsite/?url=');

    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValueOnce({ action: 'sharedAction', activityType: undefined });
    await shareEventNative(PUBLIC_EVENT);
    expect(shareSpy).toHaveBeenCalledWith({
      title: 'Concierto & Café',
      message: msg,
      url: 'http://localhost:3000/public/eventos/15',
    });
    shareSpy.mockRestore();
  });

  it('en eventos privados o borradores solo permite copiar resumen sin enlace público', async () => {
    const privateEv: LocalEvent = { ...PUBLIC_EVENT, visibilidad: 'privado' };
    const draftEv: LocalEvent = { ...PUBLIC_EVENT, estado: 'borrador' };

    expect(canSharePublicLink(privateEv)).toBe(false);
    expect(canSharePublicLink(draftEv)).toBe(false);
    expect(canSharePublicLink({ ...PUBLIC_EVENT, estado: 'suspendido' })).toBe(true);
    expect(buildSocialShareUrls(privateEv)).toBeNull();
    expect(buildSocialShareUrls(draftEv)).toBeNull();

    const copied = await copyEventSummary(privateEv);
    expect(copied).not.toContain('/public/eventos/');
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(copied);
  });
});
