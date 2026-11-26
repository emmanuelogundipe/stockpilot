import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Minus, PackagePlus, Scale } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import { minorToInput, parseAmountToMinor } from '../../lib/money';
import { useMoney } from '../../hooks/useMoney';
import { cn } from '../../lib/cn';
import type { Product } from '../../types';
import { Button } from '../ui/Button';
import { Field, Input, Textarea } from '../ui/Field';
import { Modal } from '../ui/Modal';

export function StockAdjustModal({
  open,
  onClose,
  product,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  onSaved: (product: Product) => void;
}) {
  const { money } = useMoney();
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    setMode('add');
    setQuantity('');
    setUnitCost(minorToInput(product.costCents));
    setNote('');
    setError('');
    setSaving(false);
  }, [open, product]);

  const parsedQuantity = Math.max(0, Math.round(Number(quantity) || 0));
  const parsedCost = parseAmountToMinor(unitCost);

  const newQuantity = useMemo(() => {
    if (!product) return 0;
    return mode === 'add' ? product.quantity + parsedQuantity : parsedQuantity;
  }, [mode, parsedQuantity, product]);

  if (!product) return null;

  const submit = async () => {
    if (mode === 'add' && parsedQuantity <= 0) {
      setError('Enter the quantity received.');
      return;
    }
    if (mode === 'set' && quantity === '') {
      setError('Enter the corrected stock count.');
      return;
    }
    if (mode === 'set' && !note.trim()) {
      setError('Add a short reason for the correction (e.g. stock count variance).');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const response = await apiRequest<{ product: Product }>(`/products/${product.id}/stock`, {
        method: 'POST',
        admin: true,
        body: {
          mode,
          quantity: parsedQuantity,
          unitCostCents: parsedCost,
          note: note.trim() || undefined,
        },
      });
      onSaved(response.product);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update stock. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const delta = newQuantity - product.quantity;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'add' ? 'Receive stock' : 'Correct stock count'}
      subtitle={`${product.name} · ${product.sku}`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {mode === 'add' ? 'Add to stock' : 'Save correction'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('add');
            setQuantity('');
            setError('');
          }}
          className={cn(
            'flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-bold transition',
            mode === 'add' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
          )}
        >
          <PackagePlus className="h-4 w-4" /> Receive stock
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('set');
            setQuantity(String(product.quantity));
            setError('');
          }}
          className={cn(
            'flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-bold transition',
            mode === 'set' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
          )}
        >
          <Scale className="h-4 w-4" /> Correct count
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Current stock</p>
          <p className="mt-0.5 text-lg font-extrabold text-ink-900">
            {product.quantity} <span className="text-xs font-medium text-ink-400">{product.unit}s</span>
          </p>
        </div>
        <ArrowRight className="h-4 w-4 text-ink-300" />
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">After update</p>
          <p className={cn('mt-0.5 text-lg font-extrabold', delta < 0 ? 'text-amber-600' : 'text-emerald-700')}>
            {newQuantity} <span className="text-xs font-medium text-ink-400">{product.unit}s</span>
          </p>
        </div>
        <div
          className={cn(
            'flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-[12px] font-bold',
            delta === 0 ? 'bg-slate-200 text-ink-500' : delta > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
          )}
        >
          {delta > 0 ? `+${delta}` : delta === 0 ? '—' : delta}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field
          label={mode === 'add' ? 'Quantity received' : 'Corrected quantity'}
          required
          hint={mode === 'add' ? 'Units added to the shelf' : 'The actual number counted'}
        >
          <Input
            inputMode="numeric"
            value={quantity}
            onChange={(event) => {
              setQuantity(event.target.value.replace(/[^\d]/g, ''));
              setError('');
            }}
            placeholder={mode === 'add' ? 'e.g. 24' : 'e.g. 18'}
            autoFocus
          />
        </Field>
        <Field label="Unit cost price" hint="Updates margin calculations for future sales">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">₦</span>
            <Input
              inputMode="decimal"
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
              className="pl-8 text-right font-semibold"
            />
          </div>
        </Field>
      </div>

      <div className="mt-4">
        <Field
          label={mode === 'set' ? 'Reason for correction' : 'Note'}
          required={mode === 'set'}
          hint={mode === 'set' ? 'Kept in the stock audit trail' : 'Optional — e.g. supplier invoice number'}
        >
          <Textarea
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError('');
            }}
            placeholder={mode === 'set' ? 'Stock count variance after physical audit' : 'Received from Lekki Beverages — INV-2041'}
            className="min-h-[72px]"
          />
        </Field>
      </div>

      {mode === 'add' ? (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-2.5 text-[12px]">
          <span className="font-medium text-brand-800">Estimated restock cost</span>
          <span className="font-extrabold text-brand-900">{money(parsedCost * parsedQuantity)}</span>
        </div>
      ) : (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
          <Minus className="mt-0.5 h-3 w-3 shrink-0" />
          Corrections reduce or increase stock for shrinkage, damage or count errors. Every change is audit-logged.
        </p>
      )}

      {error ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}
