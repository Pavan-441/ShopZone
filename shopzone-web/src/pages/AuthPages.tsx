import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';

function safeReturnUrl(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

export function LoginPage() {
  const { startSession } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login({ email, password });
      startSession(res, email);
      toast.success(`Welcome back, ${res.name}`);
      navigate(safeReturnUrl(params.get('returnUrl')), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <h1>Login to ShopZone</h1>
        {cart.count > 0 && (
          <div className="alert info">
            <i className="fas fa-cart-shopping" /> {cart.count} item{cart.count === 1 ? '' : 's'} in your cart will be added to your account.
          </div>
        )}
        {error && <div className="alert error"><i className="fas fa-circle-exclamation" /> {error}</div>}
        <div className="field">
          <label>Email</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Password</label>
          <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Login
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          New to ShopZone? <Link to={`/signup?returnUrl=${encodeURIComponent(safeReturnUrl(params.get('returnUrl')))}`}>Create an account</Link>
        </p>
      </form>
    </div>
  );
}

export function SignupPage() {
  const { startSession } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.register({ name, email, password });
      startSession(res, email);
      toast.success('Account created! Welcome to ShopZone.');
      navigate(safeReturnUrl(params.get('returnUrl')), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not create account'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <h1>Create your account</h1>
        {cart.count > 0 && (
          <div className="alert info">
            <i className="fas fa-cart-shopping" /> {cart.count} item{cart.count === 1 ? '' : 's'} in your cart will be added to your account.
          </div>
        )}
        {error && <div className="alert error"><i className="fas fa-circle-exclamation" /> {error}</div>}
        <div className="field">
          <label>Full name</label>
          <input className="input" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Email</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Password (min 6 characters)</label>
          <input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Create account
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          Already have an account? <Link to={`/login?returnUrl=${encodeURIComponent(safeReturnUrl(params.get('returnUrl')))}`}>Login</Link>
        </p>
      </form>
    </div>
  );
}
