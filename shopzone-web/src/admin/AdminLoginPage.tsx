import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';
import { LockScreen } from '../pos/LockScreen';

export type PortalLoginMode = 'super-admin' | 'admin' | 'staff';

export function AdminLoginPage({ mode = 'admin' }: { mode?: PortalLoginMode }) {
  const { boundLocation, bindLocation, startAdminSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  // Filled when the email has an account in several stores and the API asks which one to reset.
  const [resetStores, setResetStores] = useState<Array<{ storeId: number; storeName: string }>>([]);
  const [resetStoreId, setResetStoreId] = useState<number | undefined>(undefined);
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = mode === 'super-admin';
  const isPosTerminal = mode === 'staff';

  const title = isSuperAdmin
    ? 'Platform Super Admin'
    : isPosTerminal
      ? 'POS Terminal — Location Login'
      : 'Store Admin Sign In';

  const subtitle = isSuperAdmin
    ? 'SaaS Owner sign in — manage all rented stores, plans, and platform settings.'
    : isPosTerminal
      ? 'Sign in with your store email & password to activate this POS counter. Staff will then unlock with their passcode.'
      : 'Sign in with your Store Admin credentials to manage products, staff PINs, settings, and reports.';

  const badge = isSuperAdmin ? 'Root Platform' : isPosTerminal ? 'POS Counter' : 'Store Admin';

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isSuperAdmin) {
        const res = await api.loginSuperAdmin({ email, password });
        startAdminSession(res, 'super-admin');
        toast.success(`Welcome, ${res.name}`);
        navigate('/super-admin', { replace: true });
        return;
      }

      if (isPosTerminal) {
        const loc = await api.loginLocation({ email, password });
        bindLocation(loc.storeId, loc.locationName || loc.storeName, loc.locationToken, loc.locationEmail);
        setPassword('');
        toast.success(`Location "${loc.locationName || loc.storeName}" active. Enter your PIN to start.`);
        return;
      }

      // Owner sign-in without a counter: it opens the back office but does not activate this device as a location.
      const res = await api.loginAdmin({ email, password });
      startAdminSession(res, 'admin');
      toast.success(`Welcome, ${res.name}`);
      navigate('/terminal', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid credentials'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.forgotAdminPassword(resetEmail.trim());
      setOtpSent(true);
      toast.success(res.devOtp ? `${res.message} (Dev OTP: ${res.devOtp})` : res.message);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.resetAdminPassword({
        email: resetEmail.trim(),
        otp: resetOtp.trim(),
        newPassword: resetNewPass,
        storeId: resetStoreId,
      });
      if (res.chooseStore) {
        setResetStores(res.chooseStore);
        setResetStoreId(res.chooseStore[0]?.storeId);
        toast.info(res.message);
        return;
      }
      setResetStores([]);
      setResetStoreId(undefined);
      toast.success(res.message);
      setEmail(resetEmail.trim());
      setForgotOpen(false);
      setOtpSent(false);
      setResetOtp('');
      setResetNewPass('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Once the location is signed in, this address is the counter's lock screen.
  if (isPosTerminal && boundLocation) return <LockScreen location={boundLocation} />;

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submitCredentials}>
        <div className="spread">
          <h1 style={{ margin: 0 }}>{title}</h1>
          <span className="badge info">{badge}</span>
        </div>
        <p className="muted">{subtitle}</p>
        {error && (
          <div className={`alert ${/expired|suspended/i.test(error) ? 'warning' : 'error'}`}>
            <i className="fas fa-circle-exclamation" />{' '}
            <span>
              {error}
              {/expired|suspended/i.test(error) && (
                <span style={{ display: 'block', fontSize: '0.82rem', marginTop: 4 }}>
                  Contact your platform administrator to reactivate your store subscription.
                </span>
              )}
            </span>
          </div>
        )}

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
          <PasswordInput
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} {isPosTerminal ? 'Activate Location & Enter PIN' : 'Sign in'}
        </button>

        {!isSuperAdmin && (
          <div
            className="row wrap"
            style={{ justifyContent: 'space-between', fontSize: '0.85rem', paddingTop: 6, borderTop: '1px solid var(--border)' }}
          >
            <Link to="/pos/login">POS Terminal</Link>
          </div>
        )}
      </form>

      {forgotOpen && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Reset Owner Password">
          <form className="modal" onSubmit={otpSent ? handleResetPassword : handleSendOtp} style={{ maxWidth: 420 }}>
            <div className="card-head">
              <h2>Reset Owner Password</h2>
              <button type="button" className="icon-btn" onClick={() => setForgotOpen(false)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack" style={{ gap: 12 }}>
              <div className="field">
                <label>Store Owner / Manager Email</label>
                <input
                  className="input"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                />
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
                    <PasswordInput
                      minLength={6}
                      required
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                    />
                  </div>
                  {resetStores.length > 0 && (
                    <div className="field">
                      <label>Store</label>
                      <select className="input" value={resetStoreId} onChange={(e) => setResetStoreId(Number(e.target.value))}>
                        {resetStores.map((s) => (
                          <option key={s.storeId} value={s.storeId}>{s.storeName}</option>
                        ))}
                      </select>
                    </div>
                  )}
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
