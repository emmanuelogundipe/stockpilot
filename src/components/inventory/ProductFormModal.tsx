import { useEffect, useState } from 'react';
import { Calculator, Loader2, Sparkles } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import { minorToInput, parseAmountToMinor, formatPercent } from '../../lib/money';
import { useMoney } from '../../hooks/useMoney';
import { cn } from '../../lib/cn';
import type { Product } from '../../types';
import { Button } from '../ui/Button';
import { Field, Input } from '../ui/Field';
import { Modal } from '../ui/Modal';

interface FormState {
  name: string;
  sku: string;
  category: string;
  barcode: string;
  unit: string;
  cost: string;
  price: string;
  reorderLevel: string;
  quantity: string;
}

const EMPTY: FormState = {
  name: '',
  sku: '',
  category: '',
  barcode: '',
  unit: 'unit',
  cost: '',
  price: '',
  reorderLevel: '10',
  quantity: '0',
};

export function ProductFormModal({
  open,
  onClose,
  product,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  categories: string[];
  onSaved: (product: Product) => void;
}) {
  const { money } = useMoney();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setApiError('');
    setErrors({});
    setSaving(false);
    if (product) {
      setForm({
        name: product.name,
        sku: product.sku,
        category: product.category,
        barcode: product.barcode || '',
        unit: product.unit,
        cost: minorToInput(product.costCents),
        price: minorToInput(product.priceCents),
        reorderLevel: String(product.reorderLevel),
        quantity: String(product.quantity),
      });
    } else {
      setForm(EMPTY);
    }
  }, [open, product]);

  const set = (key: keyof FormState) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const costCents = parseAmountToMinor(form.cost);
  const priceCents = parseAmountToMinor(form.price);
  const marginCents = priceCents - costCents;
  const marginPct = pricePct(priceCents, costCents);

  const submit = async () => {
    const nextErrors: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) nextErrors.name = 'Give the product a name';
    if (!form.sku.trim()) nextErrors.sku = 'A unique SKU is required';
    if (!form.category.trim()) nextErrors.category = 'Pick or type a category';
    if (form.cost === '' || costCents < 0) nextErrors.cost = 'Enter a valid cost price';
    if (form.price === '' || priceCents < 0) nextErrors.price = 'Enter a valid selling price';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setApiError('');
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        sku: form.sku.trim().toUpperCase(),
        category: form.category.trim(),
        barcode: form.barcode.trim() || null,
        unit: form.unit.trim() || 'unit',
        costCents,
        priceCents,
        reorderLevel: Math.max(0, Math.round(Number(form.reorderLevel) || 0)),
      };
      if (!product) body.quantity = Math.max(0, Math.round(Number(form.quantity) || 0));

      const response = await apiRequest<{ product: Product }>(
        product ? `/products/${product.id}` : '/products',
        { method: product ? 'PATCH' : 'POST', body, admin: true },
      );
      onSaved(response.product);
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not save the product. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? 'Edit product' : 'Add a product'}
      subtitle={product ? `${product.sku} · ${product.name}` : 'Create a catalogue item and its opening stock'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {product ? 'Save changes' : 'Create product'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product name" required error={errors.name} className="sm:col-span-2">
          <Input
            value={form.name}
            onChange={(event) => set('name')(event.target.value)}
            placeholder="e.g. Coca-Cola 50cl"
            invalid={Boolean(errors.name)}
            autoFocus
          />
        </Field>
        <Field label="SKU" required error={errors.sku} hint="Uppercase code used at the till and for barcode lookup">
          <Input
            value={form.sku}
            onChange={(event) => set('sku')(event.target.value)}
            placeholder="BEV-001"
            invalid={Boolean(errors.sku)}
            className="font-mono"
          />
        </Field>
        <Field label="Barcode" hint="Optional EAN/UPC for scanner input">
          <Input
            value={form.barcode}
            onChange={(event) => set('barcode')(event.target.value)}
            placeholder="6151100000000"
            className="font-mono"
          />
        </Field>
        <Field label="Category" required error={errors.category}>
          <Input
            value={form.category}
            onChange={(event) => set('category')(event.target.value)}
            placeholder="Beverages"
            list="product-categories"
            invalid={Boolean(errors.category)}
          />
          <datalist id="product-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>
        <Field label="Unit" hint="bottle, pack, bag, crate…">
          <Input value={form.unit} onChange={(event) => set('unit')(event.target.value)} placeholder="unit" />
        </Field>
        <Field label="Cost price (stock entry)" required error={errors.cost} hint="Owner-only data — used for COGS and margins">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">₦</span>
            <Input
              inputMode="decimal"
              value={form.cost}
              onChange={(event) => set('cost')(event.target.value)}
              placeholder="0.00"
              className="pl-8 text-right font-semibold"
              invalid={Boolean(errors.cost)}
            />
          </div>
        </Field>
        <Field label="Selling price" required error={errors.price} hint="What the customer pays per unit">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">₦</span>
            <Input
              inputMode="decimal"
              value={form.price}
              onChange={(event) => set('price')(event.target.value)}
              placeholder="0.00"
              className="pl-8 text-right font-semibold"
              invalid={Boolean(errors.price)}
            />
          </div>
        </Field>
        <Field
          label="Reorder alert level"
          hint="Low-stock badge appears at or below this quantity"
        >
          <Input
            inputMode="numeric"
            value={form.reorderLevel}
            onChange={(event) => set('reorderLevel')(event.target.value.replace(/[^\d]/g, ''))}
            placeholder="10"
          />
        </Field>
        {!product ? (
          <Field label="Opening stock" hint="Recorded as the initial stock movement">
            <Input
              inputMode="numeric"
              value={form.quantity}
              onChange={(event) => set('quantity')(event.target.value.replace(/[^\d]/g, ''))}
              placeholder="0"
            />
          </Field>
        ) : (
          <Field label="Current stock" hint="Use Adjust stock to change quantities with an audit trail">
            <div className="flex h-[42px] items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5">
              <span className="text-sm font-bold text-ink-900">
                {product.quantity} {product.unit}
                {product.quantity === 1 ? '' : 's'}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wide text-ink-400">Read only</span>
            </div>
          </Field>
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
          <Calculator className="h-3.5 w-3.5 text-ink-400" />
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Live margin preview</p>
        </div>
        <div className="grid grid-cols-3 divide-x divide-slate-200">
          <div className="px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Profit / unit</p>
            <p className={cn('mt-0.5 text-[15px] font-extrabold', marginCents >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
              {money(marginCents)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Margin</p>
            <p className={cn('mt-0.5 text-[15px] font-extrabold', marginPct >= 0 ? 'text-ink-900' : 'text-rose-600')}>
              {formatPercent(marginPct)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Stock value</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-ink-900">
              {money(costCents * Math.max(0, Number(product?.quantity ?? form.quantity) || 0))}
            </p>
          </div>
        </div>
      </div>

      {marginCents < 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
          <Sparkles className="h-3.5 w-3.5" /> This product is priced below cost. Sales will reduce net profit.
        </p>
      ) : null}

      {apiError ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
          {apiError}
        </div>
      ) : null}

      {saving ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400">
          <Loader2 className="h-3 w-3 animate-spin" /> Saving product…
        </p>
      ) : null}

    </Modal>
  );
}

function pricePct(priceCents: number, costCents: number) {
  if (!priceCents) return 0;
  return ((priceCents - costCents) / priceCents) * 100;
}
