import { Router } from 'express';
import { all, get, getSetting, run, setSetting, transaction } from '../db/index.js';
import { ApiError, asyncHandler, conflict, notFound, forbidden } from '../lib/http.js';
import { int, oneOf, optionalStr, str, clientUuid } from '../lib/validate.js';
import { requireAdmin, requireEmployee, writeAudit } from '../middleware/auth.js';
import { salesLedger } from '../services/analytics.js';

export const salesRouter = Router();

function pad(n, width = 4) {
  return String(n).padStart(width, '0');
}

async function nextReceiptNumber() {
  const now = new Date();
  const key = `${now.getFullYear()}${pad(now.getMonth() + 1, 2)}${pad(now.getDate(), 2)}`;
  const prefix = `SP-${key}-`;
  // Deleted receipts must never be reissued: a per-day counter survives the
  // sale being removed. Compare it with the max still on file for databases
  // created before the counter existed (and seeded data).
  const counterKey = `receipt_seq_${key}`;
  const last = await get(
    `SELECT receipt_no AS receiptNo FROM sales WHERE receipt_no LIKE :like ORDER BY receipt_no DESC LIMIT 1`,
    { like: `${prefix}%` },
  );
  const fromRows = last ? Number(last.receiptNo.split('-').pop()) : 0;
  const stored = Number(await getSetting(counterKey, 0)) || 0;
  const seq = Math.max(fromRows, stored) + 1;
  await setSetting(counterKey, seq);
  return `${prefix}${pad(seq)}`;
}

async function saleWithItems(id, role = 'owner') {
  const sale = await get(
    `SELECT id, receipt_no AS receiptNo, staff_id AS staffId, staff_name AS staffName,
            payment_method AS paymentMethod, subtotal_cents AS subtotalCents, discount_cents AS discountCents,
            total_cents AS totalCents, cogs_cents AS cogsCents, profit_cents AS profitCents,
            status, customer_name AS customerName, note, created_at AS createdAt
     FROM sales WHERE id = :id`,
    { id },
  );
  if (!sale) return null;
  const items = await all(
    `SELECT id, product_id AS productId, product_name AS productName, sku, quantity,
            unit_price_cents AS unitPriceCents, unit_cost_cents AS unitCostCents, line_total_cents AS lineTotalCents
     FROM sale_items WHERE sale_id = :id ORDER BY id`,
    { id },
  );
  if (role === 'cashier') {
    return {
      ...sale,
      cogsCents: undefined,
      profitCents: undefined,
      items: items.map(({ unitCostCents, ...rest }) => rest),
    };
  }
  return { ...sale, items };
}

async function findExisting(clientUuidValue, role) {
  if (!clientUuidValue) return null;
  const existing = await get('SELECT id FROM sales WHERE client_uuid = :uuid', { uuid: clientUuidValue });
  if (!existing) return null;
  return { ...(await saleWithItems(existing.id, role)), duplicate: true };
}

