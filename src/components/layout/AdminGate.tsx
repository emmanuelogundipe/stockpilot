import { useEffect, useState } from 'react';
import { Delete, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';

function PinKeypad() {
  const { unlockAdmin, user, logout, settings } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (code: string) => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await unlockAdmin(code);
      toast('Owner mode unlocked', { message: 'Cost, profit and analytics views are now visible.', tone: 'success' });
    } catch (err) {
      setPin('');
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not verify the PIN. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Backspace') {
        setPin((current) => current.slice(0, -1));
        setError('');
        return;
      }
      if (/^\d$/.test(event.key)) {
        setPin((current) => (current.length >= 4 ? current : current + event.key));
        setError('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (pin.length === 4) void submit(pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const press = (digit: string) => {
    if (loading) return;
    setError('');
    setPin((current) => (current.length >= 4 ? current : current + digit));
  };

  return (
    <div className="w-full max-w-sm">
      <div className="mb-7 flex flex-col items-center text-center">
        <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-ink-900 text-brand-300 shadow-[0_18px_40px_-18px_rgba(15,23,42,0.7)]">
          <Lock className="h-7 w-7" />
          <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-brand-500 text-white">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
        </div>
        <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Owner access required</h2>
        <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-ink-500">
          Enter your 4-digit security PIN to reveal cost prices, profit, expenses and historical analytics.
        </p>
      </div>

      <div className={cn('mb-5 flex justify-center gap-3', error && 'animate-[shake_0.3s_ease-in-out]')}>
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={cn(
              'flex h-12 w-11 items-center justify-center rounded-xl border-2 text-xl font-bold transition',
              pin.length > index
                ? 'border-ink-900 bg-ink-900 text-white'
                : 'border-slate-200 bg-white text-transparent',
              error && 'border-rose-300',
            )}
          >
            {pin.length > index ? '•' : '0'}
          </span>
        ))}
      </div>

      <div className="min-h-[38px] text-center">
        {error ? (
          <p className="text-[12.5px] font-semibold text-rose-600">{error}</p>
        ) : loading ? (
          <p className="text-[12.5px] font-medium text-ink-400">Verifying…</p>
        ) : (
          <p className="text-[12px] text-ink-400">
            Auto-locks after {settings?.adminSessionMinutes || 15} minutes of inactivity
          </p>
        )}
      </div>

      <div className="mx-auto mt-4 grid max-w-[272px] grid-cols-3 gap-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => press(digit)}
            disabled={loading}
            className="h-14 rounded-xl border border-slate-200 bg-white text-[19px] font-semibold text-ink-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
            aria-label={`PIN digit ${digit}`}
          >
            {digit}
          </button>
        ))}
        <div aria-hidden="true" />
        <button
          type="button"
          onClick={() => press('0')}
          disabled={loading}
          className="h-14 rounded-xl border border-slate-200 bg-white text-[19px] font-semibold text-ink-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
          aria-label="PIN digit 0"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => {
            setPin((current) => current.slice(0, -1));
            setError('');
          }}
          disabled={loading}
          className="flex h-14 items-center justify-center rounded-xl border border-slate-200 bg-white text-ink-500 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
          aria-label="Delete last digit"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-7 flex flex-col items-center gap-2 text-[12px] text-ink-400">
        <span>
          Signed in as <span className="font-semibold text-ink-700">{user?.name}</span> · {user?.staffCode}
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="font-semibold text-ink-500 underline-offset-2 hover:text-ink-900 hover:underline"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            Switch account
          </button>
          <span className="text-slate-300">·</span>
          <button
            type="button"
            className="font-semibold text-ink-500 underline-offset-2 hover:text-ink-900 hover:underline"
            onClick={() => navigate('/pos')}
          >
            Back to POS
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminGate({ children, title }: { children: React.ReactNode; title?: string }) {
  const { adminUnlocked, isAdminRole, user } = useAuth();

  if (!isAdminRole) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-rose-200 bg-white px-6 py-14 text-center shadow-card">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-extrabold text-ink-900">Restricted area</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          Your {user?.role} account only has access to the POS terminal. Ask the owner if you need inventory or
          financial access.
        </p>
        <Button variant="secondary" className="mt-5" onClick={() => window.history.back()}>
          Go back
        </Button>
      </div>
    );
  }

  if (!adminUnlocked) {
    return (
      <div className="relative flex min-h-[calc(100vh-8rem)] items-center justify-center overflow-hidden rounded-2xl">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.06),transparent_45%)]" />
        <div className="relative w-full max-w-md rounded-2xl border border-slate-200/80 bg-white px-6 py-9 shadow-card sm:px-9">
          {title ? <p className="mb-4 text-center text-[11px] font-bold uppercase tracking-[0.14em] text-ink-300">{title}</p> : null}
          <PinKeypad />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
