import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Eye,
  ReceiptText,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useMoney } from '../../hooks/useMoney';
import { apiRequest } from '../../lib/api';
import { cn } from '../../lib/cn';
import { currentTzOffset, formatDateTime } from '../../lib/dates';
import { formatNumber } from '../../lib/money';
import type { PaymentMethod, SalesLedger as SalesLedgerData, SalesLedgerRow } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { Input, Select } from '../ui/Field';
import { ReceiptModal, type ReceiptData } from '../pos/ReceiptModal';

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  transfer: 'Transfer',
  card: 'Card',
};

const PAGE_SIZE = 10;

function toReceipt(row: SalesLedgerRow): ReceiptData {
  return {
    receiptNo: row.receiptNo,
    createdAt: row.createdAt,
    staffName: row.staffName,
    paymentMethod: row.paymentMethod,
    items: row.items.map((item) => ({
      name: item.productName,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    })),
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    customerName: row.customerName,
    voided: row.status === 'voided',
  };
}

export function SalesLedger({ from, to }: { from: string; to: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { money } = useMoney();
  const [data, setData] = useState<SalesLedgerData | null>(null);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [payment, setPayment] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [voidTarget, setVoidTarget] = useState<SalesLedgerRow | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SalesLedgerRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setOffset(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setOffset(0);
  }, [from, to, payment, status]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        from,
        to,
        tz: String(currentTzOffset()),
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (payment) params.set('payment', payment);
      if (status) params.set('status', status);
      const response = await apiRequest<SalesLedgerData>(`/sales?${params.toString()}`, { admin: true });
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the sales ledger.');
    } finally {
      setLoading(false);
    }
  }, [from, to, offset, debouncedSearch, payment, status]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const rows = data?.rows || [];
  const total = data?.total || 0;
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + PAGE_SIZE, total);
  const canVoid = user?.role === 'owner';

  const pageSummary = useMemo(() => {
    const completed = rows.filter((row) => row.status === 'completed');
    return {
      value: completed.reduce((sum, row) => sum + row.totalCents, 0),
      profit: completed.reduce((sum, row) => sum + row.profitCents, 0),
      count: completed.length,
    };
  }, [rows]);

  const performVoid = async () => {
    if (!voidTarget) return;
    setVoiding(true);
    try {
      await apiRequest(`/sales/${voidTarget.id}/void`, { method: 'POST', admin: true });
      toast('Sale voided', {
        message: `${voidTarget.receiptNo} was reversed and stock returned.`,
        tone: 'success',
      });
      setVoidTarget(null);
      setReloadKey((key) => key + 1);
    } catch (err) {
      toast('Could not void the sale', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setVoiding(false);
    }
  };

  const performDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/sales/${deleteTarget.id}`, { method: 'DELETE', admin: true });
      toast('Sale deleted', {
        message: `${deleteTarget.receiptNo} was permanently removed from the ledger and reports.`,
        tone: 'success',
      });
      setDeleteTarget(null);
      setReceipt(null);
      setReloadKey((key) => key + 1);
    } catch (err) {
      toast('Could not delete the sale', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ReceiptText className="h-4 w-4 text-ink-400" />
            <h3 className="text-[14px] font-bold tracking-tight text-ink-900">Sales ledger</h3>
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-ink-300" /> : null}
          </div>
          <p className="mt-0.5 text-[11.5px] text-ink-400">
            {formatNumber(total)} receipt{total === 1 ? '' : 's'} in this period · {money(pageSummary.value)} on this page
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Receipt, staff, customer…"
              className="h-9 w-full py-1.5 pl-8 text-[12.5px] sm:w-[210px]"
              aria-label="Search sales"
            />
          </div>
          <Select
            value={payment}
            onChange={(event) => setPayment(event.target.value)}
            className="h-9 w-[125px] py-1.5 text-[12.5px]"
            aria-label="Filter by payment method"
          >
            <option value="">All payments</option>
            <option value="cash">Cash</option>
            <option value="transfer">Transfer</option>
            <option value="card">Card</option>
          </Select>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="h-9 w-[120px] py-1.5 text-[12.5px]"
            aria-label="Filter by sale status"
          >
            <option value="">All statuses</option>
            <option value="completed">Completed</option>
            <option value="voided">Voided</option>
          </Select>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-slate-200 bg-white p-2 text-ink-400 shadow-sm transition hover:text-ink-800"
            aria-label="Refresh ledger"
            title="Refresh ledger"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {error ? (
        <EmptyState
          icon={<ReceiptText className="h-5 w-5" />}
          title="Sales ledger unavailable"
          description={error}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      ) : loading && rows.length === 0 ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-5 w-5" />}
          title="No sales match this view"
          description="Adjust the period, search term or filters. Completed POS sales appear here instantly."
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="bg-slate-50/70">
                  <th className="table-head px-4 py-2.5">Receipt</th>
                  <th className="table-head px-4 py-2.5">Items</th>
                  <th className="table-head px-4 py-2.5">Staff</th>
                  <th className="table-head px-4 py-2.5">Payment</th>
                  <th className="table-head px-4 py-2.5 text-right">Total</th>
                  <th className="table-head px-4 py-2.5 text-right">Profit</th>
                  <th className="table-head px-4 py-2.5">Status</th>
                  <th className="table-head px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={cn('transition hover:bg-slate-50/70', row.status === 'voided' && 'opacity-60')}>
                    <td className="table-cell">
                      <p className="font-semibold text-ink-900">{row.receiptNo}</p>
                      <p className="mt-0.5 text-[10px] text-ink-400">{formatDateTime(row.createdAt)}</p>
                    </td>
                    <td className="table-cell">
                      <p className="max-w-[210px] truncate text-[12px] text-ink-600">
                        {row.items.slice(0, 2).map((item) => `${item.quantity}× ${item.productName}`).join(', ')}
                        {row.items.length > 2 ? ` +${row.items.length - 2} more` : ''}
                      </p>
                      {row.customerName ? (
                        <p className="mt-0.5 text-[10px] text-ink-400">Customer: {row.customerName}</p>
                      ) : null}
                    </td>
                    <td className="table-cell text-[12px] text-ink-600">{row.staffName}</td>
                    <td className="table-cell">
                      <Badge tone="neutral">{PAYMENT_LABEL[row.paymentMethod]}</Badge>
                    </td>
                    <td className="table-cell text-right text-[13px] font-bold text-ink-900">{money(row.totalCents)}</td>
                    <td className="table-cell text-right">
                      <span className={cn('text-[12.5px] font-semibold', row.profitCents >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
                        {money(row.profitCents)}
                      </span>
                    </td>
                    <td className="table-cell">
                      {row.status === 'voided' ? (
                        <Badge tone="danger">Voided</Badge>
                      ) : (
                        <Badge tone="success" dot>
                          Completed
                        </Badge>
                      )}
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setReceipt(toReceipt(row))}
                          className="rounded-lg p-1.5 text-ink-400 transition hover:bg-slate-100 hover:text-ink-900"
                          aria-label={`View receipt ${row.receiptNo}`}
                          title="View receipt"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canVoid && row.status === 'completed' ? (
                          <button
                            type="button"
                            onClick={() => setVoidTarget(row)}
                            className="rounded-lg p-1.5 text-ink-300 transition hover:bg-rose-50 hover:text-rose-500"
                            aria-label={`Void ${row.receiptNo}`}
                            title="Void sale"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        ) : null}
                        {canVoid ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="rounded-lg p-1.5 text-ink-300 transition hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Delete ${row.receiptNo}`}
                            title="Delete sale permanently"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-slate-100 md:hidden">
            {rows.map((row) => (
              <li key={row.id} className={cn('px-4 py-3.5', row.status === 'voided' && 'opacity-60')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[12.5px] font-bold text-ink-900">{row.receiptNo}</p>
                      {row.status === 'voided' ? <Badge tone="danger">Voided</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-[10px] text-ink-400">{formatDateTime(row.createdAt)} · {row.staffName}</p>
                    <p className="mt-1 line-clamp-1 text-[11px] text-ink-500">
                      {row.items.map((item) => `${item.quantity}× ${item.productName}`).join(', ')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[13.5px] font-bold text-ink-900">{money(row.totalCents)}</p>
                    <p className="text-[10px] font-medium text-emerald-700">{money(row.profitCents)} profit</p>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <Badge tone="neutral">{PAYMENT_LABEL[row.paymentMethod]}</Badge>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setReceipt(toReceipt(row))}
                      className="rounded-md p-1.5 text-ink-400 hover:bg-slate-100"
                      aria-label="View receipt"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {canVoid && row.status === 'completed' ? (
                      <button
                        type="button"
                        onClick={() => setVoidTarget(row)}
                        className="rounded-md p-1.5 text-ink-300 hover:bg-rose-50 hover:text-rose-500"
                        aria-label="Void sale"
                      >
                        <Ban className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    {canVoid ? (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(row)}
                        className="rounded-md p-1.5 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Delete sale permanently"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <p className="text-[11px] text-ink-400">
              Showing {start}–{end} of {formatNumber(total)} · page profit {money(pageSummary.profit)}
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
                disabled={offset === 0 || loading}
                leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setOffset((current) => current + PAGE_SIZE)}
                disabled={end >= total || loading}
                rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      <ReceiptModal
        open={Boolean(receipt)}
        data={receipt}
        onClose={() => setReceipt(null)}
        deleting={deleting}
        onDelete={
          canVoid && receipt
            ? () => {
                const row = rows.find((item) => item.receiptNo === receipt.receiptNo);
                if (row) setDeleteTarget(row);
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        onConfirm={() => void performVoid()}
        loading={voiding}
        title="Void this sale?"
        description={`${voidTarget?.receiptNo || ''} — ${voidTarget ? money(voidTarget.totalCents) : ''}. The stock will be returned and the receipt excluded from revenue. This cannot be undone.`}
        confirmLabel="Void sale"
        cancelLabel="Keep sale"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void performDelete()}
        loading={deleting}
        title="Delete this sale permanently?"
        description={`${deleteTarget?.receiptNo || ''} — ${deleteTarget ? money(deleteTarget.totalCents) : ''}. This removes the sale and its receipt from the ledger and all reports. ${deleteTarget?.status === 'completed' ? 'Stock will be returned to inventory.' : 'Stock was already returned when it was voided.'} This cannot be undone.`}
        confirmLabel="Delete permanently"
        cancelLabel="Keep sale"
      >
        <p className="mt-2 text-xs font-medium text-rose-600">
          Unlike voiding, the receipt number will no longer exist in your records.
        </p>
      </ConfirmDialog>
    </section>
  );
}
