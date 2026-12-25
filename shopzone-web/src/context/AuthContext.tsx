import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { SESSION_ENDED_EVENT } from '../core/api';
import type { LoginResponse } from '../core/api';
import type { AdminSession, SessionUser } from '../core/models';

const USER_KEYS = ['isLoggedIn', 'userId', 'userName', 'userEmail', 'userRole', 'userStoreId', 'cartId', 'userToken'];
const BOUND_KEYS = ['boundStoreId', 'boundStoreName', 'boundStoreEmail', 'boundLocationToken'];
const ADMIN_KEYS = [
  'isAdminLoggedIn',
  'adminEmail',
  'adminName',
  'adminRole',
  'adminStoreId',
  'adminCustomRoleId',
  'adminCustomRoleName',
  'adminCustomRolePerms',
  'adminPortal',
  'adminToken',
];

function readUser(): SessionUser | null {
  const token = localStorage.getItem('userToken');
  const id = Number(localStorage.getItem('userId'));
  const name = localStorage.getItem('userName');
  const email = localStorage.getItem('userEmail');
  if (localStorage.getItem('isLoggedIn') !== 'true' || !token || !id || !name || !email) return null;
  const cartId = Number(localStorage.getItem('cartId'));
  const storeId = Number(localStorage.getItem('userStoreId'));
  return {
    id,
    name,
    email,
    role: localStorage.getItem('userRole') || 'CUSTOMER',
    storeId: Number.isFinite(storeId) && storeId > 0 ? storeId : undefined,
    cartId: cartId || undefined,
    token,
  };
}

function readAdmin(): AdminSession | null {
  const token = localStorage.getItem('adminToken');
  const email = localStorage.getItem('adminEmail');
  if (localStorage.getItem('isAdminLoggedIn') !== 'true' || !token || !email) return null;
  const storeId = Number(localStorage.getItem('adminStoreId')) || 1;
  const rawPerms = localStorage.getItem('adminCustomRolePerms');
  let customRolePermissions: AdminSession['customRolePermissions'] = null;
  if (rawPerms) {
    try {
      customRolePermissions = JSON.parse(rawPerms);
    } catch {
      customRolePermissions = null;
    }
  }
  const rawCrId = localStorage.getItem('adminCustomRoleId');
  return {
    email,
    name: localStorage.getItem('adminName') || undefined,
    role: localStorage.getItem('adminRole') || 'ADMIN',
    storeId,
    portal: (localStorage.getItem('adminPortal') as AdminSession['portal']) || 'admin',
    customRoleId: rawCrId ? Number(rawCrId) : null,
    customRoleName: localStorage.getItem('adminCustomRoleName') || null,
    customRolePermissions,
    token,
  };
}

export interface BoundLocation {
  storeId: number;
  storeName: string;
  email?: string;
  /** Proof from the server that this counter was activated; sent with every PIN. */
  token: string;
}

function readBoundLocation(): BoundLocation | null {
  const rawId = localStorage.getItem('boundStoreId');
  const storeId = Number(rawId);
  const token = localStorage.getItem('boundLocationToken');
  // Counters activated before location tokens existed have to be activated again.
  if (!rawId || !Number.isFinite(storeId) || storeId <= 0 || !token) return null;
  return {
    token,
    storeId,
    storeName: localStorage.getItem('boundStoreName') || `Store #${storeId}`,
    email: localStorage.getItem('boundStoreEmail') || undefined,
  };
}

