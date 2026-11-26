import { useEffect, useState } from 'react';
import { History, PackageCheck, PackageMinus, PackagePlus, RotateCcw, Scale } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDateTime } from '../../lib/dates';
import type { Product } from '../../types';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';

interface Movement {
  id: number;
  type: 'restock' | 'sale' | 'adjustment' | 'void' | 'initial';
  quantity: number;
  balanceAfter: number;
  unitCostCents: number | null;
  reference: string | null;
  note: string | null;
  createdAt: string;
  actorName: string | null;
}

const META: Record<Movement['type'], { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'; icon: typeof PackagePlus }> = {
  initial: { label: 'Opening stock', tone: 'neutral', icon: PackageCheck },
  restock: { label: 'Restock', tone: 'success', icon: PackagePlus },
  sale: { label: 'Sale', tone: 'info', icon: PackageMinus },
  adjustment: { label: 'Adjustment', tone: 'warning', icon: Scale },
  void: { label: 'Sale voided', tone: 'danger', icon: RotateCcw },
};

export function StockHistoryModal({
  open,
  onClose,
  product,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
}) {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !product) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    apiRequest<{ movements: Movement[] }>(`/products/${product.id}/movements`, { admin: true })
      .then((response) => {
        if (!cancelled) setMovements(response.movements);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the stock history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, product]);

  if (!product) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Stock history"
      subtitle={`${product.name} · ${product.sku} · ${product.quantity} on hand`}
      size="lg"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-400">
          <Spinner /> Loading movements…
        </div>
      ) : error ? (
        <EmptyState icon={<History className="h-5 w-5" />} title="History unavailable" description={error} />
      ) : movements.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No movements recorded"
          description="Restocks, sales and corrections will appear here."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {movements.map((movement) => {
            const meta = META[movement.type];
            const Icon = meta.icon;
            return (
              <li key={movement.id} className="flex items-start gap-3 py-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-ink-500">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <span
                      className={
                        movement.quantity > 0
                          ? 'text-[12.5px] font-bold text-emerald-700'
                          : 'text-[12.5px] font-bold text-rose-600'
                      }
                    >
                      {movement.quantity > 0 ? '+' : ''}
                      {movement.quantity}
                    </span>
                    <span className="text-[11px] text-ink-400">balance {movement.balanceAfter}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-ink-400">
                    {formatDateTime(movement.createdAt)} · {movement.actorName || 'System'}
                    {movement.reference ? ` · ${movement.reference}` : ''}
                  </p>
                  {movement.note ? <p className="mt-0.5 text-[11.5px] text-ink-600">{movement.note}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
