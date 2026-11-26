import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Download,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, downloadBackup } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDate, timeAgo } from '../lib/dates';
import { useMoney } from '../hooks/useMoney';
import type { BusinessSettings, Role, User } from '../types';
import { AdminGate } from '../components/layout/AdminGate';
import { RoleBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Input, Select } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { PageLoader, Spinner } from '../components/ui/Spinner';
import { UserAvatar } from '../components/layout/UserAvatar';

interface SettingsPayload {
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  businessEmail: string;
  currency: string;
  receiptFooter: string;
  adminSessionMinutes: number;
}

interface SettingsResponse {
  settings: SettingsPayload;
  pinIsDefault?: boolean;
}

type Tab = 'business' | 'security' | 'team' | 'data';

const TABS: { id: Tab; label: string; description: string; icon: typeof Building2 }[] = [
  { id: 'business', label: 'Business', description: 'Profile & receipt', icon: Building2 },
  { id: 'security', label: 'Security', description: 'PIN & auto-lock', icon: ShieldCheck },
  { id: 'team', label: 'Team', description: 'Roles & access', icon: Users },
  { id: 'data', label: 'Data', description: 'Backup & system', icon: DatabaseBackup },
];

const CURRENCIES = [
  { code: 'NGN', label: 'Nigerian Naira (₦)' },
  { code: 'USD', label: 'US Dollar ($)' },
  { code: 'GBP', label: 'Pound Sterling (£)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'GHS', label: 'Ghanaian Cedi (GH₵)' },
  { code: 'KES', label: 'Kenyan Shilling (KSh)' },
  { code: 'ZAR', label: 'South African Rand (R)' },
];

function toBusinessSettings(payload: SettingsPayload): BusinessSettings {
  return {
    name: payload.businessName,
    address: payload.businessAddress,
    phone: payload.businessPhone,
    email: payload.businessEmail,
    currency: payload.currency,
    receiptFooter: payload.receiptFooter,
    adminSessionMinutes: payload.adminSessionMinutes,
  };
}

function StaffFormModal({
  open,
  staff,
  onClose,
  onSaved,
}: {
  open: boolean;
  staff: User | null;
  onClose: () => void;
  onSaved: (staff: User) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'cashier' as Role, phone: '' });
  const [errors, setErrors] = useState<Partial<Record<'name' | 'email' | 'password', string>>>({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setApiError('');
    setSaving(false);
    setForm({
      name: staff?.name || '',
      email: staff?.email || '',
      password: '',
      role: staff?.role === 'owner' ? 'manager' : staff?.role || 'cashier',
      phone: staff?.phone || '',
    });
  }, [open, staff]);

  const submit = async () => {
    const next: Partial<Record<'name' | 'email' | 'password', string>> = {};
    if (!form.name.trim()) next.name = 'Enter the team member’s full name';
    if (!staff && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address';
    if ((!staff || form.password) && form.password.length < 8) next.password = 'Use at least 8 characters';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setApiError('');
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
      };
      if (!staff) {
        body.email = form.email.trim().toLowerCase();
        body.password = form.password;
        body.role = form.role;
      } else {
        if (staff.role !== 'owner') body.role = form.role;
        if (form.password) body.password = form.password;
      }
      const response = await apiRequest<{ staff: User }>(staff ? `/staff/${staff.id}` : '/staff', {
        method: staff ? 'PATCH' : 'POST',
        body,
        admin: true,
      });
      toast(staff ? 'Team member updated' : 'Team member added', {
        message: staff ? `${response.staff.name} · ${response.staff.role}` : `${response.staff.name} can now sign in.`,
        tone: 'success',
      });
      onSaved(response.staff);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not save the team member.');
    } finally {
      setSaving(false);
    }
  };

  const isOwner = staff?.role === 'owner';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={staff ? 'Edit team member' : 'Add team member'}
      subtitle={staff ? 'Update identity, role or reset their password' : 'Create a cashier or manager login'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {staff ? 'Save changes' : 'Create account'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={errors.name} className={isOwner ? 'sm:col-span-2' : ''}>
          <Input
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="e.g. Ada Okafor"
            autoFocus
          />
        </Field>
        {!isOwner ? (
          <Field label="Role" hint={staff ? 'Changing roles takes effect at next sign-in' : undefined}>
            <Select
              value={form.role}
              onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as Role }))}
            >
              <option value="cashier">Cashier — POS only</option>
              <option value="manager">Manager — operations & analytics</option>
            </Select>
          </Field>
        ) : null}
        <Field label="Email" required error={errors.email} className="sm:col-span-2" hint={staff ? 'Email addresses cannot be changed after creation' : undefined}>
          <Input
            type="email"
            value={form.email}
            onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
            placeholder="name@business.com"
            disabled={Boolean(staff)}
          />
        </Field>
        <Field label="Phone">
          <Input
            value={form.phone}
            onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
            placeholder="+234 …"
            inputMode="tel"
          />
        </Field>
        <Field
          label={staff ? 'New password' : 'Password'}
          required={!staff}
          error={errors.password}
          hint={staff ? 'Leave blank to keep the current password' : 'Minimum 8 characters'}
        >
          <Input
            type="password"
            value={form.password}
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
            placeholder={staff ? 'Optional reset' : 'At least 8 characters'}
            autoComplete="new-password"
          />
        </Field>
      </div>

      {isOwner ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Owner role and account status are protected. Owners can only be changed from another owner session.
        </div>
      ) : null}

      {apiError ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
          {apiError}
        </div>
      ) : null}
    </Modal>
  );
}

