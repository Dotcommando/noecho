import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { atomic, digest, open } from '../src/adapters/outbound/sqlite.ts';

test('exact counts survive rollback and reopen', t => {
  const dir = mkdtempSync(join(tmpdir(), 'noecho-'));

  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'test.sqlite');
  const db = open(file, true);
  const value = String(64n ** 24n);

  db.prepare('UPDATE counts SET total=?').run(value);
  assert.throws(() => atomic(db, () => db.exec('DELETE FROM counts; SELECT * FROM absent')));
  db.close();
  const again = open(file);

  assert.equal(again.prepare('SELECT total FROM counts').get()?.total, value);
  assert.equal(digest('ab').length, 64);
  again.close();
});
