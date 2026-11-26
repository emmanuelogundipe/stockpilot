import { useEffect, useMemo, useState } from 'react';
import { Banknote, CloudOff, CreditCard, Landmark, LockKeyhole } from 'lucide-react';
import { useMoney } from '../../hooks/useMoney';
import { cn } from '../../lib/cn';
import { minorToInput, parseAmountToMinor } from '../../lib/money';
import type { PaymentMethod } from '../../types';
import { Button } from '../ui/Button';
import { Field, Input } from '../ui/Field';
import { Modal } from '../ui/Modal';

const METHODS: { value: PaymentMethod; label: string; description: string; icon: typeof Banknote }[] = [
  { value: 'cash', label: 'Cash', description: 'Notes & coins', icon: Banknote },
  { value: 'transfer', label: 'Bank Transfer', description: 'Mobile or online', icon: Landmark },
  { value: 'card', label: 'Card', description: 'POS terminal', icon: CreditCard },
];

export function PaymentModal({
  open,
  onClose,
  subtotalCents,
  discountCents,
  totalCents,
  itemCount,
  online,
  pendingCount,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  itemCount: number;
  online: boolean;
  pendingCount: number;
  onConfirm: (details: {
    paymentMethod: PaymentMethod;
    customerName?: string;
    note?: string;
    tenderedCents?: number;
    changeCents?: number;
  }) => Promise<void>;
}) {
  const { money } = useMoney();
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [tendered, setTendered] = useState('');
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMethod('cash');
    setTendered('');
    setCustomer('');
    setNote('');
    setError('');
    setLoading(false);
  }, [open]);

  const tenderedCents = parseAmountToMinor(tendered);
  const changeCents = tenderedCents - totalCents;
  const cashInsufficient = method === 'cash' && tendered !== '' && tenderedCents < totalCents;

  const quickAmounts = useMemo(() => {
    const candidates = [
      totalCents,
      Math.ceil(totalCents / 100_000) * 100_000,
      Math.ceil(totalCents / 500_000) * 500_000,
      Math.ceil(totalCents / 1_000_000) * 1_000_000,
    ].filter((amount, index, list) => amount > 0 && list.indexOf(amount) === index);
    return candidates.slice(0, 3);
  }, [totalCents]);

  const confirm = async () => {
    if (loading) return;
    if (method === 'cash') {
      if (!tendered) {
        setError('Enter the amount of cash received.');
        return;
      }
      if (tenderedCents < totalCents) {
        setError('Cash received is less than the sale total.');
        return;
      }
    }
    setError('');
    setLoading(true);
    try {
      await onConfirm({
        paymentMethod: method,
        customerName: customer.trim() || undefined,
        note: note.trim() || undefined,
        tenderedCents: method === 'cash' ? tenderedCents : undefined,
        changeCents: method === 'cash' ? changeCents : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete this sale. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Take payment"
      subtitle={`${itemCount} item${itemCount === 1 ? '' : 's'} · ${money(totalCents)} due`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            size="lg"
            onClick={() => void confirm()}
            loading={loading}
            disabled={cashInsufficient}
            leftIcon={!online ? <CloudOff className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
          >
            {online ? `Charge ${money(totalCents)}` : `Queue sale · ${money(totalCents)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Amount due</p>
          <p className="mt-0.5 text-[24px] font-extrabold tracking-tight text-ink-900">{money(totalCents)}</p>
        </div>
        <div className="text-right text-[11px] text-ink-500">
          <p>Subtotal {money(subtotalCents)}</p>
          {discountCents > 0 ? <p className="text-emerald-700">Discount −{money(discountCents)}</p> : null}
        </div>
      </div>

      {!online ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-800">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You are offline. This sale will be signed and saved on this device, then synced automatically
            {pendingCount > 0 ? ` (${pendingCount} already queued)` : ''}.
          </span>
        </div>
      ) : null}

      <div className="mt-5">
        <p className="label">Payment method</p>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((item) => {
            const Icon = item.icon;
            const active = method === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setMethod(item.value);
                  setError('');
                }}
                className={cn(
                  'flex flex-col items-start gap-2 rounded-xl border-2 px-3 py-3 text-left transition',
                  active
                    ? 'border-brand-500 bg-brand-50/60 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                )}
                aria-pressed={active}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg',
                    active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-ink-500',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-[12.5px] font-bold text-ink-900">{item.label}</span>
                  <span className="block text-[10px] text-ink-400">{item.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {method === 'cash' ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Cash received" required>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">
                ₦
              </span>
              <Input
                inputMode="decimal"
                placeholder={minorToInput(totalCents)}
                value={tendered}
                onChange={(event) => {
                  setTendered(event.target.value);
                  setError('');
                }}
                className="pl-8 text-right text-[17px] font-bold"
                autoFocus
              />
            </div>
          </Field>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Change due</p>
            <p
              className={cn(
                'mt-0.5 text-[20px] font-extrabold tracking-tight',
                changeCents >= 0 ? 'text-emerald-700' : 'text-rose-500',
              )}
            >
              {money(Math.max(changeCents, 0))}
            </p>
            {cashInsufficient ? (
              <p className="text-[10px] font-semibold text-rose-500">
                Short by {money(totalCents - tenderedCents)}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1.5 sm:col-span-2">
            {quickAmounts.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => {
                  setTendered(minorToInput(amount));
                  setError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-600 transition hover:border-brand-300 hover:bg-brand-50"
              >
                {amount === totalCents ? 'Exact' : money(amount)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12px] leading-relaxed text-ink-500">
          Confirm once the {method === 'transfer' ? 'bank transfer has cleared' : 'card payment is approved'} on your
          terminal. Stock is deducted immediately.
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Customer name" hint="Optional — appears on the receipt">
          <Input value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="Walk-in customer" />
        </Field>
        <Field label="Note" hint="Optional internal reference">
          <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Office order" />
        </Field>
      </div>

      {error ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}
