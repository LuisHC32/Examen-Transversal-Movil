import http from 'http';
import dotenv from 'dotenv';
import { assertConfig } from './config';
import { app } from './app';
import { pool } from './db/pool';
import { attachRealtime } from './services/realtime/server';
import { startReminderScheduler } from './services/reminderScheduler';

dotenv.config({ quiet: true });
assertConfig();

const port = Number(process.env.PORT || 3000);
const server = http.createServer(app);
const realtime = attachRealtime(server);
const stopScheduler = startReminderScheduler();

server.listen(port, () => {
  console.log(`API de Eventos escuchando en el puerto ${port}`);
});

function shutdown(): void {
  stopScheduler();
  realtime
    .close()
    .catch(() => undefined)
    .finally(() => {
      server.close(() => {
        pool
          .end()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      });
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
