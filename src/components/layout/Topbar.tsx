import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChevronDown,
  CloudOff,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth, useBusinessSettings } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { usePendingSales } from '../../hooks/usePendingSales';
import { cn } from '../../lib/cn';
import { RoleBadge } from '../ui/Badge';
import { UserAvatar } from './UserAvatar';

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  '/pos': { title: 'Point of Sale', subtitle: 'Ring up sales · works offline' },
  '/inventory': { title: 'Inventory', subtitle: 'Products, pricing and stock control' },
  '/expenses': { title: 'Expenses', subtitle: 'Operating costs and outgoings' },
  '/analytics': { title: 'Analytics', subtitle: 'Revenue, margin and profitability' },
  '/assistant': { title: 'AI Assistant', subtitle: 'Ask your live business data' },
  '/settings': { title: 'Settings', subtitle: 'Business profile, security and team' },
};

function AdminSessionPill() {
  const { adminUnlocked, admin, lockAdmin, sessionMinutes } = useAuth();
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!adminUnlocked) return;
    const interval = window.setInterval(() => setTick((n) => n + 1), 20_000);
    return () => window.clearInterval(interval);
  }, [adminUnlocked]);

  if (!adminUnlocked || !admin) return null;
  const remaining = Math.max(0, new Date(admin.expiresAt).getTime() - Date.now());
  const minutes = Math.ceil(remaining / 60_000);

  return (
    <div
      className="hidden items-center gap-2 rounded-full border border-brand-200 bg-brand-50 py-1 pl-2.5 pr-1 md:flex"
      title={`Owner session auto-locks after ${sessionMinutes} minutes of inactivity`}
    >
      <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
      <span className="text-[11px] font-bold text-brand-700">Owner</span>
      <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">{minutes}m</span>
      <button
        type="button"
        onClick={() => lockAdmin('Owner view locked')}
        className="rounded-full p-1 text-brand-600 transition hover:bg-brand-100"
        aria-label="Lock owner view"
        title="Lock owner view"
      >
        <Lock className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function SyncPill() {
  const { pending, failed, syncing, online, sync } = usePendingSales();
  const { toast } = useToast();

  const runSync = async () => {
    const result = await sync();
    if (result.synced) toast(`${result.synced} queued sale${result.synced === 1 ? '' : 's'} synced`, { tone: 'success' });
    if (result.failed)
      toast('Some queued sales need attention', {
        message: result.errors[0] || 'Open the POS queue to review.',
        tone: 'warning',
      });
    if (!result.synced && !result.failed && !online) {
      toast('Still offline', { message: 'Queued sales will sync when the connection returns.', tone: 'info' });
    }
  };

  if (!online) {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">
        <CloudOff className="h-3.5 w-3.5" />
        Offline
        {pending > 0 ? <span className="rounded-full bg-amber-200/70 px-1.5">{pending}</span> : null}
      </div>
    );
  }

  if (pending === 0 && failed === 0) return null;

  return (
    <button
      type="button"
      onClick={runSync}
      disabled={syncing}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition',
        failed > 0
          ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
          : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100',
      )}
      title="Sync queued offline sales"
    >
      <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
      {failed > 0 ? `${failed} failed` : `${pending} queued`}
    </button>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const meta = PAGE_META[pathname] || PAGE_META['/pos'];
  const { user, logout, adminUnlocked, lockAdmin, isAdminRole } = useAuth();
  const settings = useBusinessSettings();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  if (!user) return null;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onMenu}
          className="-ml-1 rounded-lg p-2 text-ink-500 hover:bg-slate-100 hover:text-ink-900 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-extrabold tracking-tight text-ink-900">{meta.title}</h1>
          <p className="hidden truncate text-[11.5px] text-ink-400 sm:block">{meta.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="hidden items-center gap-1.5 text-[11px] font-medium text-ink-400 xl:flex">
            <CalendarDays className="h-3.5 w-3.5" />
            {new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
          </div>

          <SyncPill />
          <AdminSessionPill />

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2.5 shadow-sm transition hover:border-slate-300"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <UserAvatar name={user.name} size="sm" />
              <span className="hidden text-left sm:block">
                <span className="block max-w-[120px] truncate text-[12px] font-semibold leading-tight text-ink-800">
                  {user.name.split(' ')[0]}
                </span>
                <span className="block text-[10px] font-medium capitalize text-ink-400">{user.role}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
            </button>

            {menuOpen ? (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-64 origin-top-right animate-scale-in rounded-2xl border border-slate-200 bg-white p-2 shadow-float"
                >
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <UserAvatar name={user.name} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-ink-900">{user.name}</p>
                      <p className="truncate text-[11px] text-ink-400">{user.email}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <RoleBadge role={user.role} />
                        <span className="text-[10px] font-medium text-ink-400">{user.staffCode}</span>
                      </div>
                    </div>
                  </div>
                  <div className="my-1.5 border-t border-slate-100" />
                  <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-300">
                    {settings.name}
                  </p>
                  {isAdminRole ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        if (adminUnlocked) lockAdmin('Owner view locked');
                        else navigate('/analytics');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-ink-600 transition hover:bg-slate-100 hover:text-ink-900"
                      role="menuitem"
                    >
                      {adminUnlocked ? <Lock className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                      {adminUnlocked ? 'Lock owner view' : 'Unlock owner view'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                      navigate('/login', { replace: true });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
                    role="menuitem"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
