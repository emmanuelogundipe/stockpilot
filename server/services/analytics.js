import { all, get } from '../db/index.js';
import { addDays, buildRange, localDateString, localNow, parseLocalDate, trailingRange } from '../lib/dates.js';
import { percentChange } from '../lib/money.js';

const PAYMENT_LABELS = { cash: 'Cash', transfer: 'Bank Transfer', card: 'Card' };

export async function stockSnapshot() {
  return get(
    `SELECT
       COUNT(*) AS productCount,
       COALESCE(SUM(quantity), 0) AS inventoryUnits,
       COALESCE(SUM(cost_cents * quantity), 0) AS stockValueCents,
       COALESCE(SUM(price_cents * quantity), 0) AS retailValueCents,
       COALESCE(SUM(CASE WHEN quantity = 0 THEN 1 ELSE 0 END), 0) AS outOfStockCount,
       COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= reorder_level THEN 1 ELSE 0 END), 0) AS lowStockCount
     FROM products
     WHERE active = 1`,
  );
}

export function stockStatus(quantity, reorderLevel) {
  if (quantity <= 0) return 'out';
  if (quantity <= reorderLevel) return 'low';
  return 'in';
}

export async function lowStockProducts(limit = 10) {
  const rows = await all(
    `SELECT id, name, sku, category, quantity, reorder_level AS reorderLevel,
            cost_cents AS costCents, price_cents AS priceCents, unit
     FROM products
     WHERE active = 1 AND quantity <= reorder_level
     ORDER BY (quantity = 0) DESC, quantity ASC, name ASC
     LIMIT :limit`,
    { limit },
  );
  return rows.map((row) => ({
    ...row,
    status: stockStatus(row.quantity, row.reorderLevel),
    restockSuggestion: Math.max(row.reorderLevel * 3 - row.quantity, row.reorderLevel),
  }));
}

function periodSalesTotals(startIso, endIso) {
  return get(
    `SELECT COALESCE(SUM(total_cents), 0) AS revenueCents,
            COALESCE(SUM(cogs_cents), 0) AS cogsCents,
            COALESCE(SUM(total_cents - cogs_cents), 0) AS grossProfitCents,
            COUNT(*) AS salesCount
     FROM sales
     WHERE status = 'completed' AND created_at >= :startIso AND created_at < :endIso`,
    { startIso, endIso },
  );
}

function periodExpenseTotal(startDate, endDateInclusive) {
  return get(
    `SELECT COALESCE(SUM(amount_cents), 0) AS expensesCents, COUNT(*) AS expenseCount
     FROM expenses
     WHERE expense_date >= :startDate AND expense_date <= :endDateInclusive`,
    { startDate, endDateInclusive },
  );
}

export async function metricsForRange(range) {
  const endDateInclusive =
    range.endDateInclusive || localDateString(addDays(parseLocalDate(range.end), -1));
  const [sales, expenses] = await Promise.all([
    periodSalesTotals(range.startIso, range.endIso),
    periodExpenseTotal(range.start, endDateInclusive),
  ]);
  const netProfitCents = sales.revenueCents - sales.cogsCents - expenses.expensesCents;
  return {
    ...sales,
    ...expenses,
    netProfitCents,
  };
}

function shiftModifier(tz) {
  return `${tz >= 0 ? '+' : '-'}${Math.abs(tz)} minutes`;
}

function dailyRevenueSeries(range) {
  return all(
    `SELECT date(datetime(created_at, :shift)) AS day,
            COALESCE(SUM(total_cents), 0) AS revenueCents,
            COALESCE(SUM(cogs_cents), 0) AS cogsCents,
            COUNT(*) AS salesCount
     FROM sales
     WHERE status = 'completed' AND created_at >= :startIso AND created_at < :endIso
     GROUP BY day`,
    { shift: shiftModifier(range.tz), startIso: range.startIso, endIso: range.endIso },
  );
}

function dailyExpenseSeries(range) {
  return all(
    `SELECT expense_date AS day, COALESCE(SUM(amount_cents), 0) AS expensesCents, COUNT(*) AS count
     FROM expenses
     WHERE expense_date >= :startDate AND expense_date <= :endDateInclusive
     GROUP BY expense_date`,
    { startDate: range.start, endDateInclusive: range.endDateInclusive },
  );
}

