import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';

import { site } from '../src/adapters/inbound/site.ts';
import { clock, digest, open } from '../src/adapters/outbound/sqlite.ts';
import { storage } from '../src/adapters/outbound/storage.ts';
import { messages } from '../src/app/use-cases/messages.ts';

test('HTTP preview, malformed data and parallel consume', async t => {
  const db = open(':memory:', true);
  const api = messages(storage(db), clock, digest);
  const server = createServer(site(api, '.'));

  server.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, 'listening');
  const addr = server.address();

  if (!addr || typeof addr === 'string') {
    throw Error();
  }

  const base = 'http://127.0.0.1:' + addr.port + '/api/';
  const id = 'aa'.repeat(32);
  const post = (path: string, data: unknown = { id }): Promise<Response> => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const denied = await fetch(base + '../data/main.sqlite');

  assert.equal(denied.status, 404);
  assert.match(denied.headers.get('content-security-policy') ?? '', /default-src 'none'/);
  assert.equal((await fetch(base + 'length', { headers: { Origin: 'https://example.org' } })).status, 403);
  const take = 'messages/consume';

  assert.equal((await post('messages', {})).status, 400);
  const input = { id, version: 1, length: 24, ttl: 300, iv: 'bb'.repeat(12), payload: 'cc'.repeat(17) };

  assert.equal((await post('messages', input)).status, 200);
  assert.equal((await post('messages', input)).status, 409);
  assert.equal((await fetch(base + take)).status, 404);
  assert.deepEqual(await (await post('status')).json(), { status: 'available' });
  const results = await Promise.all(Array.from({ length: 5 }, async() => (await post(take)).text()));

  assert.equal(results.filter(x => x.includes('delivered')).length, 1);
  assert.equal(results.filter(x => x.includes('consumed')).length, 4);
});

test('reject oversized requests and throttle API bursts', async t => {
  const db = open(':memory:', true);
  const server = createServer(site(messages(storage(db), clock, digest), '.'));

  server.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, 'listening');
  const addr = server.address();

  if (!addr || typeof addr === 'string') {
    throw Error();
  }

  const base = 'http://127.0.0.1:' + addr.port + '/api/';
  const result = await fetch(base + 'messages', { method: 'POST', body: 'x'.repeat(266241) });

  assert.equal(result.status, 413);

  for (let i = 1;i < 120;i++) {
    const response = await fetch(base + 'length');

    assert.equal(response.status, 200);
    await response.text();
  }
  assert.equal((await fetch(base + 'length')).status, 429);
});
