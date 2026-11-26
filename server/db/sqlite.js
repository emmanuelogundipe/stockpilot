import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { config, DATA_DIR } from '../config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(config.dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

const txStore = new AsyncLocalStorage();

/**
 * SQLite is synchronous. The rest of the server is async so it can also run on
 * Postgres, so transactions hold a mutex: outside queries wait for the active
 * transaction to commit, while queries inside it run directly.
 */
let mutex = Promise.resolve();

function enqueue(fn) {
  const next = mutex.then(fn, fn);
  mutex = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function outsideTransaction(fn) {
  await mutex;
  return fn();
}

export async function init() {
  const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  db.exec(schema);
}

export function all(sql, params = {}) {
  const execute = () => db.prepare(sql).all(params);
  return txStore.getStore() ? Promise.resolve(execute()) : outsideTransaction(execute);
}

export function get(sql, params = {}) {
  const execute = () => db.prepare(sql).get(params);
  return txStore.getStore() ? Promise.resolve(execute()) : outsideTransaction(execute);
}

export function run(sql, params = {}) {
  const execute = () => db.prepare(sql).run(params);
  return txStore.getStore() ? Promise.resolve(execute()) : outsideTransaction(execute);
}

export function transaction(fn) {
  if (txStore.getStore()) return Promise.resolve().then(fn);
  return enqueue(async () => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = await txStore.run({}, fn);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* already rolled back */
      }
      throw error;
    }
  });
}

/** Destructive reset used by the demo seeder. */
export function reset() {
  db.exec('PRAGMA foreign_keys = OFF;');
  for (const table of [
    'audit_logs',
    'stock_movements',
    'sale_items',
    'sales',
    'expenses',
    'products',
    'settings',
    'users',
  ]) {
    db.exec(`DELETE FROM ${table};`);
    db.exec(`DELETE FROM sqlite_sequence WHERE name = '${table}';`);
  }
  db.exec('PRAGMA foreign_keys = ON;');
}

export function exec(sql) {
  db.exec(sql);
}

export function close() {
  db.close();
}

export const info = {
  label: 'SQLite',
  detail: config.dbPath,
};
