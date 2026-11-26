import { useEffect, useState } from 'react';
import { useMoney } from '../../hooks/useMoney';
import { apiRequest } from '../../lib/api';
import { todayISO } from '../../lib/dates';
import { minorToInput, parseAmountToMinor } from '../../lib/money';
import type { Expense } from '../../types';
import { Button } from '../ui/Button';
import { Field, Input, Select, Textarea } from '../ui/Field';
import { Modal } from '../ui/Modal';

interface FormState {
  description: string;
  category: string;
  amount: string;
  expenseDate: string;
  notes: string;
}

export function ExpenseFormModal({
  open,
  onClose,
  expense,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  expense: Expense | null;
  categories: string[];
  onSaved: (expense: Expense) => void;
}) {
  const { money } = useMoney();
  const [form, setForm] = useState<FormState>({
    description: '',
    category: categories[0] || 'Utilities',
    amount: '',
    expenseDate: todayISO(),
    notes: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setApiError('');
    setSaving(false);
    if (expense) {
      setForm({
        description: expense.description,
        category: expense.category,
        amount: minorToInput(expense.amountCents),
        expenseDate: expense.expenseDate,
        notes: expense.notes || '',
      });
    } else {
      setForm({
        description: '',
        category: categories[0] || 'Utilities',
        amount: '',
        expenseDate: todayISO(),
        notes: '',
      });
    }
  }, [open, expense, categories]);

  const set = (key: keyof FormState) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const amountCents = parseAmountToMinor(form.amount);

  const submit = async () => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.description.trim()) next.description = 'Describe the expense';
    if (!form.category.trim()) next.category = 'Choose a category';
    if (!form.amount || amountCents <= 0) next.amount = 'Enter an amount greater than zero';
    if (!form.expenseDate) next.expenseDate = 'Choose the date the cost was incurred';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setApiError('');
    try {
      const body = {
        description: form.description.trim(),
        category: form.category.trim(),
        amountCents,
        expenseDate: form.expenseDate,
        notes: form.notes.trim() || null,
      };
      const response = await apiRequest<{ expense: Expense }>(
        expense ? `/expenses/${expense.id}` : '/expenses',
        { method: expense ? 'PATCH' : 'POST', body, admin: true },
      );
      onSaved(response.expense);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not save the expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={expense ? 'Edit expense' : 'Record an expense'}
      subtitle={expense ? 'Update the operational cost entry' : 'Track rent, utilities, salaries, shipping and more'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {expense ? 'Save changes' : 'Record expense'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Description" required error={errors.description} className="sm:col-span-2">
          <Input
            value={form.description}
            onChange={(event) => set('description')(event.target.value)}
            placeholder="e.g. November shop rent"
            invalid={Boolean(errors.description)}
            autoFocus
          />
        </Field>
        <Field label="Category" required error={errors.category}>
          <Select value={form.category} onChange={(event) => set('category')(event.target.value)}>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" required error={errors.amount}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">₦</span>
            <Input
              inputMode="decimal"
              value={form.amount}
              onChange={(event) => set('amount')(event.target.value)}
              placeholder="0.00"
              className="pl-8 text-right font-semibold"
              invalid={Boolean(errors.amount)}
            />
          </div>
        </Field>
        <Field label="Date incurred" required error={errors.expenseDate}>
          <Input
            type="date"
            value={form.expenseDate}
            max={todayISO()}
            onChange={(event) => set('expenseDate')(event.target.value)}
            invalid={Boolean(errors.expenseDate)}
          />
        </Field>
        <Field label="Notes" hint="Optional reference or invoice number" className="sm:col-span-2">
          <Textarea
            value={form.notes}
            onChange={(event) => set('notes')(event.target.value)}
            placeholder="e.g. Paid by transfer — INV-8821"
            className="min-h-[76px]"
          />
        </Field>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Expense impact</span>
          <span className="text-[15px] font-extrabold text-ink-900">−{money(amountCents)}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
          This amount is deducted from gross profit in the selected reporting period. Net profit = revenue − COGS −
          expenses.
        </p>
      </div>

      {apiError ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
          {apiError}
        </div>
      ) : null}
    </Modal>
  );
}
