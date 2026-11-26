import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../lib/api';
import { Logo } from '../components/layout/Logo';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Field';
import { cn } from '../lib/cn';

const DEMOS = [
  {
    role: 'Owner',
    email: 'owner@stockpilot.app',
    password: 'owner1234',
    note: 'Full access · PIN 5588',
    tone: 'border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100',
  },
  {
    role: 'Manager',
    email: 'manager@stockpilot.app',
    password: 'manager123',
    note: 'Inventory & reports · PIN 5588',
    tone: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100',
  },
  {
    role: 'Cashier',
    email: 'cashier@stockpilot.app',
    password: 'cashier123',
    note: 'POS only · no cost data',
    tone: 'border-slate-200 bg-white text-ink-700 hover:bg-slate-50',
  },
];

const FEATURES = [
  {
    icon: ScanLine,
    title: 'Offline-ready POS',
    description: 'Queue sales locally when the network drops and sync them automatically when it returns.',
  },
  {
    icon: ShieldCheck,
    title: 'PIN-protected owner views',
    description: 'Cost prices, margins and analytics stay behind a 4-digit code with an inactivity auto-lock.',
  },
  {
    icon: Sparkles,
    title: 'Ask your numbers',
    description: 'Natural-language answers on profit, stock and expenses from your live database.',
  },
];

export function LoginPage() {
  const { user, login, ready } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('owner@stockpilot.app');
  const [password, setPassword] = useState('owner1234');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoLoading, setDemoLoading] = useState<string | null>(null);

  if (ready && user) {
    return <Navigate to={user.role === 'cashier' ? '/pos' : '/analytics'} replace />;
  }

  const doLogin = async (emailValue: string, passwordValue: string, label?: string) => {
    setError('');
    if (label) setDemoLoading(label);
    else setLoading(true);
    try {
      const signedIn = await login(emailValue, passwordValue);
      const from = (location.state as { from?: string } | null)?.from;
      const destination = from || (signedIn.role === 'cashier' ? '/pos' : '/analytics');
      navigate(destination, { replace: true });
      toast(`Welcome back, ${signedIn.name.split(' ')[0]}`, {
        message: signedIn.role === 'cashier' ? 'POS terminal ready.' : 'Owner areas are locked until you enter your PIN.',
        tone: 'success',
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not reach the server. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
      setDemoLoading(null);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void doLogin(email.trim(), password);
  };

  return (
    <div className="grid min-h-screen bg-[#f4f6f8] lg:grid-cols-[1.05fr_1fr]">
      <div className="hero-glow relative hidden flex-col justify-between overflow-hidden px-10 py-10 text-white lg:flex xl:px-14 xl:py-12">
        <div className="relative z-10">
          <Logo inverted />
        </div>

        <div className="relative z-10 max-w-lg">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-brand-200">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-brand-400" />
            Built for independent retail
          </span>
          <h1 className="mt-5 text-[42px] font-extrabold leading-[1.06] tracking-[-0.03em] xl:text-[50px]">
            Run the shop.
            <br />
            <span className="text-brand-300">See the whole picture.</span>
          </h1>
          <p className="mt-4 max-w-md text-[14.5px] leading-relaxed text-slate-300">
            One workspace for checkout, stock control, operating expenses and the financial answers that actually
            move the business forward.
          </p>

          <div className="mt-8 space-y-4">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-brand-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-white">{feature.title}</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-slate-400">{feature.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 mt-10 max-w-md rounded-2xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Net profit · This month</p>
              <p className="mt-1 text-2xl font-extrabold tracking-tight text-white">₦1,124,900.00</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md bg-brand-500/15 px-2 py-1 text-[11px] font-bold text-brand-300">
              <TrendingUp className="h-3.5 w-3.5" />
              +26.8%
            </span>
          </div>
          <div className="mt-4 flex h-14 items-end gap-1.5">
            {[34, 48, 41, 62, 55, 74, 68, 86, 79, 94, 88, 100].map((height, index) => (
              <div
                key={index}
                className="flex-1 rounded-sm bg-gradient-to-t from-brand-500/25 to-brand-400/80"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
            <span>Revenue vs profit</span>
            <span className="inline-flex items-center gap-1">
              <BarChart3 className="h-3 w-3" /> Live analytics engine
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-8 flex items-center gap-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="h-3.5 w-3.5" /> Scrypt-hashed secrets
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CloudOff className="h-3.5 w-3.5" /> Offline queue
          </span>
        </div>
      </div>

      <div className="flex flex-col px-5 pb-10 pt-7 sm:px-10 lg:px-12 xl:px-20">
        <div className="lg:hidden">
          <Logo />
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-8 lg:py-0">
          <div className="mb-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-700">Welcome back</p>
            <h2 className="mt-2 text-[28px] font-extrabold tracking-tight text-ink-900">Sign in to your workspace</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-500">
              Use your staff credentials. Cashiers land straight in the POS; owners unlock analytics with a PIN.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Email address" htmlFor="email" required>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="you@business.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            <Field label="Password" htmlFor="password" required>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="pr-11"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-ink-400 transition hover:bg-slate-100 hover:text-ink-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
                {error}
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={Boolean(demoLoading)}>
              Sign in
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-300">Demo access</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {DEMOS.map((demo) => (
              <button
                key={demo.role}
                type="button"
                onClick={() => void doLogin(demo.email, demo.password, demo.role)}
                disabled={loading || Boolean(demoLoading)}
                className={cn(
                  'rounded-xl border px-2.5 py-2.5 text-left transition active:scale-[0.99] disabled:opacity-60',
                  demo.tone,
                )}
              >
                <span className="block text-[12px] font-bold">{demo.role}</span>
                <span className="mt-0.5 block text-[9.5px] leading-snug opacity-70">{demo.note}</span>
                {demoLoading === demo.role ? (
                  <span className="mt-1 block text-[9px] font-semibold">Signing in…</span>
                ) : (
                  <KeyRound className="mt-1.5 h-3 w-3 opacity-60" />
                )}
              </button>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-500">
            <p className="font-semibold text-ink-700">Demo credentials</p>
            <p className="mt-1">
              <span className="font-medium">Owner:</span> owner@stockpilot.app / owner1234 · PIN{' '}
              <span className="font-mono font-bold text-ink-800">5588</span>
            </p>
            <p>
              <span className="font-medium">Cashier:</span> cashier@stockpilot.app / cashier123
            </p>
          </div>

          <p className="mt-6 text-center text-[11px] text-ink-400">
            Protected by role-based access control · Sessions expire automatically
          </p>
        </div>
      </div>
    </div>
  );
}
