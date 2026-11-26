import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Download,
  History,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMoney } from '../hooks/useMoney';
import { apiRequest } from '../lib/api';
import { cn } from '../lib/cn';
import { toCsv, downloadCsv } from '../lib/csv';
import { todayISO } from '../lib/dates';
import { formatNumber, formatPercent, minorToInput } from '../lib/money';
import type { Product } from '../types';
import { AdminGate } from '../components/layout/AdminGate';
import { Badge, StockBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select } from '../components/ui/Field';
import { MarginPill, StatCard } from '../components/ui/StatCard';
import { ProductFormModal } from '../components/inventory/ProductFormModal';
import { StockAdjustModal } from '../components/inventory/StockAdjustModal';
import { StockHistoryModal } from '../components/inventory/StockHistoryModal';

export function InventoryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { money } = useMoney();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiving, setArchiving] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ products: Product[] }>('/products', { admin: true });
      setProducts(data.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(
    () => [...new Set(products.map((product) => product.category))].sort(),
    [products],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      if (category !== 'all' && product.category !== category) return false;
      if (status !== 'all' && product.status !== status) return false;
      if (!term) return true;
      return (
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term) ||
        (product.barcode || '').toLowerCase().includes(term)
      );
    });
  }, [products, search, category, status]);

  const totals = useMemo(() => {
    return products.reduce(
      (acc, product) => {
        const cost = product.costCents ?? 0;
        acc.stockValue += cost * product.quantity;
        acc.retailValue += product.priceCents * product.quantity;
        acc.units += product.quantity;
        acc.cost += cost;
        if (product.status === 'low') acc.low += 1;
        if (product.status === 'out') acc.out += 1;
        return acc;
      },
      { stockValue: 0, retailValue: 0, units: 0, cost: 0, low: 0, out: 0 },
    );
  }, [products]);

  const afterChange = (message: string) => {
    toast(message, { tone: 'success' });
    void load(true);
  };

  const archive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await apiRequest(`/products/${archiveTarget.id}`, { method: 'DELETE', admin: true });
      setArchiveTarget(null);
      afterChange(`${archiveTarget.name} archived`);
    } catch (err) {
      toast('Could not archive product', {
        message: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setArchiving(false);
    }
  };

  const exportCsv = () => {
    const csv = toCsv(
      ['Product', 'SKU', 'Barcode', 'Category', 'Cost', 'Price', 'Unit profit', 'Margin %', 'Quantity', 'Reorder level', 'Status'],
      filtered.map((product) => [
        product.name,
        product.sku,
        product.barcode || '',
        product.category,
        minorToInput(product.costCents),
        minorToInput(product.priceCents),
        minorToInput(product.marginCents),
        (product.marginPct ?? 0).toFixed(2),
        product.quantity,
        product.reorderLevel,
        product.status,
      ]),
    );
    downloadCsv(`stockpilot-inventory-${todayISO()}.csv`, csv);
    toast('Inventory exported', { message: `${filtered.length} products written to CSV.`, tone: 'success' });
  };

  return (
    <AdminGate title="Inventory">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Stock control</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {products.length} active products · {formatNumber(totals.units)} units on hand · cost data is visible only in
            owner mode
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportCsv} leftIcon={<Download className="h-4 w-4" />}>
            Export CSV
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Add product
          </Button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Stock value at cost"
          value={money(totals.stockValue)}
          icon={<Wallet className="h-5 w-5" />}
          accent="brand"
          hint="Total cost of everything currently on the shelf"
        />
        <StatCard
          label="Value at retail"
          value={money(totals.retailValue)}
          compactValue
          icon={<Package className="h-5 w-5" />}
          accent="sky"
          hint={`Potential gross profit ${money(totals.retailValue - totals.stockValue)}`}
        />
        <StatCard
          label="Units on hand"
          value={formatNumber(totals.units)}
          icon={<PackagePlus className="h-5 w-5" />}
          accent="ink"
          hint={`${products.length} products across ${categories.length} categories`}
        />
        <StatCard
          label="Needs attention"
          value={`${totals.low + totals.out}`}
          icon={<TriangleAlert className="h-5 w-5" />}
          accent="amber"
          hint={`${totals.low} low stock · ${totals.out} out of stock`}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by product, SKU or barcode…"
              className="h-10 pl-10 text-[13px]"
              aria-label="Search inventory"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="h-10 w-[150px] py-1.5 text-[12.5px]"
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-10 w-[140px] py-1.5 text-[12.5px]"
              aria-label="Filter by stock status"
            >
              <option value="all">All stock</option>
              <option value="in">In stock</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
            </Select>
            <Button variant="secondary" size="icon" onClick={() => void load()} aria-label="Refresh inventory" title="Refresh">
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {error ? (
          <EmptyState
            icon={<TriangleAlert className="h-5 w-5" />}
            title="Inventory unavailable"
            description={error}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        ) : loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-lg bg-slate-100/80" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title="No products found"
            description={products.length ? 'Adjust your filters to find what you need.' : 'Add your first product to start selling.'}
            action={
              products.length ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                    setStatus('all');
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add product
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[900px] border-collapse">
                <thead>
                  <tr className="bg-slate-50/70">
                    <th className="table-head px-4 py-2.5">Product</th>
                    <th className="table-head px-4 py-2.5">Category</th>
                    <th className="table-head px-4 py-2.5 text-right">Cost</th>
                    <th className="table-head px-4 py-2.5 text-right">Price</th>
                    <th className="table-head px-4 py-2.5 text-right">Margin / unit</th>
                    <th className="table-head px-4 py-2.5 text-right">Stock</th>
                    <th className="table-head px-4 py-2.5">Status</th>
                    <th className="table-head px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((product) => (
                    <tr key={product.id} className="group transition hover:bg-slate-50/70">
                      <td className="table-cell">
                        <p className="font-semibold text-ink-900">{product.name}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-ink-400">
                          {product.sku}
                          {product.barcode ? ` · ${product.barcode}` : ''}
                        </p>
                      </td>
                      <td className="table-cell">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-ink-500">
                          {product.category}
                        </span>
                      </td>
                      <td className="table-cell text-right text-[12.5px]">{money(product.costCents)}</td>
                      <td className="table-cell text-right text-[12.5px] font-semibold text-ink-900">
                        {money(product.priceCents)}
                      </td>
                      <td className="table-cell text-right">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className={(product.marginCents ?? 0) >= 0 ? 'text-[12.5px] font-semibold text-emerald-700' : 'text-[12.5px] font-semibold text-rose-600'}>
                            {money(product.marginCents)}
                          </span>
                          <MarginPill value={product.marginPct} />
                        </div>
                      </td>
                      <td className="table-cell text-right">
                        <p className="font-semibold text-ink-900">
                          {product.quantity}
                          <span className="ml-1 text-[10px] font-medium text-ink-400">{product.unit}s</span>
                        </p>
                        <p className="text-[10px] text-ink-400">reorder at {product.reorderLevel}</p>
                      </td>
                      <td className="table-cell">
                        <StockBadge status={product.status} />
                      </td>
                      <td className="table-cell">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setStockProduct(product);
                            }}
                            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-brand-50 hover:text-brand-700"
                            title="Receive or correct stock"
                            aria-label={`Adjust stock for ${product.name}`}
                          >
                            <PackagePlus className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(product);
                              setFormOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-slate-100 hover:text-ink-800"
                            title="Edit product"
                            aria-label={`Edit ${product.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryProduct(product)}
                            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-slate-100 hover:text-ink-800"
                            title="Stock history"
                            aria-label={`Stock history for ${product.name}`}
                          >
                            <History className="h-4 w-4" />
                          </button>
                          {user?.role !== 'cashier' ? (
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(product)}
                              className="rounded-lg p-1.5 text-ink-300 transition hover:bg-rose-50 hover:text-rose-500"
                              title="Archive product"
                              aria-label={`Archive ${product.name}`}
                            >
                              <Archive className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-slate-100 lg:hidden">
              {filtered.map((product) => (
                <li key={product.id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold text-ink-900">{product.name}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-ink-400">{product.sku}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{product.category}</Badge>
                        <StockBadge status={product.status} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[14px] font-extrabold text-ink-900">{money(product.priceCents)}</p>
                      <p className="text-[10.5px] text-ink-400">cost {money(product.costCents)}</p>
                      <p className="text-[10.5px] text-emerald-700">+{money(product.marginCents)}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-500">
                      {product.quantity} {product.unit}s · reorder {product.reorderLevel} · {formatPercent(product.marginPct)} margin
                    </span>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setStockProduct(product)}>
                        Stock
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(product);
                          setFormOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setHistoryProduct(product)} aria-label="History">
                        <History className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!loading && filtered.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-[10.5px] text-ink-400">
            <span>
              Showing {filtered.length} of {products.length} products
            </span>
            <span>Low-stock thresholds trigger soft yellow badges · out-of-stock turns red</span>
          </div>
        ) : null}
      </Card>

      <ProductFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        product={editing}
        categories={categories}
        onSaved={(product) => {
          setFormOpen(false);
          afterChange(editing ? `${product.name} updated` : `${product.name} added to inventory`);
        }}
      />

      <StockAdjustModal
        open={Boolean(stockProduct)}
        product={stockProduct}
        onClose={() => setStockProduct(null)}
        onSaved={(product) => {
          setStockProduct(null);
          afterChange(`Stock updated for ${product.name}`);
        }}
      />

      <StockHistoryModal
        open={Boolean(historyProduct)}
        product={historyProduct}
        onClose={() => setHistoryProduct(null)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => void archive()}
        loading={archiving}
        title={`Archive ${archiveTarget?.name || 'product'}?`}
        description="The product will disappear from the POS and inventory list. Historical sales, receipts and stock movements are preserved."
        confirmLabel="Archive product"
      />
    </AdminGate>
  );
}
