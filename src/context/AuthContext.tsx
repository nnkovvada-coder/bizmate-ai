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
import type { UsageSummary, UserSummary } from '../shared/catalog.ts';
import { apiFetch, registerUnauthorizedHandler, setAuthToken } from '../lib/api.ts';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

interface AuthResponse {
  token: string;
  user: UserSummary;
  usage: UsageSummary;
}

interface MeResponse {
  user: UserSummary;
  usage: UsageSummary;
}

interface AuthContextValue {
  user: UserSummary | null;
  usage: UsageSummary | null;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: () => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  updateUser: (user: UserSummary) => void;
  updateUsage: (usage: UsageSummary) => void;
  rotateToken: (token: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timerRef = useRef<number | null>(null);

  const dismissToast = useCallback(() => {
    setToast(null);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    timerRef.current = window.setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
      setUsage(null);
      showToast('Your session ended. Please sign in again.', 'neutral');
    });
  }, [showToast]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
    setAuthToken(data.token);
    setUser(data.user);
    setUsage(data.usage);
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const data = await apiFetch<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: { name, email, password },
      auth: false,
    });
    setAuthToken(data.token);
    setUser(data.user);
    setUsage(data.usage);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local memory session regardless
    }
    setAuthToken(null);
    setUser(null);
    setUsage(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const data = await apiFetch<MeResponse>('/api/auth/me');
    setUser(data.user);
    setUsage(data.usage);
  }, []);

  const rotateToken = useCallback((token: string) => {
    setAuthToken(token);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      usage,
      toast,
      showToast,
      dismissToast,
      login,
      signup,
      logout,
      refreshMe,
      updateUser: setUser,
      updateUsage: setUsage,
      rotateToken,
    }),
    [user, usage, toast, showToast, dismissToast, login, signup, logout, refreshMe, rotateToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider.');
  return ctx;
}