salesRouter.post(
  '/',
  requireEmployee,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const paymentMethod = oneOf(body.paymentMethod, 'Payment method', ['cash', 'transfer', 'card']);
    const discountCents = int(body.discountCents ?? 0, 'Discount', { min: 0, max: 100_000_000 });
    const customerName = optionalStr(body.customerName, 'Customer name', { max: 120 });
    const note = optionalStr(body.note, 'Note', { max: 240 });
    const clientUuidValue = clientUuid(body.clientUuid);

    const existing = await findExisting(clientUuidValue, req.user.role);
    if (existing) return res.status(200).json({ sale: existing, duplicate: true });

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw conflict('Add at least one product to complete a sale');
    }
    if (body.items.length > 60) throw conflict('A single sale cannot contain more than 60 line items');

    const merged = new Map();
    for (const raw of body.items) {
      const productId = int(raw?.productId, 'Product', { min: 1 });
      const quantity = int(raw?.quantity, 'Quantity', { min: 1, max: 999 });
      merged.set(productId, (merged.get(productId) || 0) + quantity);
    }

    const ids = [...merged.keys()];
    const placeholders = ids.map((_, i) => `:id${i}`).join(', ');
    const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]));
    const products = await all(`SELECT * FROM products WHERE id IN (${placeholders})`, params);
    if (products.length !== ids.length) throw notFound('One or more products in this sale no longer exist');

    const productMap = new Map(products.map((p) => [p.id, p]));
    const missing = products.find((p) => !p.active);
    if (missing) throw conflict(`${missing.name} is no longer available for sale`);

    const items = [];
    for (const [productId, quantity] of merged) {
      const product = productMap.get(productId);
      if (product.quantity < quantity) {
        throw new ApiError(
          409,
          `Insufficient stock for ${product.name}. Only ${product.quantity} left.`,
          'INSUFFICIENT_STOCK',
          { productId, available: product.quantity },
        );
      }
      items.push({
        productId,
        productName: product.name,
        sku: product.sku,
        quantity,
        unitPriceCents: product.price_cents,
        unitCostCents: product.cost_cents,
        lineTotalCents: product.price_cents * quantity,
      });
    }

    const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
    if (discountCents > subtotalCents) throw conflict('Discount cannot be greater than the subtotal');
    const totalCents = subtotalCents - discountCents;
    const cogsCents = items.reduce((sum, item) => sum + item.unitCostCents * item.quantity, 0);
    const profitCents = totalCents - cogsCents;

    const result = await transaction(async () => {
      // Re-check idempotency inside the immediate transaction (offline retries).
      const racedExisting = await findExisting(clientUuidValue, req.user.role);
      if (racedExisting) return { duplicateId: racedExisting.id };

      const receiptNo = await nextReceiptNumber();
      const inserted = await run(
        `INSERT INTO sales (receipt_no, client_uuid, staff_id, staff_name, payment_method, subtotal_cents,
           discount_cents, total_cents, cogs_cents, profit_cents, status, customer_name, note)
         VALUES (:receiptNo, :clientUuid, :staffId, :staffName, :paymentMethod, :subtotalCents,
           :discountCents, :totalCents, :cogsCents, :profitCents, 'completed', :customerName, :note)`,
        {
          receiptNo,
          clientUuid: clientUuidValue,
          staffId: req.user.id,
          staffName: req.user.name,
          paymentMethod,
          subtotalCents,
          discountCents,
          totalCents,
          cogsCents,
          profitCents,
          customerName,
          note,
        },
      );
      const id = Number(inserted.lastInsertRowid);

      for (const item of items) {
        await run(
          `INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price_cents, unit_cost_cents, line_total_cents)
           VALUES (:saleId, :productId, :productName, :sku, :quantity, :unitPriceCents, :unitCostCents, :lineTotalCents)`,
          { saleId: id, ...item },
        );
        const updated = await run(
          `UPDATE products SET quantity = quantity - :quantity,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = :productId AND quantity >= :quantity`,
          { productId: item.productId, quantity: item.quantity },
        );
        if (updated.changes !== 1) {
          throw new ApiError(409, `Stock changed while completing the sale. Please retry.`, 'STOCK_RACE');
        }
        const balance = await get('SELECT quantity FROM products WHERE id = :id', { id: item.productId });
        await run(
          `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, reference, created_by)
           VALUES (:productId, 'sale', :delta, :balance, :cost, :reference, :userId)`,
          {
            productId: item.productId,
            delta: -item.quantity,
            balance: balance.quantity,
            cost: item.unitCostCents,
            reference: receiptNo,
            userId: req.user.id,
          },
        );
      }
      return { id };
    });

    if (result.duplicateId) {
      return res.status(200).json({ sale: await saleWithItems(result.duplicateId, req.user.role), duplicate: true });
    }

    const sale = await saleWithItems(result.id, req.user.role);
    res.status(201).json({ sale });
  }),
);

salesRouter.get(
  '/recent',
  requireEmployee,
  asyncHandler(async (req, res) => {
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8));
    const rows = await all(
      `SELECT s.id, s.receipt_no AS receiptNo, s.total_cents AS totalCents, s.payment_method AS paymentMethod,
              s.created_at AS createdAt, s.staff_name AS staffName,
              (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS itemCount
       FROM sales s
       WHERE s.status = 'completed'
       ORDER BY s.id DESC LIMIT :limit`,
      { limit },
    );
    res.json({ sales: rows });
  }),
);

salesRouter.get(
  '/',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const tz = Number(req.query.tz) || 0;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    res.json(
      await salesLedger({
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        tz,
        search: String(req.query.search || ''),
        payment: String(req.query.payment || ''),
        status: String(req.query.status || ''),
        limit,
        offset,
      }),
    );
  }),
);

