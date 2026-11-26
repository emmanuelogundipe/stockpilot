import type { PaymentMethod, PendingSale, Product } from '../types';
import { ApiError, NetworkError, apiRequest } from './api';
import { idbDelete, idbGetAll, idbPut } from './idb';

const CACHE_KEY = 'stockpilot.catalog.cache';

export interface CatalogCache {
  savedAt: string;
  products: Product[];
}

export function cacheCatalog(products: Product[]) {
  try {
    const payload: CatalogCache = { savedAt: new Date().toISOString(), products };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* quota exceeded — the live catalogue still works */
  }
}

export function readCatalogCache(): CatalogCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CatalogCache;
    return Array.isArray(parsed.products) ? parsed : null;
  } catch {
    return null;
  }
}

export function newClientUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `sp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function emit(name: string, detail?: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export async function queueSale(input: {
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
  staffName: string;
  receiptPreview: string;
}) {
  const record: PendingSale = {
    clientUuid: input.payload.clientUuid,
    createdAt: new Date().toISOString(),
    payload: input.payload,
    totalCents: input.totalCents,
    itemCount: input.itemCount,
    staffName: input.staffName,
    receiptPreview: input.receiptPreview,
    status: 'pending',
  };
  await idbPut(record);
  emit('stockpilot:pending-changed');
  return record;
}

export async function listPendingSales(): Promise<PendingSale[]> {
  const rows = await idbGetAll<PendingSale>();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function pendingCount(): Promise<number> {
  return (await listPendingSales()).length;
}

export async function removePendingSale(clientUuid: string) {
  await idbDelete(clientUuid);
  emit('stockpilot:pending-changed');
}

export async function resetFailedPendingSales(): Promise<number> {
  const rows = await listPendingSales();
  const failed = rows.filter((row) => row.status === 'failed');
  for (const row of failed) {
    await idbPut({ ...row, status: 'pending', error: undefined });
  }
  if (failed.length) emit('stockpilot:pending-changed');
  return failed.length;
}

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
  errors: string[];
}

export async function syncPendingSales(): Promise<SyncResult> {
  const pending = (await listPendingSales()).filter((sale) => sale.status === 'pending');
  const result: SyncResult = { synced: 0, failed: 0, remaining: 0, errors: [] };

  for (const sale of pending) {
    try {
      await apiRequest('/sales', { method: 'POST', body: sale.payload });
      await idbDelete(sale.clientUuid);
      result.synced += 1;
    } catch (error) {
      if (error instanceof NetworkError) break;
      if (error instanceof ApiError) {
        await idbPut({
          ...sale,
          status: 'failed',
          error: error.message,
        });
        result.failed += 1;
        result.errors.push(error.message);
      }
    }
  }

  result.remaining = (await listPendingSales()).length;
  emit('stockpilot:pending-changed');
  if (result.synced || result.failed) emit('stockpilot:sync-complete', result);
  return result;
}
