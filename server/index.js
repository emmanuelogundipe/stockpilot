import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config, ROOT } from './config.js';
import { closeDatabase, dbInfo } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { ApiError } from './lib/http.js';
import { authRouter } from './routes/auth.js';
import { productsRouter } from './routes/products.js';
import { salesRouter } from './routes/sales.js';
import { expensesRouter } from './routes/expenses.js';
import { analyticsRouter } from './routes/analytics.js';
import { assistantRouter } from './routes/assistant.js';
import { settingsRouter } from './routes/settings.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN
      ? process.env.CLIENT_ORIGIN.split(',').map((origin) => origin.trim())
      : config.isProduction
        ? false
        : true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }),
);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  const started = Date.now();
  res.on('finish', () => {
    if (req.path === '/api/health') return;
    const ms = Date.now() - started;
    if (req.path.startsWith('/api')) {
      console.log(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${ms}ms`);
    }
  });
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'StockPilot API', database: dbInfo.driver, time: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/sales', salesRouter);
app.use('/api/expenses', expensesRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/ai', assistantRouter);
app.use('/api', settingsRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
});

// Serve the production build when present (single-origin deployment).
const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body', code: 'BAD_JSON' });
  }
  if (String(err?.message || '').includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'That record already exists', code: 'CONFLICT' });
  }
  if (String(err?.message || '').includes('CHECK constraint failed')) {
    return res.status(400).json({ error: 'A value violated a data integrity rule', code: 'VALIDATION' });
  }
  // PostgreSQL equivalents of the SQLite messages above.
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'That record already exists', code: 'CONFLICT' });
  }
  if (err?.code === '23514' || err?.code === '22P02' || err?.code === '22001') {
    return res.status(400).json({ error: 'A value violated a data integrity rule', code: 'VALIDATION' });
  }
  console.error(err);
  const message = config.isProduction ? 'Something went wrong. Please try again.' : String(err?.message || err);
  res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
});

// Local SQLite seeds in well under a second; a remote Postgres/Supabase seed is
// tens of thousands of statements, so it runs after the server is listening to
// avoid blocking Render's health check.
if (config.seedOnBoot) {
  const seedPromise = seedDatabase()
    .then((result) => {
      if (result.seeded) {
        console.log(`Demo data ready: ${result.products} products, ${result.sales} historical sales.`);
      }
    })
    .catch((error) => console.error('Seeding failed:', error.message));
  if (config.databaseDriver === 'sqlite') await seedPromise;
}

const server = app.listen(config.port, () => {
  console.log(`\n  StockPilot API  →  http://localhost:${config.port}`);
  console.log(`  Database        →  ${dbInfo.label} (${dbInfo.detail})`);
  console.log(`  Admin PIN       →  5588 (change it in Settings)\n`);
  if (!config.isProduction && fs.existsSync(distDir)) {
    console.log('  Serving production build from ./dist\n');
  }
});

function shutdown(signal) {
  console.log(`\n${signal} received, closing server…`);
  server.close(() => process.exit(0));
  closeDatabase().catch(() => {});
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
