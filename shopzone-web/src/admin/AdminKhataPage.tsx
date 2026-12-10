import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  type CustomerKhataSummary,
  type PartyLedgerEntry,
} from '../core/models';

export function AdminKhataPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState<CustomerKhataSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState<CustomerKhataSummary | null>(null);
  const [entries, setEntries] = useState<PartyLedgerEntry[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [entryType, setEntryType] = useState<'' | 'CREDIT' | 'DEBIT'>('');
  const [amountInput, setAmountInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadList() {
    setLoading(true);
    try {
      const list = await api.getAdminKhataList();
      setCustomers(list);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load customer Khata list'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadList();
  }, []);

  async function openCustomer(c: CustomerKhataSummary) {
    setSelected(c);
    setCreditLimitInput(String(c.creditLimit));
    setEntryType('');
    setAmountInput('');
    setNotesInput('');
    setLoadingDetail(true);
    try {
      const detail = await api.getAdminCustomerKhata(c.id);
      setSelected(detail.user);
      setEntries(detail.entries);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load ledger'));
    } finally {
      setLoadingDetail(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const payload: {
        creditLimit?: number;
        entryType?: 'CREDIT' | 'DEBIT';
        amount?: number;
        notes?: string;
      } = {};
      if (creditLimitInput.trim() !== '') {
        payload.creditLimit = Number(creditLimitInput);
      }
      if (entryType && Number(amountInput) > 0) {
        payload.entryType = entryType;
        payload.amount = Number(amountInput);
        if (notesInput.trim()) payload.notes = notesInput.trim();
      }
      await api.adjustCustomerKhata(selected.id, payload);
      toast.success(`Updated Khata for ${selected.name}`);
      await loadList();
      await openCustomer(selected);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to update Khata'));
    } finally {
      setSaving(false);
    }
  }

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.email || '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Customer Khata &amp; Credit Limits</h1>
          <p>Manage B2C/B2B credit limits, inspect customer ledgers, and record manual adjustments.</p>
        </div>
        <input
          className="input"
          style={{ width: 260 }}
          placeholder="Search customer..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: selected ? '1fr 1fr' : '1fr', gap: 20, alignItems: 'start' }}>
        <section className="card">
          <div className="card-body">
            {loading ? (
              <div className="skeleton" style={{ height: 180 }} />
            ) : filtered.length === 0 ? (
              <p className="muted">No customers found.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Role</th>
                      <th style={{ textAlign: 'right' }}>Credit Limit</th>
                      <th style={{ textAlign: 'right' }}>Balance</th>
                      <th style={{ textAlign: 'right' }}>Available</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="strong">{c.name}</div>
                          <div className="subtle">{c.email}</div>
                        </td>
                        <td>{c.role}</td>
                        <td style={{ textAlign: 'right' }}>{formatINR(c.creditLimit)}</td>
                        <td style={{ textAlign: 'right', color: c.currentBalance > 0 ? 'var(--danger)' : 'inherit' }}>
                          {formatINR(c.currentBalance)}
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatINR(c.availableCredit)}</td>
                        <td>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => openCustomer(c)}>
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {selected && (
          <section className="card">
            <div className="card-head">
              <div>
                <h2>{selected.name}</h2>
                <span className="subtle">{selected.email}</span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelected(null)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack" style={{ gap: 16 }}>
              <form className="stack" style={{ gap: 10 }} onSubmit={submitAdjustment}>
                <div className="field">
                  <label>Credit Limit (₹)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step="0.01"
                    value={creditLimitInput}
                    onChange={(e) => setCreditLimitInput(e.target.value)}
                  />
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <div className="field grow">
                    <label>Optional Ledger Adjustment</label>
                    <select className="input" value={entryType} onChange={(e) => setEntryType(e.target.value as '' | 'CREDIT' | 'DEBIT')}>
                      <option value="">None (Only update limit)</option>
                      <option value="CREDIT">CREDIT (Reduce balance)</option>
                      <option value="DEBIT">DEBIT (Increase balance)</option>
                    </select>
                  </div>
                  {entryType && (
                    <div className="field" style={{ width: 130 }}>
                      <label>Amount (₹)</label>
                      <input
                        className="input"
                        type="number"
                        min={0.01}
                        step="0.01"
                        required
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                      />
                    </div>
                  )}
                </div>
                {entryType && (
                  <div className="field">
                    <label>Notes</label>
                    <input
                      className="input"
                      placeholder="Reason for adjustment..."
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                    />
                  </div>
                )}
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving && <span className="spinner" />} Save Khata Update
                </button>
              </form>

              <div>
                <h3 style={{ marginBottom: 8 }}>Ledger History</h3>
                {loadingDetail ? (
                  <div className="skeleton" style={{ height: 100 }} />
                ) : entries.length === 0 ? (
                  <p className="muted">No ledger entries yet.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Type</th>
                          <th>Notes</th>
                          <th style={{ textAlign: 'right' }}>Amount</th>
                          <th style={{ textAlign: 'right' }}>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map((e) => (
                          <tr key={e.id}>
                            <td>{new Date(e.createdAt).toLocaleDateString()}</td>
                            <td>
                              <span className={`badge ${e.entryType === 'CREDIT' ? 'success' : 'warning'}`}>
                                {e.entryType}
                              </span>
                            </td>
                            <td>{e.notes || e.referenceType || '—'}</td>
                            <td style={{ textAlign: 'right' }}>{formatINR(e.amount)}</td>
                            <td style={{ textAlign: 'right' }}>{formatINR(e.balanceAfter)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
