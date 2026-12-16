import { Router, Request, Response, NextFunction } from 'express';
import { getPublicBaseUrl } from '../config';
import { parsePositiveId } from '../controllers/eventsController';
import { pool } from '../db/pool';
import { escapeHtml } from '../utils/html';

function formatChileDate(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('es-CL', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
  } catch {
    return date.toISOString();
  }
}

export function createPublicRouter(): Router {
  const router = Router();

  router.get('/eventos/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = parsePositiveId(req.params.id);
      if (!id) {
        res.status(404).set('Content-Type', 'text/html; charset=utf-8').send('<h1>Evento no encontrado</h1>');
        return;
      }

      const row = await pool.query<{
        id: number;
        titulo: string;
        descripcion: string;
        lugar: string | null;
        starts_at: Date;
        ends_at: Date;
        zona_horaria: string;
        estado: string;
      }>(
        `SELECT id, titulo, descripcion, lugar, starts_at, ends_at, zona_horaria, estado
         FROM events
         WHERE id = $1
           AND deleted_at IS NULL
           AND visibilidad = 'publico'
           AND estado IN ('publicado', 'en_curso', 'suspendido')`,
        [id]
      );

      if (row.rowCount === 0) {
        res
          .status(404)
          .set('Content-Type', 'text/html; charset=utf-8')
          .send(
            '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Evento no encontrado</title></head><body><h1>Evento no encontrado</h1></body></html>'
          );
        return;
      }

      const ev = row.rows[0];
      const safeTitle = escapeHtml(ev.titulo);
      const safeDesc = escapeHtml(ev.descripcion || 'Evento compartido desde la aplicación Eventos.');
      const safePlace = escapeHtml(ev.lugar || 'Ubicación por confirmar');
      const safeStart = escapeHtml(formatChileDate(ev.starts_at, ev.zona_horaria));
      const safeEnd = escapeHtml(formatChileDate(ev.ends_at, ev.zona_horaria));
      const canonicalUrl = escapeHtml(`${getPublicBaseUrl()}/public/eventos/${ev.id}`);
      const isSuspended = ev.estado === 'suspendido';
      const suspendedBadge = isSuspended
        ? '<p><span role="status" class="badge-suspendido">Suspendido</span></p>'
        : '';

      const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle} - Eventos</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDesc}">
  <meta property="og:url" content="${canonicalUrl}">
  <style>
    .badge-suspendido {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 9999px;
      background: #FFF0C2;
      color: #5C3B00;
      border: 1px solid #9A6300;
      font-weight: 600;
      font-size: 0.9rem;
    }
  </style>
</head>
<body>
  <main>
    ${suspendedBadge}
    <h1>${safeTitle}</h1>
    <p><strong>Inicio:</strong> ${safeStart}</p>
    <p><strong>Término:</strong> ${safeEnd}</p>
    <p><strong>Lugar:</strong> ${safePlace}</p>
    <p>${safeDesc}</p>
  </main>
</body>
</html>`;

      res.status(200).set('Content-Type', 'text/html; charset=utf-8').send(html);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
