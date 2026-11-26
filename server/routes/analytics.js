import { Router } from 'express';
import { asyncHandler } from '../lib/http.js';
import { requireAdmin } from '../middleware/auth.js';
import { dashboard } from '../services/analytics.js';

export const analyticsRouter = Router();

analyticsRouter.get(
  '/dashboard',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const period = ['week', 'month', 'year', 'custom'].includes(String(req.query.period))
      ? String(req.query.period)
      : 'month';
    res.json(
      await dashboard({
        period,
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        tz: Number(req.query.tz) || 0,
      }),
    );
  }),
);
