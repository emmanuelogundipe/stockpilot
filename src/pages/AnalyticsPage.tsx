import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Boxes,
  CreditCard,
  Download,
  Landmark,
  Package,
  Percent,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useMoney } from '../hooks/useMoney';
import { apiRequest } from '../lib/api';
import { cn } from '../lib/cn';
import { downloadCsv, toCsv } from '../lib/csv';
import {
  currentTzOffset,
  formatDate,
  startOfMonthISO,
  todayISO,
} from '../lib/dates';
import { formatNumber, formatPercent, minorToInput } from '../lib/money';
import type { Dashboard, Kpis, PaymentMethod } from '../types';
import { AdminGate } from '../components/layout/AdminGate';
import { WeeklyBriefingCard } from '../components/analytics/WeeklyBriefingCard';
import { SalesLedger } from '../components/analytics/SalesLedger';
import { RevenueProfitChart } from '../components/charts/RevenueProfitChart';
import { TopProductsPie } from '../components/charts/TopProductsPie';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PeriodSelector, type Period } from '../components/ui/PeriodSelector';
import { PageLoader } from '../components/ui/Spinner';
import { StatCard } from '../components/ui/StatCard';

const PAYMENT_ICONS: Record<PaymentMethod, typeof Banknote> = {
  cash: Banknote,
  transfer: Landmark,
  card: CreditCard,
};

const PAYMENT_COLORS: Record<PaymentMethod, string> = {
  cash: 'bg-brand-500',
  transfer: 'bg-sky-500',
  card: 'bg-violet-500',
};

const EXPENSE_COLORS = ['bg-rose-500', 'bg-amber-500', 'bg-sky-500', 'bg-violet-500', 'bg-slate-400', 'bg-teal-500'];

function marginTone(value: number) {
  if (value >= 30) return 'text-emerald-700';
  if (value >= 0) return 'text-amber-700';
  return 'text-rose-600';
}

function StockHealth({ kpis }: { kpis: Kpis }) {
  const out = kpis.outOfStockCount;
  const low = kpis.lowStockCount;
  const healthy = kpis.productCount - out - low;
  const total = Math.max(1, kpis.productCount);
  return (
    <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
      <div className="bg-emerald-500" style={{ width: `${(Math.max(0, healthy) / total) * 100}%` }} />
      <div className="bg-amber-400" style={{ width: `${(low / total) * 100}%` }} />
      <div className="bg-rose-500" style={{ width: `${(out / total) * 100}%` }} />
    </div>
  );
}

