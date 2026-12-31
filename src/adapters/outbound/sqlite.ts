import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import { initialLength } from '../../domain/message.ts';

export const clock = (): number => Date.now();

export const digest = (id: string): string => createHash('sha256').update(id, 'hex').digest('hex');

export function atomic<T>(db: DatabaseSync, operation: () => T): T {
  db.exec('BEGIN IMMEDIATE');

  try {
    const result = operation();

    db.exec('COMMIT');

    return result;
  } catch(error) {
    if (db.isTransaction) {
      db.exec('ROLLBACK');
    }
    throw error;
  }
}

export function open(file: string, init = false): DatabaseSync {
  const db = new DatabaseSync(file, { timeout: 5000 });

  try {
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY');

    if (init) {
      atomic(db, () => db.exec(`
 CREATE TABLE registry(hash TEXT PRIMARY KEY, state TEXT NOT NULL
 CHECK(state IN ('available','expired','consumed'))) STRICT;
 CREATE TABLE counts(length INTEGER PRIMARY KEY, total TEXT NOT NULL) STRICT;
 INSERT INTO counts VALUES (${initialLength},'0');
 CREATE TABLE messages(hash TEXT PRIMARY KEY REFERENCES registry(hash),
 expires INTEGER NOT NULL, iv TEXT NOT NULL, payload TEXT NOT NULL) STRICT;
 CREATE INDEX expiry ON messages(expires);
 PRAGMA user_version=1;
 `));
    }
    if (db.prepare('PRAGMA user_version').get()?.user_version !== 1) {
      throw Error('Unknown schema');
    }

    return db;
  } catch(error) {
    db.close();
    throw error;
  }
}
