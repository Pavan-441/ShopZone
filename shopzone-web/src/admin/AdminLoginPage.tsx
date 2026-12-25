import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';

export type PortalLoginMode = 'super-admin' | 'admin' | 'staff';

export function AdminLoginPage({ mode = 'admin' }: { mode?: PortalLoginMode }) {
  const { boundLocation, bindLocation, clearBoundLocation, startAdminSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [passcode, setPasscode] = useState('');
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
  const [ownerMode, setOwnerMode] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const lastCheckedPinRef = useRef<string>('');
  const inFlightPinRef = useRef<boolean>(false);

  const isSuperAdmin = mode === 'super-admin';
  const isPosTerminal = mode === 'staff';
  const showPasscodePopup = isPosTerminal && boundLocation !== null;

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
        setPasscode('');
        toast.success(`Location "${loc.locationName || loc.storeName}" active. Enter employee passcode to start.`);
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

  const attemptPasscodeUnlock = useCallback(
    async (pin: string, showErrorOnFail: boolean) => {
      if (!boundLocation || pin.length < 4 || inFlightPinRef.current) return;
      inFlightPinRef.current = true;
      setBusy(true);
      if (showErrorOnFail) setError(null);
      try {
        const res = await api.loginStaffByPasscode({
          passcode: pin,
          locationToken: boundLocation.token,
        });
        startAdminSession(res, 'pos');
        setPasscode('');
        lastCheckedPinRef.current = '';
        toast.success(`Unlocked by ${res.name} (${res.role})`);

        if (res.role === 'WAREHOUSE' || res.role === 'CASHIER' || res.role === 'MANAGER' || res.role === 'ADMIN') {
          navigate('/terminal', { replace: true });
        } else {
          navigate('/pos', { replace: true });
        }
      } catch (err) {
        const message = errorMessage(err, 'Wrong PIN');
        if (/not activated/i.test(message)) {
          // The location sign-in expired or was made by an older version: activate the counter again.
          clearBoundLocation();
          setError(message);
        } else if (showErrorOnFail) {
          setError(message);
        }
      } finally {
        inFlightPinRef.current = false;
        setBusy(false);
      }
    },
    [boundLocation, clearBoundLocation, navigate, startAdminSession, toast],
  );

  async function submitPasscode(e: React.FormEvent) {
    e.preventDefault();
    await attemptPasscodeUnlock(passcode.trim(), true);
  }

  // Auto-unlock once typing pauses on a 4–8 digit PIN. The pause is long enough that a longer PIN is not tried at
  // every digit, because each wrong PIN counts toward the store's lockout.
  useEffect(() => {
    if (!showPasscodePopup || !boundLocation) return;
    const pin = passcode.trim();
    if (pin.length < 4) return;
    if (lastCheckedPinRef.current === pin) return;

    const timer = window.setTimeout(() => {
      lastCheckedPinRef.current = pin;
      void attemptPasscodeUnlock(pin, true);
    }, 800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [passcode, showPasscodePopup, boundLocation, attemptPasscodeUnlock]);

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

  /** For an owner who has no PIN yet: email and password, then straight to Staff & PINs to set one. */
  async function submitOwnerSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!boundLocation) return;
    setBusy(true);
    setError(null);
    try {
      // The server checks the account belongs to this counter's store and returns a counter-only session.
      const res = await api.loginCounterOwner({
        email: ownerEmail.trim(),
        password: ownerPassword,
        locationToken: boundLocation.token,
      });
      startAdminSession(res, 'pos');
      setOwnerPassword('');
      setOwnerMode(false);
      toast.success('Signed in. Set your PIN in Staff & PINs.');
      navigate(res.role === 'ADMIN' ? '/terminal/staff' : '/terminal', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password'));
    } finally {
      setBusy(false);
    }
  }

  function pressKey(k: string) {
    setError(null);
    if (k === 'CLR') {
      lastCheckedPinRef.current = '';
      setPasscode('');
    } else if (k === 'DEL') {
      lastCheckedPinRef.current = '';
      setPasscode((p) => p.slice(0, -1));
    } else if (passcode.length < 8) {
      setPasscode((p) => p + k);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 460 }}>
      <form className="card card-body stack" onSubmit={submitCredentials}>
        <div className="spread">
          <h1 style={{ margin: 0 }}>{title}</h1>
          <span className="badge info">{badge}</span>
        </div>
        <p className="muted">{subtitle}</p>
        {!showPasscodePopup && error && (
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

      {/* Passcode popup after the location sign-in or a POS lock */}
      {showPasscodePopup && ownerMode && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Owner Sign In">
          <form className="modal" onSubmit={submitOwnerSignIn} style={{ maxWidth: 400 }}>
            <div className="card-head">
              <h2 style={{ margin: 0 }}>Owner or manager sign in</h2>
              <span className="badge info">Store #{boundLocation.storeId}</span>
            </div>
            <div className="card-body stack" style={{ gap: 12 }}>
              <p className="muted" style={{ margin: 0 }}>
                For an owner or manager who has no PIN yet. After signing in, set your PIN in Staff &amp; PINs.
              </p>
              {error && (
                <div className="alert error">
                  <i className="fas fa-circle-exclamation" /> {error}
                </div>
              )}
              <div className="field">
                <label>Email</label>
                <input type="email" required autoFocus value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
              </div>
              <div className="field">
                <label>Password</label>
                <PasswordInput required value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
                {busy && <span className="spinner" />} Sign in
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setOwnerMode(false);
                  setError(null);
                }}
              >
                Back to PIN
              </button>
            </div>
          </form>
        </div>
      )}

      {showPasscodePopup && !ownerMode && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Employee Passcode Lock">
          <form className="modal" onSubmit={submitPasscode} style={{ maxWidth: 400 }}>
            <div className="card-head">
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <i className="fas fa-lock" style={{ color: 'var(--orange-500)' }} />
                <h2 style={{ margin: 0 }}>Terminal Locked — Enter PIN</h2>
              </div>
              <span className="badge info">Store #{boundLocation.storeId}</span>
            </div>

            <div className="card-body stack" style={{ gap: 12 }}>
              <div
                className="spread"
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius)',
                  background: '#f8fafc',
                  border: '1px solid var(--border)',
                  fontSize: '0.88rem',
                }}
              >
                <span>
                  Location: <strong>{boundLocation.storeName}</strong>
                </span>
              </div>

              {error && (
                <div className="alert error">
                  <i className="fas fa-circle-exclamation" /> {error}
                </div>
              )}

              <div className="field">
                <label>Employee / Admin Passcode (4–8 digits)</label>
                <PasswordInput
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  required
                  autoFocus
                  placeholder="Enter PIN"
                  style={{ fontSize: '1.45rem', letterSpacing: '0.4em', textAlign: 'center', fontWeight: 700 }}
                  value={passcode}
                  onChange={(e) => {
                    setError(null);
                    lastCheckedPinRef.current = '';
                    setPasscode(e.target.value.replace(/\D/g, '').slice(0, 8));
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'DEL'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn ${k === 'CLR' || k === 'DEL' ? 'btn-ghost' : 'btn-outline'}`}
                    style={{ minHeight: 46, fontSize: '1.05rem', fontWeight: 600 }}
                    onClick={() => pressKey(k)}
                  >
                    {k === 'DEL' ? '⌫' : k}
                  </button>
                ))}
              </div>

              <button type="submit" className="btn btn-accent btn-lg" disabled={busy || passcode.length < 4}>
                {busy && <span className="spinner" />} <i className="fas fa-unlock" /> Unlock POS
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setOwnerMode(true);
                  setError(null);
                }}
              >
                No PIN yet? Owner or manager sign in
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  clearBoundLocation();
                  setPasscode('');
                  setError(null);
                }}
              >
                Sign out Store Location
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
