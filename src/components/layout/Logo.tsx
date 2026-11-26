import { Boxes } from 'lucide-react';
import { cn } from '../../lib/cn';

export function Logo({
  compact = false,
  inverted = false,
  className,
}: {
  compact?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-ink-950 shadow-[0_4px_14px_-4px_rgba(16,185,129,0.65)]">
        <Boxes className="h-5 w-5" strokeWidth={2.4} />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-white ring-2 ring-brand-500" />
      </div>
      {!compact ? (
        <div className="leading-none">
          <span className={cn('block text-[17px] font-extrabold tracking-tight', inverted ? 'text-white' : 'text-ink-900')}>
            StockPilot
          </span>
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-400">
            Sales · Stock · Insight
          </span>
        </div>
      ) : null}
    </div>
  );
}
