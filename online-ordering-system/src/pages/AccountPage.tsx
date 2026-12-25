import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { AddressForm } from '../components/AddressForm';
import { useAddresses } from '../context/AddressContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { useStorePath } from '../core/storefront';
import {
  errorMessage,
  formatAddress,
  formatINR,
  resolutionLabel,
  statusTone,
  type ReturnRequest,
  type SavedAddress,
} from '../core/models';

export function AccountPage() {
  const { user, updateProfile, logout } = useAuth();
  const pLink = useStorePath();
  const addressBook = useAddresses();
  const toast = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const [editingAddress, setEditingAddress] = useState<SavedAddress | 'new' | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [returnsError, setReturnsError] = useState<string | null>(null);
  const [loadingReturns, setLoadingReturns] = useState(true);
  useEffect(() => {
    if (!user) return;
    setLoadingReturns(true);
    api
      .getMyReturns()
      .then(setReturnsList)
      .catch((err) => setReturnsError(errorMessage(err, 'Could not load your returns')))
      .finally(() => setLoadingReturns(false));
  }, [user]);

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
      await api.updateUser(user.id, { name: user.name, email: user.email, password: newPassword, currentPassword });
      // A new password signs out every device, this one included.
      toast.success('Password updated. Please sign in with your new password.');
      logout();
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
          <Link to={pLink('/orders')} className="btn btn-outline btn-sm">My Orders</Link>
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

      <section className="card" id="returns">
        <div className="card-head">
          <h2>My Returns (RMA)</h2>
        </div>
        <div className="card-body">
          {loadingReturns ? (
            <div className="skeleton" style={{ height: 80 }} />
          ) : returnsError ? (
            <p className="muted">{returnsError}</p>
          ) : returnsList.length === 0 ? (
            <p className="muted">No return requests yet. You can request a return from any delivered order.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>RMA #</th>
                    <th>Order</th>
                    <th>Items</th>
                    <th>Resolution</th>
                    <th>Status</th>
                    <th>Credit Note</th>
                    <th style={{ textAlign: 'right' }}>Refund</th>
                  </tr>
                </thead>
                <tbody>
                  {returnsList.map((r) => (
                    <tr key={r.id}>
                      <td className="strong">{r.returnNumber}</td>
                      <td>
                        {r.orderId ? (
                          <Link to={pLink(`/orders/${r.orderId}`)}>
                            {r.order?.orderNumber || `#${r.orderId}`}
                          </Link>
                        ) : (
                          r.posBill?.billNumber || 'POS'
                        )}
                      </td>
                      <td>
                        {r.items.map((i) => `${i.product?.name || `#${i.productId}`} ×${i.qty}`).join(', ')}
                      </td>
                      <td>{resolutionLabel(r.resolution)}</td>
                      <td>
                        <span className={`badge ${statusTone(r.status)}`}>{r.status}</span>
                        {r.refundStatus === 'PENDING' && <div className="subtle">Refund on its way</div>}
                      </td>
                      <td>{r.creditNoteNo || '—'}</td>
                      <td style={{ textAlign: 'right' }}>{formatINR(r.refundAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Change password</h2></div>
        <form className="card-body form-grid" onSubmit={changePassword}>
          <div className="field span-2">
            <label>Current password</label>
            <PasswordInput required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="field">
            <label>New password</label>
            <PasswordInput minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <div className="field">
            <label>Confirm password</label>
            <PasswordInput minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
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
