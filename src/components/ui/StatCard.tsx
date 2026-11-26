import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '../../lib/cn';
import { formatDelta, formatPercent } from '../../lib/money';

type Accent = 'brand' | 'rose' | 'amber' | 'sky' | 'ink';

const ACCENTS: Record<Accent, { icon: string; bar: string }> = {
  brand: { icon: 'bg-brand-50 text-brand-700', bar: 'bg-brand-500' },
  rose: { icon: 'bg-rose-50 text-rose-600', bar: 'bg-rose-500' },
  amber: { icon: 'bg-amber-50 text-amber-600', bar: 'bg-amber-500' },
  sky: { icon: 'bg-sky-50 text-sky-600', bar: 'bg-sky-500' },
  ink: { icon: 'bg-slate-100 text-ink-700', bar: 'bg-ink-700' },
};

export function StatCard({
  label,
  value,
  icon,
  delta,
  deltaLabel = 'vs previous period',
  hint,
  accent = 'brand',
  invertDelta = false,
  className,
  compactValue = false,
  footer,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  delta?: number | null;
  deltaLabel?: string;
  hint?: ReactNode;
  accent?: Accent;
  invertDelta?: boolean;
  className?: string;
  compactValue?: boolean;
  footer?: ReactNode;
}) {
  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(delta);
  const positive = hasDelta ? (invertDelta ? (delta as number) < 0 : (delta as number) > 0) : false;
  const negative = hasDelta ? (invertDelta ? (delta as number) > 0 : (delta as number) < 0) : false;
  const neutral = hasDelta && Math.abs(delta as number) < 0.05;
  const Icon = (delta ?? 0) >= 0 ? ArrowUpRight : ArrowDownRight;
  const accentStyle = ACCENTS[accent];
  const valueLength = typeof value === 'string' ? value.length : 0;
  const valueSizeClass =
    valueLength > 13 ? 'text-[18px]' : compactValue || valueLength > 11 ? 'text-[20px]' : 'text-[26px]';

  return (
    <div className={cn('card relative overflow-hidden p-5', className)}>
      <div className={cn('absolute inset-x-0 top-0 h-[3px] opacity-80', accentStyle.bar)} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-400">{label}</p>
          <p
            className={cn('mt-2 truncate font-extrabold leading-tight tracking-tight text-ink-900', valueSizeClass)}
          >
            {value}
          </p>
        </div>
        {icon ? (
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', accentStyle.icon)}>
            {icon}
          </div>
        ) : null}
      </div>
      {hasDelta ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-bold',
              positive && 'bg-emerald-50 text-emerald-700',
              negative && 'bg-rose-50 text-rose-600',
              (neutral || (!positive && !negative)) && 'bg-slate-100 text-ink-500',
            )}
          >
            {neutral ? <Minus className="h-3 w-3" /> : <Icon className="h-3.5 w-3.5" />}
            {formatDelta(delta)}
          </span>
          <span className="text-ink-400">{deltaLabel}</span>
        </div>
      ) : hint ? (
        <div className="mt-3 text-[12px] text-ink-400">{hint}</div>
      ) : null}
      {footer ? <div className="mt-3">{footer}</div> : null}
    </div>
  );
}

export function MiniStat({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
      <p
        className={cn(
          'mt-1 text-sm font-bold',
          tone === 'good' && 'text-emerald-700',
          tone === 'warn' && 'text-amber-700',
          tone === 'bad' && 'text-rose-600',
          tone === 'neutral' && 'text-ink-900',
        )}
      >
        {value}
      </p>
    </div>
  );
}

export function MarginPill({ value }: { value: number | null | undefined }) {
  const tone = (value ?? 0) >= 30 ? 'text-emerald-700 bg-emerald-50' : (value ?? 0) >= 0 ? 'text-amber-700 bg-amber-50' : 'text-rose-600 bg-rose-50';
  return <span className={cn('rounded-md px-1.5 py-0.5 text-xs font-semibold', tone)}>{formatPercent(value)}</span>;
}
