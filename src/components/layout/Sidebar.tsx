import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Lock,
  LogOut,
  PackageSearch,
  ReceiptText,
  ScanLine,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth, useBusinessSettings } from '../../context/AuthContext';
import { cn } from '../../lib/cn';
import { Logo } from './Logo';
import { UserAvatar } from './UserAvatar';
import { RoleBadge } from '../ui/Badge';

interface NavItem {
  to: string;
  label: string;
  description: string;
  icon: typeof ScanLine;
  admin: boolean;
  ownerOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/pos', label: 'POS Terminal', description: 'Ring up a sale', icon: ScanLine, admin: false },
  { to: '/inventory', label: 'Inventory', description: 'Products & stock', icon: PackageSearch, admin: true },
  { to: '/expenses', label: 'Expenses', description: 'Operating costs', icon: ReceiptText, admin: true },
  { to: '/analytics', label: 'Analytics', description: 'Revenue & profit', icon: BarChart3, admin: true },
  { to: '/assistant', label: 'AI Assistant', description: 'Ask your data', icon: Sparkles, admin: true },
  { to: '/settings', label: 'Settings', description: 'Business & team', icon: Settings2, admin: true, ownerOnly: true },
];

export function Sidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen: boolean;
  onClose: () => void;
}) {
  const { user, adminUnlocked, lockAdmin, logout, isAdminRole } = useAuth();
  const settings = useBusinessSettings();
  const navigate = useNavigate();

  if (!user) return null;

  const items = NAV_ITEMS.filter((item) => {
    if (!isAdminRole && item.admin) return false;
    if (item.ownerOnly && user.role !== 'owner') return false;
    return true;
  });

  const content = (
    <div className="sidebar-grid flex h-full w-[268px] flex-col bg-ink-950 text-slate-300">
      <div className="flex items-start justify-between px-5 pb-5 pt-5">
        <Logo inverted />
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mx-4 mb-5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
        <p className="truncate text-[12px] font-semibold text-white">{settings.name}</p>
        <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">Workspace</p>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {items.map((item) => {
          const Icon = item.icon;
          const locked = item.admin && isAdminRole && !adminUnlocked;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition',
                  isActive
                    ? 'bg-white/[0.09] text-white'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-400" />
                  ) : null}
                  <span
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-lg transition',
                      isActive ? 'bg-brand-500/15 text-brand-300' : 'bg-white/[0.04] text-slate-400 group-hover:text-slate-200',
                    )}
                  >
                    <Icon className="h-[17px] w-[17px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold leading-tight">{item.label}</span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-slate-500">{item.description}</span>
                  </span>
                  {locked ? <Lock className="h-3.5 w-3.5 text-slate-500" aria-label="PIN required" /> : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        {isAdminRole ? (
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5">
            <ShieldCheck className={cn('h-4 w-4 shrink-0', adminUnlocked ? 'text-brand-400' : 'text-slate-500')} />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-200">
                {adminUnlocked ? 'Owner mode active' : 'Owner mode locked'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {adminUnlocked ? 'Auto-locks when idle' : 'PIN required for admin'}
              </p>
            </div>
            {adminUnlocked ? (
              <button
                type="button"
                onClick={() => lockAdmin('Owner view locked')}
                className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/15"
              >
                Lock
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <UserAvatar name={user.name} role={user.role} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-semibold text-white">{user.name}</p>
            <div className="mt-1">
              <RoleBadge role={user.role} />
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/10 hover:text-white"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden lg:block">{content}</aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
          <div className="relative h-full w-[268px] animate-fade-in shadow-float">{content}</div>
        </div>
      ) : null}
    </>
  );
}
