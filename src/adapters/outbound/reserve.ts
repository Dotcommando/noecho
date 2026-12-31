import type { DatabaseSync } from 'node:sqlite';

import { nextLength } from '../../domain/message.ts';
import type { RecordInput, Registry } from '../../ports/outbound/store.ts';
import { atomic } from './sqlite.ts';

export function length(db: DatabaseSync): number {
  const size = db.prepare('SELECT max(length) AS size FROM counts').get()?.size;

  if (typeof size !== 'number') {
    throw Error('Missing link counter');
  }

  return size;
}

export function reserve(db: DatabaseSync, data: RecordInput): ReturnType<Registry['reserve']> {
  return atomic(db, () => {
    const { hash, expires, iv, payload } = data;
    const size = length(db);

    if (data.length !== size) {
      return 'stale';
    }

    const inserted = db.prepare("INSERT INTO registry VALUES (?, 'available') ON CONFLICT(hash) DO NOTHING").run(hash);

    if (!inserted.changes) {
      return 'collision';
    }
    db.prepare('INSERT INTO messages VALUES (?,?,?,?)').run(hash, expires, iv, payload);
    const count = BigInt(String(db.prepare('SELECT total FROM counts WHERE length=?').get(size)?.total)) + 1n;

    db.prepare('UPDATE counts SET total=? WHERE length=?').run(String(count), size);
    const next = nextLength(size, count);

    if (next !== size) {
      db.prepare("INSERT INTO counts VALUES (?, '0')").run(next);
    }

    return 'created';
  });
}
