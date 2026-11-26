import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { StockStatus } from '../../types';

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info' | 'brand' | 'dark';

const TONES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  warning: 'bg-amber-50 text-amber-700 border-amber-200/70',
  danger: 'bg-rose-50 text-rose-700 border-rose-200/70',
  neutral: 'bg-slate-50 text-ink-600 border-slate-200',
  info: 'bg-sky-50 text-sky-700 border-sky-200/70',
  brand: 'bg-brand-50 text-brand-700 border-brand-200/70',
  dark: 'bg-ink-900 text-white border-ink-900',
};

const DOTS: Record<Tone, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  neutral: 'bg-slate-400',
  info: 'bg-sky-500',
  brand: 'bg-brand-500',
  dark: 'bg-brand-400',
};

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5',
        TONES[tone],
        className,
      )}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[tone])} /> : null}
      {children}
    </span>
  );
}

const STOCK_MAP: Record<StockStatus, { tone: Tone; label: string }> = {
  in: { tone: 'success', label: 'In Stock' },
  low: { tone: 'warning', label: 'Low Stock' },
  out: { tone: 'danger', label: 'Out of Stock' },
};

export function StockBadge({ status, className }: { status: StockStatus; className?: string }) {
  const meta = STOCK_MAP[status] || STOCK_MAP.in;
  return (
    <Badge tone={meta.tone} dot className={className}>
      {meta.label}
    </Badge>
  );
}

const ROLE_TONES: Record<string, Tone> = {
  owner: 'dark',
  manager: 'info',
  cashier: 'neutral',
};

export function RoleBadge({ role }: { role: string }) {
  return (
    <Badge tone={ROLE_TONES[role] || 'neutral'} className="capitalize">
      {role}
    </Badge>
  );
}