export function AnalyticsPage() {
  const { toast } = useToast();
  const { money } = useMoney();
  const [period, setPeriod] = useState<Period>('month');
  const [from, setFrom] = useState(startOfMonthISO());
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (period !== 'custom') {
      setFrom(startOfMonthISO());
      setTo(todayISO());
    }
  }, [period]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ period, tz: String(currentTzOffset()) });
      if (period === 'custom') {
        params.set('from', from);
        params.set('to', to);
      }
      const response = await apiRequest<Dashboard>(`/analytics/dashboard?${params.toString()}`, { admin: true });
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [period, from, to]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const totals = useMemo(() => {
    if (!data) return null;
    return {
      potentialProfitCents: data.kpis.inventoryValueAtRetailCents - data.kpis.stockValueCents,
      potentialMarginPct: data.kpis.inventoryValueAtRetailCents
        ? ((data.kpis.inventoryValueAtRetailCents - data.kpis.stockValueCents) / data.kpis.inventoryValueAtRetailCents) * 100
        : 0,
    };
  }, [data]);

  const exportReport = () => {
    if (!data) return;
    const csv = toCsv(
      ['Bucket', 'Revenue', 'COGS', 'Gross profit', 'Expenses', 'Net profit', 'Sales'],
      data.series.map((point) => [
        point.fullLabel,
        minorToInput(point.revenueCents),
        minorToInput(point.cogsCents),
        minorToInput(point.grossProfitCents),
        minorToInput(point.expensesCents),
        minorToInput(point.netProfitCents),
        point.salesCount,
      ]),
    );
    downloadCsv(`stockpilot-analytics-${data.range.start}-to-${data.range.end}.csv`, csv);
    toast('Analytics exported', { message: `${data.series.length} reporting buckets saved as CSV.`, tone: 'success' });
  };

  return (
    <AdminGate title="Analytics">
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Revenue, margin & profitability</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {data ? (
              <>
                {data.range.label} · {formatDate(data.range.start)} to {formatDate(data.range.end)} · gross revenue −
                COGS − operating expenses = net profit
              </>
            ) : (
              'Loading the financial picture…'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelector
            period={period}
            onChange={setPeriod}
            from={from}
            to={to}
            onRangeChange={(nextFrom, nextTo) => {
              setFrom(nextFrom);
              setTo(nextTo);
            }}
          />
          <Button variant="secondary" onClick={exportReport} disabled={!data} leftIcon={<Download className="h-4 w-4" />}>
            Export
          </Button>
          <Button
            variant="secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
            loading={loading}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            aria-label="Refresh analytics"
          >
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {error ? (
        <Card>
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="Analytics could not be loaded"
            description={error}
            action={<Button onClick={() => setRefreshKey((key) => key + 1)}>Try again</Button>}
          />
        </Card>
      ) : !data ? (
        <PageLoader label="Computing revenue, margin and stock value…" />
      ) : (
        <div className={cn('space-y-5 transition-opacity', loading && 'opacity-60')}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Gross revenue"
              value={money(data.kpis.revenueCents)}
              icon={<TrendingUp className="h-5 w-5" />}
              delta={data.deltas.revenuePct}
              accent="brand"
              hint={`${formatNumber(data.kpis.salesCount)} completed sales`}
            />
            <StatCard
              label="Cost of goods sold"
              value={money(data.kpis.cogsCents)}
              icon={<ShoppingBag className="h-5 w-5" />}
              delta={data.deltas.cogsPct}
              invertDelta
              accent="amber"
              hint={`${formatPercent(data.kpis.grossMarginPct)} gross margin`}
            />
            <StatCard
              label="Operating expenses"
              value={money(data.kpis.expensesCents)}
              icon={<Wallet className="h-5 w-5" />}
              delta={data.deltas.expensesPct}
              invertDelta
              accent="rose"
              hint={`${formatNumber(data.kpis.expenseCount)} expense entries`}
            />
            <StatCard
              label="Net profit"
              value={money(data.kpis.netProfitCents)}
              icon={<TrendingUp className="h-5 w-5" />}
              delta={data.deltas.netProfitPct}
              accent={data.kpis.netProfitCents >= 0 ? 'brand' : 'rose'}
              hint={`${formatPercent(data.kpis.netMarginPct)} net margin`}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Stock value at cost"
              value={money(data.kpis.stockValueCents)}
              icon={<Boxes className="h-5 w-5" />}
              accent="ink"
              hint={`${formatNumber(data.kpis.inventoryUnits)} units across ${formatNumber(data.kpis.productCount)} products`}
            />
            <StatCard
              label="Value at retail"
              value={money(data.kpis.inventoryValueAtRetailCents)}
              compactValue
              icon={<Package className="h-5 w-5" />}
              accent="sky"
              hint={`${money(totals?.potentialProfitCents)} potential gross profit · ${formatPercent(totals?.potentialMarginPct)} blended`}
            />
            <StatCard
              label="Margins"
              value={
                <span className={marginTone(data.kpis.grossMarginPct)}>
                  {formatPercent(data.kpis.grossMarginPct)}
                </span>
              }
              icon={<Percent className="h-5 w-5" />}
              accent="brand"
              hint={`Net margin ${formatPercent(data.kpis.netMarginPct)} · expenses ${formatPercent(data.kpis.expenseRatioPct)} of revenue`}
            />
            <StatCard
              label="Stock alerts"
              value={formatNumber(data.kpis.lowStockCount + data.kpis.outOfStockCount)}
              icon={<AlertTriangle className="h-5 w-5" />}
              accent={data.kpis.outOfStockCount > 0 ? 'rose' : 'amber'}
              hint={
                <span>
                  {data.kpis.lowStockCount} low · {data.kpis.outOfStockCount} out of stock
                  <StockHealth kpis={data.kpis} />
                </span>
              }
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_364px]">
            <Card className="overflow-hidden">
              <CardHeader
                title="Revenue vs net profit"
                subtitle={`${data.range.granularity === 'day' ? 'Daily' : data.range.granularity === 'week' ? 'Weekly' : 'Monthly'} view · expenses plotted for context`}
                icon={
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <BarChart3 className="h-[18px] w-[18px]" />
                  </span>
                }
              />
              <CardBody className="pb-4 pt-0">
                <RevenueProfitChart series={data.series} />
              </CardBody>
            </Card>

            <div className="space-y-5">
              <Card className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-[14px] font-bold text-ink-900">How net profit is built</h3>
                    <p className="mt-0.5 text-[11px] text-ink-400">Exact minor units, no rounding drift</p>
                  </div>
                  <Badge tone={data.kpis.netProfitCents >= 0 ? 'success' : 'danger'}>
                    {formatPercent(data.kpis.netMarginPct)} net
                  </Badge>
                </div>
                <dl className="mt-4 space-y-2.5 text-[12px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-ink-500">Gross revenue</dt>
                    <dd className="font-bold text-ink-900">{money(data.kpis.revenueCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-1.5 text-ink-500">
                      <TrendingDown className="h-3 w-3 text-amber-500" /> Cost of goods sold
                    </dt>
                    <dd className="font-semibold text-amber-700">−{money(data.kpis.cogsCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-2.5">
                    <dt className="font-semibold text-ink-700">Gross profit</dt>
                    <dd className="font-bold text-ink-900">{money(data.kpis.grossProfitCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-1.5 text-ink-500">
                      <TrendingDown className="h-3 w-3 text-rose-500" /> Operating expenses
                    </dt>
                    <dd className="font-semibold text-rose-600">−{money(data.kpis.expensesCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-ink-950 px-3.5 py-3 text-white">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">Net profit</dt>
                    <dd className={cn('text-[17px] font-extrabold', data.kpis.netProfitCents >= 0 ? 'text-brand-300' : 'text-rose-300')}>
                      {money(data.kpis.netProfitCents)}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[10.5px] text-ink-400">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <p className="font-semibold text-ink-700">Gross margin</p>
                    <p className="mt-0.5 text-[13px] font-bold text-ink-900">{formatPercent(data.kpis.grossMarginPct)}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <p className="font-semibold text-ink-700">Avg sale</p>
                    <p className="mt-0.5 text-[13px] font-bold text-ink-900">{money(data.kpis.avgSaleCents)}</p>
                  </div>
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-[14px] font-bold text-ink-900">Top 5 products</h3>
                    <p className="mt-0.5 text-[11px] text-ink-400">Revenue share in this period</p>
                  </div>
                </div>
                <div className="mt-3">
                  <TopProductsPie products={data.topProducts} />
                </div>
              </Card>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-[14px] font-bold text-ink-900">Payment mix</h3>
                  <p className="mt-0.5 text-[11px] text-ink-400">How customers settled their bills</p>
                </div>
                <CreditCard className="h-4 w-4 text-ink-300" />
              </div>
              {data.paymentMix.every((row) => row.count === 0) ? (
                <EmptyState compact title="No payments yet" description="Payment splits appear after completed sales." />
              ) : (
                <div className="mt-4 space-y-4">
                  {data.paymentMix.map((row) => {
                    const Icon = PAYMENT_ICONS[row.method] || Banknote;
                    return (
                      <div key={row.method}>
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <span className="flex items-center gap-1.5 font-semibold text-ink-700">
                            <Icon className="h-3.5 w-3.5 text-ink-400" />
                            {row.label}
                          </span>
                          <span className="font-bold text-ink-900">{money(row.totalCents)}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn('h-full rounded-full', PAYMENT_COLORS[row.method])}
                              style={{ width: `${Math.max(row.count ? 2 : 0, row.sharePct)}%` }}
                            />
                          </div>
                          <span className="w-16 text-right text-[10px] font-medium text-ink-400">
                            {row.count} · {formatPercent(row.sharePct, 0)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-[14px] font-bold text-ink-900">Expense breakdown</h3>
                  <p className="mt-0.5 text-[11px] text-ink-400">Where operating spend went</p>
                </div>
                <Wallet className="h-4 w-4 text-ink-300" />
              </div>
              {data.expenseBreakdown.length === 0 ? (
                <EmptyState compact title="No expenses in period" description="Record operating costs to sharpen net profit." />
              ) : (
                <div className="mt-4 space-y-3.5">
                  {data.expenseBreakdown.slice(0, 6).map((row, index) => (
                    <div key={row.category}>
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink-700">
                          <span className={cn('h-2 w-2 shrink-0 rounded-full', EXPENSE_COLORS[index % EXPENSE_COLORS.length])} />
                          <span className="truncate">{row.category}</span>
                        </span>
                        <span className="shrink-0 font-bold text-ink-900">{money(row.totalCents)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn('h-full rounded-full', EXPENSE_COLORS[index % EXPENSE_COLORS.length])}
                            style={{ width: `${Math.max(2, row.sharePct)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-[10px] font-medium text-ink-400">
                          {row.sharePct.toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ))}
                  <div className="receipt-divider flex items-center justify-between pt-3 text-[12px]">
                    <span className="font-semibold text-ink-500">Total expenses</span>
                    <span className="font-extrabold text-rose-600">−{money(data.kpis.expensesCents)}</span>
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-[14px] font-bold text-ink-900">Restock watchlist</h3>
                  <p className="mt-0.5 text-[11px] text-ink-400">Suggested orders cover ~3 reorder cycles</p>
                </div>
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              </div>
              {data.lowStock.length === 0 ? (
                <EmptyState compact title="Stock is healthy" description="No product is at or below its reorder level." />
              ) : (
                <div className="mt-4 space-y-3">
                  {data.lowStock.slice(0, 6).map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-ink-800">{item.name}</p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {item.quantity} {item.unit}s left · reorder at {item.reorderLevel}
                        </p>
                      </div>
                      <Badge tone={item.status === 'out' ? 'danger' : 'warning'}>
                        +{item.restockSuggestion}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <p className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-ink-500">Restock at cost</span>
                  <span className="font-bold text-ink-900">
                    {money(data.lowStock.reduce((sum, item) => sum + item.restockSuggestion * item.costCents, 0))}
                  </span>
                </p>
              </div>
            </Card>
          </div>

          <WeeklyBriefingCard refreshKey={refreshKey} />

          <SalesLedger from={data.range.start} to={data.range.end} />

          <p className="text-center text-[10px] text-ink-300">
            Generated {formatDate(data.generatedAt)} · amounts in exact minor units · {data.range.buckets} reporting buckets
          </p>
        </div>
      )}
    </AdminGate>
  );
}
