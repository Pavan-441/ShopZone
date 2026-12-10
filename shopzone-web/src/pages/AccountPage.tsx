import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AddressForm } from '../components/AddressForm';
import { useAddresses } from '../context/AddressContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatAddress,
  formatINR,
  statusTone,
  type KhataAccount,
  type ReturnRequest,
  type SavedAddress,
} from '../core/models';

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

  const [khata, setKhata] = useState<KhataAccount | null>(null);
  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [loadingM5, setLoadingM5] = useState(true);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayMode, setRepayMode] = useState('UPI');
  const [repayRef, setRepayRef] = useState('');
  const [payingKhata, setPayingKhata] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoadingM5(true);
    Promise.all([api.getMyKhata(), api.getMyReturns()])
      .then(([k, r]) => {
        setKhata(k);
        setReturnsList(r);
      })
      .catch(() => {})
      .finally(() => setLoadingM5(false));
  }, [user]);

  if (!user) return null;

  async function submitRepayment(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(repayAmount);
    if (!amt || amt <= 0) {
      toast.error('Enter a valid repayment amount');
      return;
    }
    setPayingKhata(true);
    try {
      const updated = await api.payMyKhata({
        amount: amt,
        paymentMode: repayMode,
        referenceNo: repayRef.trim() || undefined,
      });
      setKhata(updated);
      setRepayAmount('');
      setRepayRef('');
      toast.success('Khata repayment recorded');
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to record repayment'));
    } finally {
      setPayingKhata(false);
    }
  }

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

      <section className="card" id="khata">
        <div className="card-head">
          <h2>My Khata (Credit Account)</h2>
        </div>
        <div className="card-body stack" style={{ gap: 16 }}>
          {loadingM5 ? (
            <div className="skeleton" style={{ height: 90 }} />
          ) : khata ? (
            <>
              <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                <div className="card" style={{ padding: 14 }}>
                  <div className="subtle">Credit Limit</div>
                  <div className="strong" style={{ fontSize: 18 }}>{formatINR(khata.creditLimit)}</div>
                </div>
                <div className="card" style={{ padding: 14 }}>
                  <div className="subtle">Current Balance</div>
                  <div className="strong" style={{ fontSize: 18, color: khata.currentBalance > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {formatINR(khata.currentBalance)}
                  </div>
                </div>
                <div className="card" style={{ padding: 14 }}>
                  <div className="subtle">Available Credit</div>
                  <div className="strong" style={{ fontSize: 18 }}>{formatINR(khata.availableCredit)}</div>
                </div>
              </div>

              <form className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }} onSubmit={submitRepayment}>
                <div className="field" style={{ minWidth: 140 }}>
                  <label>Repay Amount (₹)</label>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    step="0.01"
                    placeholder="e.g. 500"
                    value={repayAmount}
                    onChange={(e) => setRepayAmount(e.target.value)}
                  />
                </div>
                <div className="field" style={{ minWidth: 130 }}>
                  <label>Mode</label>
                  <select className="input" value={repayMode} onChange={(e) => setRepayMode(e.target.value)}>
                    <option value="UPI">UPI</option>
                    <option value="CARD">CARD</option>
                    <option value="NETBANKING">NETBANKING</option>
                    <option value="CASH">CASH</option>
                  </select>
                </div>
                <div className="field" style={{ minWidth: 180 }}>
                  <label>Reference No. (optional)</label>
                  <input
                    className="input"
                    placeholder="Txn / UTR"
                    value={repayRef}
                    onChange={(e) => setRepayRef(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={payingKhata}>
                  {payingKhata && <span className="spinner" />} Pay Khata
                </button>
              </form>

              {khata.entries.length === 0 ? (
                <p className="muted">No Khata ledger transactions yet.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Reference</th>
                        <th>Mode</th>
                        <th style={{ textAlign: 'right' }}>Amount</th>
                        <th style={{ textAlign: 'right' }}>Balance After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {khata.entries.map((entry) => (
                        <tr key={entry.id}>
                          <td>{new Date(entry.createdAt).toLocaleDateString()}</td>
                          <td>
                            <span className={`badge ${entry.entryType === 'CREDIT' ? 'success' : 'warning'}`}>
                              {entry.entryType}
                            </span>
                          </td>
                          <td>{entry.notes || entry.referenceType || '—'}</td>
                          <td>{entry.paymentMode || '—'}</td>
                          <td style={{ textAlign: 'right' }}>{formatINR(entry.amount)}</td>
                          <td style={{ textAlign: 'right' }}>{formatINR(entry.balanceAfter)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="muted">Unable to load Khata account.</p>
          )}
        </div>
      </section>

      <section className="card" id="returns">
        <div className="card-head">
          <h2>My Returns (RMA)</h2>
        </div>
        <div className="card-body">
          {loadingM5 ? (
            <div className="skeleton" style={{ height: 80 }} />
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
                          <Link to={`/orders/${r.orderId}`}>
                            {r.order?.orderNumber || `#${r.orderId}`}
                          </Link>
                        ) : (
                          r.posBill?.billNumber || 'POS'
                        )}
                      </td>
                      <td>
                        {r.items.map((i) => `${i.product?.name || `#${i.productId}`} ×${i.qty}`).join(', ')}
                      </td>
                      <td>{r.resolution}</td>
                      <td>
                        <span className={`badge ${statusTone(r.status)}`}>{r.status}</span>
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
