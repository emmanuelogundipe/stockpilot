import type { BusinessSettings, User } from '../types';

const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export const SESSION_KEY = 'stockpilot.session';
export const ADMIN_KEY = 'stockpilot.admin';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(message: string, status: number, code = 'ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class NetworkError extends Error {
  code = 'NETWORK';
  constructor(message = 'You appear to be offline. The action was saved locally.') {
    super(message);
    this.name = 'NetworkError';
  }
}

export interface StoredSession {
  token: string;
  user: User;
  settings: BusinessSettings;
  savedAt: string;
}

export interface StoredAdmin {
  token: string;
  expiresAt: string;
  sessionMinutes: number;
  savedAt: string;
}

export function getStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session: StoredSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearStoredSession() {
  localStorage.removeItem(SESSION_KEY);
  clearStoredAdmin();
}

export function getStoredAdmin(): StoredAdmin | null {
  try {
    const raw = sessionStorage.getItem(ADMIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAdmin;
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      sessionStorage.removeItem(ADMIN_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredAdmin(admin: StoredAdmin) {
  sessionStorage.setItem(ADMIN_KEY, JSON.stringify(admin));
}

export function clearStoredAdmin() {
  sessionStorage.removeItem(ADMIN_KEY);
}

function tokenFor(admin: boolean): string | null {
  if (admin) return getStoredAdmin()?.token ?? null;
  return getStoredSession()?.token ?? null;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  admin?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, admin = false, signal } = options;
  const token = tokenFor(admin);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new NetworkError();
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const payload = (data || {}) as { error?: string; code?: string; details?: unknown };
    if (response.status === 401) {
      const eventName = admin ? 'stockpilot:admin-expired' : 'stockpilot:session-expired';
      window.dispatchEvent(new CustomEvent(eventName, { detail: payload }));
    }
    throw new ApiError(
      payload.error || `Request failed (${response.status})`,
      response.status,
      payload.code || 'ERROR',
      payload.details,
    );
  }

  return data as T;
}

export async function downloadBackup(): Promise<void> {
  const token = tokenFor(true);
  const response = await fetch(`${BASE}/admin/backup`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let message = 'Could not generate the backup';
    try {
      const data = await response.json();
      message = data.error || message;
    } catch {
      /* ignore */
    }
    throw new ApiError(message, response.status, 'BACKUP_FAILED');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `stockpilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export { BASE as API_BASE };
