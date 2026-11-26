/**
 * Tiny IndexedDB wrapper for the offline POS queue. Falls back to localStorage
 * in private-browsing modes where IndexedDB is unavailable.
 */
const DB_NAME = 'stockpilot-offline';
const DB_VERSION = 1;
const STORE = 'pending-sales';
const FALLBACK_KEY = 'stockpilot.pending-sales.fallback';

let dbPromise: Promise<IDBDatabase> | null = null;
let fallbackMode = false;

function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    fallbackMode = true;
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'clientUuid' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

function readFallback<T>(): T[] {
  try {
    return JSON.parse(localStorage.getItem(FALLBACK_KEY) || '[]') as T[];
  } catch {
    return [];
  }
}

function writeFallback<T>(rows: T[]) {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(rows));
}

export async function idbGetAll<T>(): Promise<T[]> {
  if (fallbackMode) return readFallback<T>();
  try {
    const db = await openDB();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
  } catch {
    fallbackMode = true;
    return readFallback<T>();
  }
}

export async function idbPut<T extends { clientUuid: string }>(record: T): Promise<void> {
  if (fallbackMode) {
    const rows = readFallback<T>().filter((row) => row.clientUuid !== record.clientUuid);
    rows.push(record);
    writeFallback(rows);
    return;
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    fallbackMode = true;
    const rows = readFallback<T>().filter((row) => row.clientUuid !== record.clientUuid);
    rows.push(record);
    writeFallback(rows);
  }
}

export async function idbDelete(key: string): Promise<void> {
  if (fallbackMode) {
    writeFallback(readFallback<{ clientUuid: string }>().filter((row) => row.clientUuid !== key));
    return;
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    fallbackMode = true;
    writeFallback(readFallback<{ clientUuid: string }>().filter((row) => row.clientUuid !== key));
  }
}
