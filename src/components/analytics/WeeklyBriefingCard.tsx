import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Lightbulb,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { cn } from '../../lib/cn';
import { timeAgo } from '../../lib/dates';
import { formatPercent } from '../../lib/money';
import { useMoney } from '../../hooks/useMoney';
import type { Briefing } from '../../types';
import { Button } from '../ui/Button';

function Delta({ value, label }: { value: number | null; label: string }) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
        — {label}
      </span>
    );
  }
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold',
        up ? 'bg-emerald-400/15 text-emerald-300' : 'bg-rose-400/15 text-rose-300',
      )}
    >
      <Icon className="h-3 w-3" />
      {Math.abs(value).toFixed(1)}% {label}
    </span>
  );
}

export function WeeklyBriefingCard({ refreshKey = 0 }: { refreshKey?: number }) {
  const { money } = useMoney();
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<Briefing>('/ai/briefing', { admin: true });
      setBriefing(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The weekly briefing is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !briefing) {
    return (
      <div className="card overflow-hidden">
        <div className="h-[3px] w-full bg-brand-500" />
        <div className="space-y-3 p-6">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
          <div className="h-7 w-3/4 animate-pulse rounded bg-slate-100" />
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
          <div className="grid gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !briefing) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[14px] font-bold text-ink-900">Weekly AI briefing</p>
            <p className="mt-0.5 text-[12px] text-ink-400">{error || 'No briefing data available yet.'}</p>
          </div>
        </div>
        <Button variant="secondary" onClick={() => void load()} leftIcon={<RefreshCw className="h-4 w-4" />}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <section className="relative overflow-hidden rounded-2xl bg-ink-950 text-slate-200 shadow-float">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_10%_0%,rgba(16,185,129,0.24),transparent_48%),radial-gradient(ellipse_at_95%_100%,rgba(99,102,241,0.18),transparent_45%)]" />
      <div className="relative p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-brand-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold tracking-tight text-white">AI weekly briefing</h3>
                <span className="rounded-full border border-brand-400/30 bg-brand-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-brand-300">
                  Automated
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {briefing.period.label} · {briefing.period.start} to {briefing.period.end} · updated {timeAgo(briefing.generatedAt)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh
          </button>
        </div>

        <p className="mt-5 max-w-4xl text-[17px] font-bold leading-snug tracking-tight text-white sm:text-[19px]">
          {briefing.headline}
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Revenue',
              value: money(briefing.metrics.revenueCents),
              extra: <Delta value={briefing.metrics.revenueDeltaPct} label="WoW" />,
            },
            {
              label: 'Net profit',
              value: money(briefing.metrics.netProfitCents),
              extra: <Delta value={briefing.metrics.profitDeltaPct} label="WoW" />,
            },
            {
              label: 'Gross margin',
              value: formatPercent(briefing.metrics.grossMarginPct),
              extra: <span className="text-[10px] font-medium text-slate-400">Net {formatPercent(briefing.metrics.netMarginPct)}</span>,
            },
            {
              label: 'Expense share',
              value: formatPercent(briefing.metrics.expenseSharePct),
              extra: <span className="text-[10px] font-medium text-slate-400">{briefing.metrics.salesCount} sales</span>,
            },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-400">{metric.label}</p>
              <p className="mt-1 truncate text-[17px] font-extrabold tracking-tight text-white">{metric.value}</p>
              <div className="mt-1.5">{metric.extra}</div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-brand-400" />
              What moved the week
            </p>
            <div className="mt-2 space-y-2 text-[12px] leading-relaxed text-slate-300">
              {briefing.summary.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            {briefing.drivers.length ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {briefing.drivers.slice(0, 5).map((driver, index) => (
                  <span
                    key={driver.productName}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10.5px] font-medium text-slate-300"
                  >
                    <span className="text-[9px] font-bold text-brand-400">#{index + 1}</span>
                    {driver.productName}
                    <span className="text-slate-500">{driver.volume}u</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
              Recommended actions
            </p>
            <ul className="mt-2.5 space-y-2.5">
              {briefing.recommendations.slice(0, 4).map((recommendation) => (
                <li key={recommendation} className="flex gap-2 text-[11.5px] leading-relaxed text-slate-300">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-400" />
                  {recommendation}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
