import { Router } from 'express';
import { all, get, run, transaction } from '../db/index.js';
import { asyncHandler, conflict, notFound } from '../lib/http.js';
import { marginPercent } from '../lib/money.js';
import { int, oneOf, optionalStr, str } from '../lib/validate.js';
import { requireAdmin, requireEmployee, writeAudit } from '../middleware/auth.js';

export const productsRouter = Router();

const productSelect = `
  SELECT id, name, sku, barcode, category, cost_cents, price_cents, quantity, reorder_level,
         unit, active, created_at, updated_at
  FROM products`;

export function serializeProduct(row, role) {
  const base = {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode,
    category: row.category,
    priceCents: row.price_cents,
    quantity: row.quantity,
    reorderLevel: row.reorder_level,
    unit: row.unit,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.quantity <= 0 ? 'out' : row.quantity <= row.reorder_level ? 'low' : 'in',
  };
  // Cost price, margin and stock valuation are owner/manager-only fields.
  if (role === 'cashier') return base;
  const marginCents = row.price_cents - row.cost_cents;
  return {
    ...base,
    costCents: row.cost_cents,
    marginCents,
    marginPct: marginPercent(row.price_cents, row.cost_cents),
    stockValueCents: row.cost_cents * row.quantity,
  };
}

productsRouter.get(
  '/',
  requireEmployee,
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();
    const includeInactive = req.authScope === 'admin' && req.query.includeInactive === '1';

    const clauses = [];
    const params = {};
    if (!includeInactive) clauses.push('active = 1');
    if (search) {
      clauses.push('(name LIKE :search OR sku LIKE :search OR barcode LIKE :search)');
      params.search = `%${search}%`;
    }
    if (category && category !== 'all') {
      clauses.push('category = :category');
      params.category = category;
    }
    if (status === 'low') clauses.push('quantity > 0 AND quantity <= reorder_level');
    else if (status === 'out') clauses.push('quantity = 0');
    else if (status === 'in') clauses.push('quantity > reorder_level');

    const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
    const rows = await all(`${productSelect}${where} ORDER BY name COLLATE NOCASE ASC`, params);
    const categories = await all(
      `SELECT category, COUNT(*) AS count FROM products WHERE active = 1 GROUP BY category ORDER BY category`,
    );

    // Cost/margin data is only released through a PIN-unlocked admin token.
    const viewRole = req.authScope === 'admin' ? req.user.role : 'cashier';
    res.json({
      products: rows.map((row) => serializeProduct(row, viewRole)),
      categories,
      total: rows.length,
    });
  }),
);

productsRouter.get(
  '/categories',
  requireEmployee,
  asyncHandler(async (_req, res) => {
    res.json({
      categories: await all(
        `SELECT category, COUNT(*) AS count FROM products WHERE active = 1 GROUP BY category ORDER BY category`,
      ),
    });
  }),
);

productsRouter.get(
  '/:id/movements',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Product id', { min: 1 });
    const product = await get('SELECT id, name, sku FROM products WHERE id = :id', { id });
    if (!product) throw notFound('Product not found');
    const movements = await all(
      `SELECT sm.id, sm.type, sm.quantity, sm.balance_after AS balanceAfter, sm.unit_cost_cents AS unitCostCents,
              sm.reference, sm.note, sm.created_at AS createdAt, u.name AS actorName
       FROM stock_movements sm
       LEFT JOIN users u ON u.id = sm.created_by
       WHERE sm.product_id = :id
       ORDER BY sm.id DESC LIMIT 40`,
      { id },
    );
    res.json({ product, movements });
  }),
);

function productPayload(body, { partial = false } = {}) {
  const out = {};
  const has = (key) => body[key] !== undefined;

  if (!partial || has('name')) out.name = str(body.name, 'Product name', { max: 160 });
  if (!partial || has('sku')) out.sku = str(body.sku, 'SKU', { max: 60 }).toUpperCase();
  if (!partial || has('barcode')) out.barcode = optionalStr(body.barcode, 'Barcode', { max: 80 });
  if (!partial || has('category')) out.category = str(body.category, 'Category', { max: 80 });
  if (!partial || has('unit')) out.unit = str(body.unit || 'unit', 'Unit', { max: 24 });
  if (!partial || has('costCents')) out.cost_cents = int(body.costCents, 'Cost price', { min: 0 });
  if (!partial || has('priceCents')) out.price_cents = int(body.priceCents, 'Selling price', { min: 0 });
  if (!partial || has('quantity')) out.quantity = int(body.quantity, 'Quantity', { min: 0, max: 1_000_000 });
  if (!partial || has('reorderLevel')) out.reorder_level = int(body.reorderLevel, 'Reorder level', { min: 0, max: 1_000_000 });
  return out;
}

async function assertSkuAvailable(sku, excludeId = null) {
  const existing = await get(
    `SELECT id FROM products WHERE sku = :sku COLLATE NOCASE ${excludeId ? 'AND id != :excludeId' : ''}`,
    excludeId ? { sku, excludeId } : { sku },
  );
  if (existing) throw conflict(`SKU ${sku} is already used by another product`);
}

