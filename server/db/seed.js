import { all, get, reset, run, setSetting, transaction } from './index.js';
import { hashSecret } from '../lib/password.js';
import { DEFAULT_ADMIN_PIN } from '../config.js';

/** Deterministic PRNG so demo analytics are stable between reseeds. */
function mulberry32(seed) {
  return function rand() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATALOG = [
  ['Coca-Cola 50cl', 'BEV-001', 'Beverages', 25000, 40000, 96, 24, 'bottle', '5449000000996'],
  ['Pepsi 50cl', 'BEV-002', 'Beverages', 24000, 38000, 64, 24, 'bottle', '5449000000439'],
  ['Bottled Water 75cl', 'BEV-003', 'Beverages', 12000, 25000, 140, 40, 'bottle', '6151100010019'],
  ['Malt Drink 33cl', 'BEV-004', 'Beverages', 30000, 50000, 18, 24, 'can', '6151100020029'],
  ['Orange Juice 1L', 'BEV-005', 'Beverages', 95000, 150000, 12, 10, 'carton', '6151100030038'],
  ['Energy Drink 25cl', 'BEV-006', 'Beverages', 55000, 90000, 0, 12, 'can', '6151100040047'],
  ['Golden Penny Spaghetti', 'GRO-001', 'Groceries', 70000, 110000, 54, 20, 'pack', '6151100050056'],
  ['Indomie Noodles (Pack)', 'GRO-002', 'Groceries', 35000, 50000, 120, 40, 'pack', '6151100060065'],
  ['Rice 5kg', 'GRO-003', 'Groceries', 650000, 850000, 22, 10, 'bag', '6151100070074'],
  ['Vegetable Oil 1L', 'GRO-004', 'Groceries', 180000, 250000, 35, 12, 'bottle', '6151100080083'],
  ['Tomato Paste 70g', 'GRO-005', 'Groceries', 18000, 30000, 80, 30, 'sachet', '6151100090092'],
  ['Sugar 500g', 'GRO-006', 'Groceries', 55000, 80000, 44, 15, 'pack', '6151100100108'],
  ['Salt 500g', 'GRO-007', 'Groceries', 20000, 35000, 60, 20, 'pack', '6151100110117'],
  ['Milk Powder 400g', 'GRO-008', 'Groceries', 260000, 350000, 20, 8, 'tin', '6151100120126'],
  ['Coffee Sachet (10pk)', 'GRO-009', 'Groceries', 120000, 180000, 30, 12, 'pack', '6151100130135'],
  ['Detergent 900g', 'HOU-001', 'Household', 140000, 200000, 26, 10, 'pack', '6151100140144'],
  ['Bar Soap', 'HOU-002', 'Household', 35000, 55000, 70, 25, 'bar', '6151100150153'],
  ['Toilet Paper 4-pack', 'HOU-003', 'Household', 90000, 140000, 33, 12, 'pack', '6151100160162'],
  ['Bleach 750ml', 'HOU-004', 'Household', 60000, 95000, 9, 12, 'bottle', '6151100170171'],
  ['Toothpaste 120g', 'PER-001', 'Personal Care', 75000, 120000, 48, 15, 'tube', '6151100180180'],
  ['Body Lotion 400ml', 'PER-002', 'Personal Care', 220000, 320000, 16, 8, 'bottle', '6151100190199'],
  ['A4 Notebook 80pages', 'STA-001', 'Stationery', 40000, 70000, 90, 30, 'piece', '6151100200205'],
  ['Ballpoint Pens (5pk)', 'STA-002', 'Stationery', 50000, 90000, 55, 20, 'pack', '6151100210214'],
  ['AA Batteries (4pk)', 'STA-003', 'Stationery', 80000, 120000, 24, 10, 'pack', '6151100220223'],
  ['Bread Loaf', 'BAK-001', 'Bakery', 90000, 140000, 15, 10, 'loaf', '6151100230232'],
  ['Eggs (Crate of 30)', 'BAK-002', 'Bakery', 280000, 380000, 8, 6, 'crate', '6151100240241'],
];

const iso = (date) => date.toISOString();
const pad = (n, width = 2) => String(n).padStart(width, '0');
const localDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const money = (v) => Math.round(v / 100) * 100;

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Build one multi-row INSERT with generated `:p<row>_<col>` placeholders.
 * Works unchanged on SQLite and PostgreSQL.
 */
function batchInsert(table, columns, rows, returning = 'id') {
  const params = {};
  const tuples = rows.map((row, r) => {
    const cells = columns.map((column, c) => {
      const key = `p${r}_${c}`;
      params[key] = row[column] ?? null;
      return `:${key}`;
    });
    return `(${cells.join(', ')})`;
  });
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples} RETURNING ${returning}`,
    params,
  };
}

/**
 * Insert rows in large chunks and return the RETURNING rows.
 *
 * A remote Postgres adds 100-250ms per round trip, so seeding 4,600 sales one
 * statement at a time (or even a day at a time) takes minutes and risks the
 * connection being reset mid-transaction. Chunks of 1,200 rows keep the whole
 * history load to ~15 statements — a couple of seconds on any hosted database —
 * while staying well under SQLite's and PostgreSQL's bind-parameter limits
 * (32,766 and 65,535).
 */
async function insertChunked(table, columns, rows, returning = 'id', chunkSize = 1200) {
  const out = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const batch = batchInsert(table, columns, slice, returning);
    out.push(...(await all(batch.sql, batch.params)));
  }
  return out;
}

const PRODUCT_COLUMNS = [
  'name',
  'sku',
  'barcode',
  'category',
  'cost_cents',
  'price_cents',
  'quantity',
  'reorder_level',
  'unit',
  'created_at',
  'updated_at',
];
const MOVEMENT_COLUMNS = [
  'product_id',
  'type',
  'quantity',
  'balance_after',
  'unit_cost_cents',
  'note',
  'created_by',
  'created_at',
];
const SALE_COLUMNS = [
  'receipt_no',
  'staff_id',
  'staff_name',
  'payment_method',
  'subtotal_cents',
  'discount_cents',
  'total_cents',
  'cogs_cents',
  'profit_cents',
  'status',
  'created_at',
];
const ITEM_COLUMNS = [
  'sale_id',
  'product_id',
  'product_name',
  'sku',
  'quantity',
  'unit_price_cents',
  'unit_cost_cents',
  'line_total_cents',
];
const EXPENSE_COLUMNS = ['category', 'description', 'amount_cents', 'expense_date', 'created_by', 'created_at'];

export async function seedDatabase({ force = false } = {}) {
  const existing = await get('SELECT COUNT(*) AS count FROM users');
  if (existing.count > 0 && !force) return { seeded: false };

  const rand = mulberry32(20261108);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (min, max) => min + Math.floor(rand() * (max - min + 1));

  if (force) {
    await reset();
  }

  const ownerPassword = await hashSecret('owner1234');
  const managerPassword = await hashSecret('manager123');
  const cashierPassword = await hashSecret('cashier123');
  const pinHash = await hashSecret(DEFAULT_ADMIN_PIN);

  const owner = await run(
    `INSERT INTO users (name, email, password_hash, role, staff_code, phone)
     VALUES (:name, :email, :hash, 'owner', 'OWN-001', '+234 803 555 0142')`,
    { name: 'Ada Obi', email: 'owner@stockpilot.app', hash: ownerPassword },
  );
  const manager = await run(
    `INSERT INTO users (name, email, password_hash, role, staff_code, phone)
     VALUES (:name, :email, :hash, 'manager', 'MGR-001', '+234 806 555 0188')`,
    { name: 'Ifeanyi Eze', email: 'manager@stockpilot.app', hash: managerPassword },
  );
  const cashier = await run(
    `INSERT INTO users (name, email, password_hash, role, staff_code, phone)
     VALUES (:name, :email, :hash, 'cashier', 'CSH-002', '+234 809 555 0104')`,
    { name: 'Tunde Bello', email: 'cashier@stockpilot.app', hash: cashierPassword },
  );
  const ownerId = Number(owner.lastInsertRowid);
  const managerId = Number(manager.lastInsertRowid);
  const cashierId = Number(cashier.lastInsertRowid);

  const settings = {
    business_name: 'Adeola Mart & Co.',
    business_address: '24 Admiralty Way, Lekki Phase 1, Lagos',
    business_phone: '+234 803 555 0142',
    business_email: 'hello@adeolamart.ng',
    currency: 'NGN',
    receipt_footer: 'Thank you for shopping with us. Goods sold are not returnable after 24 hours.',
    admin_pin_hash: pinHash,
    admin_pin_version: '1',
    admin_session_minutes: '15',
    seeded_at: iso(new Date()),
  };
  for (const [key, value] of Object.entries(settings)) await setSetting(key, value);

  // ── Catalogue ─────────────────────────────────────────────────────────
  const productRows = [];
  const openingDate = iso(new Date(Date.now() - 365 * 86400000));
  const catalogRows = CATALOG.map(([name, sku, category, cost, price, qty, reorder, unit, barcode]) => ({
    name,
    sku,
    barcode,
    category,
    cost_cents: cost,
    price_cents: price,
    quantity: qty,
    reorder_level: reorder,
    unit,
    created_at: openingDate,
    updated_at: openingDate,
    _qty: qty,
  }));
  const productBatch = batchInsert('products', PRODUCT_COLUMNS, catalogRows, 'id, sku');
  const insertedProducts = await all(productBatch.sql, productBatch.params);
  const idBySku = new Map(insertedProducts.map((row) => [row.sku, row.id]));
  for (const row of catalogRows) {
    productRows.push({
      id: Number(idBySku.get(row.sku)),
      name: row.name,
      sku: row.sku,
      category: row.category,
      cost: row.cost_cents,
      price: row.price_cents,
      qty: row._qty,
    });
  }

  // ── Generate one year of demo trading in memory ──────────────────────
  const staff = [
    { id: cashierId, name: 'Tunde Bello', weight: 0.7 },
    { id: ownerId, name: 'Ada Obi', weight: 0.18 },
    { id: managerId, name: 'Ifeanyi Eze', weight: 0.12 },
  ];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const receiptCounters = new Map();
  const allSales = [];
  const expenseRows = [];

  for (let dayOffset = 364; dayOffset >= 0; dayOffset -= 1) {
    const day = new Date(today);
    day.setDate(day.getDate() - dayOffset);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    const isToday = dayOffset === 0;
    const openHour = 8;
    const maxHour = isToday ? Math.max(9, new Date().getHours() - 1) : 19;
    if (isToday && new Date().getHours() < 9) continue;

    const saleCount = between(8, 15) + (weekend ? between(2, 5) : 0);
    const dateKey = `${day.getFullYear()}${pad(day.getMonth() + 1)}${pad(day.getDate())}`;

    for (let s = 0; s < saleCount; s += 1) {
      const hour = between(openHour, Math.min(maxHour, 20));
      const createdAt = new Date(day);
      createdAt.setHours(hour, between(0, 59), between(0, 59), 0);
      if (isToday && createdAt > new Date()) continue;

      const itemCount = between(1, 4);
      const chosen = new Set();
      const items = [];
      for (let i = 0; i < itemCount; i += 1) {
        const product = pick(productRows);
        if (chosen.has(product.id)) continue;
        chosen.add(product.id);
        items.push({ ...product, quantity: between(1, 3) });
      }
      if (!items.length) continue;

      const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const discount = rand() < 0.12 ? money(subtotal * (0.02 + rand() * 0.06)) : 0;
      const total = subtotal - discount;
      const cogs = items.reduce((sum, item) => sum + item.cost * item.quantity, 0);
      const roll = rand();
      const payment = roll < 0.55 ? 'cash' : roll < 0.85 ? 'transfer' : 'card';
      const staffPick = rand();
      const seller = staffPick < staff[0].weight ? staff[0] : staffPick < 0.88 ? staff[1] : staff[2];

      const seq = (receiptCounters.get(dateKey) || 0) + 1;
      receiptCounters.set(dateKey, seq);
      const receiptNo = `SP-${dateKey}-${pad(seq, 4)}`;
      const status = rand() < 0.012 ? 'voided' : 'completed';

      allSales.push({
        receipt_no: receiptNo,
        staff_id: seller.id,
        staff_name: seller.name,
        payment_method: payment,
        subtotal_cents: subtotal,
        discount_cents: discount,
        total_cents: total,
        cogs_cents: cogs,
        profit_cents: total - cogs,
        status,
        created_at: iso(createdAt),
        items,
      });
    }
  }

  // Trailing 12 months of operating expenses.
  const now = new Date();
  for (let back = 11; back >= 0; back -= 1) {
    const month = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const lastDay = daysInMonth(year, monthIndex);
    const plan = [
      { cat: 'Rent', desc: 'Monthly shop rent', day: 1, amount: 8500000 },
      { cat: 'Utilities', desc: 'Electricity and water', day: 12, amount: 2200000 + between(0, 6) * 10000 },
      { cat: 'Internet', desc: 'Business internet subscription', day: 5, amount: 1500000 },
      { cat: 'Restock Shipping', desc: 'Inbound logistics — beverage supplier', day: 8, amount: 1450000 },
      { cat: 'Restock Shipping', desc: 'Inbound logistics — grocery supplier', day: 22, amount: 1450000 },
      { cat: 'Salaries', desc: 'Staff salaries and allowances', day: Math.min(28, lastDay), amount: 16000000 },
    ];
    if (monthIndex % 2 === 0) plan.push({ cat: 'Marketing', desc: 'Flyers and social media promotion', day: 15, amount: 1800000 });
    if (rand() < 0.35) plan.push({ cat: 'Maintenance', desc: 'Generator servicing and repairs', day: between(16, 26), amount: 1200000 + between(0, 8) * 10000 });

    for (const expense of plan) {
      const date = new Date(year, monthIndex, Math.min(expense.day, lastDay));
      if (date > now) continue;
      expenseRows.push({
        category: expense.cat,
        description: expense.desc,
        amount_cents: expense.amount,
        expense_date: localDate(date),
        created_by: ownerId,
        created_at: iso(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10, 0)),
      });
    }
  }

  // ── Write everything in a handful of round trips ─────────────────────
  await transaction(async () => {
    const movements = productRows.map((product) => ({
      product_id: product.id,
      type: 'initial',
      quantity: product.qty,
      balance_after: product.qty,
      unit_cost_cents: product.cost,
      note: 'Opening stock balance',
      created_by: ownerId,
      created_at: openingDate,
    }));
    await insertChunked('stock_movements', MOVEMENT_COLUMNS, movements);

    const insertedSales = await insertChunked('sales', SALE_COLUMNS, allSales, 'id, receipt_no');
    const idByReceipt = new Map(insertedSales.map((row) => [row.receipt_no, row.id]));

    const itemRows = [];
    for (const sale of allSales) {
      const saleId = Number(idByReceipt.get(sale.receipt_no));
      for (const item of sale.items) {
        itemRows.push({
          sale_id: saleId,
          product_id: item.id,
          product_name: item.name,
          sku: item.sku,
          quantity: item.quantity,
          unit_price_cents: item.price,
          unit_cost_cents: item.cost,
          line_total_cents: item.price * item.quantity,
        });
      }
    }
    await insertChunked('sale_items', ITEM_COLUMNS, itemRows);
    await insertChunked('expenses', EXPENSE_COLUMNS, expenseRows);

    await run(
      `INSERT INTO audit_logs (actor_id, actor_name, action, entity, meta, created_at)
       VALUES (:id, 'Ada Obi', 'seed', 'database', :meta, :created)`,
      {
        id: ownerId,
        meta: JSON.stringify({ products: productRows.length, sales: allSales.length }),
        created: iso(new Date()),
      },
    );
  });

  return { seeded: true, products: productRows.length, sales: allSales.length };
}

// Allow `npm run seed`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  try {
    const result = await seedDatabase({ force: process.argv.includes('--force') });
    console.log(
      result.seeded ? `Seeded ${result.products} products and ${result.sales} sales.` : 'Database already seeded.',
    );
    process.exit(0);
  } catch (error) {
    console.error(`Seed failed: ${error.message}`);
    process.exit(1);
  }
}
