import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  type ContactMessage,
  type PosCustomerPage,
  type PosCustomerProfile,
} from '../core/models';

const EMPTY_FORM = {
  businessName: '',
  name: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  stateCode: '36',
  isWholesale: false,
};

export function AdminCustomersPage() {
  const toast = useToast();
  const [list, setList] = useState<PosCustomerPage | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // Bumped after a save, to ask for the same page again.
  const [reloads, setReloads] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PosCustomerProfile | 'new' | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  // The API searches and pages through all of the store's customers. The rows on screen stay until the next ones
  // arrive, and only the answer to the latest question counts.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const next = await api.listPosCustomers(query.trim(), page);
        if (stale) return;
        const lastPage = Math.max(1, Math.ceil(next.total / next.pageSize));
        // The list can get shorter while its last page is open.
        if (page > lastPage) setPage(lastPage);
        else setList(next);
      } catch (err) {
        if (stale) return;
        // Rows of an earlier search would look like the answer to this one.
        setList(null);
        toast.error(errorMessage(err, 'Failed to load customers'));
      } finally {
        if (!stale) setLoading(false);
      }
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, page, reloads]);

  /** Opens another page at its first row; the buttons are below the table. */
  function openPage(next: number): void {
    setPage(next);
    window.scrollTo({ top: 0 });
  }

  function openNew() {
    setEditing('new');
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(c: PosCustomerProfile) {
    setEditing(c);
    setForm({
      businessName: c.businessName ?? '',
      name: c.name ?? '',
      phone: c.phone ?? '',
      email: c.email ?? '',
      gstin: c.gstin ?? '',
      address: c.address ?? '',
      stateCode: c.stateCode ?? '36',
      isWholesale: c.role === 'B2B_BUYER',
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        businessName: form.businessName.trim() || undefined,
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        gstin: form.gstin.trim().toUpperCase() || undefined,
        address: form.address.trim() || undefined,
        stateCode: form.stateCode.trim() || '36',
        isWholesale: form.isWholesale,
      };
      if (editing === 'new') {
        await api.createPosCustomer(payload);
        toast.success('Customer profile created');
      } else if (editing) {
        await api.updatePosCustomer(editing.id, payload);
        toast.success('Customer profile updated');
      }
      setEditing(null);
      setReloads((n) => n + 1);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const firstRow = list ? (list.page - 1) * list.pageSize + 1 : 0;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Customers &amp; Shop Profiles{list && ` (${list.total})`}</h1>
          <p className="subtle">Manage retail customers and B2B wholesale shop profiles used in POS &amp; billing.</p>
        </div>
        <div className="row wrap" style={{ gap: 8, minWidth: 0 }}>
          <input
            className="input"
            style={{ width: 320, maxWidth: '100%' }}
            placeholder="Search name, shop, phone, email, GSTIN..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
          <button type="button" className="btn btn-accent" onClick={openNew}>
            + Add Customer
          </button>
        </div>
      </div>

      <section className="card table-wrap">
        {!list ? (
          <div className="card-body subtle">{loading ? 'Loading customers...' : 'The customers could not be loaded.'}</div>
        ) : list.customers.length === 0 ? (
          <div className="card-body empty"><p>No customer profiles found.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Shop / Customer</th>
                <th>Phone &amp; Email</th>
                <th>GSTIN &amp; Address</th>
                <th>Type</th>
                <th>Credit / Balance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.customers.map((c) => (
                <tr key={c.id}>
                  <td>#{c.id}</td>
                  <td>
                    <div className="strong">{c.businessName || c.name}</div>
                    {c.businessName && <div className="subtle">{c.name}</div>}
                  </td>
                  <td>
                    <div>{c.phone || '—'}</div>
                    <div className="subtle">{c.email || '—'}</div>
                  </td>
                  <td>
                    <div>{c.gstin || '—'}</div>
                    <div className="subtle">{c.address || '—'}</div>
                  </td>
                  <td>
                    <span className={`badge ${c.role === 'B2B_BUYER' ? 'warning' : 'info'}`}>
                      {c.role === 'B2B_BUYER' ? 'Wholesale B2B' : 'Retail'}
                    </span>
                  </td>
                  <td>
                    <div className="subtle">Balance: {formatINR(c.currentBalance)}</div>
                  </td>
                  <td>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openEdit(c)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {list && list.total > list.pageSize && (
        <div className="spread wrap">
          <span className="subtle">
            Showing {firstRow}–{firstRow + list.customers.length - 1} of {list.total}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={list.page === 1}
              onClick={() => openPage(list.page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={list.page * list.pageSize >= list.total}
              onClick={() => openPage(list.page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={save} style={{ maxWidth: 560 }}>
            <div className="card-head">
              <h2>{editing === 'new' ? 'Add Customer / Shop Profile' : `Edit Customer #${editing.id}`}</h2>
              <button type="button" className="icon-btn" onClick={() => setEditing(null)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body form-grid">
              <div className="field">
                <label>Customer / Owner Name *</label>
                <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label>Shop / Business Name</label>
                <input className="input" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
              </div>
              <div className="field">
                <label>Mobile Number *</label>
                <input className="input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Email (optional)</label>
                <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field">
                <label>GSTIN {form.isWholesale ? '*' : '(optional)'}</label>
                <input
                  className="input"
                  maxLength={15}
                  required={form.isWholesale}
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="field">
                <label>State Code</label>
                <input className="input" maxLength={2} value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value })} />
              </div>
              <label className="check span-2" htmlFor="cust-wholesale">
                <input
                  id="cust-wholesale"
                  type="checkbox"
                  checked={form.isWholesale}
                  onChange={(e) => setForm({ ...form, isWholesale: e.target.checked })}
                />
                <span>
                  <span className="strong">Wholesale / B2B shop</span>
                  <span className="subtle" style={{ display: 'block', fontSize: '0.82rem' }}>
                    Bills use wholesale prices. Needs the shop's GSTIN.
                  </span>
                </span>
              </label>
              <div className="field span-2">
                <label>Address (optional)</label>
                <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);

  useEffect(() => {
    api.getContactMessages().then(setMessages).catch(() => {});
  }, []);

  return (
    <div className="stack">
      <h1>Customer Messages ({messages.length})</h1>
      {messages.length === 0 ? (
        <div className="card empty"><p>No customer messages yet.</p></div>
      ) : (
        messages.map((m) => (
          <div key={m.id} className="card card-body stack" style={{ gap: 6 }}>
            <div className="spread wrap">
              <strong>{m.subject}</strong>
              <span className="subtle">{m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}</span>
            </div>
            <div className="subtle">{m.name} ({m.email})</div>
            <p>{m.message}</p>
          </div>
        ))
      )}
    </div>
  );
}
