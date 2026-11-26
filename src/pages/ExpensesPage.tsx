import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useMoney } from '../hooks/useMoney';
import { apiRequest } from '../lib/api';
import { cn } from '../lib/cn';
import { toCsv, downloadCsv } from '../lib/csv';
import { currentTzOffset, formatDate, monthEndISO, toISODate } from '../lib/dates';
import { formatNumber, minorToInput } from '../lib/money';
import type { Expense } from '../types';
import { AdminGate } from '../components/layout/AdminGate';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select } from '../components/ui/Field';
import { StatCard } from '../components/ui/StatCard';
import { ExpenseFormModal } from '../components/expenses/ExpenseFormModal';

const FALLBACK_CATEGORIES = [
  'Rent',
  'Utilities',
  'Salaries',
  'Restock Shipping',
  'Marketing',
  'Internet',
  'Maintenance',
  'Other',
];

const BAR_COLORS = ['bg-brand-500', 'bg-sky-500', 'bg-amber-500', 'bg-violet-500', 'bg-rose-500', 'bg-teal-500', 'bg-slate-400'];

export function ExpensesPage() {
  const { toast } = useToast();
  const { money } = useMoney();
  const [cursor, setCursor] = useState(() => new Date());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<string[]>(FALLBACK_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const from = toISODate(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  const to = monthEndISO(cursor);
  const isCurrentMonth = cursor.getFullYear() === new Date().getFullYear() && cursor.getMonth() === new Date().getMonth();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ expenses: Expense[]; categories: string[] }>(
        `/expenses?from=${from}&to=${to}&tz=${currentTzOffset()}`,
        { admin: true },
      );
      setExpenses(data.expenses);
      if (data.categories?.length) setCategories([...new Set([...data.categories, ...FALLBACK_CATEGORIES])]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load expenses.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return expenses.filter((expense) => {
      if (category !== 'all' && expense.category !== category) return false;
      if (!term) return true;
      return (
        expense.description.toLowerCase().includes(term) ||
        (expense.notes || '').toLowerCase().includes(term) ||
        expense.category.toLowerCase().includes(term)
      );
    });
  }, [expenses, search, category]);

  const summary = useMemo(() => {
    const total = filtered.reduce((sum, expense) => sum + expense.amountCents, 0);
    const byCategory = new Map<string, { total: number; count: number }>();
    for (const expense of filtered) {
      const current = byCategory.get(expense.category) || { total: 0, count: 0 };
      current.total += expense.amountCents;
      current.count += 1;
      byCategory.set(expense.category, current);
    }
    const breakdown = [...byCategory.entries()]
      .map(([name, value]) => ({ name, ...value, share: total ? (value.total / total) * 100 : 0 }))
      .sort((a, b) => b.total - a.total);
    return { total, count: filtered.length, breakdown, average: filtered.length ? Math.round(total / filtered.length) : 0 };
  }, [filtered]);

  const shiftMonth = (delta: number) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/expenses/${deleteTarget.id}`, { method: 'DELETE', admin: true });
      toast('Expense deleted', { message: deleteTarget.description, tone: 'success' });
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toast('Could not delete expense', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const exportCsv = () => {
    const csv = toCsv(
      ['Date', 'Category', 'Description', 'Amount', 'Notes', 'Recorded by'],
      filtered.map((expense) => [
        expense.expenseDate,
        expense.category,
        expense.description,
        minorToInput(expense.amountCents),
        expense.notes || '',
        expense.createdByName || '',
      ]),
    );
    downloadCsv(`stockpilot-expenses-${from}-to-${to}.csv`, csv);
    toast('Expenses exported', { tone: 'success' });
  };

  return (
    <AdminGate title="Expenses">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Operating expenses</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            Every recorded cost feeds directly into net profit. {isCurrentMonth ? 'Showing the current month.' : 'Historical month view.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportCsv} leftIcon={<Download className="h-4 w-4" />}>
            Export
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Record expense
          </Button>
        </div>
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="rounded-lg p-1.5 text-ink-500 transition hover:bg-slate-100 hover:text-ink-900"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex min-w-[150px] items-center justify-center gap-1.5 px-2 text-[12.5px] font-bold text-ink-800">
            <CalendarDays className="h-3.5 w-3.5 text-ink-400" />
            {cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            disabled={isCurrentMonth}
            className="rounded-lg p-1.5 text-ink-500 transition hover:bg-slate-100 hover:text-ink-900 disabled:opacity-30"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {!isCurrentMonth ? (
            <button
              type="button"
              onClick={() => setCursor(new Date())}
              className="ml-1 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-bold text-ink-600 hover:bg-slate-200"
            >
              This month
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search expenses…"
              className="h-9 w-[190px] py-1.5 pl-8 text-[12.5px]"
            />
          </div>
          <Select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="h-9 w-[160px] py-1.5 text-[12.5px]"
            aria-label="Filter by expense category"
          >
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total expenses"
          value={money(summary.total)}
          icon={<TrendingDown className="h-5 w-5" />}
          accent="rose"
          hint={`${formatDate(from)} – ${formatDate(to)}`}
        />
        <StatCard
          label="Expense entries"
          value={formatNumber(summary.count)}
          icon={<ReceiptText className="h-5 w-5" />}
          accent="ink"
          hint={loading ? 'Refreshing…' : 'Filtered to your current view'}
        />
        <StatCard
          label="Largest category"
          value={summary.breakdown[0]?.name || '—'}
          icon={<Wallet className="h-5 w-5" />}
          accent="amber"
          hint={summary.breakdown[0] ? money(summary.breakdown[0].total) : 'No expenses in this month'}
        />
        <StatCard
          label="Average entry"
          value={money(summary.average)}
          icon={<ReceiptText className="h-5 w-5" />}
          accent="sky"
          hint="Mean value of the visible expense entries"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-[12.5px] font-bold text-ink-900">Expense log</p>
            <button
              type="button"
              onClick={() => void load()}
              className="text-[10.5px] font-semibold text-ink-400 hover:text-ink-800"
            >
              Refresh
            </button>
          </div>

          {error ? (
            <EmptyState
              icon={<ReceiptText className="h-5 w-5" />}
              title="Expenses unavailable"
              description={error}
              action={<Button onClick={() => void load()}>Try again</Button>}
            />
          ) : loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-5 w-5" />}
              title="No expenses recorded"
              description="Record rent, salaries, utilities or shipping to keep net profit accurate."
              action={
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Record expense
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="bg-slate-50/70">
                      <th className="table-head px-4 py-2.5">Date</th>
                      <th className="table-head px-4 py-2.5">Expense</th>
                      <th className="table-head px-4 py-2.5">Category</th>
                      <th className="table-head px-4 py-2.5 text-right">Amount</th>
                      <th className="table-head px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((expense) => (
                      <tr key={expense.id} className="transition hover:bg-slate-50/70">
                        <td className="table-cell whitespace-nowrap text-[12px] text-ink-500">
                          {formatDate(expense.expenseDate, { year: undefined })}
                        </td>
                        <td className="table-cell">
                          <p className="font-semibold text-ink-900">{expense.description}</p>
                          <p className="mt-0.5 text-[10.5px] text-ink-400">
                            {expense.notes ? expense.notes : `Recorded by ${expense.createdByName || 'staff'}`}
                          </p>
                        </td>
                        <td className="table-cell">
                          <Badge tone="neutral">{expense.category}</Badge>
                        </td>
                        <td className="table-cell text-right text-[13px] font-bold text-rose-600">
                          −{money(expense.amountCents)}
                        </td>
                        <td className="table-cell">
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(expense);
                                setFormOpen(true);
                              }}
                              className="rounded-lg p-1.5 text-ink-400 transition hover:bg-slate-100 hover:text-ink-800"
                              aria-label={`Edit ${expense.description}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(expense)}
                              className="rounded-lg p-1.5 text-ink-300 transition hover:bg-rose-50 hover:text-rose-500"
                              aria-label={`Delete ${expense.description}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-slate-100 md:hidden">
                {filtered.map((expense) => (
                  <li key={expense.id} className="flex items-start justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-bold text-ink-900">{expense.description}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{expense.category}</Badge>
                        <span className="text-[10px] text-ink-400">{formatDate(expense.expenseDate)}</span>
                      </div>
                      {expense.notes ? <p className="mt-1 text-[10.5px] text-ink-400">{expense.notes}</p> : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[13px] font-bold text-rose-600">−{money(expense.amountCents)}</p>
                      <div className="mt-1 flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(expense);
                            setFormOpen(true);
                          }}
                          className="rounded-md p-1 text-ink-400 hover:bg-slate-100"
                          aria-label="Edit expense"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(expense)}
                          className="rounded-md p-1 text-ink-300 hover:bg-rose-50 hover:text-rose-500"
                          aria-label="Delete expense"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card className="self-start p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[12.5px] font-bold text-ink-900">Category breakdown</p>
              <p className="text-[11px] text-ink-400">Where the money went this month</p>
            </div>
            <span className="rounded-lg bg-rose-50 px-2 py-1 text-[10.5px] font-bold text-rose-600">
              {summary.breakdown.length} categories
            </span>
          </div>

          {summary.breakdown.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-ink-400">No expenses in this period.</p>
          ) : (
            <div className="mt-4 space-y-3.5">
              {summary.breakdown.slice(0, 7).map((row, index) => (
                <div key={row.name}>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="flex items-center gap-1.5 font-semibold text-ink-700">
                      <span className={cn('h-2 w-2 rounded-full', BAR_COLORS[index % BAR_COLORS.length])} />
                      {row.name}
                    </span>
                    <span className="font-bold text-ink-900">{money(row.total)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn('h-full rounded-full', BAR_COLORS[index % BAR_COLORS.length])}
                        style={{ width: `${Math.max(2, row.share)}%` }}
                      />
                    </div>
                    <span className="w-9 text-right text-[10px] font-medium text-ink-400">{row.share.toFixed(0)}%</span>
                  </div>
                </div>
              ))}
              <div className="receipt-divider pt-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-ink-500">Total</span>
                  <span className="text-[15px] font-extrabold text-ink-900">{money(summary.total)}</span>
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-ink-400">
                  Net profit is reduced by this total for {cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.
                </p>
              </div>
            </div>
          )}
        </Card>
      </div>

      <ExpenseFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        expense={editing}
        categories={categories}
        onSaved={(expense) => {
          setFormOpen(false);
          toast(editing ? 'Expense updated' : 'Expense recorded', {
            message: `${expense.description} · ${money(expense.amountCents)}`,
            tone: 'success',
          });
          void load();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        loading={deleting}
        title="Delete this expense?"
        description={`${deleteTarget?.description || ''} — ${deleteTarget ? money(deleteTarget.amountCents) : ''}. This will increase reported net profit for the period.`}
        confirmLabel="Delete expense"
      />

      <p className="mt-4 text-center text-[10px] text-ink-300">
        Period {formatDate(from)} to {formatDate(to)} · all amounts exact to 2 decimal places
      </p>
    </AdminGate>
  );
}
