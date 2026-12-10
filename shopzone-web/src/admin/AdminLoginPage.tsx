import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';

export type PortalLoginMode = 'super-admin' | 'admin' | 'staff';

const META: Record<PortalLoginMode, { title: string; subtitle: string; badge: string }> = {
  'super-admin': {
    title: 'Platform Super Admin',
    subtitle: 'SaaS Owner sign in — manage all rented stores, plans, and platform settings.',
    badge: 'Root Platform',
  },
  admin: {
    title: 'Store Owner / Manager Sign In',
    subtitle: 'Sign in to manage your store catalog, billing, reports, and staff.',
    badge: 'Store Admin',
  },
  staff: {
    title: 'Staff Counter / Warehouse Sign In',
    subtitle: 'Cashiers go straight to Billing Counter (POS); Warehouse goes to Stock & Purchases.',
    badge: 'Staff Portal',
  },
};

export function AdminLoginPage({ mode = 'admin' }: { mode?: PortalLoginMode }) {
  const { startAdminSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const info = META[mode];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === 'super-admin'
          ? await api.loginSuperAdmin({ email, password })
          : mode === 'staff'
            ? await api.loginStaff({ email, password })
            : await api.loginAdmin({ email, password });

      startAdminSession(res);
      toast.success(`Welcome, ${res.name}`);

      if (mode === 'super-admin') {
        navigate('/admin/tenants', { replace: true });
      } else if (res.role === 'CASHIER') {
        navigate('/pos', { replace: true });
      } else if (res.role === 'WAREHOUSE') {
        navigate('/admin/inventory', { replace: true });
      } else {
        navigate('/admin', { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err, 'Invalid credentials'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <div className="spread">
          <h1 style={{ margin: 0 }}>{info.title}</h1>
          <span className="badge info">{info.badge}</span>
        </div>
        <p className="muted">{info.subtitle}</p>
        {error && <div className="alert error"><i className="fas fa-circle-exclamation" /> {error}</div>}
        <div className="field">
          <label>Email</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Password</label>
          <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Sign in
        </button>
        <div className="row wrap" style={{ justifyContent: 'space-between', fontSize: '0.85rem', paddingTop: 6, borderTop: '1px solid var(--border)' }}>
          <Link to="/super-admin/login">Super Admin</Link>
          <Link to="/admin/login">Store Admin</Link>
          <Link to="/pos/login">POS Counter</Link>
          <Link to="/staff/login">Warehouse</Link>
          <Link to="/login">Customer</Link>
        </div>
      </form>
    </div>
  );
}
