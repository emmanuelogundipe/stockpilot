import { Router } from 'express';
import { all, get, run } from '../db/index.js';
import { asyncHandler, notFound } from '../lib/http.js';
import { buildRange } from '../lib/dates.js';
import { dateOnly, int, optionalStr, str } from '../lib/validate.js';
import { requireAdmin, writeAudit } from '../middleware/auth.js';

export const expensesRouter = Router();

const CATEGORIES = [
  'Rent',
  'Utilities',
  'Salaries',
  'Restock Shipping',
  'Marketing',
  'Internet',
  'Maintenance',
  'Other',
];

const SELECT = `SELECT e.id, e.category, e.description, e.amount_cents AS amountCents,
                       e.expense_date AS expenseDate, e.notes, e.created_at AS createdAt,
                       e.created_by AS createdBy, u.name AS createdByName
                FROM expenses e LEFT JOIN users u ON u.id = e.created_by`;

expensesRouter.get(
  '/categories',
  requireAdmin(),
  asyncHandler(async (_req, res) => {
    const used = (await all('SELECT DISTINCT category FROM expenses ORDER BY category')).map((row) => row.category);
    res.json({ categories: [...new Set([...CATEGORIES, ...used])] });
  }),
);

expensesRouter.get(
  '/',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const tz = Number(req.query.tz) || 0;
    const fallback = buildRange({ period: 'month', tz });
    const from = req.query.from ? String(req.query.from) : fallback.start;
    const to = req.query.to ? String(req.query.to) : fallback.endDateInclusive;
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const clauses = ['e.expense_date >= :from', 'e.expense_date <= :to'];
    const filterParams = { from, to };
    if (category && category !== 'all') {
      clauses.push('e.category = :category');
      filterParams.category = category;
    }
    if (search) {
      clauses.push('(e.description LIKE :search OR e.notes LIKE :search)');
      filterParams.search = `%${search}%`;
    }
    const where = clauses.join(' AND ');

    const rows = await all(
      `${SELECT} WHERE ${where} ORDER BY e.expense_date DESC, e.id DESC LIMIT :limit OFFSET :offset`,
      { ...filterParams, limit, offset },
    );
    const summary = await get(
      `SELECT COALESCE(SUM(e.amount_cents), 0) AS totalCents, COUNT(*) AS count
       FROM expenses e WHERE ${where}`,
      filterParams,
    );
    const byCategory = await all(
      `SELECT e.category, COALESCE(SUM(e.amount_cents), 0) AS totalCents, COUNT(*) AS count
       FROM expenses e WHERE ${where} GROUP BY e.category ORDER BY totalCents DESC`,
      filterParams,
    );

    res.json({ expenses: rows, summary: { ...summary, byCategory }, from, to, categories: CATEGORIES });
  }),
);

function expensePayload(body) {
  const category = str(body.category, 'Category', { max: 60 });
  const description = str(body.description, 'Description', { max: 200 });
  const amountCents = int(body.amountCents, 'Amount', { min: 1, max: 100_000_000_000 });
  const expenseDate = dateOnly(body.expenseDate, 'Expense date');
  const notes = optionalStr(body.notes, 'Notes', { max: 500 });
  return { category, description, amountCents, expenseDate, notes };
}

expensesRouter.post(
  '/',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const payload = expensePayload(req.body || {});
    const result = await run(
      `INSERT INTO expenses (category, description, amount_cents, expense_date, notes, created_by)
       VALUES (:category, :description, :amountCents, :expenseDate, :notes, :userId)`,
      { ...payload, userId: req.user.id },
    );
    const id = Number(result.lastInsertRowid);
    await writeAudit(req.user, 'expense_created', 'expense', id, { amountCents: payload.amountCents });
    const row = await get(`${SELECT} WHERE e.id = :id`, { id });
    res.status(201).json({ expense: row });
  }),
);

expensesRouter.patch(
  '/:id',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Expense id', { min: 1 });
    const existing = await get('SELECT * FROM expenses WHERE id = :id', { id });
    if (!existing) throw notFound('Expense not found');

    const body = req.body || {};
    const category = body.category !== undefined ? str(body.category, 'Category', { max: 60 }) : existing.category;
    const description =
      body.description !== undefined ? str(body.description, 'Description', { max: 200 }) : existing.description;
    const amountCents =
      body.amountCents !== undefined
        ? int(body.amountCents, 'Amount', { min: 1, max: 100_000_000_000 })
        : existing.amount_cents;
    const expenseDate =
      body.expenseDate !== undefined ? dateOnly(body.expenseDate, 'Expense date') : existing.expense_date;
    const notes = body.notes !== undefined ? optionalStr(body.notes, 'Notes', { max: 500 }) : existing.notes;

    await run(
      `UPDATE expenses SET category = :category, description = :description, amount_cents = :amountCents,
         expense_date = :expenseDate, notes = :notes WHERE id = :id`,
      { id, category, description, amountCents, expenseDate, notes },
    );
    await writeAudit(req.user, 'expense_updated', 'expense', id, { amountCents });
    res.json({ expense: await get(`${SELECT} WHERE e.id = :id`, { id }) });
  }),
);

expensesRouter.delete(
  '/:id',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Expense id', { min: 1 });
    const existing = await get('SELECT id, description, amount_cents FROM expenses WHERE id = :id', { id });
    if (!existing) throw notFound('Expense not found');
    await run('DELETE FROM expenses WHERE id = :id', { id });
    await writeAudit(req.user, 'expense_deleted', 'expense', id, { amountCents: existing.amount_cents });
    res.json({ ok: true });
  }),
);

export { CATEGORIES };
