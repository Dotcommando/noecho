import assert from 'node:assert/strict';
import test from 'node:test';

import { length, reserve } from '../src/adapters/outbound/reserve.ts';
import { open } from '../src/adapters/outbound/sqlite.ts';
import type { RecordInput } from '../src/ports/outbound/store.ts';

test('one reservation per hash across length promotion', t => {
  const db = open(':memory:', true);

  t.after(() => db.close());
  const input: RecordInput = { length: 24, expires: 1000, iv: 'ab', hash: 'a', payload: 'ef', version: 1 };

  db.prepare('UPDATE counts SET total=?').run(String((64n ** 24n - 1n) / 100n));
  assert.equal(reserve(db, input), 'created');
  assert.equal(length(db), 25);
  assert.equal(reserve(db, input), 'stale');
  assert.equal(reserve(db, { ...input, length: 25 }), 'collision');
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT,'full'); END");
  assert.throws(() => reserve(db, { ...input, length: 25, hash: 'b' }));
  assert.equal(db.prepare('SELECT count(*) n FROM registry').get()?.n, 1);
});
