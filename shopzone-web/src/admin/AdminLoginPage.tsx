import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';

export function AdminLoginPage() {
  const { startAdminSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.loginAdmin({ email, password });
      startAdminSession(res);
      toast.success('Signed in to Admin Portal');
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid admin credentials'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 440 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <h1>Admin Sign In</h1>
        <p className="muted">Sign in with your ShopZone administrator account.</p>
        {error && <div className="alert error"><i className="fas fa-circle-exclamation" /> {error}</div>}
        <div className="field">
          <label>Admin email</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Password</label>
          <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Sign in
        </button>
        <Link to="/" className="btn btn-ghost btn-sm">Back to storefront</Link>
      </form>
    </div>
  );
}
