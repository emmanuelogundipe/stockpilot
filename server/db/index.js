import { config } from '../config.js';

// Two interchangeable drivers: the synchronous SQLite engine used locally, and
// an async PostgreSQL engine used against Supabase (DATABASE_URL). Both expose
// the same surface, so routes and services never care which one is active.
const driver = await import(config.databaseDriver === 'postgres' ? './postgres.js' : './sqlite.js');

await driver.init();

export const dbInfo = { driver: config.databaseDriver, ...driver.info };

export const all = driver.all;
export const get = driver.get;
export const run = driver.run;
export const transaction = driver.transaction;
export const exec = driver.exec;
export const reset = driver.reset;

export function closeDatabase() {
  return driver.close();
}

export async function getSetting(key, fallback = null) {
  const row = await get('SELECT value FROM settings WHERE key = :key', { key });
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  await run(
    `INSERT INTO settings (key, value) VALUES (:key, :value)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    { key, value: String(value) },
  );
}

export async function getSettings(keys) {
  const rows = await all('SELECT key, value FROM settings');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  if (!keys) return map;
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}
