import { useCallback, useEffect, useState } from 'react';
import { listPendingSales, syncPendingSales, type SyncResult } from '../lib/offline';

interface PendingState {
  pending: number;
  failed: number;
  total: number;
  loading: boolean;
  online: boolean;
  syncing: boolean;
}

export function usePendingSales() {
  const [state, setState] = useState<PendingState>({
    pending: 0,
    failed: 0,
    total: 0,
    loading: true,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    syncing: false,
  });

  const refresh = useCallback(async () => {
    try {
      const rows = await listPendingSales();
      setState((current) => ({
        ...current,
        pending: rows.filter((row) => row.status === 'pending').length,
        failed: rows.filter((row) => row.status === 'failed').length,
        total: rows.length,
        loading: false,
      }));
    } catch {
      setState((current) => ({ ...current, loading: false }));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onPending = () => void refresh();
    const goOnline = () => setState((current) => ({ ...current, online: true }));
    const goOffline = () => setState((current) => ({ ...current, online: false }));
    window.addEventListener('stockpilot:pending-changed', onPending);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    const interval = window.setInterval(() => void refresh(), 30_000);
    return () => {
      window.removeEventListener('stockpilot:pending-changed', onPending);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.clearInterval(interval);
    };
  }, [refresh]);

  const sync = useCallback(async (): Promise<SyncResult> => {
    setState((current) => ({ ...current, syncing: true }));
    try {
      const result = await syncPendingSales();
      await refresh();
      return result;
    } finally {
      setState((current) => ({ ...current, syncing: false, online: navigator.onLine }));
    }
  }, [refresh]);

  return { ...state, refresh, sync };
}

export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}
