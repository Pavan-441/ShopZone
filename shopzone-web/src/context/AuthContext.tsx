import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { LoginResponse } from '../core/api';
import type { AdminSession, SessionUser } from '../core/models';

const USER_KEYS = ['isLoggedIn', 'userId', 'userName', 'userEmail', 'userRole', 'cartId', 'userToken'];
const ADMIN_KEYS = ['isAdminLoggedIn', 'adminEmail', 'adminRole', 'adminToken'];

function readUser(): SessionUser | null {
  const token = localStorage.getItem('userToken');
  const id = Number(localStorage.getItem('userId'));
  const name = localStorage.getItem('userName');
  const email = localStorage.getItem('userEmail');
  if (localStorage.getItem('isLoggedIn') !== 'true' || !token || !id || !name || !email) return null;
  const cartId = Number(localStorage.getItem('cartId'));
  return {
    id,
    name,
    email,
    role: localStorage.getItem('userRole') || 'CUSTOMER',
    cartId: cartId || undefined,
    token,
  };
}

function readAdmin(): AdminSession | null {
  const token = localStorage.getItem('adminToken');
  const email = localStorage.getItem('adminEmail');
  if (localStorage.getItem('isAdminLoggedIn') !== 'true' || !token || !email) return null;
  return {
    email,
    role: localStorage.getItem('adminRole') || 'ADMIN',
    token,
  };
}

interface AuthContextValue {
  user: SessionUser | null;
  admin: AdminSession | null;
  isLoggedIn: boolean;
  isAdmin: boolean;
  loginPrompt: number;
  startSession: (res: LoginResponse, fallbackEmail?: string) => SessionUser;
  updateProfile: (name: string, email: string) => void;
  promptLogin: () => void;
  logout: () => void;
  startAdminSession: (res: LoginResponse) => void;
  logoutAdmin: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => readUser());
  const [admin, setAdmin] = useState<AdminSession | null>(() => readAdmin());
  const [loginPrompt, setLoginPrompt] = useState(0);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || USER_KEYS.includes(e.key)) setUser(readUser());
      if (e.key === null || ADMIN_KEYS.includes(e.key)) setAdmin(readAdmin());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const startSession = useCallback((res: LoginResponse, fallbackEmail = '') => {
    const id = res.userId ?? res.id;
    const session: SessionUser = {
      id,
      name: res.name,
      email: res.email || fallbackEmail,
      role: res.role || 'CUSTOMER',
      cartId: res.cartId,
      token: res.accessToken,
    };
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem('userId', String(session.id));
    localStorage.setItem('userName', session.name);
    localStorage.setItem('userEmail', session.email);
    localStorage.setItem('userRole', session.role);
    localStorage.setItem('userToken', session.token);
    if (session.cartId) localStorage.setItem('cartId', String(session.cartId));
    setUser(session);
    return session;
  }, []);

  const updateProfile = useCallback((name: string, email: string) => {
    localStorage.setItem('userName', name);
    localStorage.setItem('userEmail', email);
    setUser((prev) => (prev ? { ...prev, name, email } : prev));
  }, []);

  const promptLogin = useCallback(() => setLoginPrompt((n) => n + 1), []);

  const logout = useCallback(() => {
    USER_KEYS.forEach((k) => localStorage.removeItem(k));
    setUser(null);
  }, []);

  const startAdminSession = useCallback((res: LoginResponse) => {
    localStorage.setItem('isAdminLoggedIn', 'true');
    localStorage.setItem('adminEmail', res.email);
    localStorage.setItem('adminRole', res.role || 'ADMIN');
    localStorage.setItem('adminToken', res.accessToken);
    setAdmin({ email: res.email, role: res.role || 'ADMIN', token: res.accessToken });
  }, []);

  const logoutAdmin = useCallback(() => {
    ADMIN_KEYS.forEach((k) => localStorage.removeItem(k));
    setAdmin(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        admin,
        isLoggedIn: user !== null,
        isAdmin: admin !== null,
        loginPrompt,
        startSession,
        updateProfile,
        promptLogin,
        logout,
        startAdminSession,
        logoutAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
