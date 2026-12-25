import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';
import { safeReturnUrl, useStorePath } from '../core/storefront';

export function LoginPage() {
  const { startSession } = useAuth();
  const { storeName, sellsOnline } = useSettings();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const pLink = useStorePath();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [otpSent, setOtpSent] = useState(false);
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
      navigate(safeReturnUrl(params.get('returnUrl'), pLink('/')), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <h1>Login to {storeName}</h1>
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
          <div className="spread">
            <label>Password</label>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: 0, minHeight: 'auto', fontSize: '0.82rem' }}
              onClick={() => {
                setResetEmail(email);
                setOtpSent(false);
                setForgotOpen(true);
              }}
            >
              Forgot password?
            </button>
          </div>
          <PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Login
        </button>
        {sellsOnline && (
          <p className="muted" style={{ textAlign: 'center' }}>
            New to {storeName}? <Link to={`${pLink('/signup')}?returnUrl=${encodeURIComponent(safeReturnUrl(params.get('returnUrl'), pLink('/')))}`}>Create an account</Link>
          </p>
        )}
      </form>

      {forgotOpen && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Reset Customer Password">
          <form
            className="modal"
            style={{ maxWidth: 420 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (!otpSent) {
                  const res = await api.forgotPassword(resetEmail.trim());
                  setOtpSent(true);
                  toast.success(res.devOtp ? `${res.message} (Dev OTP: ${res.devOtp})` : res.message);
                } else {
                  const res = await api.resetPassword({
                    email: resetEmail.trim(),
                    otp: resetOtp.trim(),
                    newPassword: resetNewPass,
                  });
                  toast.success(res.message);
                  setEmail(resetEmail.trim());
                  setForgotOpen(false);
                  setOtpSent(false);
                  setResetOtp('');
                  setResetNewPass('');
                }
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="card-head">
              <h2>Reset Password</h2>
              <button type="button" className="icon-btn" onClick={() => setForgotOpen(false)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack" style={{ gap: 12 }}>
              <div className="field">
                <label>Account Email</label>
                <input className="input" type="email" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} />
              </div>
              {otpSent && (
                <>
                  <div className="field">
                    <label>6-Digit OTP</label>
                    <input
                      className="input"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                  </div>
                  <div className="field">
                    <label>New Password</label>
                    <PasswordInput minLength={6} required value={resetNewPass} onChange={(e) => setResetNewPass(e.target.value)} />
                  </div>
                </>
              )}
              <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setForgotOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy && <span className="spinner" />} {otpSent ? 'Update Password' : 'Send OTP'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function SignupPage() {
  const { startSession } = useAuth();
  const { storeName } = useSettings();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const pLink = useStorePath();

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
      toast.success(`Account created! Welcome to ${storeName}.`);
      navigate(safeReturnUrl(params.get('returnUrl'), pLink('/')), { replace: true });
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
          <PasswordInput required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Create account
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          Already have an account? <Link to={`${pLink('/login')}?returnUrl=${encodeURIComponent(safeReturnUrl(params.get('returnUrl'), pLink('/')))}`}>Login</Link>
        </p>
      </form>
    </div>
  );
}
