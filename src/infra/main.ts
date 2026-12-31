import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';

import { schedule } from '../adapters/inbound/schedule.ts';
import { site } from '../adapters/inbound/site.ts';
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
  const handler = site(api, 'dist');
  const servers = HOST.split(',').map(host => {
    const server = createServer({ key, cert, requestTimeout: 15000 }, handler);

    server.maxConnections = 128;

    return server.listen(Number(PORT), host);
  });
  const shutdown = (): void => {
    stop();
    let remaining = servers.length;

    for (const server of servers) {
      server.close(() => {
        remaining -= 1;

        if (!remaining) {
          db.close();
        }
      });
    }
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
