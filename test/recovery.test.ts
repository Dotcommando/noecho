import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { connect } from '../src/adapters/outbound/recovery.ts';
import { storage } from '../src/adapters/outbound/storage.ts';
import type { RecordInput } from '../src/ports/outbound/store.ts';

test('detect rollback, restore only metadata and reject reuse', t => {
  const dir = mkdtempSync(join(tmpdir(), 'noecho-'));

  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'live');
  const copy = join(dir, 'copy');
  const old = join(dir, 'old');
  const db = connect(file, copy, 'init');

  copyFileSync(file, old);
  const data: RecordInput = { length: 24, expires: 5, version: 1, hash: 'abc', iv: 'a', payload: 'private-sentinel' };

  storage(db).reserve(data);
  storage(db).access('abc', true, () => 1);
  storage(db).reserve({ ...data, hash: 'def' });
  db.close();
  connect(file, copy).close();
  assert.ok(!readFileSync(copy).includes(data.payload));
  assert.throws(() => connect(old, copy), /mismatch/);
  const restored = connect(join(dir, 'new'), copy, 'restore');

  assert.equal(storage(restored).reserve(data), 'collision');
  assert.equal(storage(restored).access('abc', false, () => 9).status, 'consumed');
  assert.equal(storage(restored).access('def', false, () => 9).status, 'expired');
  restored.close();
});