productsRouter.post(
  '/',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const payload = productPayload(req.body || {});
    await assertSkuAvailable(payload.sku);

    const result = await transaction(async () => {
      const inserted = await run(
        `INSERT INTO products (name, sku, barcode, category, cost_cents, price_cents, quantity, reorder_level, unit)
         VALUES (:name, :sku, :barcode, :category, :cost_cents, :price_cents, :quantity, :reorder_level, :unit)`,
        payload,
      );
      const id = Number(inserted.lastInsertRowid);
      if (payload.quantity > 0) {
        await run(
          `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, note, created_by)
           VALUES (:id, 'initial', :quantity, :quantity, :cost, 'Opening stock balance', :userId)`,
          { id, quantity: payload.quantity, cost: payload.cost_cents, userId: req.user.id },
        );
      }
      return id;
    });

    await writeAudit(req.user, 'product_created', 'product', result, { sku: payload.sku });
    const row = await get(`${productSelect} WHERE id = :id`, { id: result });
    res.status(201).json({ product: serializeProduct(row, req.user.role) });
  }),
);

productsRouter.patch(
  '/:id',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Product id', { min: 1 });
    const existing = await get('SELECT * FROM products WHERE id = :id', { id });
    if (!existing) throw notFound('Product not found');

    const payload = productPayload(req.body || {}, { partial: true });
    if (!Object.keys(payload).length) {
      throw conflict('No product fields were provided');
    }
    if (payload.sku) await assertSkuAvailable(payload.sku, id);

    const quantityChanged = payload.quantity !== undefined && payload.quantity !== existing.quantity;

    await transaction(async () => {
      const sets = Object.keys(payload).map((key) => `${key} = :${key}`);
      await run(
        `UPDATE products SET ${sets.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = :id`,
        { ...payload, id },
      );
      if (quantityChanged) {
        const delta = payload.quantity - existing.quantity;
        await run(
          `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, note, created_by)
           VALUES (:id, 'adjustment', :delta, :balance, :cost, :note, :userId)`,
          {
            id,
            delta,
            balance: payload.quantity,
            cost: payload.cost_cents ?? existing.cost_cents,
            note: 'Quantity edited from product form',
            userId: req.user.id,
          },
        );
      }
    });

    await writeAudit(req.user, 'product_updated', 'product', id, payload);
    const row = await get(`${productSelect} WHERE id = :id`, { id });
    res.json({ product: serializeProduct(row, req.user.role) });
  }),
);

productsRouter.delete(
  '/:id',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Product id', { min: 1 });
    const existing = await get('SELECT id, name, sku FROM products WHERE id = :id', { id });
    if (!existing) throw notFound('Product not found');
    await run(`UPDATE products SET active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = :id`, { id });
    await writeAudit(req.user, 'product_archived', 'product', id, { sku: existing.sku });
    res.json({ ok: true, message: `${existing.name} archived. Historical sales are preserved.` });
  }),
);

productsRouter.post(
  '/:id/stock',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Product id', { min: 1 });
    const mode = oneOf(req.body?.mode, 'Stock mode', ['add', 'set']);
    const quantity = int(req.body?.quantity, 'Quantity', { min: 0, max: 1_000_000 });
    const unitCostCents =
      req.body?.unitCostCents === undefined ? null : int(req.body.unitCostCents, 'Unit cost', { min: 0 });
    const note = optionalStr(req.body?.note, 'Note', { max: 240 });

    const product = await get('SELECT * FROM products WHERE id = :id', { id });
    if (!product) throw notFound('Product not found');
    if (mode === 'add' && quantity <= 0) throw conflict('Enter a restock quantity greater than zero');
    if (mode === 'set' && !note) throw conflict('A reason is required when correcting stock counts');

    const newQuantity = mode === 'add' ? product.quantity + quantity : quantity;
    const delta = newQuantity - product.quantity;
    if (delta === 0 && unitCostCents === null) throw conflict('Nothing to update');

    await transaction(async () => {
      await run(
        `UPDATE products
         SET quantity = :newQuantity,
             cost_cents = :cost,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = :id`,
        { id, newQuantity, cost: unitCostCents ?? product.cost_cents },
      );
      if (delta !== 0) {
        await run(
          `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, note, created_by)
           VALUES (:id, :type, :delta, :balance, :cost, :note, :userId)`,
          {
            id,
            type: mode === 'add' ? 'restock' : 'adjustment',
            delta,
            balance: newQuantity,
            cost: unitCostCents ?? product.cost_cents,
            note,
            userId: req.user.id,
          },
        );
      }
    });

    await writeAudit(req.user, mode === 'add' ? 'stock_restocked' : 'stock_adjusted', 'product', id, {
      delta,
      newQuantity,
    });
    const row = await get(`${productSelect} WHERE id = :id`, { id });
    res.json({ product: serializeProduct(row, req.user.role) });
  }),
);