export async function buildSeries(range) {
  const [revenueRows, expenseRows] = await Promise.all([dailyRevenueSeries(range), dailyExpenseSeries(range)]);

  const buckets = range.buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    fullLabel: bucket.fullLabel,
    revenueCents: 0,
    cogsCents: 0,
    grossProfitCents: 0,
    expensesCents: 0,
    netProfitCents: 0,
    salesCount: 0,
  }));

  const findBucket = (day) =>
    buckets.find((bucket, index) => {
      const meta = range.buckets[index];
      return day >= meta.start && day < meta.end;
    });

  for (const row of revenueRows) {
    if (!row.day) continue;
    const bucket = findBucket(row.day);
    if (!bucket) continue;
    bucket.revenueCents += row.revenueCents;
    bucket.cogsCents += row.cogsCents;
    bucket.salesCount += row.salesCount;
  }
  for (const row of expenseRows) {
    const bucket = findBucket(row.day);
    if (!bucket) continue;
    bucket.expensesCents += row.expensesCents;
  }
  for (const bucket of buckets) {
    bucket.grossProfitCents = bucket.revenueCents - bucket.cogsCents;
    bucket.netProfitCents = bucket.grossProfitCents - bucket.expensesCents;
  }
  return buckets;
}

export async function topProducts(range, limit = 5) {
  const rows = await all(
    `SELECT si.product_id AS productId,
            si.product_name AS productName,
            si.sku,
            COALESCE(SUM(si.quantity), 0) AS volume,
            COALESCE(SUM(si.line_total_cents), 0) AS revenueCents,
            COALESCE(SUM(si.line_total_cents - si.unit_cost_cents * si.quantity), 0) AS profitCents
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.status = 'completed' AND s.created_at >= :startIso AND s.created_at < :endIso
     GROUP BY si.product_id, si.product_name, si.sku
     ORDER BY revenueCents DESC, volume DESC
     LIMIT :limit`,
    { startIso: range.startIso, endIso: range.endIso, limit },
  );
  const total = rows.reduce((sum, row) => sum + row.revenueCents, 0);
  return rows.map((row) => ({
    ...row,
    sharePct: total ? (row.revenueCents / total) * 100 : 0,
  }));
}

export async function paymentMix(range) {
  const rows = await all(
    `SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales
     WHERE status = 'completed' AND created_at >= :startIso AND created_at < :endIso
     GROUP BY payment_method`,
    { startIso: range.startIso, endIso: range.endIso },
  );
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const byMethod = new Map(rows.map((row) => [row.method, row]));
  return ['cash', 'transfer', 'card'].map((method) => {
    const row = byMethod.get(method) || { count: 0, totalCents: 0 };
    return {
      method,
      label: PAYMENT_LABELS[method],
      count: row.count,
      totalCents: row.totalCents,
      sharePct: total ? (row.totalCents / total) * 100 : 0,
    };
  });
}

export async function expenseBreakdown(range) {
  const rows = await all(
    `SELECT category, COALESCE(SUM(amount_cents), 0) AS totalCents, COUNT(*) AS count
     FROM expenses
     WHERE expense_date >= :startDate AND expense_date <= :endDateInclusive
     GROUP BY category
     ORDER BY totalCents DESC`,
    { startDate: range.start, endDateInclusive: range.endDateInclusive },
  );
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  return rows.map((row) => ({
    ...row,
    sharePct: total ? (row.totalCents / total) * 100 : 0,
  }));
}

function kpiBlock(metrics) {
  const revenue = metrics.revenueCents || 0;
  const net = metrics.netProfitCents || 0;
  return {
    ...metrics,
    avgSaleCents: metrics.salesCount ? Math.round(revenue / metrics.salesCount) : 0,
    grossMarginPct: revenue ? (metrics.grossProfitCents / revenue) * 100 : 0,
    netMarginPct: revenue ? (net / revenue) * 100 : 0,
    expenseRatioPct: revenue ? (metrics.expensesCents / revenue) * 100 : 0,
  };
}

