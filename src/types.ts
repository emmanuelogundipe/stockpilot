export type Role = 'owner' | 'manager' | 'cashier';
export type StockStatus = 'in' | 'low' | 'out';
export type PaymentMethod = 'cash' | 'transfer' | 'card';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  staffCode: string;
  phone: string | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface BusinessSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  receiptFooter: string;
  adminSessionMinutes: number;
}

export interface Product {
  id: number;
  name: string;
  sku: string;
  barcode: string | null;
  category: string;
  priceCents: number;
  quantity: number;
  reorderLevel: number;
  unit: string;
  active: boolean;
  status: StockStatus;
  createdAt: string;
  updatedAt: string;
  // Admin-only fields (present only with an unlocked admin token)
  costCents?: number;
  marginCents?: number;
  marginPct?: number;
  stockValueCents?: number;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface CartLine {
  product: Product;
  quantity: number;
}

export interface SaleItem {
  id: number;
  productId: number | null;
  productName: string;
  sku: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  unitCostCents?: number;
}

export interface Sale {
  id: number;
  receiptNo: string;
  staffId: number | null;
  staffName: string;
  paymentMethod: PaymentMethod;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  cogsCents?: number;
  profitCents?: number;
  status: 'completed' | 'voided';
  customerName: string | null;
  note: string | null;
  createdAt: string;
  items: SaleItem[];
  duplicate?: boolean;
}

export interface Expense {
  id: number;
  category: string;
  description: string;
  amountCents: number;
  expenseDate: string;
  notes: string | null;
  createdAt: string;
  createdBy: number | null;
  createdByName: string | null;
}

export interface DashboardSeriesPoint {
  key: string;
  label: string;
  fullLabel: string;
  revenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  expensesCents: number;
  netProfitCents: number;
  salesCount: number;
}

export interface TopProduct {
  productId: number | null;
  productName: string;
  sku: string;
  volume: number;
  revenueCents: number;
  profitCents: number;
  sharePct: number;
}

export interface PaymentMixRow {
  method: PaymentMethod;
  label: string;
  count: number;
  totalCents: number;
  sharePct: number;
}

export interface ExpenseBreakdownRow {
  category: string;
  totalCents: number;
  count: number;
  sharePct: number;
}

export interface LowStockItem {
  id: number;
  name: string;
  sku: string;
  category: string;
  quantity: number;
  reorderLevel: number;
  costCents: number;
  priceCents: number;
  unit: string;
  status: 'low' | 'out';
  restockSuggestion: number;
}

export interface Kpis {
  revenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  salesCount: number;
  expensesCents: number;
  expenseCount: number;
  netProfitCents: number;
  avgSaleCents: number;
  grossMarginPct: number;
  netMarginPct: number;
  expenseRatioPct: number;
  productCount: number;
  inventoryUnits: number;
  stockValueCents: number;
  retailValueCents: number;
  inventoryValueAtRetailCents: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface Dashboard {
  range: {
    period: 'week' | 'month' | 'year' | 'custom';
    label: string;
    start: string;
    end: string;
    tz: number;
    granularity: 'day' | 'week' | 'month';
    buckets: number;
  };
  kpis: Kpis;
  previous: Kpis;
  deltas: {
    revenuePct: number | null;
    cogsPct: number | null;
    expensesPct: number | null;
    netProfitPct: number | null;
    salesPct: number | null;
    avgSalePct: number | null;
    stockValuePct: number | null;
  };
  series: DashboardSeriesPoint[];
  topProducts: TopProduct[];
  paymentMix: PaymentMixRow[];
  expenseBreakdown: ExpenseBreakdownRow[];
  lowStock: LowStockItem[];
  generatedAt: string;
}

export interface SalesLedgerRow {
  id: number;
  receiptNo: string;
  staffName: string;
  paymentMethod: PaymentMethod;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  cogsCents: number;
  profitCents: number;
  status: 'completed' | 'voided';
  customerName: string | null;
  createdAt: string;
  items: SaleItem[];
}

export interface SalesLedger {
  rows: SalesLedgerRow[];
  total: number;
  limit: number;
  offset: number;
  from: string;
  to: string;
}

export interface AssistantTable {
  headers: string[];
  rows: string[][];
}

export interface AssistantResponse {
  intent: string;
  question?: string;
  answer: string;
  bullets: string[];
  table: AssistantTable | null;
  meta: { periodLabel?: string; delta?: number };
  range: { start: string; end: string; label: string };
  followUps: string[];
  periodAssumed?: boolean;
  confidence: number;
  generatedAt: string;
}

export interface Briefing {
  period: { label: string; start: string; end: string };
  headline: string;
  summary: string[];
  metrics: {
    revenueCents: number;
    cogsCents: number;
    grossProfitCents: number;
    expensesCents: number;
    netProfitCents: number;
    salesCount: number;
    grossMarginPct: number;
    netMarginPct: number;
    expenseSharePct: number;
    revenueDeltaPct: number | null;
    profitDeltaPct: number | null;
  };
  drivers: { productName: string; volume: number; revenueCents: number; sharePct: number }[];
  restock: LowStockItem[];
  expenseBreakdown: ExpenseBreakdownRow[];
  recommendations: string[];
  generatedAt: string;
}

export interface PendingSale {
  clientUuid: string;
  createdAt: string;
  payload: {
    paymentMethod: PaymentMethod;
    discountCents: number;
    items: { productId: number; quantity: number }[];
    customerName?: string;
    note?: string;
    clientUuid: string;
  };
  totalCents: number;
  itemCount: number;
  status: 'pending' | 'failed';
  error?: string;
  staffName: string;
  receiptPreview: string;
}
