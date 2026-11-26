import { Router } from 'express';
import { asyncHandler } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { requireAdmin } from '../middleware/auth.js';
import { askAssistant, weeklyBriefing } from '../services/assistant.js';
import { str } from '../lib/validate.js';

export const assistantRouter = Router();

assistantRouter.post(
  '/query',
  rateLimit({ windowMs: 60_000, max: 40 }),
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const question = str(req.body?.question, 'Question', { max: 400 });
    const tz = Number(req.body?.tz) || 0;
    res.json(await askAssistant(question, tz));
  }),
);

assistantRouter.get(
  '/briefing',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    res.json(await weeklyBriefing(Number(req.query.tz) || 0));
  }),
);
