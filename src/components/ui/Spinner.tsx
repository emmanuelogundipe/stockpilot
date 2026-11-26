import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden="true" />;
}

export function PageLoader({ label = 'Loading workspace…' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-ink-400">
      <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-900 text-brand-300 shadow-card">
        <Spinner className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
