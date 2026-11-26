import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const DATA_DIR = path.resolve(ROOT, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

function resolveSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET must be set to a random string of at least 32 characters in production.',
    );
  }
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}

const databaseUrl = (process.env.DATABASE_URL || '').trim();
// DATABASE_DRIVER=sqlite|postgres forces the engine regardless of DATABASE_URL,
// e.g. to run locally against the SQLite file while .env targets hosted Postgres.
const driverChoice = (process.env.DATABASE_DRIVER || '').toLowerCase();

export const config = {
  port: Number(process.env.PORT || 4000),
  isProduction: process.env.NODE_ENV === 'production',
  dbPath: process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.join(DATA_DIR, 'stockpilot.db'),
  databaseUrl,
  databaseDriver:
    driverChoice === 'sqlite' || driverChoice === 'postgres'
      ? driverChoice
      : databaseUrl
        ? 'postgres'
        : 'sqlite',
  databaseSsl: process.env.DATABASE_SSL !== 'disable',
  seedOnBoot: process.env.SEED_ON_BOOT !== 'false',
  jwtSecret: resolveSecret(),
  sessionHours: 12,
  adminSessionMinutes: Math.max(1, Number(process.env.ADMIN_SESSION_MINUTES || 15)),
  defaultCurrency: 'NGN',
  appName: 'StockPilot',
};

export const DEFAULT_ADMIN_PIN = '5588';
