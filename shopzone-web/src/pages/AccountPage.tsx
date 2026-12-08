import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AddressForm } from '../components/AddressForm';
import { useAddresses } from '../context/AddressContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatAddress, type SavedAddress } from '../core/models';

export function AccountPage() {
  const { user, updateProfile, logout } = useAuth();
  const addressBook = useAddresses();
  const toast = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const [editingAddress, setEditingAddress] = useState<SavedAddress | 'new' | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  if (!user) return null;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      await api.updateUser(user.id, { name, email });
      updateProfile(name.trim(), email.trim());
      toast.success('Profile updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!user || newPassword.length < 6 || newPassword !== confirmPassword) {
      toast.error('Passwords must match and be at least 6 characters');
      return;
    }
    setSavingPass(true);
    try {
      await api.updateUser(user.id, { name: user.name, email: user.email, password: newPassword });
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPass(false);
    }
  }

  return (
    <div className="container page stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>My Account</h1>
          <p>{user.name} · {user.email}</p>
        </div>
        <div className="row">
          <Link to="/orders" className="btn btn-outline btn-sm">My Orders</Link>
          <button type="button" className="btn btn-danger btn-sm" onClick={logout}>Logout</button>
        </div>
      </div>

      <section className="card">
        <div className="card-head"><h2>Profile details</h2></div>
        <form className="card-body form-grid" onSubmit={saveProfile}>
          <div className="field">
            <label>Full name</label>
            <input className="input" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label>Email</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="span-2">
            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
              {savingProfile && <span className="spinner" />} Save profile
            </button>
          </div>
        </form>
      </section>

      <section className="card" id="addresses">
        <div className="card-head">
          <h2>Manage addresses</h2>
          {editingAddress === null && addressBook.canAdd && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingAddress('new')}>
              <i className="fas fa-plus" /> Add a new address
            </button>
          )}
        </div>

        {editingAddress === 'new' && (
          <div className="card-body" style={{ background: 'var(--surface-muted)', borderBottom: '1px solid var(--border)' }}>
            <AddressForm
              submitLabel="Save address"
              onSaved={() => {
                setEditingAddress(null);
                toast.success('Address added');
              }}
              onCancel={() => setEditingAddress(null)}
            />
          </div>
        )}

        {!addressBook.loaded ? (
          <div className="card-body"><div className="skeleton" style={{ height: 80 }} /></div>
        ) : addressBook.addresses.length === 0 && editingAddress !== 'new' ? (
          <div className="card-body"><p className="muted">No saved addresses yet. Add one to check out faster.</p></div>
        ) : (
          addressBook.addresses.map((a) =>
            editingAddress && editingAddress !== 'new' && editingAddress.id === a.id ? (
              <div key={a.id} className="card-body" style={{ background: 'var(--surface-muted)', borderTop: '1px solid var(--border)' }}>
                <AddressForm
                  value={a}
                  submitLabel="Save changes"
                  onSaved={() => {
                    setEditingAddress(null);
                    toast.success('Address updated');
                  }}
                  onCancel={() => setEditingAddress(null)}
                />
              </div>
            ) : (
              <div key={a.id} className="spread wrap" style={{ padding: '14px 20px', borderTop: '1px solid var(--border)' }}>
                <div>
                  <div className="row wrap">
                    <strong>{a.fullName}</strong>
                    {a.defaultAddress && <span className="badge info">Default</span>}
                    <span className="muted">{a.phone}</span>
                  </div>
                  <p className="muted" style={{ marginTop: 4 }}>{formatAddress(a)}</p>
                </div>
                <div className="row">
                  {!a.defaultAddress && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => addressBook.makeDefault(a.id).then(() => toast.success('Default address updated'))}
                    >
                      Set as default
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingAddress(a)}>Edit</button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={deletingId === a.id}
                    onClick={async () => {
                      setDeletingId(a.id);
                      try {
                        await addressBook.remove(a.id);
                        toast.info('Address removed');
                      } finally {
                        setDeletingId(null);
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ),
          )
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>Change password</h2></div>
        <form className="card-body form-grid" onSubmit={changePassword}>
          <div className="field">
            <label>New password</label>
            <input className="input" type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <div className="field">
            <label>Confirm password</label>
            <input className="input" type="password" minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </div>
          <div className="span-2">
            <button type="submit" className="btn btn-outline" disabled={savingPass}>
              {savingPass && <span className="spinner" />} Update password
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
