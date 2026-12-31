import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

import type { Recovery } from '../../ports/outbound/store.ts';
import { atomic, open } from './sqlite.ts';

function guard(db: DatabaseSync): Recovery {
  return {
    verify: () => {
      for (const [main, copy] of [['registry', 'archive.records'], ['counts', 'archive.totals']]) {
        for (const [a, b] of [[main, copy], [copy, main]]) {
          if (db.prepare(`SELECT * FROM ${a} EXCEPT SELECT * FROM ${b} LIMIT 1`).get()) {
            throw Error('Registry mismatch');
          }
        }
      }
      const missing = db.prepare(`SELECT hash FROM registry WHERE state='available'
 EXCEPT SELECT hash FROM messages LIMIT 1`).get();

      if (missing) {
        throw Error('Missing live data');
      }
    },
  };
}

export function connect(file: string, replica: string, mode: 'init' | 'run' | 'restore' = 'run'): DatabaseSync {
  if (existsSync(file) !== (mode === 'run') || existsSync(replica) !== (mode !== 'init')) {
    throw Error('Check registry files before startup');
  }

  const db = open(file, mode !== 'run');

  try {
    db.prepare('ATTACH DATABASE ? AS archive').run(replica);
    db.exec('PRAGMA archive.journal_mode=DELETE; PRAGMA archive.synchronous=FULL');
    db.exec('PRAGMA main.max_page_count=131072; PRAGMA archive.max_page_count=65536');
    atomic(db, () => {
      if (mode === 'init') {
        db.exec(`
 CREATE TABLE archive.records(hash TEXT PRIMARY KEY,state TEXT NOT NULL) STRICT;
 CREATE TABLE archive.totals(length INTEGER PRIMARY KEY,total TEXT NOT NULL) STRICT;
 INSERT INTO archive.totals SELECT * FROM counts;
 `);
      }
      if (mode === 'restore') {
        db.exec(`
 DELETE FROM counts;
 INSERT INTO counts SELECT * FROM archive.totals;
 INSERT INTO registry SELECT * FROM archive.records;
 `);
        // Restore only a verified current replica after all outstanding lifetimes elapsed.
        db.exec("UPDATE registry SET state='expired' WHERE state='available'");
        db.exec("UPDATE archive.records SET state='expired' WHERE state='available'");
      }
      guard(db).verify();
      db.exec(`
 CREATE TEMP TRIGGER mirror_new AFTER INSERT ON main.registry BEGIN
 INSERT INTO records VALUES (NEW.hash,NEW.state); END;
 CREATE TEMP TRIGGER mirror_state AFTER UPDATE ON main.registry BEGIN
 UPDATE records SET state=NEW.state WHERE hash=NEW.hash; END;
 CREATE TEMP TRIGGER mirror_length AFTER INSERT ON main.counts BEGIN
 INSERT INTO totals VALUES (NEW.length,NEW.total); END;
 CREATE TEMP TRIGGER mirror_total AFTER UPDATE ON main.counts BEGIN
 UPDATE totals SET total=NEW.total WHERE length=NEW.length; END;
 `);
    });

    return db;
  } catch(error) {
    db.close();
    throw error;
  }
}
