import http from 'http';
import dotenv from 'dotenv';
import { assertConfig } from './config';
import { app } from './app';
import { pool } from './db/pool';
import { attachRealtime } from './services/realtime/server';

dotenv.config({ quiet: true });
assertConfig();

const port = Number(process.env.PORT || 3000);
const server = http.createServer(app);
const realtime = attachRealtime(server);

server.listen(port, () => {
  console.log(`API de Eventos escuchando en el puerto ${port}`);
});

function shutdown(): void {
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
