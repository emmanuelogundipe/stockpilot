import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { BusinessSettings, User } from '../types';
import {
  ApiError,
  NetworkError,
  apiRequest,
  clearStoredAdmin,
  clearStoredSession,
  getStoredAdmin,
  getStoredSession,
  setStoredAdmin,
  setStoredSession,
} from '../lib/api';
import { useToast } from './ToastContext';

interface LoginResponse {
  token: string;
  user: User;
  settings: BusinessSettings;
  adminAvailable: boolean;
}

interface UnlockResponse {
  adminToken: string;
  expiresAt: string;
  sessionMinutes: number;
  user: User;
}

interface MeResponse {
  user: User;
  settings: BusinessSettings;
  adminAvailable: boolean;
  adminUnlocked: boolean;
}

interface AdminState {
  token: string;
  expiresAt: string;
  sessionMinutes: number;
}

interface AuthContextValue {
  ready: boolean;
  user: User | null;
  settings: BusinessSettings | null;
  admin: AdminState | null;
  adminUnlocked: boolean;
  isAdminRole: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  unlockAdmin: (pin: string) => Promise<void>;
  lockAdmin: (reason?: string, silent?: boolean) => void;
  refreshAdmin: () => Promise<void>;
  updateSettings: (settings: BusinessSettings) => void;
  sessionMinutes: number;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const DEFAULT_SETTINGS: BusinessSettings = {
  name: 'StockPilot',
  address: '',
  phone: '',
  email: '',
  currency: 'NGN',
  receiptFooter: '',
  adminSessionMinutes: 15,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [admin, setAdmin] = useState<AdminState | null>(() => {
    const stored = getStoredAdmin();
    return stored
      ? { token: stored.token, expiresAt: stored.expiresAt, sessionMinutes: stored.sessionMinutes }
      : null;
  });

  const lastActivityRef = useRef<number>(Date.now());
  const lastRefreshRef = useRef<number>(Date.now());
  const warnedRef = useRef(false);
  const adminRef = useRef<AdminState | null>(admin);
  adminRef.current = admin;

  const sessionMinutes = settings?.adminSessionMinutes || 15;

  const clearAdminState = useCallback(() => {
    clearStoredAdmin();
    setAdmin(null);
    warnedRef.current = false;
  }, []);

  const lockAdmin = useCallback(
    (reason?: string, silent = false) => {
      const hadAdmin = Boolean(adminRef.current);
      if (hadAdmin) {
        apiRequest('/auth/admin/lock', { method: 'POST', admin: true }).catch(() => undefined);
      }
      clearAdminState();
      if (!silent && hadAdmin) {
        toast(reason || 'Owner view locked', { tone: 'warning' });
      }
      if (hadAdmin) {
        window.dispatchEvent(new CustomEvent('stockpilot:admin-locked'));
      }
    },
    [clearAdminState, toast],
  );

  const logout = useCallback(() => {
    if (adminRef.current) {
      apiRequest('/auth/admin/lock', { method: 'POST', admin: true }).catch(() => undefined);
    }
    clearStoredSession();
    setAdmin(null);
    setUser(null);
    setSettings(null);
  }, []);

  // Restore the signed-in session on boot.
  useEffect(() => {
    const stored = getStoredSession();
    if (!stored?.token) {
      setReady(true);
      return;
    }
    let cancelled = false;
    setUser(stored.user);
    setSettings(stored.settings);
    apiRequest<MeResponse>('/auth/me')
      .then((response) => {
        if (cancelled) return;
        setUser(response.user);
        setSettings(response.settings);
        setStoredSession({
          token: stored.token,
          user: response.user,
          settings: response.settings,
          savedAt: new Date().toISOString(),
        });
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          clearStoredSession();
          setUser(null);
          setSettings(null);
          setAdmin(null);
        }
        // Offline: keep the cached session so the POS can keep trading.
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // React to token expiry communicated by the API client.
  useEffect(() => {
    const onSessionExpired = () => {
      clearStoredSession();
      setUser(null);
      setSettings(null);
      setAdmin(null);
      toast('Session expired', { message: 'Please sign in again.', tone: 'warning' });
    };
    const onAdminExpired = () => {
      if (!adminRef.current) return;
      clearAdminState();
      toast('Owner view locked', { message: 'Enter your PIN to continue.', tone: 'warning' });
      window.dispatchEvent(new CustomEvent('stockpilot:admin-locked'));
    };
    window.addEventListener('stockpilot:session-expired', onSessionExpired);
    window.addEventListener('stockpilot:admin-expired', onAdminExpired);
    return () => {
      window.removeEventListener('stockpilot:session-expired', onSessionExpired);
      window.removeEventListener('stockpilot:admin-expired', onAdminExpired);
    };
  }, [clearAdminState, toast]);

  const refreshAdmin = useCallback(async () => {
    if (!adminRef.current) return;
    try {
      const response = await apiRequest<{ adminToken: string; expiresAt: string; sessionMinutes: number }>(
        '/auth/admin/refresh',
        { method: 'POST', admin: true },
      );
      const next: AdminState = {
        token: response.adminToken,
        expiresAt: response.expiresAt,
        sessionMinutes: response.sessionMinutes,
      };
      setAdmin(next);
      setStoredAdmin({ ...next, savedAt: new Date().toISOString() });
      lastRefreshRef.current = Date.now();
      warnedRef.current = false;
    } catch (error) {
      if (error instanceof NetworkError) return;
      clearAdminState();
      toast('Owner view locked', { message: 'Your admin session expired. Enter your PIN again.', tone: 'warning' });
    }
  }, [clearAdminState, toast]);

  // 15-minute inactivity auto-lock + sliding session refresh while active.
  useEffect(() => {
    if (!admin) return;
    const unlockedAt = Date.now();
    lastActivityRef.current = Math.max(lastActivityRef.current, unlockedAt);
    let disposed = false;

    const onActivity = () => {
      if (disposed) return;
      lastActivityRef.current = Date.now();
      const now = Date.now();
      if (now - lastRefreshRef.current > 120_000) {
        lastRefreshRef.current = now;
        void refreshAdmin();
      }
    };

    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));

    const interval = window.setInterval(() => {
      const current = adminRef.current;
      if (!current) return;
      const expires = new Date(current.expiresAt).getTime();
      const remaining = expires - Date.now();
      if (remaining <= 0) {
        lockAdmin('Owner view locked after 15 minutes of inactivity.');
        return;
      }
      if (remaining < 60_000 && !warnedRef.current) {
        warnedRef.current = true;
        toast('Auto-lock in under a minute', {
          message: 'Move the mouse or press a key to extend your owner session.',
          tone: 'warning',
        });
      }
    }, 5_000);

    return () => {
      disposed = true;
      events.forEach((event) => window.removeEventListener(event, onActivity));
      window.clearInterval(interval);
    };
  }, [admin, lockAdmin, refreshAdmin, toast]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setStoredSession({
        token: response.token,
        user: response.user,
        settings: response.settings,
        savedAt: new Date().toISOString(),
      });
      setUser(response.user);
      setSettings(response.settings);
      clearAdminState();
      return response.user;
    },
    [clearAdminState],
  );

  const unlockAdmin = useCallback(async (pin: string) => {
    const response = await apiRequest<UnlockResponse>('/auth/admin/unlock', {
      method: 'POST',
      body: { pin },
    });
    const next: AdminState = {
      token: response.adminToken,
      expiresAt: response.expiresAt,
      sessionMinutes: response.sessionMinutes,
    };
    setAdmin(next);
    setStoredAdmin({ ...next, savedAt: new Date().toISOString() });
    lastActivityRef.current = Date.now();
    lastRefreshRef.current = Date.now();
    warnedRef.current = false;
    setUser(response.user);
  }, []);

  const updateSettings = useCallback((next: BusinessSettings) => {
    setSettings(next);
    const stored = getStoredSession();
    if (stored) setStoredSession({ ...stored, settings: next });
  }, []);

  const adminUnlocked = Boolean(admin && new Date(admin.expiresAt).getTime() > Date.now());
  const isAdminRole = user?.role === 'owner' || user?.role === 'manager';

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      settings,
      admin,
      adminUnlocked,
      isAdminRole,
      login,
      logout,
      unlockAdmin,
      lockAdmin,
      refreshAdmin,
      updateSettings,
      sessionMinutes,
    }),
    [
      ready,
      user,
      settings,
      admin,
      adminUnlocked,
      isAdminRole,
      login,
      logout,
      unlockAdmin,
      lockAdmin,
      refreshAdmin,
      updateSettings,
      sessionMinutes,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

export function useBusinessSettings(): BusinessSettings {
  const { settings } = useAuth();
  return settings || DEFAULT_SETTINGS;
}