export async function dashboard({ period = 'month', from, to, tz = 0 } = {}) {
  const range = buildRange({ period, from, to, tz });
  const todayKey = localDateString(localNow(tz));

  const [currentRaw, previousRaw, stock, series, top, mix, breakdown, lowStock] = await Promise.all([
    metricsForRange(range),
    metricsForRange(range.previous),
    stockSnapshot(),
    buildSeries(range),
    topProducts(range, 5),
    paymentMix(range),
    expenseBreakdown(range),
    lowStockProducts(8),
  ]);

  // Never plot buckets that lie in the future — an eight-day-old month should
  // not show three weeks of zero bars trailing off the chart.
  const current = kpiBlock(currentRaw);
  const previous = kpiBlock(previousRaw);
  const visibleSeries = series.filter((bucket) => bucket.key <= todayKey);

  return {
    range: {
      period: range.period,
      label: range.label,
      start: range.start,
      end: range.endDateInclusive,
      tz: range.tz,
      granularity: range.granularity,
      buckets: range.buckets.length,
    },
    kpis: {
      ...current,
      ...stock,
      inventoryValueAtRetailCents: stock.retailValueCents,
    },
    previous,
    deltas: {
      revenuePct: percentChange(current.revenueCents, previous.revenueCents),
      cogsPct: percentChange(current.cogsCents, previous.cogsCents),
      expensesPct: percentChange(current.expensesCents, previous.expensesCents),
      netProfitPct: percentChange(current.netProfitCents, previous.netProfitCents),
      salesPct: percentChange(current.salesCount, previous.salesCount),
      avgSalePct: percentChange(current.avgSaleCents, previous.avgSaleCents),
      stockValuePct: null,
    },
    series: visibleSeries,
    topProducts: top,
    paymentMix: mix,
    expenseBreakdown: breakdown,
    lowStock,
    generatedAt: new Date().toISOString(),
  };
}

export function getRangeForQuestion(period = 'month', tz = 0) {
  return buildRange({ period, tz });
}

export function getTrailingRange(days, tz = 0) {
  return trailingRange(days, tz);
}

/** Paginated sales ledger for the admin reporting view. */
export async function salesLedger({ from, to, tz = 0, search = '', payment = '', status = '', limit = 20, offset = 0 }) {
  let start = from;
  let end = to;
  if (!start || !end) {
    const range = trailingRange(30, tz);
    start = start || range.start;
    end = end || range.endDateInclusive;
  }
  const params = {};
  const clauses = ['s.created_at >= :startIso', 's.created_at < :endIso'];
  // The ledger receives local calendar dates; convert them to UTC instants.
  const offsetMs = Number(tz || 0) * 60_000;
  params.startIso = new Date(Date.parse(`${start}T00:00:00Z`) - offsetMs).toISOString();
  params.endIso = new Date(Date.parse(`${end}T00:00:00Z`) + 86_400_000 - offsetMs).toISOString();

  if (search) {
    clauses.push('(s.receipt_no LIKE :search OR s.staff_name LIKE :search OR s.customer_name LIKE :search)');
    params.search = `%${search}%`;
  }
  if (payment) {
    clauses.push('s.payment_method = :payment');
    params.payment = payment;
  }
  if (status) {
    clauses.push('s.status = :status');
    params.status = status;
  }
  const where = clauses.join(' AND ');

  const [rows, totalRow] = await Promise.all([
    all(
      `SELECT s.id, s.receipt_no AS receiptNo, s.staff_name AS staffName, s.payment_method AS paymentMethod,
              s.subtotal_cents AS subtotalCents, s.discount_cents AS discountCents, s.total_cents AS totalCents,
              s.cogs_cents AS cogsCents, s.profit_cents AS profitCents, s.status, s.customer_name AS customerName,
              s.created_at AS createdAt
       FROM sales s
       WHERE ${where}
       ORDER BY s.created_at DESC
       LIMIT :limit OFFSET :offset`,
      { ...params, limit, offset },
    ),
    get(`SELECT COUNT(*) AS count FROM sales s WHERE ${where}`, params),
  ]);

  let items = [];
  if (rows.length) {
    const placeholders = rows.map((_, i) => `:id${i}`).join(', ');
    const itemParams = Object.fromEntries(rows.map((row, i) => [`id${i}`, row.id]));
    items = await all(
      `SELECT sale_id AS saleId, product_name AS productName, sku, quantity,
              unit_price_cents AS unitPriceCents, unit_cost_cents AS unitCostCents, line_total_cents AS lineTotalCents
       FROM sale_items WHERE sale_id IN (${placeholders})`,
      itemParams,
    );
  }
  const itemsBySale = new Map();
  for (const item of items) {
    if (!itemsBySale.has(item.saleId)) itemsBySale.set(item.saleId, []);
    itemsBySale.get(item.saleId).push(item);
  }

  return {
    rows: rows.map((row) => ({ ...row, items: itemsBySale.get(row.id) || [] })),
    total: totalRow.count,
    limit,
    offset,
    from: start,
    to: end,
  };
}

export { PAYMENT_LABELS };