salesRouter.get(
  '/:id',
  requireEmployee,
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Sale id', { min: 1 });
    const viewRole = req.authScope === 'admin' ? req.user.role : 'cashier';
    const sale = await saleWithItems(id, viewRole);
    if (!sale) throw notFound('Receipt not found');
    res.json({ sale });
  }),
);

salesRouter.post(
  '/:id/void',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Sale id', { min: 1 });
    const sale = await get('SELECT * FROM sales WHERE id = :id', { id });
    if (!sale) throw notFound('Sale not found');
    if (sale.status === 'voided') throw conflict('This sale has already been voided');
    if (req.user.role !== 'owner') {
      throw forbidden('Only the owner can void a completed sale', 'ROLE_FORBIDDEN');
    }
    const items = await all('SELECT * FROM sale_items WHERE sale_id = :id', { id });

    await transaction(async () => {
      await run(`UPDATE sales SET status = 'voided' WHERE id = :id`, { id });
      for (const item of items) {
        if (!item.product_id) continue;
        const updated = await run(
          `UPDATE products SET quantity = quantity + :quantity,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = :productId`,
          { quantity: item.quantity, productId: item.product_id },
        );
        if (updated.changes) {
          const product = await get('SELECT quantity FROM products WHERE id = :id', { id: item.product_id });
          await run(
            `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, reference, note, created_by)
             VALUES (:productId, 'void', :quantity, :balance, :cost, :reference, 'Sale voided', :userId)`,
            {
              productId: item.product_id,
              quantity: item.quantity,
              balance: product.quantity,
              cost: item.unit_cost_cents,
              reference: sale.receipt_no,
              userId: req.user.id,
            },
          );
        }
      }
    });

    await writeAudit(req.user, 'sale_voided', 'sale', id, { receiptNo: sale.receipt_no, totalCents: sale.total_cents });
    res.json({ sale: await saleWithItems(id, req.user.role) });
  }),
);

/**
 * Permanently remove a sale and its receipt. Owner only: unlike voiding, this
 * erases the record from ledgers and reports, so it is deliberately stricter.
 * Completed sales return their stock; voided sales already did at void time.
 */
salesRouter.delete(
  '/:id',
  requireAdmin(),
  asyncHandler(async (req, res) => {
    const id = int(req.params.id, 'Sale id', { min: 1 });
    const sale = await get('SELECT * FROM sales WHERE id = :id', { id });
    if (!sale) throw notFound('Sale not found');
    if (req.user.role !== 'owner') {
      throw forbidden('Only the owner can delete a sale', 'ROLE_FORBIDDEN');
    }
    const items = await all('SELECT * FROM sale_items WHERE sale_id = :id', { id });
    const restock = sale.status === 'completed';

    await transaction(async () => {
      if (restock) {
        for (const item of items) {
          if (!item.product_id) continue;
          const updated = await run(
            `UPDATE products SET quantity = quantity + :quantity,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = :productId`,
            { quantity: item.quantity, productId: item.product_id },
          );
          if (updated.changes) {
            const product = await get('SELECT quantity FROM products WHERE id = :id', { id: item.product_id });
            await run(
              `INSERT INTO stock_movements (product_id, type, quantity, balance_after, unit_cost_cents, reference, note, created_by)
               VALUES (:productId, 'void', :quantity, :balance, :cost, :reference, 'Sale deleted', :userId)`,
              {
                productId: item.product_id,
                quantity: item.quantity,
                balance: product.quantity,
                cost: item.unit_cost_cents,
                reference: sale.receipt_no,
                userId: req.user.id,
              },
            );
          }
        }
      }
      // Explicit for portability; both schemas also have ON DELETE CASCADE.
      await run('DELETE FROM sale_items WHERE sale_id = :id', { id });
      await run('DELETE FROM sales WHERE id = :id', { id });
    });

    await writeAudit(req.user, 'sale_deleted', 'sale', id, {
      receiptNo: sale.receipt_no,
      totalCents: sale.total_cents,
      status: sale.status,
      itemCount: items.length,
      restocked: restock,
    });
    res.json({ deleted: true, id, receiptNo: sale.receipt_no });
  }),
);
