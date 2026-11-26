import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { config } from '../config.js';

const { Pool, types } = pg;

// ── Result shaping ──────────────────────────────────────────────────────────
// node-postgres returns int8/numeric as strings and timestamps as Date objects.
// The API was written against SQLite, where every value is a JS primitive and
// every timestamp is an ISO-8601 string, so normalise on the way out.
types.setTypeParser(20, (value) => (value === null ? null : Number(value))); // int8
types.setTypeParser(1700, (value) => (value === null ? null : Number(value))); // numeric
types.setTypeParser(1082, (value) => value); // date → 'YYYY-MM-DD'
types.setTypeParser(1114, (value) => (value === null ? null : new Date(`${value}Z`).toISOString())); // timestamp
types.setTypeParser(1184, (value) => (value === null ? null : new Date(value).toISOString())); // timestamptz

const pool = new Pool({
  connectionString: config.databaseUrl,
  // Supabase connection strings usually carry `?sslmode=require`; when they do,
  // node-postgres honours it and passing a separate `ssl` object would conflict.
  ...(config.databaseSsl && !/sslmode=/.test(config.databaseUrl) ? { ssl: { rejectUnauthorized: false } } : {}),
  max: Number(process.env.DATABASE_POOL_MAX || 5),
  idleTimeoutMillis: 30_000,
  // Neon free tier scales to zero: a cold start can take 15-45s before the
  // first handshake completes, so the connect budget must outlive it.
  connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS || 60_000),
});
pool.on('error', (error) => console.error('Postgres pool error:', error.message));

const txStore = new AsyncLocalStorage();

const TABLES_WITH_ID = new Set([
  'users',
  'products',
  'sales',
  'sale_items',
  'expenses',
  'stock_movements',
  'audit_logs',
]);

/**
 * Translate the SQLite-flavoured SQL the server was written against into the
 * PostgreSQL equivalent. Each rewrite is deliberately narrow so it only touches
 * constructs that actually exist in this codebase.
 */
export function toPostgres(sql) {
  return sql
    // strftime('%Y-%m-%dT%H:%M:%fZ', 'now') → ISO-8601 UTC now
    .replace(/strftime\(\s*'%Y-%m-%dT%H:%M:%fZ'\s*,\s*'now'\s*\)/gi, 'now()')
    // date(datetime(col, :shift)) → app_date(col, :shift) (local calendar day)
    .replace(/date\(\s*datetime\(\s*([A-Za-z_][\w.]*)\s*,\s*(:\w+)\s*\)\s*\)/g, 'app_date($1, $2)')
    // `col = :param COLLATE NOCASE` → case-insensitive comparison
    .replace(
      /([A-Za-z_][\w.]*)\s*=\s*(:[A-Za-z_]\w*)\s+COLLATE\s+NOCASE/gi,
      'lower($1) = lower($2)',
    )
    // remaining `col COLLATE NOCASE` (ORDER BY …) → lower(col)
    .replace(/([A-Za-z_][\w.]*)\s+COLLATE\s+NOCASE/gi, 'lower($1)')
    // SQLite LIKE is case-insensitive for ASCII; PostgreSQL ILIKE matches it.
    // The lookbehind stops `:like` (a parameter name) from being rewritten.
    .replace(/(?<![:\w])LIKE\b/gi, 'ILIKE');
}

/** `:name` placeholders → `$n`, reusing the same index for repeated names. */
export function bindNamedParams(sql, params = {}) {
  const values = [];
  const indexByName = new Map();
  let nextIndex = 0;
  let out = '';
  let inString = false;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];

    if (inString) {
      out += char;
      if (char === "'") {
        // '' inside a literal escapes a quote
        if (sql[i + 1] === "'") {
          out += sql[i + 1];
          i += 1;
        } else {
          inString = false;
        }
      }
      continue;
    }

    if (char === "'") {
      inString = true;
      out += char;
      continue;
    }

    if (char === ':' && sql[i + 1] !== ':') {
      const match = /^:([A-Za-z_]\w*)/.exec(sql.slice(i));
      if (match) {
        const name = match[1];
        if (Object.prototype.hasOwnProperty.call(params, name)) {
          let index = indexByName.get(name);
          if (!index) {
            index = (nextIndex += 1);
            indexByName.set(name, index);
            values.push(params[name]);
          }
          out += `$${index}`;
          i += match[0].length - 1;
          continue;
        }
        throw new Error(`Missing database parameter "${name}"`);
      }
    }

    out += char;
  }

  return { text: out, values };
}

