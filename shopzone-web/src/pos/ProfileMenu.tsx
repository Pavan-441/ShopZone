import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang, type Lang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';
import { getStorefrontUrl } from '../core/storefrontUrl';

const LANG_OPTIONS: Array<{ code: Lang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'te', label: 'తె' },
  { code: 'hi', label: 'हिं' },
];

/** The signed-in person's icon at the bottom of the side rail, with everything about their session in its menu. */
export function ProfileMenu() {
  const { admin, boundLocation, logoutAdmin, clearBoundLocation } = useAuth();
  const { settings } = useSettings();
  const { lang, setLang } = useLang();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const role = admin?.role || 'CASHIER';
  const isAdmin = role === 'ADMIN';
  const displayName = admin?.name || admin?.email || 'Staff';
  const roleLabel = admin?.customRoleName || role;
  const locationLabel = boundLocation?.storeName || settings?.storeName || `Store #${admin?.storeId ?? 1}`;
  const close = () => setOpen(false);

  /** Ends this person's session; the counter stays activated and asks for the next PIN. */
  function lock() {
    logoutAdmin();
    navigate('/pos/login');
  }

  /** Also forgets the store, so the location email and password are needed again. */
  function signOut() {
    clearBoundLocation();
    navigate('/pos/login');
  }

  return (
    <div className="profile" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="profile-btn"
        title={`${displayName} (${roleLabel})`}
        aria-label={`Profile and settings for ${displayName}`}
        aria-expanded={open}
        aria-controls="profile-menu"
        onClick={() => setOpen((o) => !o)}
      >
        {displayName.slice(0, 2).toUpperCase()}
      </button>

      {open && (
        <div id="profile-menu" className="card sz-menu profile-menu">
          <div className="sz-menu-head">
            <strong>{displayName}</strong>
            <span className="subtle">{roleLabel} · {locationLabel}</span>
          </div>

          {isAdmin && (
            <a href={getStorefrontUrl(settings?.storeName || boundLocation?.storeName)} target="_blank" rel="noopener noreferrer" onClick={close}>
              <i className="fas fa-bag-shopping" /> View Storefront
            </a>
          )}
          {isAdmin && (
            <>
              <Link to="/terminal/settings" onClick={close}><i className="fas fa-gear" /> Store Settings</Link>
              <Link to="/terminal/staff" onClick={close}><i className="fas fa-user-shield" /> Staff &amp; PINs</Link>
            </>
          )}

          <div className="profile-lang" role="group" aria-label="Language">
            <span><i className="fas fa-language" /> Language</span>
            <div>
              {LANG_OPTIONS.map((opt) => (
                <button key={opt.code} type="button" aria-pressed={lang === opt.code} onClick={() => setLang(opt.code)}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {admin?.portal === 'pos' ? (
            <>
              <button type="button" onClick={lock}><i className="fas fa-lock" /> Lock</button>
              <button type="button" onClick={signOut}><i className="fas fa-right-from-bracket" /> Sign Out Location</button>
            </>
          ) : (
            <button type="button" onClick={signOut}><i className="fas fa-right-from-bracket" /> Logout</button>
          )}
        </div>
      )}
    </div>
  );
}
