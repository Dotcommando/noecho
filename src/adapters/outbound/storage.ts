import type { DatabaseSync } from 'node:sqlite';

import { transition } from '../../domain/message.ts';
import type { Registry } from '../../ports/outbound/store.ts';
import { length, reserve } from './reserve.ts';
import { atomic } from './sqlite.ts';

export function storage(db: DatabaseSync): Registry {
  const finish = db.prepare("UPDATE registry SET state=? WHERE hash=? AND state='available'");
  const remove = db.prepare('DELETE FROM messages WHERE hash=?');

  function close(hash: string, state: 'expired' | 'consumed'): void {
    if (!finish.run(state, hash).changes || !remove.run(hash).changes) {
      throw Error('Missing live record');
    }
  }

  return {
    length: () => length(db),
    reserve: data => reserve(db, data),
    access: (hash, consume, clock) => atomic(db, () => {
      const row = db.prepare(
        'SELECT state,expires FROM registry LEFT JOIN messages USING(hash) WHERE hash=?').get(hash);

      if (!row) {
        return { status: 'not_found' };
      }
      if (row.state === 'expired' || row.state === 'consumed') {
        return { status: row.state };
      }
      if (typeof row.expires !== 'number') {
        throw Error('Missing deadline');
      }

      const status = transition('available', row.expires, clock(), consume);

      if (status === 'consumed') {
        const data = db.prepare('SELECT iv,payload FROM messages WHERE hash=?').get(hash);

        if (typeof data?.iv !== 'string' || typeof data.payload !== 'string') {
          throw Error('Missing payload');
        }
        close(hash, status);

        return { status: 'delivered', version: 1, iv: data.iv, payload: data.payload };
      }
      if (status === 'expired') {
        close(hash, status);
      }

      return { status };
    }),
    expire: now => atomic(db, () => {
      const rows = db.prepare('SELECT hash FROM messages WHERE expires<=?').all(now);

      for (const row of rows) {
        close(String(row.hash), 'expired');
      }
    }),
  };
}
