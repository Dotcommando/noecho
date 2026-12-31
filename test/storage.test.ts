import assert from 'node:assert/strict';
import test from 'node:test';

import { open } from '../src/adapters/outbound/sqlite.ts';
import { storage } from '../src/adapters/outbound/storage.ts';

test('concurrent attempts, preview and irreversible expiry', async t => {
  const db = open(':memory:', true);

  t.after(() => db.close());
  const store = storage(db);
  const now = (): number => 9;

  for (const hash of ['read', 'late', 'sweep']) {
    store.reserve({ hash, version: 1, iv: 'a', payload: 'b', length: 24, expires: 10 });
  }
  assert.equal(store.access('read', false, now).status, 'available');
  const calls = Array.from({ length: 10 }, () => Promise.resolve().then(() => store.access('read', true, now)));
  const results = await Promise.all(calls);

  assert.equal(results.filter(x => x.status === 'delivered').length, 1);
  assert.equal(store.access('late', true, () => 10).status, 'expired');
  store.expire(11);
  assert.equal(store.access('sweep', false, now).status, 'expired');
  assert.equal(store.access('read', false, now).status, 'consumed');
  assert.equal(store.access('unknown', false, now).status, 'not_found');
  assert.equal(db.prepare('SELECT count(*) n FROM messages').get()?.n, 0);
});
