import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMoney } from '../../hooks/useMoney';
import type { DashboardSeriesPoint } from '../../types';
import { EmptyState } from '../ui/EmptyState';
import { ChartBar } from 'lucide-react';

interface TooltipPayload {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string | number;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}) {
  const { money } = useMoney();
  if (!active || !payload?.length) return null;
  const point = payload[0];
  const row = (point as unknown as { payload?: DashboardSeriesPoint })?.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-float">
      <p className="text-[11px] font-bold text-ink-900">{row?.fullLabel || label}</p>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-5 text-[11px]">
          <span className="flex items-center gap-1.5 text-ink-500">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Revenue
          </span>
          <span className="font-bold text-ink-900">{money(row?.revenueCents)}</span>
        </div>
        <div className="flex items-center justify-between gap-5 text-[11px]">
          <span className="flex items-center gap-1.5 text-ink-500">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" /> Net profit
          </span>
          <span className={(row?.netProfitCents ?? 0) >= 0 ? 'font-bold text-ink-900' : 'font-bold text-rose-600'}>
            {money(row?.netProfitCents)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5 text-[11px]">
          <span className="flex items-center gap-1.5 text-ink-500">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Expenses
          </span>
          <span className="font-bold text-ink-900">{money(row?.expensesCents)}</span>
        </div>
      </div>
      <p className="mt-1.5 border-t border-slate-100 pt-1.5 text-[10px] text-ink-400">
        {row?.salesCount ?? 0} completed sale{(row?.salesCount ?? 0) === 1 ? '' : 's'}
      </p>
    </div>
  );
}

export function RevenueProfitChart({ series }: { series: DashboardSeriesPoint[] }) {
  const { compact } = useMoney();

  if (!series.length) {
    return <EmptyState compact icon={<ChartBar className="h-5 w-5" />} title="No chart data" />;
  }

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="24%">
          <defs>
            <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#6ee7b7" stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#8591a7' }}
            axisLine={false}
            tickLine={false}
            minTickGap={18}
            dy={6}
          />
          <YAxis
            tickFormatter={(value) => compact(Number(value))}
            tick={{ fontSize: 10, fill: '#8591a7' }}
            axisLine={false}
            tickLine={false}
            width={58}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
          <ReferenceLine y={0} stroke="#cbd5e1" />
          <Bar dataKey="revenueCents" name="Revenue" fill="url(#revenueGradient)" radius={[5, 5, 0, 0]} maxBarSize={34} />
          <Line
            type="monotone"
            dataKey="netProfitCents"
            name="Net profit"
            stroke="#6366f1"
            strokeWidth={2.25}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
          />
          <Line
            type="monotone"
            dataKey="expensesCents"
            name="Expenses"
            stroke="#f59e0b"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            dot={false}
          />
          <Legend
            verticalAlign="top"
            align="right"
            height={28}
            iconType="circle"
            iconSize={7}
            formatter={(value) => <span className="text-[11px] font-medium text-ink-500">{value}</span>}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
