import { Printer, CheckCircle2, CloudOff, Trash2 } from 'lucide-react';
import { useBusinessSettings } from '../../context/AuthContext';
import { useMoney } from '../../hooks/useMoney';
import { formatDateTime } from '../../lib/dates';
import type { PaymentMethod } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ReceiptLine {
  name: string;
  sku: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface ReceiptData {
  receiptNo: string;
  createdAt: string;
  staffName: string;
  paymentMethod: PaymentMethod;
  items: ReceiptLine[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  customerName?: string | null;
  tenderedCents?: number;
  changeCents?: number;
  offline?: boolean;
  voided?: boolean;
}

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  transfer: 'Bank Transfer',
  card: 'Card',
};

export function ReceiptModal({
  open,
  data,
  onClose,
  onDelete,
  deleting = false,
}: {
  open: boolean;
  data: ReceiptData | null;
  onClose: () => void;
  /** Shown only when an existing, persisted receipt is being viewed. */
  onDelete?: () => void;
  deleting?: boolean;
}) {
  const business = useBusinessSettings();
  const { money } = useMoney();

  if (!data) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Receipt"
      subtitle="Share a printed copy with the customer"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
          {onDelete && !data.offline ? (
            <Button
              variant="danger"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={onDelete}
              loading={deleting}
            >
              Delete receipt
            </Button>
          ) : null}
          <Button leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            Print receipt
          </Button>
        </>
      }
      bodyClassName="bg-slate-50"
    >
      <div
        id="print-receipt"
        className="receipt-sheet mx-auto w-full max-w-[340px] rounded-xl border border-slate-200 bg-white px-5 py-5 text-ink-900 shadow-sm"
      >
        <div className="text-center">
          <p className="text-[15px] font-extrabold uppercase leading-tight tracking-tight">{business.name}</p>
          {business.address ? <p className="mt-1 text-[9.5px] leading-snug text-ink-500">{business.address}</p> : null}
          {business.phone ? <p className="text-[9.5px] text-ink-500">{business.phone}</p> : null}
        </div>

        <div className="receipt-divider my-3.5" />

        <div className="space-y-0.5 text-[10px] text-ink-600">
          <div className="flex justify-between gap-2">
            <span>Receipt</span>
            <span className="font-semibold text-ink-900">{data.receiptNo}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Date</span>
            <span>{formatDateTime(data.createdAt)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Cashier</span>
            <span>{data.staffName}</span>
          </div>
          {data.customerName ? (
            <div className="flex justify-between gap-2">
              <span>Customer</span>
              <span className="max-w-[60%] truncate text-right">{data.customerName}</span>
            </div>
          ) : null}
          {data.offline ? (
            <div className="flex justify-between gap-2">
              <span>Status</span>
              <span className="font-semibold text-amber-600">Queued offline</span>
            </div>
          ) : null}
          {data.voided ? (
            <div className="flex justify-between gap-2">
              <span>Status</span>
              <span className="font-semibold text-rose-600">VOIDED</span>
            </div>
          ) : null}
        </div>

        <div className="receipt-divider my-3.5" />

        <table className="w-full text-[10px]">
          <thead>
            <tr className="text-left text-[8.5px] uppercase tracking-wide text-ink-400">
              <th className="pb-1 font-semibold">Item</th>
              <th className="pb-1 text-center font-semibold">Qty</th>
              <th className="pb-1 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item, index) => (
              <tr key={`${item.sku}-${index}`} className="align-top">
                <td className="py-1 pr-1">
                  <span className="block font-medium leading-tight">{item.name}</span>
                  <span className="block text-[8px] text-ink-400">
                    {money(item.unitPriceCents)} each
                  </span>
                </td>
                <td className="py-1 text-center">{item.quantity}</td>
                <td className="py-1 text-right font-medium">{money(item.lineTotalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="receipt-divider my-3.5" />

        <div className="space-y-1 text-[10.5px]">
          <div className="flex justify-between">
            <span className="text-ink-500">Subtotal</span>
            <span>{money(data.subtotalCents)}</span>
          </div>
          {data.discountCents > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span>−{money(data.discountCents)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-[13px] font-extrabold">
            <span>Total</span>
            <span>{money(data.totalCents)}</span>
          </div>
          <div className="flex justify-between pt-1 text-ink-500">
            <span>Paid via</span>
            <span className="font-semibold text-ink-900">{PAYMENT_LABEL[data.paymentMethod]}</span>
          </div>
          {data.tenderedCents !== undefined ? (
            <>
              <div className="flex justify-between text-ink-500">
                <span>Tendered</span>
                <span>{money(data.tenderedCents)}</span>
              </div>
              <div className="flex justify-between font-semibold text-ink-900">
                <span>Change</span>
                <span>{money(data.changeCents || 0)}</span>
              </div>
            </>
          ) : null}
        </div>

        <div className="receipt-divider my-3.5" />

        <p className="text-center text-[8.5px] leading-relaxed text-ink-400">
          {business.receiptFooter || 'Thank you for your business.'}
        </p>
        {data.offline ? (
          <div className="mt-2 flex items-center justify-center gap-1 text-[8.5px] font-semibold text-amber-600">
            <CloudOff className="h-2.5 w-2.5" /> Will receive its permanent number after sync
          </div>
        ) : null}
        <p className="mt-2.5 text-center text-[7.5px] uppercase tracking-[0.16em] text-ink-300">
          Powered by StockPilot
        </p>
      </div>

      {!data.offline && !data.voided ? (
        <div className="mx-auto mt-3 flex max-w-[340px] items-center justify-center gap-2 text-[11px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Sale recorded and stock updated
        </div>
      ) : null}
      {data.voided ? (
        <div className="mx-auto mt-3 flex max-w-[340px] items-center justify-center gap-2">
          <Badge tone="danger">Voided — excluded from revenue</Badge>
        </div>
      ) : null}
    </Modal>
  );
}