interface AuthContextValue {
  user: SessionUser | null;
  admin: AdminSession | null;
  boundLocation: BoundLocation | null;
  isLoggedIn: boolean;
  isAdmin: boolean;
  loginPrompt: number;
  startSession: (res: LoginResponse, fallbackEmail?: string) => SessionUser;
  updateProfile: (name: string, email: string) => void;
  promptLogin: () => void;
  logout: () => void;
  bindLocation: (storeId: number, storeName: string, token: string, email?: string) => void;
  clearBoundLocation: () => void;
  startAdminSession: (res: LoginResponse, portal?: AdminSession['portal']) => void;
  logoutAdmin: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => readUser());
  const [admin, setAdmin] = useState<AdminSession | null>(() => readAdmin());
  const [boundLocation, setBoundLocation] = useState<BoundLocation | null>(() => readBoundLocation());
  const [loginPrompt, setLoginPrompt] = useState(0);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || USER_KEYS.includes(e.key)) setUser(readUser());
      if (e.key === null || ADMIN_KEYS.includes(e.key)) setAdmin(readAdmin());
      if (e.key === null || BOUND_KEYS.includes(e.key)) setBoundLocation(readBoundLocation());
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
      storeId: res.storeId ?? 1,
      cartId: res.cartId,
      token: res.accessToken,
    };
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem('userId', String(session.id));
    localStorage.setItem('userName', session.name);
    localStorage.setItem('userEmail', session.email);
    localStorage.setItem('userRole', session.role);
    localStorage.setItem('userStoreId', String(res.storeId ?? 1));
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

  const startAdminSession = useCallback((res: LoginResponse, portal: AdminSession['portal'] = 'admin') => {
    const storeId = res.storeId ?? 1;
    const identity = res.email || res.name || 'Staff';
    localStorage.setItem('isAdminLoggedIn', 'true');
    localStorage.setItem('adminEmail', identity);
    localStorage.setItem('adminName', res.name || identity);
    localStorage.setItem('adminRole', res.role || 'ADMIN');
    localStorage.setItem('adminStoreId', String(storeId));
    localStorage.setItem('adminPortal', portal || 'admin');
    if (res.customRoleId) {
      localStorage.setItem('adminCustomRoleId', String(res.customRoleId));
    } else {
      localStorage.removeItem('adminCustomRoleId');
    }
    if (res.customRoleName) {
      localStorage.setItem('adminCustomRoleName', res.customRoleName);
    } else {
      localStorage.removeItem('adminCustomRoleName');
    }
    if (res.customRolePermissions) {
      localStorage.setItem('adminCustomRolePerms', JSON.stringify(res.customRolePermissions));
    } else {
      localStorage.removeItem('adminCustomRolePerms');
    }
    localStorage.setItem('adminToken', res.accessToken);
    setAdmin({
      email: res.email,
      name: res.name || identity,
      role: res.role || 'ADMIN',
      storeId,
      portal: portal || 'admin',
      customRoleId: res.customRoleId ?? null,
      customRoleName: res.customRoleName ?? null,
      customRolePermissions: res.customRolePermissions ?? null,
      token: res.accessToken,
    });
  }, []);

  const bindLocation = useCallback((storeId: number, storeName: string, token: string, email?: string) => {
    localStorage.setItem('boundStoreId', String(storeId));
    localStorage.setItem('boundStoreName', storeName);
    localStorage.setItem('boundLocationToken', token);
    if (email) localStorage.setItem('boundStoreEmail', email);
    else localStorage.removeItem('boundStoreEmail');
    setBoundLocation({ storeId, storeName, email, token });
  }, []);

  const logoutAdmin = useCallback(() => {
    ADMIN_KEYS.forEach((k) => localStorage.removeItem(k));
    setAdmin(null);
  }, []);

  useEffect(() => {
    const onEnded = (e: Event) => {
      if (e instanceof CustomEvent && e.detail === 'admin') logoutAdmin();
    };
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, [logoutAdmin]);

  const clearBoundLocation = useCallback(() => {
    BOUND_KEYS.forEach((k) => localStorage.removeItem(k));
    setBoundLocation(null);
    ADMIN_KEYS.forEach((k) => localStorage.removeItem(k));
    setAdmin(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        admin,
        boundLocation,
        isLoggedIn: user !== null,
        isAdmin: admin !== null,
        loginPrompt,
        startSession,
        updateProfile,
        promptLogin,
        logout,
        bindLocation,
        clearBoundLocation,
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
