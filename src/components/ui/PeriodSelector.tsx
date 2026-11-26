import { CalendarRange, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';
import { todayISO, startOfMonthISO, addDaysISO } from '../../lib/dates';
import { Input } from './Field';

export type Period = 'week' | 'month' | 'year' | 'custom';

const OPTIONS: { value: Period; label: string; short: string }[] = [
  { value: 'week', label: 'This Week', short: 'Week' },
  { value: 'month', label: 'This Month', short: 'Month' },
  { value: 'year', label: 'This Year', short: 'Year' },
  { value: 'custom', label: 'Custom', short: 'Custom' },
];

export function PeriodSelector({
  period,
  onChange,
  from,
  to,
  onRangeChange,
  className,
}: {
  period: Period;
  onChange: (period: Period) => void;
  from: string;
  to: string;
  onRangeChange: (from: string, to: string) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-center', className)}>
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              onChange(option.value);
              if (option.value === 'custom' && (!from || !to)) {
                onRangeChange(startOfMonthISO(), todayISO());
              }
            }}
            className={cn(
              'whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-semibold transition sm:text-[13px]',
              period === option.value
                ? 'bg-ink-900 text-white shadow-sm'
                : 'text-ink-500 hover:bg-slate-100 hover:text-ink-900',
            )}
            aria-pressed={period === option.value}
          >
            <span className="sm:hidden">{option.short}</span>
            <span className="hidden sm:inline">{option.label}</span>
          </button>
        ))}
      </div>
      {period === 'custom' ? (
        <div className="flex items-center gap-2 animate-fade-in">
          <div className="relative">
            <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
            <Input
              type="date"
              value={from}
              max={to}
              onChange={(event) => onRangeChange(event.target.value, to)}
              className="h-9 w-[140px] py-1.5 pl-8 text-[13px]"
              aria-label="Start date"
            />
          </div>
          <ChevronDown className="h-3.5 w-3.5 -rotate-90 text-ink-300" />
          <Input
            type="date"
            value={to}
            min={from}
            max={todayISO()}
            onChange={(event) => onRangeChange(from, event.target.value)}
            className="h-9 w-[140px] py-1.5 text-[13px]"
            aria-label="End date"
          />
        </div>
      ) : null}
    </div>
  );
}

export function quickCustomRange(days: number): { from: string; to: string } {
  return { from: addDaysISO(todayISO(), -(days - 1)), to: todayISO() };
}
