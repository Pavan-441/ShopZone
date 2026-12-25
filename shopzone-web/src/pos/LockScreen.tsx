import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth, type BoundLocation } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';
import './LockScreen.css';

const MIN_PIN = 4;
const MAX_PIN = 8;
/** Long enough that a longer PIN is not tried at every digit: each wrong PIN counts toward the store's lockout. */
const TYPING_PAUSE_MS = 800;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'DEL'] as const;

/** The locked counter: the shop with its shutter down on the left, the PIN pad on the right. */
export function LockScreen({ location }: { location: BoundLocation }) {
  const { clearBoundLocation } = useAuth();
  const [ownerMode, setOwnerMode] = useState(false);

  return (
    <div className="lock">
      <ShopFront name={location.storeName} storeId={location.storeId} />
      <main className="lock-panel">
        <div className="lock-form">
          {ownerMode ? (
            <OwnerSignIn token={location.token} onBack={() => setOwnerMode(false)} />
          ) : (
            <>
              <PinPad token={location.token} />
              <div className="lock-links">
                <button type="button" onClick={() => setOwnerMode(true)}>No PIN yet? Owner or manager sign in</button>
                <button type="button" onClick={clearBoundLocation}>Sign out store location</button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function ShopFront({ name, storeId }: { name: string; storeId: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parts = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className="lock-shop" aria-label={`${name}, store ${storeId}`}>
      <div className="lock-sign">
        <span className="lock-sign-name">{name}</span>
        <span>Store #{storeId}</span>
      </div>
      <div className="lock-shutter">
        <div className="lock-slats">
          <time className="lock-time" dateTime={now.toISOString()}>
            {part('hour')}:{part('minute')}<small>{part('dayPeriod')}</small>
          </time>
          <div className="lock-date">{date}</div>
          <div className="lock-handle" aria-hidden="true"><i className="fas fa-lock" /></div>
        </div>
      </div>
    </section>
  );
}

function PinPad({ token }: { token: string }) {
  const { startAdminSession, clearBoundLocation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [pin, setPin] = useState('');
  const [shown, setShown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const press = useCallback(
    (key: string) => {
      if (checking) return;
      setError(null);
      if (key === 'CLR') setPin('');
      else if (key === 'DEL') setPin((p) => p.slice(0, -1));
      else setPin((p) => (p.length < MAX_PIN ? p + key : p));
    },
    [checking],
  );

  const unlock = useCallback(
    async (passcode: string) => {
      setChecking(true);
      try {
        const res = await api.loginStaffByPasscode({ passcode, locationToken: token });
        startAdminSession(res, 'pos');
        toast.success(`Unlocked by ${res.name} (${res.role})`);
        navigate('/terminal', { replace: true });
      } catch (err) {
        const message = errorMessage(err, 'Wrong PIN');
        // The next person, or the next try, always starts from an empty PIN.
        setPin('');
        setChecking(false);
        if (/not activated/i.test(message)) {
          // The location sign-in expired or was made by an older version: activate the counter again.
          toast.error(message);
          clearBoundLocation();
        } else {
          setError(message);
        }
      }
    },
    [token, startAdminSession, toast, navigate, clearBoundLocation],
  );

  // There is no unlock button: the PIN is tried once typing pauses, or at once when it cannot get any longer.
  useEffect(() => {
    if (checking || pin.length < MIN_PIN) return;
    const timer = window.setTimeout(() => void unlock(pin), pin.length === MAX_PIN ? 0 : TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [pin, checking, unlock]);

  // A keyboard or number pad works straight away, without clicking a field first.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('DEL');
      else if (e.key === 'Escape' || e.key === 'Delete') press('CLR');
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !checking && pin.length >= MIN_PIN) void unlock(pin);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [press, unlock, pin, checking]);

  return (
    <>
      <h1>Enter your PIN</h1>

      <div className={`lock-pin${error ? ' wrong' : ''}`}>
        <div className="lock-digits" role="status" aria-label={checking ? 'Checking PIN' : `${pin.length} digits entered`}>
          {Array.from({ length: Math.max(MIN_PIN, pin.length) }, (_, i) => (
            <span key={i} className={i < pin.length ? 'on' : ''}>{shown ? pin[i] : ''}</span>
          ))}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={shown ? 'Hide PIN' : 'Show PIN'}
          aria-pressed={shown}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((s) => !s)}
        >
          <i className={`fas ${shown ? 'fa-eye-slash' : 'fa-eye'}`} />
        </button>
      </div>

      <p className={`lock-note${error ? ' wrong' : ''}`} role={error ? 'alert' : undefined}>
        {error ?? (checking ? 'Checking…' : '4 to 8 digits. It unlocks when you finish typing.')}
      </p>

      <div className="lock-keys">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={key === 'CLR' || key === 'DEL' ? 'soft' : ''}
            aria-label={key === 'CLR' ? 'Clear' : key === 'DEL' ? 'Delete last digit' : undefined}
            // Keeps the focus off the key, so Enter or Space on a keyboard cannot press it again.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => press(key)}
          >
            {key === 'CLR' ? 'Clear' : key === 'DEL' ? <i className="fas fa-delete-left" /> : key}
          </button>
        ))}
      </div>
    </>
  );
}

/** For an owner or manager who has no PIN yet: email and password, then straight to Staff & PINs to set one. */
function OwnerSignIn({ token, onBack }: { token: string; onBack: () => void }) {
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
      // The server checks the account belongs to this counter's store and returns a counter-only session.
      const res = await api.loginCounterOwner({ email: email.trim(), password, locationToken: token });
      startAdminSession(res, 'pos');
      toast.success('Signed in. Set your PIN in Staff & PINs.');
      navigate(res.role === 'ADMIN' ? '/terminal/staff' : '/terminal', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password'));
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h1>Owner or manager sign in</h1>
      <p className="muted">For an owner or manager who has no PIN yet. After signing in, set your PIN in Staff &amp; PINs.</p>
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="owner-email">Email</label>
        <input id="owner-email" className="input" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label>Password</label>
        <PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
        {busy && <span className="spinner" />} Sign in
      </button>
      <div className="lock-links">
        <button type="button" onClick={onBack}>Back to PIN</button>
      </div>
    </form>
  );
}
