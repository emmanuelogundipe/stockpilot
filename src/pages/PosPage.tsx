import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Barcode,
  Banknote,
  CheckCircle2,
  CloudOff,
  CreditCard,
  Landmark,
  PackageSearch,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth, useBusinessSettings } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMoney } from '../hooks/useMoney';
import { usePendingSales } from '../hooks/usePendingSales';
import { NetworkError, apiRequest } from '../lib/api';
import { cn } from '../lib/cn';
import { timeAgo } from '../lib/dates';
import { cacheCatalog, listPendingSales, newClientUuid, queueSale, readCatalogCache, removePendingSale, resetFailedPendingSales } from '../lib/offline';
import type { CartLine, PaymentMethod, PendingSale, Product, Sale } from '../types';
import { Badge, StockBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { CartPanel } from '../components/pos/CartPanel';
import { PaymentModal } from '../components/pos/PaymentModal';
import { ReceiptModal, type ReceiptData } from '../components/pos/ReceiptModal';

interface RecentSale {
  id: number;
  receiptNo: string;
  totalCents: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  staffName: string;
  itemCount: number;
}

const CART_KEY = 'stockpilot.pos.cart';
const PAYMENT_ICONS: Record<PaymentMethod, typeof Banknote> = {
  cash: Banknote,
  transfer: Landmark,
  card: CreditCard,
};

function statusFor(quantity: number, reorderLevel: number): Product['status'] {
  if (quantity <= 0) return 'out';
  if (quantity <= reorderLevel) return 'low';
  return 'in';
}

function readStoredCart(): CartLine[] {
  try {
    const raw = sessionStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (line) => line && line.product && typeof line.quantity === 'number' && line.quantity > 0,
    );
  } catch {
    return [];
  }
}

function saleToReceipt(sale: Sale): ReceiptData {
  return {
    receiptNo: sale.receiptNo,
    createdAt: sale.createdAt,
    staffName: sale.staffName,
    paymentMethod: sale.paymentMethod,
    items: sale.items.map((item) => ({
      name: item.productName,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    })),
    subtotalCents: sale.subtotalCents,
    discountCents: sale.discountCents,
    totalCents: sale.totalCents,
    customerName: sale.customerName,
    voided: sale.status === 'voided',
  };
}

