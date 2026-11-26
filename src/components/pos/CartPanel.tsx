import { Minus, Plus, ShoppingCart, Trash2, ArrowRight, Tag } from 'lucide-react';
import { useMoney } from '../../hooks/useMoney';
import { cn } from '../../lib/cn';
import { minorToInput, parseAmountToMinor } from '../../lib/money';
import type { CartLine } from '../../types';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Input } from '../ui/Field';

export function CartPanel({
  cart,
  subtotalCents,
  discountCents,
  totalCents,
  onQuantityChange,
  onRemove,
  onClear,
  onDiscountChange,
  onCheckout,
  embedded = false,
  checkoutDisabled = false,
}: {
  cart: CartLine[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  onQuantityChange: (productId: number, quantity: number) => void;
  onRemove: (productId: number) => void;
  onClear: () => void;
  onDiscountChange: (cents: number) => void;
  onCheckout: () => void;
  embedded?: boolean;
  checkoutDisabled?: boolean;
}) {
  const { money } = useMoney();
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className={cn('flex flex-col', embedded ? 'h-full' : 'card overflow-hidden')}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-brand-300">
            <ShoppingCart className="h-4 w-4" />
          </div>
          <div>
            <p className="text-[13.5px] font-bold text-ink-900">Current sale</p>
            <p className="text-[10.5px] text-ink-400">
              {itemCount} item{itemCount === 1 ? '' : 's'} · {cart.length} line{cart.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        {cart.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={onClear} className="text-ink-400 hover:text-rose-600">
            Clear
          </Button>
        ) : null}
      </div>

      <div className={cn('flex-1 overflow-y-auto', embedded ? 'max-h-[46vh] px-4' : 'max-h-[38vh] px-4 xl:max-h-[calc(100vh-34rem)]')}>
        {cart.length === 0 ? (
          <EmptyState
            compact
            icon={<ShoppingCart className="h-5 w-5" />}
            title="Cart is empty"
            description="Tap a product to add it. Scanner input in the search bar adds exact SKU matches instantly."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {cart.map((line) => (
              <li key={line.product.id} className="flex gap-2.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold leading-tight text-ink-900">{line.product.name}</p>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">
                    {line.product.sku} · {money(line.product.priceCents)} each
                  </p>
                  <div className="mt-2 inline-flex items-center rounded-lg border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => onQuantityChange(line.product.id, line.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-l-lg text-ink-500 transition hover:bg-slate-100 hover:text-ink-900"
                      aria-label={`Decrease ${line.product.name}`}
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[26px] text-center text-[12px] font-bold text-ink-900">{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onQuantityChange(line.product.id, line.quantity + 1)}
                      disabled={line.quantity >= line.product.quantity}
                      className="flex h-7 w-7 items-center justify-center rounded-r-lg text-ink-500 transition hover:bg-slate-100 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-30"
                      aria-label={`Increase ${line.product.name}`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-col items-end justify-between">
                  <button
                    type="button"
                    onClick={() => onRemove(line.product.id)}
                    className="rounded-md p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"
                    aria-label={`Remove ${line.product.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <p className="text-[12.5px] font-bold text-ink-900">{money(line.product.priceCents * line.quantity)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3.5">
        <div className="mb-3">
          <label className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">
            <Tag className="h-3 w-3" /> Discount
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-400">
              ₦
            </span>
            <Input
              inputMode="decimal"
              placeholder="0.00"
              value={discountCents ? minorToInput(discountCents) : ''}
              onChange={(event) => {
                const parsed = Math.max(0, parseAmountToMinor(event.target.value));
                onDiscountChange(Math.min(parsed, subtotalCents));
              }}
              className="h-9 py-1.5 pl-7 text-right text-[12.5px] font-semibold"
              aria-label="Sale discount"
            />
          </div>
        </div>
        <div className="space-y-1.5 text-[12px]">
          <div className="flex justify-between text-ink-500">
            <span>Subtotal</span>
            <span className="font-semibold text-ink-800">{money(subtotalCents)}</span>
          </div>
          {discountCents > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span className="font-semibold">−{money(discountCents)}</span>
            </div>
          ) : null}
          <div className="flex items-end justify-between border-t border-slate-200 pt-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Total</span>
            <span className="text-[22px] font-extrabold tracking-tight text-ink-900">{money(totalCents)}</span>
          </div>
        </div>
        <Button
          size="lg"
          className="mt-3 w-full"
          onClick={onCheckout}
          disabled={cart.length === 0 || checkoutDisabled}
          rightIcon={<ArrowRight className="h-4 w-4" />}
        >
          Charge {money(totalCents)}
        </Button>
        <p className="mt-2 text-center text-[10px] text-ink-400">Cash · Bank Transfer · Card</p>
      </div>
    </div>
  );
}
