import { useEffect, useState } from 'react';
import { PasswordInput } from '../components/PasswordInput';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type FeatureFlags, type TenantStore } from '../core/models';

const TENANT_MODULE_LIST: Array<{ key: keyof FeatureFlags; label: string }> = [
  { key: 'pos', label: 'POS Billing Terminal' },
  { key: 'onlineStore', label: 'Online Storefront' },
  { key: 'b2bMode', label: 'B2B Wholesale Mode' },
  { key: 'khata', label: 'Customer Credit Account' },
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
  const [planPrices, setPlanPrices] = useState<{ SILVER: number; GOLD: number; PREMIUM: number }>({
    SILVER: 499,
    GOLD: 999,
    PREMIUM: 1999,
  });
  const [savingPrices, setSavingPrices] = useState(false);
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
    ownerPasscode: '',
    locationName: '',
    locationEmail: '',
    locationPassword: '',
    locationAddress: '',
    smtpHost: '',
    smtpPort: '465',
    smtpPassword: '',
    clearMailbox: false,
    featureFlags: { ...DEFAULT_TENANT_FLAGS },
  });
  const [testingMail, setTestingMail] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    storeName: '',
    ownerName: '',
    ownerPasscode: '',
    phone: '',
    gstin: '',
    stateCode: '36',
    address: '',
    subscriptionPlan: 'GOLD' as 'SILVER' | 'GOLD' | 'PREMIUM',
    monthlyRent: '999',
    validDays: '30',
    locationName: '',
    locationEmail: '',
    locationPassword: '',
    locationAddress: '',
    smtpHost: '',
    smtpPort: '465',
    smtpPassword: '',
  });

  async function load() {
    try {
      const [list, prices] = await Promise.all([api.getTenants(), api.getPlanPrices()]);
      setTenants(list);
      setPlanPrices(prices);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load tenant stores'));
    } finally {
      setLoading(false);
    }
  }

  async function saveDefaultPlanPrices(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrices(true);
    try {
      const saved = await api.updatePlanPrices({
        SILVER: Number(planPrices.SILVER || 0),
        GOLD: Number(planPrices.GOLD || 0),
        PREMIUM: Number(planPrices.PREMIUM || 0),
      });
      setPlanPrices(saved);
      toast.success('Default Silver / Gold / Premium plan prices updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPrices(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createStore(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { smtpHost, smtpPort, smtpPassword, ...rest } = form;
      await api.createTenant({
        ...rest,
        locationName: form.locationName.trim(),
        locationEmail: form.locationEmail.trim().toLowerCase(),
        locationPassword: form.locationPassword,
        locationAddress: form.locationAddress.trim() || undefined,
        monthlyRent: Number(form.monthlyRent || 0),
        validDays: Number(form.validDays || 30),
        ...(smtpHost.trim() && smtpPassword.trim()
          ? { smtpHost: smtpHost.trim(), smtpPort: Number(smtpPort || 465), smtpPassword: smtpPassword.trim() }
          : {}),
      });
      toast.success(`Tenant store "${form.storeName}" created`);
      setModalOpen(false);
      setForm({
        storeName: '',
        ownerName: '',
        ownerPasscode: '',
        phone: '',
        gstin: '',
        stateCode: '36',
        address: '',
        subscriptionPlan: 'GOLD',
        monthlyRent: '999',
        validDays: '30',
        locationName: '',
        locationEmail: '',
        locationPassword: '',
        locationAddress: '',
        smtpHost: '',
        smtpPort: '465',
        smtpPassword: '',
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
      toast.success(`Renewed ${t.storeName} for +30 days (${formatINR(t.monthlyRent ?? 0)}/mo)`);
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
    const rent = planPrices[plan] ?? (plan === 'PREMIUM' ? 1999 : plan === 'GOLD' ? 999 : 499);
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
      ownerPasscode: '',
      locationName: t.locationName || '',
      locationEmail: t.locationEmail || '',
      locationPassword: '',
      locationAddress: t.locationAddress || '',
      smtpHost: t.smtpHost || '',
      smtpPort: String(t.smtpPort ?? 465),
      smtpPassword: '',
      clearMailbox: false,
      featureFlags: { ...DEFAULT_TENANT_FLAGS, ...(t.featureFlags ?? {}) },
    });
  }

  async function sendTestEmail() {
    if (!editingTenant) return;
    setTestingMail(true);
    try {
      const res = await api.sendTenantTestEmail(editingTenant.id);
      if (res.sent) toast.success(res.message);
      else toast.error(res.message);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTestingMail(false);
    }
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
        locationName: editForm.locationName.trim(),
        ...(editForm.locationEmail.trim() ? { locationEmail: editForm.locationEmail.trim().toLowerCase() } : {}),
        ...(editForm.locationPassword.trim() ? { locationPassword: editForm.locationPassword.trim() } : {}),
        locationAddress: editForm.locationAddress.trim(),
        ...(editForm.ownerPasscode.trim() ? { ownerPasscode: editForm.ownerPasscode.trim() } : {}),
        ...(editForm.smtpHost.trim() && editForm.smtpPassword.trim()
          ? {
              smtpHost: editForm.smtpHost.trim(),
              smtpPort: Number(editForm.smtpPort || 465),
              smtpPassword: editForm.smtpPassword.trim(),
            }
          : {}),
        ...(editForm.clearMailbox ? { clearMailbox: true } : {}),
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
          <p className="subtle">Rent out ShopZone to other businesses, configure plan prices, and manage custom store rents</p>
        </div>
        <button type="button" className="btn btn-accent" onClick={() => {
          setForm((prev) => ({ ...prev, monthlyRent: String(planPrices[prev.subscriptionPlan] ?? 999) }));
          setModalOpen(true);
        }}>
          <i className="fas fa-plus" /> New Rented Store
        </button>
      </div>

      {/* Super Admin Dynamic Plan Pricing */}
      <section className="card">
        <form className="card-body row wrap" style={{ gap: 12, alignItems: 'flex-end' }} onSubmit={saveDefaultPlanPrices}>
          <div>
            <div className="strong">Default Plan Pricing (INR / Month)</div>
            <div className="subtle">Used for new stores &amp; plan switches (you can still set a custom rent per store)</div>
          </div>
          <div className="field" style={{ width: 130 }}>
            <label>SILVER (₹)</label>
            <input
              className="input"
              type="number"
              min="0"
              value={planPrices.SILVER}
              onChange={(e) => setPlanPrices({ ...planPrices, SILVER: Number(e.target.value) })}
            />
          </div>
          <div className="field" style={{ width: 130 }}>
            <label>GOLD (₹)</label>
            <input
              className="input"
              type="number"
              min="0"
              value={planPrices.GOLD}
              onChange={(e) => setPlanPrices({ ...planPrices, GOLD: Number(e.target.value) })}
            />
          </div>
          <div className="field" style={{ width: 130 }}>
            <label>PREMIUM (₹)</label>
            <input
              className="input"
              type="number"
              min="0"
              value={planPrices.PREMIUM}
              onChange={(e) => setPlanPrices({ ...planPrices, PREMIUM: Number(e.target.value) })}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={savingPrices}>
            {savingPrices ? 'Saving...' : 'Save Plan Prices'}
          </button>
        </form>
      </section>

      <section className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Store &amp; Owner</th>
              <th>Location (POS Login)</th>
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
                  <div className="subtle">{t.ownerName || 'Owner'}{t.mailboxConfigured ? ' · mailbox saved' : ''}</div>
                </td>
                <td>
                  {t.locationEmail || t.locationName ? (
                    <>
                      <div className="strong">{t.locationName || t.storeName}</div>
                      <div className="subtle">{t.locationEmail || '—'}</div>
                      {t.locationAddress && (
                        <div className="subtle" style={{ fontSize: '0.78rem' }}>{t.locationAddress}</div>
                      )}
                    </>
                  ) : (
                    <span className="badge warning">Not configured</span>
                  )}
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
          <form className="modal" onSubmit={saveTenantEdit} style={{ maxWidth: 680 }} autoComplete="off">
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
              <div className="field span-2">
                <label htmlFor="edit-owner-pin">New owner PIN (only if the owner lost theirs)</label>
                <input
                  id="edit-owner-pin"
                  className="input"
                  name="owner-pin-reset"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  placeholder="Leave blank to keep the current PIN"
                  value={editForm.ownerPasscode}
                  onChange={(e) => setEditForm({ ...editForm, ownerPasscode: e.target.value.replace(/\D/g, '') })}
                />
              </div>

              <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>Location Details (POS Terminal Login)</strong>
                <span className="subtle">Used at /pos/login to activate counters. Reset codes and store emails go to and from this address.</span>
              </div>
              <div className="field">
                <label>Location Name</label>
                <input className="input" value={editForm.locationName} onChange={(e) => setEditForm({ ...editForm, locationName: e.target.value })} />
              </div>
              <div className="field">
                <label>Location Email ID</label>
                <input className="input" type="email" autoComplete="off" name="store-location-email" value={editForm.locationEmail} onChange={(e) => setEditForm({ ...editForm, locationEmail: e.target.value })} />
              </div>
              <div className="field">
                <label>Reset Location Password (optional)</label>
                <input className="input" type="text" autoComplete="off" name="store-location-password" placeholder="Leave blank to keep current" value={editForm.locationPassword} onChange={(e) => setEditForm({ ...editForm, locationPassword: e.target.value })} />
              </div>
              <div className="field">
                <label>Location Address (Optional)</label>
                <input className="input" value={editForm.locationAddress} onChange={(e) => setEditForm({ ...editForm, locationAddress: e.target.value })} />
              </div>

              <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>Location mailbox (optional)</strong>
                <span className="subtle">
                  {editingTenant.mailboxConfigured
                    ? `Saved: store emails are sent from ${editingTenant.locationEmail} through ${editingTenant.smtpHost}.`
                    : 'Not saved: store emails go through the platform mail account, with replies to the location email.'}{' '}
                  For Gmail use smtp.gmail.com, port 465 and an app password (Google Account, Security, App passwords).
                </span>
              </div>
              <div className="field">
                <label htmlFor="edit-smtp-host">Mail server</label>
                <input id="edit-smtp-host" className="input" placeholder="smtp.gmail.com" value={editForm.smtpHost} onChange={(e) => setEditForm({ ...editForm, smtpHost: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="edit-smtp-port">Port</label>
                <input id="edit-smtp-port" className="input" type="number" min="1" max="65535" value={editForm.smtpPort} onChange={(e) => setEditForm({ ...editForm, smtpPort: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="edit-smtp-pass">App password</label>
                <PasswordInput id="edit-smtp-pass" autoComplete="new-password" name="store-mailbox-password" placeholder={editingTenant.mailboxConfigured ? 'Leave blank to keep the saved one' : ''} value={editForm.smtpPassword} onChange={(e) => setEditForm({ ...editForm, smtpPassword: e.target.value })} />
              </div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                {editingTenant.mailboxConfigured && (
                  <label className="row" style={{ gap: 6 }}>
                    <input type="checkbox" checked={editForm.clearMailbox} onChange={(e) => setEditForm({ ...editForm, clearMailbox: e.target.checked })} />
                    Remove the saved mailbox
                  </label>
                )}
                <button type="button" className="btn btn-outline btn-sm" disabled={testingMail} onClick={sendTestEmail}>
                  {testingMail && <span className="spinner" />} Send test email to the location email
                </button>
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
          <form className="modal" onSubmit={createStore} autoComplete="off">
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
                <label htmlFor="new-owner-pin">Owner PIN (4–8 digits) *</label>
                <PasswordInput
                  id="new-owner-pin"
                  name="new-owner-pin"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  minLength={4}
                  maxLength={8}
                  required
                  value={form.ownerPasscode}
                  onChange={(e) => setForm({ ...form, ownerPasscode: e.target.value.replace(/\D/g, '') })}
                />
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

              <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>Location Details (POS Terminal Login)</strong>
                <span className="subtle">Activates the store's counters at /pos/login. The owner then unlocks with their PIN. Reset codes and store emails use this address.</span>
              </div>
              <div className="field">
                <label>Location Name *</label>
                <input className="input" required placeholder="e.g. Main Counter / Jubilee Hills" value={form.locationName} onChange={(e) => setForm({ ...form, locationName: e.target.value })} />
              </div>
              <div className="field">
                <label>Location Email ID *</label>
                <input className="input" type="email" required autoComplete="off" name="new-location-email" placeholder="e.g. pos.store@domain.com" value={form.locationEmail} onChange={(e) => setForm({ ...form, locationEmail: e.target.value })} />
              </div>
              <div className="field">
                <label>Location Password *</label>
                <PasswordInput minLength={6} required autoComplete="new-password" name="new-location-password" value={form.locationPassword} onChange={(e) => setForm({ ...form, locationPassword: e.target.value })} />
              </div>
              <div className="field">
                <label>Location Address (Optional)</label>
                <input className="input" placeholder="Branch / counter address" value={form.locationAddress} onChange={(e) => setForm({ ...form, locationAddress: e.target.value })} />
              </div>

              <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>Location mailbox (optional)</strong>
                <span className="subtle">
                  Lets store emails come from the location email. For Gmail use smtp.gmail.com, port 465 and an app
                  password. Leave blank to use the platform mail account.
                </span>
              </div>
              <div className="field">
                <label htmlFor="new-smtp-host">Mail server</label>
                <input id="new-smtp-host" className="input" placeholder="smtp.gmail.com" value={form.smtpHost} onChange={(e) => setForm({ ...form, smtpHost: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="new-smtp-port">Port</label>
                <input id="new-smtp-port" className="input" type="number" min="1" max="65535" value={form.smtpPort} onChange={(e) => setForm({ ...form, smtpPort: e.target.value })} />
              </div>
              <div className="field span-2">
                <label htmlFor="new-smtp-pass">App password</label>
                <PasswordInput id="new-smtp-pass" autoComplete="new-password" name="new-mailbox-password" value={form.smtpPassword} onChange={(e) => setForm({ ...form, smtpPassword: e.target.value })} />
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