export function SettingsPage() {
  const { user, updateSettings, lockAdmin, sessionMinutes, logout } = useAuth();
  const { toast } = useToast();
  const { currency } = useMoney();
  const [tab, setTab] = useState<Tab>('business');
  const [profile, setProfile] = useState<SettingsPayload | null>(null);
  const [pinIsDefault, setPinIsDefault] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [sessionDraft, setSessionDraft] = useState(15);
  const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
  const [pinErrors, setPinErrors] = useState<Partial<Record<'currentPin' | 'newPin' | 'confirmPin', string>>>({});
  const [changingPin, setChangingPin] = useState(false);
  const [staff, setStaff] = useState<User[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<User | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);

  const isOwner = user?.role === 'owner';

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest<SettingsResponse>('/settings', { admin: true });
      setProfile(response.settings);
      setSessionDraft(response.settings.adminSessionMinutes);
      setPinIsDefault(Boolean(response.pinIsDefault));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load business settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStaff = useCallback(async () => {
    setStaffLoading(true);
    setStaffError('');
    try {
      const response = await apiRequest<{ staff: User[] }>('/staff', { admin: true });
      setStaff(response.staff);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not load the team.');
    } finally {
      setStaffLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOwner) return;
    void loadSettings();
    void loadStaff();
  }, [isOwner, loadSettings, loadStaff]);

  if (!isOwner) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-rose-200 bg-white px-6 py-14 text-center shadow-card">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-extrabold text-ink-900">Owner-only settings</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          Business profile, security PIN, team access and backups can only be managed by the owner account.
        </p>
      </div>
    );
  }

  const setProfileField = <K extends keyof SettingsPayload>(key: K, value: SettingsPayload[K]) => {
    setProfile((current) => (current ? { ...current, [key]: value } : current));
  };

  const saveProfile = async () => {
    if (!profile) return;
    if (!profile.businessName.trim()) {
      toast('Business name is required', { tone: 'error' });
      return;
    }
    setSavingProfile(true);
    try {
      const body = {
        businessName: profile.businessName.trim(),
        businessAddress: profile.businessAddress.trim(),
        businessPhone: profile.businessPhone.trim(),
        businessEmail: profile.businessEmail.trim(),
        currency: profile.currency,
        receiptFooter: profile.receiptFooter.trim(),
      };
      const response = await apiRequest<SettingsResponse>('/settings', { method: 'PATCH', body, admin: true });
      setProfile(response.settings);
      updateSettings(toBusinessSettings(response.settings));
      toast('Business profile saved', { message: 'Receipts and reports now use the new details.', tone: 'success' });
    } catch (err) {
      toast('Could not save the profile', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const saveSession = async () => {
    if (sessionDraft < 5 || sessionDraft > 60) {
      toast('Choose an auto-lock window between 5 and 60 minutes', { tone: 'error' });
      return;
    }
    setSavingSession(true);
    try {
      const response = await apiRequest<SettingsResponse>('/settings', {
        method: 'PATCH',
        body: { adminSessionMinutes: sessionDraft },
        admin: true,
      });
      setProfile(response.settings);
      updateSettings(toBusinessSettings(response.settings));
      toast('Auto-lock updated', {
        message: `Owner mode will lock after ${response.settings.adminSessionMinutes} minutes of inactivity.`,
        tone: 'success',
      });
    } catch (err) {
      toast('Could not update the auto-lock window', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSavingSession(false);
    }
  };

  const changePin = async () => {
    const next: Partial<Record<'currentPin' | 'newPin' | 'confirmPin', string>> = {};
    if (!/^\d{4}$/.test(pinForm.currentPin)) next.currentPin = 'Enter your current 4-digit PIN';
    if (!/^\d{4}$/.test(pinForm.newPin)) next.newPin = 'Choose a 4-digit PIN';
    if (pinForm.confirmPin !== pinForm.newPin) next.confirmPin = 'PINs do not match';
    if (pinForm.currentPin && pinForm.currentPin === pinForm.newPin) next.newPin = 'Choose a different PIN';
    setPinErrors(next);
    if (Object.keys(next).length) return;

    setChangingPin(true);
    try {
      await apiRequest('/auth/admin/change-pin', {
        method: 'POST',
        body: { currentPin: pinForm.currentPin, newPin: pinForm.newPin },
        admin: true,
      });
      setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
      setPinIsDefault(false);
      toast('Owner PIN updated', {
        message: 'All existing owner unlocks were revoked. Enter the new PIN to continue.',
        tone: 'success',
      });
      lockAdmin(undefined, true);
    } catch (err) {
      setPinErrors({ currentPin: err instanceof Error ? err.message : 'Could not update the PIN' });
    } finally {
      setChangingPin(false);
    }
  };

  const toggleStaff = async () => {
    if (!statusTarget) return;
    setStatusSaving(true);
    try {
      const response = await apiRequest<{ staff: User }>(`/staff/${statusTarget.id}`, {
        method: 'PATCH',
        body: { active: !statusTarget.active },
        admin: true,
      });
      setStaff((current) => current.map((item) => (item.id === response.staff.id ? response.staff : item)));
      toast(response.staff.active ? 'Access restored' : 'Access suspended', {
        message: `${response.staff.name} ${response.staff.active ? 'can sign in again.' : 'can no longer sign in.'}`,
        tone: 'success',
      });
      setStatusTarget(null);
    } catch (err) {
      toast('Could not update access', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setStatusSaving(false);
    }
  };

  const backup = async () => {
    setBackupLoading(true);
    try {
      await downloadBackup();
      toast('Backup downloaded', { message: 'A full JSON export of the business data is in your downloads.', tone: 'success' });
    } catch (err) {
      toast('Backup failed', { message: err instanceof Error ? err.message : undefined, tone: 'error' });
    } finally {
      setBackupLoading(false);
    }
  };

  const activeStaff = staff.filter((member) => member.active).length;
  const managers = staff.filter((member) => member.role === 'manager').length;

  return (
    <AdminGate title="Settings">
      <div className="mb-5">
        <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Workspace settings</h2>
        <p className="mt-0.5 text-[13px] text-ink-500">
          Business identity, owner security, team access and data export — changes apply immediately.
        </p>
      </div>

      <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm no-scrollbar">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'flex min-w-[132px] flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition sm:min-w-0',
                tab === item.id ? 'bg-ink-900 text-white shadow-sm' : 'text-ink-500 hover:bg-slate-100 hover:text-ink-900',
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', tab === item.id ? 'text-brand-300' : 'text-ink-300')} />
              <span className="min-w-0">
                <span className="block text-[12.5px] font-bold leading-tight">{item.label}</span>
                <span
                  className={cn(
                    'mt-0.5 hidden truncate text-[9.5px] sm:block',
                    tab === item.id ? 'text-slate-400' : 'text-ink-300',
                  )}
                >
                  {item.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {error ? (
        <Card>
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title="Settings unavailable"
            description={error}
            action={<Button onClick={() => void loadSettings()}>Try again</Button>}
          />
        </Card>
      ) : loading || !profile ? (
        <PageLoader label="Loading workspace settings…" />
      ) : (
        <>
          {tab === 'business' ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-bold text-ink-900">Business profile</h3>
                    <p className="mt-0.5 text-[11.5px] text-ink-400">Shown on receipts, reports and the workspace header.</p>
                  </div>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Building2 className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="Business name" required className="sm:col-span-2">
                    <Input
                      value={profile.businessName}
                      onChange={(event) => setProfileField('businessName', event.target.value)}
                      placeholder="e.g. Ada Fresh Mart"
                    />
                  </Field>
                  <Field label="Phone" className="sm:col-span-1">
                    <Input
                      value={profile.businessPhone}
                      onChange={(event) => setProfileField('businessPhone', event.target.value)}
                      placeholder="+234 801 234 5678"
                      inputMode="tel"
                    />
                  </Field>
                  <Field label="Email" className="sm:col-span-1">
                    <Input
                      type="email"
                      value={profile.businessEmail}
                      onChange={(event) => setProfileField('businessEmail', event.target.value)}
                      placeholder="hello@business.com"
                    />
                  </Field>
                  <Field label="Address" className="sm:col-span-2">
                    <Input
                      value={profile.businessAddress}
                      onChange={(event) => setProfileField('businessAddress', event.target.value)}
                      placeholder="Shop address printed on receipts"
                    />
                  </Field>
                  <Field label="Currency" hint="Applied to all prices, reports and receipts">
                    <Select
                      value={profile.currency}
                      onChange={(event) => setProfileField('currency', event.target.value)}
                    >
                      {CURRENCIES.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Receipt footer" hint="A thank-you note or return policy">
                    <Input
                      value={profile.receiptFooter}
                      onChange={(event) => setProfileField('receiptFooter', event.target.value)}
                      placeholder="Thank you for shopping with us."
                    />
                  </Field>
                </div>
                <div className="mt-5 flex justify-end">
                  <Button onClick={() => void saveProfile()} loading={savingProfile} leftIcon={<Save className="h-4 w-4" />}>
                    Save profile
                  </Button>
                </div>
              </Card>

              <div className="space-y-3">
                <Card className="p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-400">Live preview</p>
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4">
                    <p className="text-[13px] font-extrabold uppercase tracking-tight text-ink-900">
                      {profile.businessName || 'Business name'}
                    </p>
                    {profile.businessAddress ? (
                      <p className="mt-1 text-[10.5px] leading-snug text-ink-500">{profile.businessAddress}</p>
                    ) : null}
                    {profile.businessPhone ? <p className="text-[10.5px] text-ink-500">{profile.businessPhone}</p> : null}
                    {profile.businessEmail ? <p className="text-[10.5px] text-ink-500">{profile.businessEmail}</p> : null}
                    <div className="receipt-divider my-3" />
                    <p className="text-center text-[9px] leading-relaxed text-ink-400">
                      {profile.receiptFooter || 'Thank you for your business.'}
                    </p>
                  </div>
                  <p className="mt-2.5 text-[10px] leading-relaxed text-ink-300">
                    Prices display as {currency} with exactly two decimal places. Amounts remain stored as integer minor
                    units.
                  </p>
                </Card>
                <Card className="p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-400">Owner note</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">
                    Business details are visible to every signed-in employee on receipts. Cost prices and margins stay
                    hidden until owner mode is unlocked.
                  </p>
                </Card>
              </div>
            </div>
          ) : null}

          {tab === 'security' ? (
            <div className="grid gap-5 xl:grid-cols-2">
              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-bold text-ink-900">Owner PIN</h3>
                    <p className="mt-0.5 text-[11.5px] text-ink-400">
                      Protects costs, margins, expenses and analytics. Changing it signs out every owner view.
                    </p>
                  </div>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink-900 text-brand-300">
                    <KeyRound className="h-[18px] w-[18px]" />
                  </span>
                </div>

                {pinIsDefault ? (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    You are still using the demo PIN. Set a private PIN before going live.
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[11.5px] font-medium text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Custom owner PIN is active.
                  </div>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      { key: 'currentPin', label: 'Current PIN' },
                      { key: 'newPin', label: 'New PIN' },
                      { key: 'confirmPin', label: 'Confirm PIN' },
                    ] as const
                  ).map((item) => (
                    <Field key={item.key} label={item.label} error={pinErrors[item.key]}>
                      <Input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinForm[item.key]}
                        onChange={(event) => {
                          const digits = event.target.value.replace(/\D/g, '').slice(0, 4);
                          setPinForm((current) => ({ ...current, [item.key]: digits }));
                          setPinErrors((current) => ({ ...current, [item.key]: undefined }));
                        }}
                        placeholder="••••"
                        className="text-center text-lg font-bold tracking-[0.3em]"
                      />
                    </Field>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10.5px] text-ink-300">Avoid repeated digits or 1234.</p>
                  <Button onClick={() => void changePin()} loading={changingPin} leftIcon={<ShieldCheck className="h-4 w-4" />}>
                    Update PIN
                  </Button>
                </div>
              </Card>

              <div className="space-y-5">
                <Card className="p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-bold text-ink-900">Auto-lock window</h3>
                      <p className="mt-0.5 text-[11.5px] text-ink-400">
                        Owner mode locks after this much inactivity. Current session: {sessionMinutes} minutes.
                      </p>
                    </div>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-ink-500">
                      <Lock className="h-[18px] w-[18px]" />
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-end gap-2">
                    <Field label="Minutes of inactivity" className="w-[170px]">
                      <Input
                        type="number"
                        min={5}
                        max={60}
                        value={sessionDraft}
                        onChange={(event) => setSessionDraft(Number(event.target.value) || 0)}
                      />
                    </Field>
                    <Button variant="secondary" onClick={() => void saveSession()} loading={savingSession}>
                      Save
                    </Button>
                  </div>
                  <div className="mt-3 flex gap-1.5">
                    {[5, 10, 15, 30].map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        onClick={() => setSessionDraft(minutes)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition',
                          sessionDraft === minutes
                            ? 'border-ink-900 bg-ink-900 text-white'
                            : 'border-slate-200 text-ink-500 hover:bg-slate-50',
                        )}
                      >
                        {minutes}m
                      </button>
                    ))}
                  </div>
                </Card>

                <Card className="p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-400">Security model</p>
                  <ul className="mt-2.5 space-y-2 text-[11.5px] leading-relaxed text-ink-500">
                    {[
                      'Every admin API call requires a short-lived PIN token.',
                      'Changing the PIN revokes all previously issued owner tokens.',
                      'Idle activity is monitored; moving or typing extends the session.',
                      'Cashier logins never receive cost or margin fields from the API.',
                    ].map((line) => (
                      <li key={line} className="flex gap-2">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                        {line}
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            </div>
          ) : null}

          {tab === 'team' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Card className="p-4">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-400">Team members</p>
                  <p className="mt-1 text-[22px] font-extrabold text-ink-900">{staff.length}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-400">Active accounts</p>
                  <p className="mt-1 text-[22px] font-extrabold text-emerald-700">{activeStaff}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-400">Managers</p>
                  <p className="mt-1 text-[22px] font-extrabold text-sky-700">{managers}</p>
                </Card>
              </div>

              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                  <div>
                    <h3 className="text-[14px] font-bold text-ink-900">Team access</h3>
                    <p className="mt-0.5 text-[11px] text-ink-400">
                      Cashiers ring sales only. Managers unlock analytics but cannot edit settings or staff.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingStaff(null);
                      setStaffModalOpen(true);
                    }}
                    leftIcon={<Plus className="h-4 w-4" />}
                  >
                    Add member
                  </Button>
                </div>

                {staffError ? (
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="Team unavailable"
                    description={staffError}
                    action={<Button onClick={() => void loadStaff()}>Try again</Button>}
                  />
                ) : staffLoading ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-ink-400">
                    <Spinner /> Loading team…
                  </div>
                ) : staff.length === 0 ? (
                  <EmptyState icon={<Users className="h-5 w-5" />} title="No team members yet" />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {staff.map((member) => (
                      <li key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
                        <UserAvatar name={member.name} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[13px] font-bold text-ink-900">{member.name}</p>
                            <RoleBadge role={member.role} />
                            {!member.active ? <span className="text-[10px] font-bold uppercase text-rose-500">Suspended</span> : null}
                            {member.id === user?.id ? <span className="text-[10px] font-medium text-ink-300">you</span> : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-400">
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3 w-3" /> {member.email}
                            </span>
                            {member.phone ? (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" /> {member.phone}
                              </span>
                            ) : null}
                            <span>{member.staffCode}</span>
                            <span>Last seen {timeAgo(member.lastLoginAt)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStaff(member);
                              setStaffModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-slate-100 hover:text-ink-900"
                            aria-label={`Edit ${member.name}`}
                            title="Edit or reset password"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {member.role !== 'owner' && member.id !== user?.id ? (
                            <button
                              type="button"
                              onClick={() => setStatusTarget(member)}
                              className={cn(
                                'rounded-lg p-1.5 transition',
                                member.active
                                  ? 'text-ink-300 hover:bg-rose-50 hover:text-rose-500'
                                  : 'text-emerald-500 hover:bg-emerald-50 hover:text-emerald-700',
                              )}
                              aria-label={member.active ? `Suspend ${member.name}` : `Restore ${member.name}`}
                              title={member.active ? 'Suspend access' : 'Restore access'}
                            >
                              {member.active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="p-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-400">Role permissions</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {[
                    { role: 'Owner', text: 'Everything, including settings, team and financial reports.' },
                    { role: 'Manager', text: 'POS, inventory, expenses and analytics after PIN unlock.' },
                    { role: 'Cashier', text: 'POS sales, receipts and offline queue only. No cost data.' },
                  ].map((item) => (
                    <div key={item.role} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                      <p className="text-[12px] font-bold text-ink-900">{item.role}</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-400">{item.text}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          ) : null}

          {tab === 'data' ? (
            <div className="grid gap-5 xl:grid-cols-2">
              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-bold text-ink-900">Download a full backup</h3>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-400">
                      Export products, sales, line items, expenses, stock movements, users and settings as structured
                      JSON. The owner PIN hash is excluded.
                    </p>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <DatabaseBackup className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-ink-500">Format</span>
                    <span className="font-bold text-ink-900">JSON · version 1</span>
                  </p>
                  <p className="mt-1 flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-ink-500">Currency</span>
                    <span className="font-bold text-ink-900">{profile.currency}</span>
                  </p>
                  <p className="mt-1 flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-ink-500">Business</span>
                    <span className="max-w-[60%] truncate font-bold text-ink-900">{profile.businessName}</span>
                  </p>
                </div>
                <Button
                  className="mt-4"
                  onClick={() => void backup()}
                  loading={backupLoading}
                  leftIcon={<Download className="h-4 w-4" />}
                >
                  Download backup
                </Button>
              </Card>

              <div className="space-y-5">
                <Card className="p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-400">System</p>
                  <dl className="mt-3 space-y-2.5 text-[11.5px]">
                    <div className="flex items-center justify-between">
                      <dt className="text-ink-500">Data store</dt>
                      <dd className="font-semibold text-ink-900">Local SQLite (WAL)</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-ink-500">Money precision</dt>
                      <dd className="font-semibold text-ink-900">Integer minor units</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-ink-500">Owner session</dt>
                      <dd className="font-semibold text-ink-900">{profile.adminSessionMinutes} minutes</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-ink-500">Workspace created</dt>
                      <dd className="font-semibold text-ink-900">{formatDate(user?.createdAt)}</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-[10px] leading-relaxed text-ink-300">
                    Back up regularly. The JSON export is portable and can be archived off-device.
                  </p>
                </Card>

                <Card className="border-amber-200 p-5">
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-amber-700">
                    <Lock className="h-3.5 w-3.5" /> Owner session
                  </p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">
                    Lock owner mode now to hide costs and analytics without signing out of the POS.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => lockAdmin('Owner view locked')}>
                      Lock owner view
                    </Button>
                    <Button variant="ghost" size="sm" onClick={logout} className="text-rose-600 hover:bg-rose-50">
                      Sign out
                    </Button>
                  </div>
                </Card>
              </div>
            </div>
          ) : null}
        </>
      )}

      <StaffFormModal
        open={staffModalOpen}
        staff={editingStaff}
        onClose={() => setStaffModalOpen(false)}
        onSaved={(saved) => {
          setStaffModalOpen(false);
          setStaff((current) => {
            const exists = current.some((member) => member.id === saved.id);
            return exists ? current.map((member) => (member.id === saved.id ? saved : member)) : [...current, saved];
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => void toggleStaff()}
        loading={statusSaving}
        tone={statusTarget?.active ? 'danger' : 'primary'}
        title={statusTarget?.active ? 'Suspend this account?' : 'Restore this account?'}
        description={
          statusTarget?.active
            ? `${statusTarget?.name} will be signed out and blocked from logging in until restored.`
            : `${statusTarget?.name} will be able to sign in and use their assigned role again.`
        }
        confirmLabel={statusTarget?.active ? 'Suspend access' : 'Restore access'}
      />
    </AdminGate>
  );
}
