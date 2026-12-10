import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type FeatureFlags, type TenantStore } from '../core/models';

const TENANT_MODULE_LIST: Array<{ key: keyof FeatureFlags; label: string }> = [
  { key: 'pos', label: 'POS Billing Terminal' },
  { key: 'onlineStore', label: 'Online Storefront' },
  { key: 'b2bMode', label: 'B2B Wholesale Mode' },
  { key: 'khata', label: 'Customer Khata (Baaki)' },
  { key: 'purchases', label: 'Suppliers & Purchases' },
  { key: 'returns', label: 'Returns (RMA)' },
  { key: 'promos', label: 'Promos & Schemes' },
  { key: 'analytics', label: 'Reports & Analytics' },
];

const DEFAULT_TENANT_FLAGS: FeatureFlags = {
  pos: true,
  onlineStore: true,
  b2bMode: true,
  khata: true,
  purchases: true,
  returns: true,
  promos: true,
  analytics: true,
};

export function AdminTenantsPage() {
  const toast = useToast();
  const [tenants, setTenants] = useState<TenantStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantStore | null>(null);
  const [editForm, setEditForm] = useState({
    storeName: '',
    ownerName: '',
    phone: '',
    gstin: '',
    stateCode: '36',
    address: '',
    monthlyRent: '999',
    subscriptionPlan: 'GOLD' as 'SILVER' | 'GOLD' | 'PREMIUM',
    featureFlags: { ...DEFAULT_TENANT_FLAGS },
  });
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    storeName: '',
    ownerName: '',
    adminEmail: '',
    adminPassword: '',
    phone: '',
    gstin: '',
    stateCode: '36',
    address: '',
    subscriptionPlan: 'GOLD' as 'SILVER' | 'GOLD' | 'PREMIUM',
    monthlyRent: '999',
    validDays: '30',
  });

  async function load() {
    try {
      setTenants(await api.getTenants());
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load tenant stores'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createStore(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createTenant({
        ...form,
        monthlyRent: Number(form.monthlyRent || 0),
        validDays: Number(form.validDays || 30),
      });
      toast.success(`Tenant store "${form.storeName}" created`);
      setModalOpen(false);
      setForm({
        storeName: '',
        ownerName: '',
        adminEmail: '',
        adminPassword: '',
        phone: '',
        gstin: '',
        stateCode: '36',
        address: '',
        subscriptionPlan: 'GOLD',
        monthlyRent: '999',
        validDays: '30',
      });
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function renew(t: TenantStore) {
    try {
      await api.renewTenant(t.id, 30);
      toast.success(`Renewed ${t.storeName} for +30 days`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function toggleStatus(t: TenantStore) {
    const next = t.rentStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await api.updateTenant(t.id, { rentStatus: next });
      toast.info(`${t.storeName} is now ${next}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function changePlan(t: TenantStore, plan: 'SILVER' | 'GOLD' | 'PREMIUM') {
    const rent = plan === 'PREMIUM' ? 1999 : plan === 'GOLD' ? 999 : 499;
    try {
      await api.updateTenant(t.id, { subscriptionPlan: plan, monthlyRent: rent });
      toast.success(`${t.storeName} switched to ${plan}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function openEditModal(t: TenantStore) {
    const p = (t.subscriptionPlan ?? 'GOLD').toUpperCase();
    const plan: 'SILVER' | 'GOLD' | 'PREMIUM' =
      p === 'SILVER' || p === 'GOLD' || p === 'PREMIUM' ? p : 'GOLD';
    setEditingTenant(t);
    setEditForm({
      storeName: t.storeName || '',
      ownerName: t.ownerName || '',
      phone: t.phone || '',
      gstin: t.gstin || '',
      stateCode: t.stateCode || '36',
      address: t.address || '',
      monthlyRent: String(t.monthlyRent ?? 0),
      subscriptionPlan: plan,
      featureFlags: { ...DEFAULT_TENANT_FLAGS, ...(t.featureFlags ?? {}) },
    });
  }

  async function saveTenantEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTenant) return;
    setSaving(true);
    try {
      await api.updateTenant(editingTenant.id, {
        storeName: editForm.storeName.trim(),
        ownerName: editForm.ownerName.trim(),
        phone: editForm.phone.trim(),
        gstin: editForm.gstin.trim().toUpperCase(),
        stateCode: editForm.stateCode.trim() || '36',
        address: editForm.address.trim(),
        monthlyRent: Number(editForm.monthlyRent || 0),
        subscriptionPlan: editForm.subscriptionPlan,
        featureFlags: editForm.featureFlags,
      });
      toast.success(`Updated ${editForm.storeName.trim()} & module access`);
      setEditingTenant(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="skeleton" style={{ height: 260 }} />;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>SaaS Tenant Stores ({tenants.length})</h1>
          <p className="subtle">Rent out ShopZone to other businesses, control plans (Silver/Gold/Premium), and manage rent expiry</p>
        </div>
        <button type="button" className="btn btn-accent" onClick={() => setModalOpen(true)}>
          <i className="fas fa-plus" /> New Rented Store
        </button>
      </div>

      <section className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Store &amp; Owner</th>
              <th>Plan</th>
              <th>Monthly Rent</th>
              <th>Expires On</th>
              <th>Status</th>
              <th>Usage</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id}>
                <td><strong>#{t.id}</strong></td>
                <td>
                  <div className="strong">{t.storeName}</div>
                  <div className="subtle">{t.ownerName || 'Owner'} · {t.email || '—'}</div>
                </td>
                <td>
                  <select
                    className="input"
                    style={{ minHeight: 32, padding: '2px 8px', width: 120 }}
                    value={t.subscriptionPlan || 'PREMIUM'}
                    disabled={t.id === 1}
                    onChange={(e) => changePlan(t, e.target.value as 'SILVER' | 'GOLD' | 'PREMIUM')}
                  >
                    <option value="SILVER">SILVER</option>
                    <option value="GOLD">GOLD</option>
                    <option value="PREMIUM">PREMIUM</option>
                  </select>
                </td>
                <td>{formatINR(t.monthlyRent ?? 0)}</td>
                <td className="subtle">{t.planExpiresAt ? new Date(t.planExpiresAt).toLocaleDateString() : 'Lifetime (Root)'}</td>
                <td>
                  <span className={`badge ${t.rentStatus === 'ACTIVE' ? 'success' : 'danger'}`}>
                    {t.rentStatus || 'ACTIVE'}
                  </span>
                </td>
                <td className="subtle">
                  {t.stats ? `${t.stats.userCount} users · ${t.stats.productCount} items · ${t.stats.billCount} bills` : '—'}
                </td>
                <td>
                  {t.id === 1 ? (
                    <span className="badge info">Platform Root</span>
                  ) : (
                    <div className="row" style={{ gap: 6 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditModal(t)}>Edit &amp; Modules</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => renew(t)}>+30d Renew</button>
                      <button
                        type="button"
                        className={`btn btn-sm ${t.rentStatus === 'SUSPENDED' ? 'btn-accent' : 'btn-danger'}`}
                        onClick={() => toggleStatus(t)}
                      >
                        {t.rentStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {editingTenant && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={saveTenantEdit} style={{ maxWidth: 680 }}>
            <div className="card-head">
              <h2>Edit Store #{editingTenant.id} &amp; Modules</h2>
              <button type="button" className="icon-btn" onClick={() => setEditingTenant(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field">
                <label>Store Name *</label>
                <input className="input" required value={editForm.storeName} onChange={(e) => setEditForm({ ...editForm, storeName: e.target.value })} />
              </div>
              <div className="field">
                <label>Owner Name</label>
                <input className="input" value={editForm.ownerName} onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })} />
              </div>
              <div className="field">
                <label>Phone</label>
                <input className="input" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>GSTIN</label>
                <input className="input" maxLength={15} value={editForm.gstin} onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })} />
              </div>
              <div className="field">
                <label>Plan Tier</label>
                <select
                  className="input"
                  value={editForm.subscriptionPlan}
                  onChange={(e) => {
                    const p = e.target.value as 'SILVER' | 'GOLD' | 'PREMIUM';
                    setEditForm({ ...editForm, subscriptionPlan: p });
                  }}
                >
                  <option value="SILVER">SILVER</option>
                  <option value="GOLD">GOLD</option>
                  <option value="PREMIUM">PREMIUM</option>
                </select>
              </div>
              <div className="field">
                <label>Monthly Rent (INR)</label>
                <input className="input" type="number" min="0" value={editForm.monthlyRent} onChange={(e) => setEditForm({ ...editForm, monthlyRent: e.target.value })} />
              </div>
              <div className="field">
                <label>State Code</label>
                <input className="input" maxLength={2} value={editForm.stateCode} onChange={(e) => setEditForm({ ...editForm, stateCode: e.target.value })} />
              </div>
              <div className="field">
                <label>Address</label>
                <input className="input" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
              </div>

              <div className="span-2">
                <label className="strong" style={{ display: 'block', marginBottom: 8 }}>Enabled Modules for Store #{editingTenant.id}</label>
                <div className="form-grid">
                  {TENANT_MODULE_LIST.map((mod) => (
                    <label key={mod.key} className="row" style={{ padding: 8, border: '1px solid var(--border)', borderRadius: 'var(--radius)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.featureFlags[mod.key])}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            featureFlags: { ...editForm.featureFlags, [mod.key]: e.target.checked },
                          })
                        }
                      />
                      <span className="grow">{mod.label}</span>
                      <span className={`badge ${editForm.featureFlags[mod.key] ? 'success' : 'danger'}`}>
                        {editForm.featureFlags[mod.key] ? 'ON' : 'OFF'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setEditingTenant(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Save Changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {modalOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={createStore}>
            <div className="card-head">
              <h2>Create Rented Tenant Store</h2>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field">
                <label>Store Name *</label>
                <input className="input" required value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} />
              </div>
              <div className="field">
                <label>Owner Name *</label>
                <input className="input" required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
              </div>
              <div className="field">
                <label>Admin Login Email *</label>
                <input className="input" type="email" required value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} />
              </div>
              <div className="field">
                <label>Admin Password *</label>
                <input className="input" type="password" minLength={6} required value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} />
              </div>
              <div className="field">
                <label>Phone</label>
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>GSTIN (optional)</label>
                <input className="input" maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
              </div>
              <div className="field">
                <label>Plan Tier</label>
                <select
                  className="input"
                  value={form.subscriptionPlan}
                  onChange={(e) => {
                    const p = e.target.value as 'SILVER' | 'GOLD' | 'PREMIUM';
                    setForm({ ...form, subscriptionPlan: p, monthlyRent: p === 'PREMIUM' ? '1999' : p === 'GOLD' ? '999' : '499' });
                  }}
                >
                  <option value="SILVER">SILVER (₹499/mo)</option>
                  <option value="GOLD">GOLD (₹999/mo)</option>
                  <option value="PREMIUM">PREMIUM (₹1999/mo)</option>
                </select>
              </div>
              <div className="field">
                <label>Monthly Rent (INR)</label>
                <input className="input" type="number" min="0" value={form.monthlyRent} onChange={(e) => setForm({ ...form, monthlyRent: e.target.value })} />
              </div>
              <div className="field">
                <label>Valid For (Days)</label>
                <input className="input" type="number" min="1" value={form.validDays} onChange={(e) => setForm({ ...form, validDays: e.target.value })} />
              </div>
              <div className="field">
                <label>State Code</label>
                <input className="input" maxLength={2} value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value })} />
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Create Tenant
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
