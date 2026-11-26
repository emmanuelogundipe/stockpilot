/**
 * Small in-memory fixed-window rate limiter. Good enough for a single-node
 * deployment; swap for Redis-backed limiting when running multiple instances.
 */
const buckets = new Map();

export function rateLimit({ windowMs, max, keyPrefix = '' }) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${keyPrefix}:${req.ip}`;
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retry = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({
        error: 'Too many attempts. Please wait and try again.',
        code: 'RATE_LIMITED',
        retryAfter: retry,
      });
    }
    next();
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}, 60_000).unref();
