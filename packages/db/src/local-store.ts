import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

import { existsSync, mkdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function defaultPath() {
  let root = process.cwd();
  while (!existsSync(resolve(root, 'pnpm-workspace.yaml')) && dirname(root) !== root) root = dirname(root);
  return resolve(root, '.crh/local.sqlite');
}

/** Local development storage. One transaction serializes each repository operation across processes. */
export function withLocalPersistence<T extends object>(target: T, filename?: string): T {
  let db: DatabaseSyncType | undefined;
  let tail = Promise.resolve();
  function open() {
    if (db) return db;
    const path = filename || process.env.CRH_LOCAL_DB_PATH || defaultPath();
    if (process.env.NODE_ENV === 'production' && !filename && !process.env.CRH_LOCAL_DB_PATH) {
      throw new Error('Configure CRH_LOCAL_DB_PATH for local acceptance; production database/auth are not implemented.');
    }
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
    db = new DatabaseSync(path);
    chmodSync(path, 0o600);
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS repository_state (id INTEGER PRIMARY KEY CHECK (id=1), version INTEGER NOT NULL, payload TEXT NOT NULL)');
    db.prepare('INSERT OR IGNORE INTO repository_state VALUES (1, 1, ?)').run(JSON.stringify(target));
    return db;
  }
  return new Proxy(target, {
    get(object, property) {
      const method = Reflect.get(object, property);
      if (typeof method !== 'function' || property === 'constructor') return method;
      return (...args: unknown[]) => {
        const task = tail.then(async () => {
          const connection = open();
          connection.exec('BEGIN IMMEDIATE');
          const row = connection.prepare('SELECT version, payload FROM repository_state WHERE id=1').get() as { version: number; payload: string };
          try {
            if (row.version !== 1) throw new Error('Unsupported local storage version');
            Object.assign(object, JSON.parse(row.payload));
            const result = await method.apply(object, args);
            connection.prepare('UPDATE repository_state SET payload=? WHERE id=1').run(JSON.stringify(object));
            connection.exec('COMMIT');
            return structuredClone(result);
          } catch (error) {
            connection.exec('ROLLBACK');
            try { Object.assign(object, JSON.parse(row.payload)); } catch { /* Keep original storage error. */ }
            throw error;
          }
        });
        tail = task.then(() => undefined, () => undefined);
        return task;
      };
    },
  });
}