export function PosPage() {
  const navigate = useNavigate();
  const { user, settings, adminUnlocked, unlockAdmin } = useAuth();
  const business = useBusinessSettings();
  const { money } = useMoney();
  const { toast } = useToast();
  const { pending, failed, online, sync, syncing } = usePendingSales();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [catalogSource, setCatalogSource] = useState<'live' | 'cache'>('live');
  const [cacheAt, setCacheAt] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>(readStoredCart);
  const [discountCents, setDiscountCents] = useState(0);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [viewedRecent, setViewedRecent] = useState<RecentSale | null>(null);
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<RecentSale | null>(null);
  const [deletePin, setDeletePin] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueRows, setQueueRows] = useState<PendingSale[]>([]);

  const loadProducts = useCallback(async (options: { silent?: boolean } = {}) => {
    if (!options.silent) setLoading(true);
    setLoadError('');
    try {
      const data = await apiRequest<{ products: Product[] }>('/products');
      setProducts(data.products);
      setCategories([...new Set(data.products.map((product) => product.category))].sort());
      cacheCatalog(data.products);
      setCatalogSource('live');
      setCacheAt(null);
      // Reconcile any persisted cart against the latest catalogue.
      setCart((current) =>
        current
          .map((line) => {
            const fresh = data.products.find((product) => product.id === line.product.id);
            if (!fresh) return line;
            const quantity = Math.min(line.quantity, fresh.quantity);
            return { ...line, product: fresh, quantity };
          })
          .filter((line) => line.product.active && line.quantity > 0),
      );
    } catch (error) {
      const cached = readCatalogCache();
      if (cached) {
        setProducts(cached.products);
        setCategories([...new Set(cached.products.map((product) => product.category))].sort());
        setCatalogSource('cache');
        setCacheAt(cached.savedAt);
      } else {
        setLoadError(
          error instanceof Error ? error.message : 'Could not load the catalogue. Check the connection and retry.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecent = useCallback(async () => {
    try {
      const data = await apiRequest<{ sales: RecentSale[] }>('/sales/recent?limit=6');
      setRecent(data.sales);
    } catch {
      /* offline: recent receipts are unavailable but trading continues */
    }
  }, []);

  useEffect(() => {
    void loadProducts();
    void loadRecent();
  }, [loadProducts, loadRecent]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      /* storage may be full or disabled */
    }
  }, [cart]);

  const subtotalCents = useMemo(
    () => cart.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0),
    [cart],
  );
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const canDeleteReceipt = user?.role === 'owner';

  useEffect(() => {
    setDiscountCents((current) => Math.min(current, subtotalCents));
  }, [subtotalCents]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      if (category !== 'all' && product.category !== category) return false;
      if (!term) return true;
      return (
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term) ||
        (product.barcode || '').toLowerCase().includes(term)
      );
    });
  }, [products, search, category]);

  const availableCount = products.filter((product) => product.quantity > 0).length;

  const addToCart = (product: Product) => {
    if (product.quantity <= 0) {
      toast('Out of stock', { message: `${product.name} cannot be sold until it is restocked.`, tone: 'warning' });
      return;
    }
    const existing = cart.find((line) => line.product.id === product.id);
    if (existing && existing.quantity >= product.quantity) {
      toast('Stock limit reached', { message: `Only ${product.quantity} ${product.unit}${product.quantity === 1 ? '' : 's'} of ${product.name} available.`, tone: 'warning' });
      return;
    }
    if (existing) {
      setCart((current) =>
        current.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        ),
      );
    } else {
      setCart((current) => [...current, { product, quantity: 1 }]);
    }
  };

  const changeQuantity = (productId: number, quantity: number) => {
    if (quantity <= 0) {
      setCart((current) => current.filter((line) => line.product.id !== productId));
      return;
    }
    setCart((current) =>
      current.map((line) => {
        if (line.product.id !== productId) return line;
        return { ...line, quantity: Math.min(quantity, line.product.quantity) };
      }),
    );
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const term = search.trim().toLowerCase();
    if (!term) return;
    const exact = products.find(
      (product) => product.sku.toLowerCase() === term || (product.barcode || '').toLowerCase() === term,
    );
    const target = exact || (filtered.length === 1 ? filtered[0] : null);
    if (target) {
      addToCart(target);
      setSearch('');
    } else {
      toast('No exact match', { message: 'Scan a barcode or pick a product from the results below.', tone: 'info' });
    }
  };

  const applyStock = (lines: CartLine[]) => {
    setProducts((current) => {
      const next = current.map((product) => {
        const line = lines.find((entry) => entry.product.id === product.id);
        if (!line) return product;
        const quantity = Math.max(0, product.quantity - line.quantity);
        return { ...product, quantity, status: statusFor(quantity, product.reorderLevel) };
      });
      cacheCatalog(next);
      return next;
    });
  };

  const resetSale = () => {
    setCart([]);
    setDiscountCents(0);
    sessionStorage.removeItem(CART_KEY);
  };

  const completeSale = async (details: {
    paymentMethod: PaymentMethod;
    customerName?: string;
    note?: string;
    tenderedCents?: number;
    changeCents?: number;
  }) => {
    if (!cart.length) return;
    const snapshot = cart;
    const clientUuid = newClientUuid();
    const payload = {
      paymentMethod: details.paymentMethod,
      discountCents,
      items: snapshot.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      customerName: details.customerName,
      note: details.note,
      clientUuid,
    };
    const itemCount = snapshot.reduce((sum, line) => sum + line.quantity, 0);

    const receiptBase = {
      createdAt: new Date().toISOString(),
      staffName: user?.name || 'Staff',
      paymentMethod: details.paymentMethod,
      items: snapshot.map((line) => ({
        name: line.product.name,
        sku: line.product.sku,
        quantity: line.quantity,
        unitPriceCents: line.product.priceCents,
        lineTotalCents: line.product.priceCents * line.quantity,
      })),
      subtotalCents,
      discountCents,
      totalCents,
      customerName: details.customerName || null,
      tenderedCents: details.tenderedCents,
      changeCents: details.changeCents,
    };

    try {
      const response = await apiRequest<{ sale: Sale }>('/sales', { method: 'POST', body: payload });
      applyStock(snapshot);
      resetSale();
      setPaymentOpen(false);
      setMobileCartOpen(false);
      setReceipt({ ...receiptBase, receiptNo: response.sale.receiptNo, createdAt: response.sale.createdAt });
      setViewedRecent(null);
      setReceiptOpen(true);
      toast('Sale completed', {
        message: `${response.sale.receiptNo} · ${money(response.sale.totalCents)} · ${details.paymentMethod}`,
        tone: 'success',
      });
      void loadRecent();
      void loadProducts({ silent: true });
    } catch (error) {
      if (error instanceof NetworkError) {
        await queueSale({
          payload,
          totalCents,
          itemCount,
          staffName: user?.name || 'Staff',
          receiptPreview: receiptBase.items.map((item) => item.name).join(', '),
        });
        applyStock(snapshot);
        resetSale();
        setPaymentOpen(false);
        setMobileCartOpen(false);
        setReceipt({
          ...receiptBase,
          receiptNo: `OFF-${clientUuid.slice(0, 6).toUpperCase()}`,
          offline: true,
        });
        setViewedRecent(null);
        setReceiptOpen(true);
        toast('Sale saved offline', {
          message: 'It is queued on this device and will sync when the connection returns.',
          tone: 'warning',
        });
        return;
      }
      throw error;
    }
  };

  const openRecent = async (sale: RecentSale) => {
    try {
      const response = await apiRequest<{ sale: Sale }>(`/sales/${sale.id}`);
      setReceipt(saleToReceipt(response.sale));
      setViewedRecent(sale);
      setReceiptOpen(true);
    } catch {
      toast('Receipt unavailable', { message: 'Reconnect to view and reprint this sale.', tone: 'warning' });
    }
  };

  const openDelete = (sale: RecentSale) => {
    setDeleteTarget(sale);
    setDeletePin('');
    setDeleteError('');
  };

  const performDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (!adminUnlocked) await unlockAdmin(deletePin);
      const response = await apiRequest<{ receiptNo: string }>(`/sales/${deleteTarget.id}`, {
        method: 'DELETE',
        admin: true,
      });
      toast('Receipt deleted', {
        message: `${response.receiptNo} was permanently removed and its stock returned.`,
        tone: 'success',
      });
      setDeleteTarget(null);
      setDeletePin('');
      setReceiptOpen(false);
      setReceipt(null);
      setViewedRecent(null);
      void loadRecent();
      void loadProducts({ silent: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not delete the receipt';
      // Keep the PIN error inline so the owner can correct it and retry.
      if (adminUnlocked) toast('Could not delete receipt', { message, tone: 'error' });
      else setDeleteError(message);
    } finally {
      setDeleting(false);
    }
  };

  const openQueue = async () => {
    setQueueRows(await listPendingSales());
    setQueueOpen(true);
  };

  const runSync = async () => {
    const result = await sync();
    if (result.synced) {
      toast(`${result.synced} sale${result.synced === 1 ? '' : 's'} synced`, {
        message: 'Receipt numbers and stock are now reconciled with the server.',
        tone: 'success',
      });
      void loadProducts({ silent: true });
      void loadRecent();
    }
    if (result.failed) {
      toast('Some sales could not sync', { message: result.errors[0], tone: 'warning' });
      void loadProducts({ silent: true });
    }
    if (!result.synced && !result.failed && online) {
      toast('Queue is empty', { tone: 'info' });
    }
    if (queueOpen) setQueueRows(await listPendingSales());
  };

  const retryFailed = async () => {
    const count = await resetFailedPendingSales();
    if (!count) return;
    await runSync();
  };

  if (!user) return null;

  return (
    <div className="pb-24 xl:pb-0">
      {!online ? (
        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="text-[13px] font-bold text-amber-900">Offline mode — keep selling</p>
              <p className="text-[11.5px] text-amber-700">
                Prices come from the cached catalogue ({cacheAt ? timeAgo(cacheAt) : 'this session'}). Sales are stored
                on this device and sync automatically.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pending + failed > 0 ? (
              <Button size="sm" variant="secondary" onClick={() => void openQueue()} className="border-amber-300 bg-white">
                View queue ({pending + failed})
              </Button>
            ) : null}
            <Button size="sm" variant="primary" onClick={() => void runSync()} loading={syncing} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
              Retry
            </Button>
          </div>
        </div>
      ) : pending + failed > 0 ? (
        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <p className="text-[13px] font-bold text-sky-900">
                {failed > 0 ? `${failed} queued sale${failed === 1 ? '' : 's'} need review` : `${pending} sale${pending === 1 ? '' : 's'} waiting to sync`}
              </p>
              <p className="text-[11.5px] text-sky-700">You are back online. Sync now to reconcile stock and receipt numbers.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => void openQueue()}>
              View queue
            </Button>
            <Button size="sm" onClick={() => void runSync()} loading={syncing} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
              Sync now
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <Card className="mb-4 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <form onSubmit={handleSearchSubmit} className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search products by name or SKU, or scan a barcode…"
                  className="h-11 pl-10 pr-20 text-[13.5px]"
                  aria-label="Search products"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-ink-400 sm:flex">
                  <Barcode className="h-3 w-3" /> Enter
                </span>
              </form>
              <Button
                variant="secondary"
                size="md"
                className="h-11 shrink-0"
                onClick={() => void loadProducts()}
                leftIcon={<RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />}
              >
                Refresh
              </Button>
            </div>

            <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={cn(
                  'chip shrink-0',
                  category === 'all'
                    ? 'border-ink-900 bg-ink-900 text-white'
                    : 'border-slate-200 bg-white text-ink-500 hover:border-slate-300 hover:text-ink-800',
                )}
              >
                All products
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[9.5px]">{products.length}</span>
              </button>
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={cn(
                    'chip shrink-0',
                    category === item
                      ? 'border-ink-900 bg-ink-900 text-white'
                      : 'border-slate-200 bg-white text-ink-500 hover:border-slate-300 hover:text-ink-800',
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          </Card>

          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11.5px] font-semibold text-ink-400">
              {filtered.length} product{filtered.length === 1 ? '' : 's'} · {availableCount} available
              {catalogSource === 'cache' ? ' · cached catalogue' : ''}
            </p>
            {cart.length > 0 ? (
              <button
                type="button"
                onClick={resetSale}
                className="text-[11px] font-semibold text-ink-400 transition hover:text-rose-600"
              >
                Clear cart
              </button>
            ) : null}
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="card h-[142px] animate-pulse bg-slate-100/60" />
              ))}
            </div>
          ) : loadError ? (
            <Card>
              <EmptyState
                icon={<PackageSearch className="h-5 w-5" />}
                title="Catalogue unavailable"
                description={loadError}
                action={
                  <Button onClick={() => void loadProducts()} leftIcon={<RefreshCw className="h-4 w-4" />}>
                    Try again
                  </Button>
                }
              />
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Search className="h-5 w-5" />}
                title="No products match"
                description="Try a different search term or category. Products can be added from Inventory."
                action={
                  search || category !== 'all' ? (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSearch('');
                        setCategory('all');
                      }}
                    >
                      Reset filters
                    </Button>
                  ) : null
                }
              />
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {filtered.map((product) => {
                const out = product.status === 'out';
                const inCart = cart.find((line) => line.product.id === product.id)?.quantity || 0;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product)}
                    disabled={out}
                    className={cn(
                      'group relative flex min-h-[146px] flex-col rounded-xl border bg-white p-3.5 text-left shadow-sm transition',
                      out
                        ? 'cursor-not-allowed border-slate-200 opacity-60'
                        : 'border-slate-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md active:translate-y-0',
                      inCart > 0 && !out && 'border-brand-400 ring-1 ring-brand-200',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wide text-ink-500">
                        {product.category}
                      </span>
                      {inCart > 0 ? (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                          {inCart}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 line-clamp-2 text-[12.5px] font-bold leading-snug text-ink-900">{product.name}</p>
                    <p className="mt-0.5 text-[9.5px] font-medium text-ink-400">{product.sku}</p>
                    <div className="mt-auto flex items-end justify-between gap-2 pt-2.5">
                      <div>
                        <p className="text-[14px] font-extrabold tracking-tight text-ink-900">{money(product.priceCents)}</p>
                        <p className="mt-0.5 text-[9.5px] text-ink-400">
                          {product.quantity} {product.unit}
                          {product.quantity === 1 ? '' : 's'} left
                        </p>
                      </div>
                      <StockBadge status={product.status} className="shrink-0 whitespace-nowrap px-1.5 py-0 text-[8.5px] leading-4" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <Card className="mt-5 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-ink-400" />
                <p className="text-[12.5px] font-bold text-ink-900">Recent receipts</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-medium text-ink-400">
                  {canDeleteReceipt ? 'View · print · delete' : 'Tap to reprint'}
                </span>
                {canDeleteReceipt ? (
                  <button
                    type="button"
                    onClick={() => navigate('/analytics')}
                    className="text-[10px] font-semibold text-sky-600 hover:underline"
                    title="Open the full sales ledger"
                  >
                    All receipts →
                  </button>
                ) : null}
              </div>
            </div>
            {recent.length === 0 ? (
              <p className="px-4 py-5 text-center text-[11.5px] text-ink-400">
                {online ? 'No receipts yet today.' : 'Recent receipts need a connection.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recent.map((sale) => {
                  const Icon = PAYMENT_ICONS[sale.paymentMethod];
                  return (
                    <li key={sale.id} className="flex items-center gap-1 pr-2">
                      <button
                        type="button"
                        onClick={() => void openRecent(sale)}
                        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-ink-500">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-semibold text-ink-800">{sale.receiptNo}</p>
                          <p className="text-[10px] text-ink-400">
                            {timeAgo(sale.createdAt)} · {sale.itemCount} item{sale.itemCount === 1 ? '' : 's'} ·{' '}
                            {sale.staffName}
                          </p>
                        </div>
                        <span className="text-[12px] font-bold text-ink-900">{money(sale.totalCents)}</span>
                      </button>
                      {canDeleteReceipt ? (
                        <button
                          type="button"
                          onClick={() => openDelete(sale)}
                          className="shrink-0 rounded-md p-1.5 text-ink-300 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete receipt ${sale.receiptNo}`}
                          title="Delete receipt permanently"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <aside className="hidden xl:block">
          <div className="sticky top-20">
            <CartPanel
              cart={cart}
              subtotalCents={subtotalCents}
              discountCents={discountCents}
              totalCents={totalCents}
              onQuantityChange={changeQuantity}
              onRemove={(productId) => setCart((current) => current.filter((line) => line.product.id !== productId))}
              onClear={resetSale}
              onDiscountChange={setDiscountCents}
              onCheckout={() => setPaymentOpen(true)}
            />
            <div className="mt-3 flex items-center justify-between px-1 text-[10.5px] text-ink-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3 w-3 text-emerald-500" /> Stock updates instantly
              </span>
              <button
                type="button"
                onClick={() => void openQueue()}
                className="font-semibold text-ink-500 underline-offset-2 hover:text-ink-800 hover:underline"
              >
                Offline queue{pending + failed > 0 ? ` (${pending + failed})` : ''}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {cart.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.4)] backdrop-blur xl:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-xl bg-ink-900 px-4 py-3 text-left text-white"
          >
            <span className="flex items-center gap-2.5">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
                <ShoppingBag className="h-4 w-4" />
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[9px] font-bold">
                  {cart.reduce((sum, line) => sum + line.quantity, 0)}
                </span>
              </span>
              <span>
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Current sale</span>
                <span className="block text-[15px] font-extrabold">{money(totalCents)}</span>
              </span>
            </span>
            <span className="text-[12px] font-bold text-brand-300">View cart →</span>
          </button>
        </div>
      ) : null}

      <Modal open={mobileCartOpen} onClose={() => setMobileCartOpen(false)} title="Current sale" size="md" bodyClassName="p-0">
        <CartPanel
          embedded
          cart={cart}
          subtotalCents={subtotalCents}
          discountCents={discountCents}
          totalCents={totalCents}
          onQuantityChange={changeQuantity}
          onRemove={(productId) => setCart((current) => current.filter((line) => line.product.id !== productId))}
          onClear={resetSale}
          onDiscountChange={setDiscountCents}
          onCheckout={() => {
            setMobileCartOpen(false);
            setTimeout(() => setPaymentOpen(true), 120);
          }}
        />
      </Modal>

      <PaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        subtotalCents={subtotalCents}
        discountCents={discountCents}
        totalCents={totalCents}
        itemCount={cart.reduce((sum, line) => sum + line.quantity, 0)}
        online={online}
        pendingCount={pending + failed}
        onConfirm={completeSale}
      />

      <ReceiptModal
        open={receiptOpen}
        data={receipt}
        onClose={() => setReceiptOpen(false)}
        deleting={deleting}
        onDelete={
          canDeleteReceipt && viewedRecent
            ? () => openDelete(viewedRecent)
            : undefined
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeletePin('');
          setDeleteError('');
        }}
        onConfirm={() => void performDelete()}
        loading={deleting}
        title="Delete this receipt permanently?"
        description={`${deleteTarget?.receiptNo || ''} — ${deleteTarget ? money(deleteTarget.totalCents) : ''}. This erases the sale and receipt from every record and returns the items to stock. This cannot be undone.`}
        confirmLabel={adminUnlocked ? 'Delete permanently' : 'Unlock & delete'}
        cancelLabel="Keep receipt"
      >
        {!adminUnlocked ? (
          <div className="mt-3">
            <Input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="4-digit owner PIN"
              aria-label="Owner PIN"
              className="text-center tracking-[0.4em]"
              value={deletePin}
              onChange={(event) => setDeletePin(event.target.value.replace(/\D/g, '').slice(0, 4))}
              invalid={Boolean(deleteError)}
            />
            {deleteError ? <p className="mt-1 text-xs font-medium text-rose-600">{deleteError}</p> : null}
            <p className="mt-1 text-[11px] text-ink-400">Enter the owner PIN to authorise this deletion.</p>
          </div>
        ) : null}
      </ConfirmDialog>

      <Modal
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        title="Offline queue"
        subtitle="Sales captured on this device"
        footer={
          <>
            <Button variant="secondary" onClick={() => setQueueOpen(false)}>
              Close
            </Button>
            {queueRows.some((row) => row.status === 'failed') ? (
              <Button variant="secondary" onClick={() => void retryFailed()} leftIcon={<RotateCcw className="h-4 w-4" />}>
                Retry failed
              </Button>
            ) : null}
            <Button onClick={() => void runSync()} loading={syncing} leftIcon={<RefreshCw className="h-4 w-4" />}>
              Sync now
            </Button>
          </>
        }
      >
        {queueRows.length === 0 ? (
          <EmptyState
            compact
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="Queue is clear"
            description="Every sale captured on this device has reached the server."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {queueRows.map((row) => (
              <li key={row.clientUuid} className="flex items-start gap-3 py-3">
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    row.status === 'failed' ? 'bg-rose-50 text-rose-500' : 'bg-amber-50 text-amber-600',
                  )}
                >
                  {row.status === 'failed' ? <X className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[12.5px] font-bold text-ink-900">{money(row.totalCents)}</p>
                    <Badge tone={row.status === 'failed' ? 'danger' : 'warning'}>
                      {row.status === 'failed' ? 'Needs attention' : 'Pending sync'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">
                    {timeAgo(row.createdAt)} · {row.itemCount} item{row.itemCount === 1 ? '' : 's'} · {row.staffName}
                  </p>
                  {row.error ? <p className="mt-1 text-[11px] font-medium text-rose-600">{row.error}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await removePendingSale(row.clientUuid);
                    setQueueRows(await listPendingSales());
                  }}
                  className="rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"
                  aria-label="Remove queued sale"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-[10.5px] leading-relaxed text-ink-400">
          Queued sales carry a unique client reference, so retries can never double-charge or double-deduct stock.
          {failed > 0 ? ' Failed sales usually mean stock changed elsewhere — review and re-ring them.' : ''}
        </p>
      </Modal>

      <p className="mt-6 text-center text-[10.5px] text-ink-300 xl:hidden">
        {business.name} · {settings?.currency || 'NGN'} · {new Date().toLocaleDateString('en-GB')}
      </p>
    </div>
  );
}
