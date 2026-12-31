import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';

import { route } from '../adapters/inbound/http.ts';
import { schedule } from '../adapters/inbound/schedule.ts';
import { connect } from '../adapters/outbound/recovery.ts';
import { clock, digest } from '../adapters/outbound/sqlite.ts';
import { storage } from '../adapters/outbound/storage.ts';
import { messages } from '../app/use-cases/messages.ts';

process.umask(0o077);

const { DB = 'data/main.sqlite', REPLICA = 'data/history.sqlite', HOST = '127.0.0.1', PORT = '3001' } = process.env;

const command = process.argv[2] ?? 'run';

if (command !== 'init' && command !== 'run' && command !== 'restore') {
  throw Error('Unknown command');
}

const db = connect(DB, REPLICA, command);

if (command !== 'run') {
  db.close();
} else {
  const api = messages(storage(db), clock, digest);
  const stop = schedule(api);
  const key = readFileSync(process.env.TLS_KEY ?? 'data/key.pem');
  const cert = readFileSync(process.env.TLS_CERT ?? 'data/cert.pem');
  const server = createServer({ key, cert, requestTimeout: 15000 }, (req, res) => void route(api, req, res));

  server.listen(Number(PORT), HOST);
  const shutdown = (): void => {
    stop();
    server.close(() => db.close());
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