function prepare(sql, params = {}) {
  return bindNamedParams(quoteCamelIdentifiers(toPostgres(sql)), params);
}

/**
 * PostgreSQL folds unquoted identifiers to lowercase, so `SELECT … AS revenueCents`
 * comes back as `revenuecents` and every camelCase alias the API expects breaks.
 * Quote them on the way out. Skips string literals, comments, `:named` params
 * and already-quoted identifiers, and also rewrites alias *references* such as
 * `ORDER BY revenueCents`, which must match the quoted output column.
 */
function quoteCamelIdentifiers(sql) {
  let out = '';
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];

    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < sql.length) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === '"') {
      const end = sql.indexOf('"', i + 1);
      const stop = end === -1 ? sql.length : end + 1;
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }

    if (ch === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        out += sql[i];
        i += 1;
      }
      continue;
    }

    if (ch === ':' && /[A-Za-z_]/.test(sql[i + 1] || '')) {
      const match = /^:[A-Za-z_]\w*/.exec(sql.slice(i));
      out += match[0];
      i += match[0].length;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_]\w*/.exec(sql.slice(i));
      const word = match[0];
      out += /[a-z]/.test(word) && /[A-Z]/.test(word) ? `"${word}"` : word;
      i += word.length;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

const CONNECTION_ERROR = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EPIPE|ETIMEDOUT|Connection terminated|connection timeout/i;

async function query(statement, params) {
  const client = txStore.getStore()?.client;
  const { text, values } = prepare(statement, params);
  // Outside a transaction a dropped connection is safe to retry: hosted
  // Postgres (Neon scales to zero, Supabase poolers) resets idle sockets and
  // DNS entries move during cold starts. SQL errors are never retried.
  if (client) return client.query(text, values);
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await pool.query(text, values);
    } catch (error) {
      lastError = error;
      if (!CONNECTION_ERROR.test(String(error.message)) || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function all(sql, params = {}) {
  return (await query(sql, params)).rows;
}

export async function get(sql, params = {}) {
  return (await query(sql, params)).rows[0];
}

export async function run(sql, params = {}) {
  let statement = sql;
  const insert = /^\s*INSERT\s+INTO\s+([a-z_]+)/i.exec(sql);
  const wantsId =
    insert && TABLES_WITH_ID.has(insert[1].toLowerCase()) && !/\bRETURNING\b/i.test(sql);
  if (wantsId) statement = `${sql} RETURNING id`;

  const result = await query(statement, params);
  const row = result.rows[0];
  return {
    changes: result.rowCount,
    lastInsertRowid: row && 'id' in row ? Number(row.id) : undefined,
  };
}

export async function transaction(fn) {
  if (txStore.getStore()) return fn();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await txStore.run({ client }, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* connection already broken */
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function exec(sql) {
  await pool.query(sql);
}

/** Destructive reset used by the demo seeder. */
export async function reset() {
  await pool.query(
    'TRUNCATE TABLE audit_logs, stock_movements, sale_items, sales, expenses, products, settings, users RESTART IDENTITY CASCADE',
  );
}

export async function init() {
  const schema = fs.readFileSync(new URL('./postgres-schema.sql', import.meta.url), 'utf8');
  // Hosted Postgres can drop an idle or just-opened TLS connection (Neon cold
  // starts, proxy resets). The schema is idempotent, so retry before giving up.
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await pool.query(schema);
      return;
    } catch (error) {
      lastError = error;
      if (!/ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|timeout|terminat/i.test(String(error.message))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function close() {
  await pool.end();
}

function describeHost(connectionString) {
  try {
    return new URL(connectionString).host;
  } catch {
    return 'configured';
  }
}

function providerLabel(connectionString) {
  const host = describeHost(connectionString);
  if (host.includes('neon.tech')) return 'PostgreSQL (Neon)';
  if (host.includes('supabase')) return 'PostgreSQL (Supabase)';
  return 'PostgreSQL';
}

export const info = {
  label: providerLabel(config.databaseUrl),
  detail: describeHost(config.databaseUrl),
};
