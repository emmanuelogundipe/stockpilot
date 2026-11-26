import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChartPie } from 'lucide-react';
import { useMoney } from '../../hooks/useMoney';
import { cn } from '../../lib/cn';
import { formatNumber } from '../../lib/money';
import type { TopProduct } from '../../types';
import { EmptyState } from '../ui/EmptyState';

const COLORS = ['#10b981', '#6366f1', '#f59e0b', '#0ea5e9', '#f43f5e'];

export function TopProductsPie({ products }: { products: TopProduct[] }) {
  const { money } = useMoney();
  const [metric, setMetric] = useState<'revenue' | 'volume'>('revenue');

  const totalRevenue = products.reduce((sum, product) => sum + product.revenueCents, 0);
  const totalVolume = products.reduce((sum, product) => sum + product.volume, 0);
  const data = products.map((product) => ({
    name: product.productName,
    value: metric === 'revenue' ? product.revenueCents : product.volume,
    revenueCents: product.revenueCents,
    volume: product.volume,
    sharePct: product.sharePct,
  }));

  if (!products.length) {
    return (
      <EmptyState
        compact
        icon={<ChartPie className="h-5 w-5" />}
        title="No product sales yet"
        description="Top sellers appear once completed sales are recorded in this period."
      />
    );
  }

  return (
    <div>
      <div className="mb-1 flex justify-end">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
          {(['revenue', 'volume'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMetric(option)}
              className={cn(
                'rounded-md px-2 py-1 text-[10px] font-bold capitalize transition',
                metric === option ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-400 hover:text-ink-700',
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-[176px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={52}
              outerRadius={80}
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((entry, index) => (
                <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(_value, name, item) => {
                const payload = item?.payload as { revenueCents?: number; volume?: number } | undefined;
                return [money(payload?.revenueCents), name as string];
              }}
              contentStyle={{
                borderRadius: 12,
                border: '1px solid #e2e8f0',
                fontSize: 11,
                boxShadow: '0 8px 24px -12px rgba(15,23,42,0.2)',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-ink-300">Top 5</p>
          <p className="mt-0.5 text-[15px] font-extrabold tracking-tight text-ink-900">
            {metric === 'revenue' ? money(totalRevenue) : `${formatNumber(totalVolume)}`}
          </p>
          <p className="text-[9px] font-medium text-ink-400">{metric === 'revenue' ? 'revenue' : 'units'}</p>
        </div>
      </div>

      <ul className="mt-2 space-y-2">
        {products.map((product, index) => (
          <li key={`${product.productId}-${product.productName}`} className="flex items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
            <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-ink-600">{product.productName}</span>
            <span className="text-[10px] text-ink-400">{product.volume} u</span>
            <span className="w-16 text-right text-[11px] font-bold text-ink-900">{money(product.revenueCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
