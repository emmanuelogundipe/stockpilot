import { AsyncLocalStorage } from 'node:async_hooks';
import { all, get, getSetting } from '../db/index.js';
import { buildRange, trailingRange, localDateString, localNow, addDays, parseLocalDate, localDateLabel } from '../lib/dates.js';
import { formatMoney, percentChange } from '../lib/money.js';
import {
  buildSeries,
  expenseBreakdown,
  lowStockProducts,
  metricsForRange,
  paymentMix,
  stockSnapshot,
  topProducts,
} from './analytics.js';

// The settings table is read once per request; the resolved currency stays
// scoped to that request via AsyncLocalStorage so concurrent requests with
// different currencies cannot mix formatting.
const moneyContext = new AsyncLocalStorage();
const money = (cents) => formatMoney(cents, moneyContext.getStore()?.currency || 'NGN');

async function withMoneyContext(fn) {
  const currency = await getSetting('currency', 'NGN');
  return moneyContext.run({ currency: currency || 'NGN' }, fn);
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const EXPENSE_KEYWORDS = {
  Rent: ['rent', 'lease'],
  Utilities: ['utilities', 'electricity', 'water', 'power', 'nepa'],
  Salaries: ['salary', 'salaries', 'wages', 'payroll', 'staff cost'],
  'Restock Shipping': ['shipping', 'logistics', 'delivery', 'freight', 'restock cost'],
  Marketing: ['marketing', 'advert', 'promotion', 'ads'],
  Internet: ['internet', 'data subscription', 'wifi'],
  Maintenance: ['maintenance', 'repair', 'servicing', 'generator'],
};

function todayLocal(tz) {
  const now = localNow(tz);
  return localDateString(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
}

/**
 * Resolve natural-language time references to a concrete reporting range.
 * Falls back to the current calendar month and reports that assumption.
 */
export function parseQuestionPeriod(question, tz = 0) {
  const q = question.toLowerCase();
  const today = todayLocal(tz);

  if (/\b(today|so far today)\b/.test(q)) {
    return { range: buildRange({ period: 'custom', from: today, to: today, tz }), assumed: false };
  }
  if (/\byesterday\b/.test(q)) {
    const d = addDays(parseLocalDate(today), -1);
    const key = localDateString(d);
    return { range: buildRange({ period: 'custom', from: key, to: key, tz }), assumed: false };
  }
  if (/\bthis week\b|\bcurrent week\b/.test(q)) {
    return { range: buildRange({ period: 'week', tz }), assumed: false };
  }
  if (/\blast week\b|\bprevious week\b/.test(q)) {
    const current = buildRange({ period: 'week', tz });
    const start = addDays(parseLocalDate(current.start), -7);
    const end = addDays(parseLocalDate(current.start), -1);
    return {
      range: buildRange({ period: 'custom', from: localDateString(start), to: localDateString(end), tz }),
      assumed: false,
    };
  }
  const lastN = q.match(/\b(?:last|past|previous)\s+(\d{1,3})\s+days?\b/);
  if (lastN) {
    return { range: trailingRange(Math.min(365, Math.max(1, Number(lastN[1]))), tz), assumed: false };
  }
  if (/\blast month\b|\bprevious month\b/.test(q)) {
    const now = localNow(tz);
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return {
      range: buildRange({ period: 'custom', from: localDateString(start), to: localDateString(end), tz }),
      assumed: false,
    };
  }
  if (/\bthis month\b|\bcurrent month\b/.test(q)) {
    return { range: buildRange({ period: 'month', tz }), assumed: false };
  }
  if (/\blast year\b|\bprevious year\b/.test(q)) {
    const now = localNow(tz);
    const year = now.getUTCFullYear() - 1;
    return {
      range: buildRange({ period: 'custom', from: `${year}-01-01`, to: `${year}-12-31`, tz }),
      assumed: false,
    };
  }
  if (/\bthis year\b|\bcurrent year\b|\bytd\b/.test(q)) {
    return { range: buildRange({ period: 'year', tz }), assumed: false };
  }

  // Explicit month name, optionally with a year.
  const monthMatch = q.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b(?:\s+(\d{4}))?/,
  );
  if (monthMatch) {
    const monthIndex = MONTHS.indexOf(monthMatch[1]);
    const now = localNow(tz);
    let year = monthMatch[2] ? Number(monthMatch[2]) : now.getUTCFullYear();
    if (!monthMatch[2] && monthIndex > now.getUTCMonth()) year -= 1;
    const start = new Date(Date.UTC(year, monthIndex, 1));
    const end = new Date(Date.UTC(year, monthIndex + 1, 0));
    return {
      range: buildRange({ period: 'custom', from: localDateString(start), to: localDateString(end), tz }),
      assumed: false,
    };
  }

  return { range: buildRange({ period: 'month', tz }), assumed: true };
}

function detectExpenseCategory(q) {
  for (const [category, keywords] of Object.entries(EXPENSE_KEYWORDS)) {
    if (keywords.some((keyword) => q.includes(keyword))) return category;
  }
  return null;
}

function table(headers, rows) {
  return { headers, rows };
}

function pct(value, digits = 1) {
  return `${value >= 0 ? '' : ''}${value.toFixed(digits)}%`;
}

function trendWord(delta) {
  if (Math.abs(delta) < 0.5) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

async function lowStockAnswer(range) {
  const items = await lowStockProducts(10);
  const out = items.filter((item) => item.status === 'out');
  const low = items.filter((item) => item.status === 'low');
  const summary = items.length
    ? `You have **${items.length}** product${items.length === 1 ? '' : 's'} needing attention — ${out.length} out of stock and ${low.length} at or below the reorder level.`
    : 'All active products are above their reorder levels. No restock is required right now.';

  return {
    intent: 'low-stock',
    answer: `${summary} Suggested quantities cover roughly three reorder cycles.`,
    bullets: [
      out.length ? `Out of stock: ${out.map((i) => i.name).join(', ')}.` : null,
      low.length ? `Low stock: ${low.map((i) => `${i.name} (${i.quantity} left)`).join(', ')}.` : null,
      items.length ? `Estimated restock cost: ${money(items.reduce((sum, i) => sum + i.restockSuggestion * i.costCents, 0))} at current cost prices.` : null,
    ].filter(Boolean),
    table: items.length
      ? table(
          ['Product', 'In stock', 'Reorder at', 'Suggested order'],
          items.map((item) => [item.name, `${item.quantity}`, `${item.reorderLevel}`, `${item.restockSuggestion} ${item.unit}s`]),
        )
      : null,
    meta: { periodLabel: range.label },
    followUps: ['Which products are out of stock?', 'Show me this week’s expenses', 'What is my net profit this month?'],
  };
}

async function profitAnswer(range, question) {
  const [metrics, prev] = await Promise.all([metricsForRange(range), metricsForRange(range.previous)]);
  const delta = percentChange(metrics.netProfitCents, prev.netProfitCents);
  const isMarginQuestion = /margin/.test(question);
  const margin = metrics.revenueCents ? (metrics.netProfitCents / metrics.revenueCents) * 100 : 0;
  const grossMargin = metrics.revenueCents ? (metrics.grossProfitCents / metrics.revenueCents) * 100 : 0;

  if (isMarginQuestion) {
    const products = (await topProducts(range, 6)).map((product) => {
      const marginPct = product.revenueCents
        ? (product.profitCents / product.revenueCents) * 100
        : 0;
      return { ...product, marginPct };
    });
    const best = [...products].sort((a, b) => b.marginPct - a.marginPct)[0];
    return {
      intent: 'margin-analysis',
      answer: `Gross margin for ${range.label} is **${pct(grossMargin)}**, with a net margin of **${pct(margin)}** after operating expenses. ${best ? `**${best.productName}** carries the strongest margin among your top sellers at ${pct(best.marginPct)}.` : ''}`,
      bullets: [
        `Revenue: ${money(metrics.revenueCents)}`,
        `Cost of goods sold: ${money(metrics.cogsCents)}`,
        `Gross profit: ${money(metrics.grossProfitCents)} (${pct(grossMargin)} margin)`,
        `Operating expenses: ${money(metrics.expensesCents)}`,
        `Net profit: ${money(metrics.netProfitCents)} (${pct(margin)} margin)`,
      ],
      table: products.length
        ? table(
            ['Product', 'Revenue', 'Gross profit', 'Margin'],
            products.map((product) => [product.productName, money(product.revenueCents), money(product.profitCents), pct(product.marginPct)]),
          )
        : null,
      meta: { periodLabel: range.label, delta },
      followUps: ['Show my top selling products', 'What is my stock value?', 'Which items need restocking?'],
    };
  }

  return {
    intent: 'profit',
    answer: `Net profit for **${range.label}** is **${money(metrics.netProfitCents)}** — ${
      delta === null
        ? 'no prior-period comparison is available yet'
        : `${trendWord(delta)} ${Math.abs(delta).toFixed(1)}% versus the previous comparable period`
    }. This uses revenue minus COGS minus recorded operating expenses.`,
    bullets: [
      `Gross revenue: ${money(metrics.revenueCents)} from ${metrics.salesCount} completed sale${metrics.salesCount === 1 ? '' : 's'}`,
      `COGS: ${money(metrics.cogsCents)}`,
      `Total expenses: ${money(metrics.expensesCents)}`,
      `Net profit: ${money(metrics.netProfitCents)} (${pct(margin)} net margin)`,
    ],
    table: null,
    meta: { periodLabel: range.label, delta },
    followUps: ['Show me the expense breakdown', 'What were my top products?', 'Give me the weekly summary'],
  };
}

async function revenueAnswer(range) {
  const [metrics, prev, series] = await Promise.all([
    metricsForRange(range),
    metricsForRange(range.previous),
    buildSeries(range),
  ]);
  const delta = percentChange(metrics.revenueCents, prev.revenueCents);
  const visible = series.filter((bucket) => bucket.revenueCents > 0);
  const best = [...visible].sort((a, b) => b.revenueCents - a.revenueCents)[0];
  const avg = metrics.salesCount ? metrics.revenueCents / metrics.salesCount : 0;

  return {
    intent: 'revenue',
    answer: `Gross revenue for **${range.label}** is **${money(metrics.revenueCents)}** across ${metrics.salesCount} completed sales, ${
      delta === null
        ? 'with no prior-period comparison available yet'
        : `${trendWord(delta)} ${Math.abs(delta).toFixed(1)}% versus the previous period`
    }.`,
    bullets: [
      `Average sale value: ${money(avg)}`,
      `Cost of goods sold: ${money(metrics.cogsCents)}`,
      `Gross profit: ${money(metrics.grossProfitCents)}`,
      best ? `Strongest ${range.granularity === 'month' ? 'month' : 'day'}: ${best.label} with ${money(best.revenueCents)}.` : null,
    ].filter(Boolean),
    table: null,
    meta: { periodLabel: range.label, delta },
    followUps: ['Which products sold best?', 'How much profit did we make?', 'Show payment method mix'],
  };
}

async function expensesAnswer(range, question) {
  const category = detectExpenseCategory(question);
  const [breakdown, metrics] = await Promise.all([expenseBreakdown(range), metricsForRange(range)]);
  const total = breakdown.reduce((sum, row) => sum + row.totalCents, 0);
  const matched = category ? breakdown.find((row) => row.category === category) : null;

  if (category) {
    const answer = matched
      ? `${category} expenses for **${range.label}** total **${money(matched.totalCents)}** across ${matched.count} entr${matched.count === 1 ? 'y' : 'ies'} — ${pct(matched.sharePct)} of all operating expenses in the period.`
      : `No **${category}** expenses were recorded for ${range.label}. Total operating expenses were ${money(total)}.`;
    return {
      intent: 'expenses',
      answer,
      bullets: breakdown.slice(0, 5).map((row) => `${row.category}: ${money(row.totalCents)} (${pct(row.sharePct)})`),
      table: null,
      meta: { periodLabel: range.label },
      followUps: ['What is my net profit?', 'Add a new expense', 'Show me this month’s expenses'],
    };
  }

  return {
    intent: 'expenses',
    answer: `Operating expenses for **${range.label}** total **${money(total)}** across ${breakdown.reduce((sum, row) => sum + row.count, 0)} entries. That is ${pct(metrics.revenueCents ? (total / metrics.revenueCents) * 100 : 0)} of gross revenue.`,
    bullets: breakdown.slice(0, 5).map((row) => `${row.category}: ${money(row.totalCents)} (${pct(row.sharePct)})`),
    table: breakdown.length
      ? table(['Category', 'Amount', 'Share'], breakdown.map((row) => [row.category, money(row.totalCents), pct(row.sharePct)]))
      : null,
    meta: { periodLabel: range.label },
    followUps: ['What is my net profit?', 'Show rent and utility costs', 'Which items need restocking?'],
  };
}

async function topProductsAnswer(range) {
  const products = await topProducts(range, 5);
  if (!products.length) {
    return {
      intent: 'top-products',
      answer: `No completed sales were recorded for ${range.label}, so there is no product ranking yet.`,
      bullets: [],
      table: null,
      meta: { periodLabel: range.label },
      followUps: ['Show revenue for this month', 'Which items are low on stock?'],
    };
  }
  return {
    intent: 'top-products',
    answer: `**${products[0].productName}** led ${range.label} with **${money(products[0].revenueCents)}** in revenue (${products[0].volume} units, ${pct(products[0].sharePct)} of ranked sales).`,
    bullets: products.slice(1, 5).map((p) => `${p.productName}: ${money(p.revenueCents)} from ${p.volume} units.`),
    table: table(
      ['Product', 'Units', 'Revenue', 'Gross profit', 'Share'],
      products.map((p) => [p.productName, `${p.volume}`, money(p.revenueCents), money(p.profitCents), pct(p.sharePct)]),
    ),
    meta: { periodLabel: range.label },
    followUps: ['Which items need restocking?', 'Show my profit margin analysis', 'How did customers pay?'],
  };
}

async function stockValueAnswer() {
  const stock = await stockSnapshot();
  const potentialProfit = stock.retailValueCents - stock.stockValueCents;
  return {
    intent: 'stock-value',
    answer: `Inventory at cost is **${money(stock.stockValueCents)}** across **${stock.inventoryUnits} units** and ${stock.productCount} active products. At current selling prices it would realise ${money(stock.retailValueCents)}, a potential gross profit of ${money(potentialProfit)}.`,
    bullets: [
      `Low stock: ${stock.lowStockCount} product${stock.lowStockCount === 1 ? '' : 's'}`,
      `Out of stock: ${stock.outOfStockCount} product${stock.outOfStockCount === 1 ? '' : 's'}`,
      `Potential blended margin: ${pct(stock.retailValueCents ? (potentialProfit / stock.retailValueCents) * 100 : 0)}`,
    ],
    table: null,
    meta: { periodLabel: 'Current inventory' },
    followUps: ['Which items are low on stock?', 'What is my net profit this month?', 'Show top products'],
  };
}

async function paymentAnswer(range) {
  const mix = await paymentMix(range);
  const total = mix.reduce((sum, row) => sum + row.totalCents, 0);
  const top = [...mix].sort((a, b) => b.totalCents - a.totalCents)[0];
  return {
    intent: 'payments',
    answer: top && total
      ? `**${top.label}** was the dominant payment method for ${range.label}, accounting for **${money(top.totalCents)}** (${pct(top.sharePct)}) across ${top.count} sales.`
      : `No completed sales were recorded for ${range.label}.`,
    bullets: mix.filter((row) => row.count > 0).map((row) => `${row.label}: ${money(row.totalCents)} — ${row.count} sales (${pct(row.sharePct)})`),
    table: mix.length
      ? table(['Method', 'Sales', 'Value', 'Share'], mix.map((row) => [row.label, `${row.count}`, money(row.totalCents), pct(row.sharePct)]))
      : null,
    meta: { periodLabel: range.label },
    followUps: ['What was my revenue this month?', 'Show my best selling products'],
  };
}

async function productLookup(question) {
  const cleaned = question
    .replace(/do we have|is there|how much is|what is the price of|price of|stock of|stock for|find|search|show me|any/gi, ' ')
    .replace(/[?.!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const terms = cleaned.split(' ').filter((word) => word.length > 2).slice(0, 4);
  if (!terms.length) return null;
  const clause = terms.map((_, i) => `(name LIKE :t${i} OR sku LIKE :t${i} OR barcode LIKE :t${i})`).join(' OR ');
  const params = Object.fromEntries(terms.map((term, i) => [`t${i}`, `%${term}%`]));
  const rows = await all(
    `SELECT name, sku, category, quantity, reorder_level AS reorderLevel, price_cents AS priceCents,
            (quantity > 0) AS available
     FROM products WHERE active = 1 AND (${clause}) ORDER BY name LIMIT 6`,
    params,
  );
  if (!rows.length) return null;
  const first = rows[0];
  return {
    intent: 'product-lookup',
    answer:
      rows.length === 1
        ? `Yes — **${first.name}** is listed at **${money(first.priceCents)}** with ${first.quantity} ${first.quantity === 1 ? 'unit' : 'units'} in stock (reorder level ${first.reorderLevel}).`
        : `I found ${rows.length} matching products. Prices and stock levels are shown below.`,
    bullets: [],
    table: table(
      ['Product', 'SKU', 'Price', 'In stock'],
      rows.map((row) => [row.name, row.sku, money(row.priceCents), `${row.quantity}`]),
    ),
    meta: { periodLabel: 'Current catalogue' },
    followUps: ['Which items are low on stock?', 'Show top selling products'],
  };
}

export async function weeklyBriefing(tz = 0) {
  return withMoneyContext(() => buildBriefing(tz));
}

async function buildBriefing(tz) {
  const range = trailingRange(7, tz);
  const previousRange = {
    ...range.previous,
    endDateInclusive: localDateString(addDays(parseLocalDate(range.previous.end), -1)),
  };
  const [metrics, previous, products, restock, expenses, slowMovers] = await Promise.all([
    metricsForRange(range),
    metricsForRange(previousRange),
    topProducts(range, 5),
    lowStockProducts(8),
    expenseBreakdown(range),
    get(
      `SELECT COUNT(*) AS count FROM products p
       WHERE p.active = 1 AND p.quantity > 0
         AND NOT EXISTS (
           SELECT 1 FROM sale_items si JOIN sales s ON s.id = si.sale_id
           WHERE si.product_id = p.id AND s.status = 'completed' AND s.created_at >= :since
         )`,
      { since: new Date(Date.now() - 30 * 86_400_000).toISOString() },
    ),
  ]);

  const revenueDelta = percentChange(metrics.revenueCents, previous.revenueCents);
  const profitDelta = percentChange(metrics.netProfitCents, previous.netProfitCents);
  const grossMargin = metrics.revenueCents ? (metrics.grossProfitCents / metrics.revenueCents) * 100 : 0;
  const netMargin = metrics.revenueCents ? (metrics.netProfitCents / metrics.revenueCents) * 100 : 0;
  const expenseShare = metrics.revenueCents ? (metrics.expensesCents / metrics.revenueCents) * 100 : 0;
  const topShare = products.length && products.reduce((s, p) => s + p.revenueCents, 0)
    ? products[0].revenueCents / products.reduce((s, p) => s + p.revenueCents, 0)
    : 0;

  const recommendations = [];
  if (restock.length) {
    const top = restock.slice(0, 3);
    recommendations.push(
      `Raise a purchase order for ${top.map((item) => `${item.name} (${item.restockSuggestion} ${item.unit}s)`).join(', ')}. Estimated cost ${money(top.reduce((sum, item) => sum + item.restockSuggestion * item.costCents, 0))}.`,
    );
  } else {
    recommendations.push('Stock levels are healthy across all active products. No replenishment is urgent this week.');
  }
  if (expenseShare > 35) {
    recommendations.push(`Operating expenses consumed ${pct(expenseShare)} of revenue. Review the top expense categories before next month’s commitments.`);
  }
  if (metrics.netProfitCents < 0) {
    recommendations.push('The week closed at a net loss. Protect margin by reviewing discounts and deferring non-essential operating spend.');
  }
  if (grossMargin < 25 && metrics.revenueCents > 0) {
    recommendations.push(`Gross margin is ${pct(grossMargin)}. Revisit supplier costs or adjust pricing on the lowest-margin fast movers.`);
  }
  if (topShare > 0.4) {
    recommendations.push(`Revenue concentration is high — ${products[0].productName} drives ${pct(topShare * 100)} of top-five sales. Promote complementary products to reduce reliance on one line.`);
  }
  if (slowMovers?.count > 0) {
    recommendations.push(`${slowMovers.count} stocked product${slowMovers.count === 1 ? '' : 's'} had no sales in 30 days. Consider bundling or a clearance promotion to release working capital.`);
  }
  if (!recommendations.length) {
    recommendations.push('Revenue, margin and expense ratios are within healthy ranges. Keep monitoring the reorder levels as weekend volume rises.');
  }

  const headline =
    metrics.revenueCents > 0
      ? revenueDelta === null
        ? `Revenue of ${money(metrics.revenueCents)} with ${money(metrics.netProfitCents)} net profit.`
        : `Revenue ${trendWord(revenueDelta)} ${Math.abs(revenueDelta).toFixed(1)}% to ${money(metrics.revenueCents)} with ${money(metrics.netProfitCents)} net profit.`
      : 'No completed sales were recorded in the last 7 days.';

  const revenueComparison =
    revenueDelta === null
      ? `with no prior-week comparison available yet.`
      : `${trendWord(revenueDelta)} ${Math.abs(revenueDelta).toFixed(1)}% versus the prior week.`;
  const profitComparison =
    profitDelta === null
      ? `a ${pct(netMargin)} net margin.`
      : `${trendWord(profitDelta)} ${Math.abs(profitDelta).toFixed(1)}% week on week, a ${pct(netMargin)} net margin.`;

  return {
    period: { label: 'Last 7 days', start: range.start, end: range.endDateInclusive },
    headline,
    summary: [
      `For the seven days ending ${localDateLabel(range.endDateInclusive, { withYear: true })}, the store recorded ${metrics.salesCount} completed sales worth ${money(metrics.revenueCents)}, ${revenueComparison}`,
      `Gross profit was ${money(metrics.grossProfitCents)} (${pct(grossMargin)} margin). After ${money(metrics.expensesCents)} of operating expenses, net profit closed at ${money(metrics.netProfitCents)} — ${profitComparison}`,
    ],
    metrics: {
      ...metrics,
      grossMarginPct: grossMargin,
      netMarginPct: netMargin,
      expenseSharePct: expenseShare,
      revenueDeltaPct: revenueDelta,
      profitDeltaPct: profitDelta,
    },
    drivers: products.map((product) => ({
      productName: product.productName,
      volume: product.volume,
      revenueCents: product.revenueCents,
      sharePct: product.sharePct,
    })),
    restock,
    expenseBreakdown: expenses,
    recommendations,
    generatedAt: new Date().toISOString(),
  };
}

function helpAnswer() {
  return {
    intent: 'help',
    answer: 'I can analyse live sales, profit, stock, expenses and customer payment behaviour. Ask a question in plain English — I resolve the period, run the query and explain the result.',
    bullets: [
      '“What was our net profit last month?”',
      '“Which items are low on stock?”',
      '“Show me expenses for this week.”',
      '“What are my top 5 products this year?”',
      '“Do we have Coca-Cola and how much is it?”',
      '“Give me the weekly business summary.”',
    ],
    table: null,
    meta: { periodLabel: 'Assistant' },
    followUps: ['What was our net profit last month?', 'Which items are low on stock?', 'Give me the weekly summary'],
  };
}

export async function askAssistant(question, tz = 0) {
  const q = String(question || '').toLowerCase().trim();
  const { range, assumed } = parseQuestionPeriod(q, tz);

  const response = await withMoneyContext(async () => {
    let result;
    if (!q) result = helpAnswer();
    else if (/(summary|briefing|report|overview|how (are|did) we do|business health|weekly digest)/.test(q)) {
      const briefing = await buildBriefing(tz);
      result = {
        intent: 'weekly-summary',
        answer: `${briefing.headline} ${briefing.summary[1]}`,
        briefingPeriod: briefing.period,
        bullets: briefing.recommendations,
        table: briefing.drivers.length
          ? table(
              ['Top product', 'Units', 'Revenue', 'Share'],
              briefing.drivers.map((driver) => [driver.productName, `${driver.volume}`, money(driver.revenueCents), pct(driver.sharePct)]),
            )
          : null,
        meta: { periodLabel: briefing.period.label, briefing },
        followUps: ['Which items are low on stock?', 'Show me this month’s expenses', 'What is my net profit this month?'],
      };
    } else if (/(low on stock|low stock|restock|reorder|out of stock|stock alert|running out|replenish)/.test(q)) {
      result = await lowStockAnswer(range);
    } else if (/(expense|spending|spend|overhead|rent|salary|salaries|utilities|electricity|logistics|shipping)/.test(q)) {
      result = await expensesAnswer(range, q);
    } else if (/(profit|margin|bottom line|earnings)/.test(q)) {
      result = await profitAnswer(range, q);
    } else if (/(top|best[- ]selling|best seller|most popular|highest revenue|product ranking)/.test(q)) {
      result = await topProductsAnswer(range);
    } else if (/(stock value|inventory value|value of (my )?(stock|inventory)|capital tied|worth of stock|stock worth)/.test(q)) {
      result = await stockValueAnswer();
    } else if (/(payment|cash vs|paid by|bank transfer|card sales|how did customers pay|payment method)/.test(q)) {
      result = await paymentAnswer(range);
    } else if (/(revenue|turnover|sales|sold|income|how much did we (make|sell))/.test(q)) {
      result = await revenueAnswer(range);
    } else if (/(do we have|price of|how much is|find|stock of|search|is there|\bprice\b)/.test(q)) {
      result = await productLookup(q);
    }
    return result || helpAnswer();
  });

  response.question = question;
  response.periodAssumed = assumed;
  response.range = response.briefingPeriod
    ? { start: response.briefingPeriod.start, end: response.briefingPeriod.end, label: response.briefingPeriod.label }
    : { start: range.start, end: range.endDateInclusive, label: range.label };
  response.generatedAt = new Date().toISOString();
  response.confidence = response.intent === 'help' ? 0.3 : 0.92;
  return response;
}
