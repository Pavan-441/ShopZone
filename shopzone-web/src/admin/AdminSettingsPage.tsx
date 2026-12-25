import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_ROLE_PERMISSIONS, useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type FeatureFlags, type RenewalRequest, type RolePermissions, type StaffModuleFlags, type StaffRoleKey, type StoreSettings } from '../core/models';

const FEATURE_META: Array<{ key: keyof FeatureFlags; label: string; desc: string }> = [
  { key: 'pos', label: 'POS Billing Terminal', desc: 'Counter billing, cash shifts, split payments & thermal/A4 receipts' },
  { key: 'onlineStore', label: 'Online Storefront', desc: 'Public shopping cart, checkout, and online order tracking' },
  { key: 'b2bMode', label: 'B2B Wholesale Mode', desc: 'Wholesale shop profiles, slab pricing & B2B order channel' },
  { key: 'khata', label: 'Customer Credit Account', desc: 'Credit limits, partial settlements, and customer ledgers' },
  { key: 'purchases', label: 'Suppliers & Purchases (GRN)', desc: 'Vendor management, POs, purchase bills & supplier payables' },
  { key: 'returns', label: 'Returns (RMA) & Credit Notes', desc: 'Post-delivery inspection and store credit notes' },
  { key: 'promos', label: 'Coupons & Scheme Rules', desc: 'Discount coupons and Buy X Get Y / slab promotions' },
  { key: 'analytics', label: 'Copilot, Expiry-Rescue & Statements', desc: 'Reorder Copilot, P&L, GSTR, Balance Sheet & Ledger Book' },
];

const PLAN_PRESETS: Record<'SILVER' | 'GOLD' | 'PREMIUM', FeatureFlags> = {
  SILVER: {
    pos: true,
    onlineStore: false,
    b2bMode: false,
    khata: true,
    purchases: false,
    returns: false,
    promos: false,
    analytics: false,
  },
  GOLD: {
    pos: true,
    onlineStore: true,
    b2bMode: false,
    khata: true,
    purchases: true,
    returns: true,
    promos: true,
    analytics: false,
  },
  PREMIUM: {
    pos: true,
    onlineStore: true,
    b2bMode: true,
    khata: true,
    purchases: true,
    returns: true,
    promos: true,
    analytics: true,
  },
};

/** What happened to the owner's newest renewal request. */
function RenewalOutcome({ renewal }: { renewal: RenewalRequest }) {
  const date = (value?: string | null) => (value ? new Date(value).toLocaleDateString() : '');
  return (
    <div className="card-body row wrap" style={{ borderTop: '1px solid var(--border)' }}>
      {renewal.requestStatus === 'PENDING' && (
        <>
          <span className="badge warning">Waiting</span>
          <span>
            Renewal for {renewal.requestDays} days requested on {date(renewal.createdAt)}
            {renewal.paymentRef ? `, payment reference ${renewal.paymentRef}` : ''}.
          </span>
        </>
      )}
      {renewal.requestStatus === 'ACCEPTED' && (
        <>
          <span className="badge success">Accepted</span>
          <span>Your last renewal request was accepted on {date(renewal.decidedAt)}.</span>
        </>
      )}
      {renewal.requestStatus === 'DECLINED' && (
        <>
          <span className="badge danger">Declined</span>
          <span>
            Your last renewal request was declined on {date(renewal.decidedAt)}.
            {renewal.decisionNote ? ` Reason: ${renewal.decisionNote}` : ''} You can send a new one.
          </span>
        </>
      )}
    </div>
  );
}

export function AdminSettingsPage() {
  const { admin } = useAuth();
  const { settings, setSettings, refreshSettings } = useSettings();
  const toast = useToast();

  const [form, setForm] = useState<StoreSettings | null>(null);
  const [flags, setFlags] = useState<FeatureFlags>(PLAN_PRESETS.PREMIUM);
  const [rolePerms, setRolePerms] = useState<RolePermissions>(DEFAULT_ROLE_PERMISSIONS);
  const [plan, setPlan] = useState<'SILVER' | 'GOLD' | 'PREMIUM'>('PREMIUM');
  const [saving, setSaving] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [renewalRef, setRenewalRef] = useState('');
  const [renewal, setRenewal] = useState<RenewalRequest | null>(null);

  const isStoreAdmin = admin?.role === 'ADMIN';
  const isSuperAdmin = admin?.role === 'ADMIN' && (admin?.storeId ?? 1) === 1;
  const isRentedStoreAdmin = admin?.role === 'ADMIN' && (admin?.storeId ?? 1) > 1;

  useEffect(() => {
    if (settings) {
      setForm(settings);
      setFlags({ ...PLAN_PRESETS.PREMIUM, ...(settings.featureFlags ?? {}) });
      setRolePerms({
        MANAGER: { ...DEFAULT_ROLE_PERMISSIONS.MANAGER, ...(settings.rolePermissions?.MANAGER ?? {}) },
        CASHIER: { ...DEFAULT_ROLE_PERMISSIONS.CASHIER, ...(settings.rolePermissions?.CASHIER ?? {}) },
        WAREHOUSE: { ...DEFAULT_ROLE_PERMISSIONS.WAREHOUSE, ...(settings.rolePermissions?.WAREHOUSE ?? {}) },
      });
      const p = (settings.subscriptionPlan ?? 'PREMIUM').toUpperCase();
      if (p === 'SILVER' || p === 'GOLD' || p === 'PREMIUM') setPlan(p);
    } else {
      void refreshSettings();
    }
  }, [settings, refreshSettings]);

  useEffect(() => {
    if (!isRentedStoreAdmin) return;
    // The card works without this line, so a failure here is not worth an error message.
    api.getMyRenewal().then((res) => setRenewal(res.request), () => setRenewal(null));
  }, [isRentedStoreAdmin]);

  function applyPlanPreset(nextPlan: 'SILVER' | 'GOLD' | 'PREMIUM') {
    setPlan(nextPlan);
    setFlags({ ...PLAN_PRESETS[nextPlan] });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload: Partial<StoreSettings> = {
        storeName: form.storeName,
        legalName: form.legalName,
        tagline: form.tagline ?? '',
        gstin: form.gstin ?? '',
        stateCode: form.stateCode,
        phone: form.phone ?? '',
        email: form.email ?? '',
        address: form.address ?? '',
        invoicePrefix: form.invoicePrefix,
        posPrefix: form.posPrefix ?? 'POS',
        upiId: form.upiId ?? '',
        footerNote: form.footerNote ?? '',
      };

      if (isStoreAdmin) {
        payload.rolePermissions = rolePerms;
      }

      if (isSuperAdmin) {
        payload.subscriptionPlan = plan;
        payload.featureFlags = flags;
      }

      const updated = await api.updateStoreSettings(payload);
      setSettings(updated);
      toast.success('Business details & module settings saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestRenewal() {
    setRenewing(true);
    try {
      const res = await api.requestRenewal({ days: 30, paymentRef: renewalRef.trim() || undefined });
      setRenewalRef('');
      toast.success(res.message);
      setRenewal((await api.getMyRenewal()).request);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRenewing(false);
    }
  }

  if (!form) {
    return <div className="skeleton" style={{ height: 240 }} />;
  }

  return (
    <form className="stack" onSubmit={save}>
      <div className="page-head">
        <div>
          <h1>Business Settings &amp; Feature Controls</h1>
          <p className="subtle">Configure store profile printed on Thermal/A4 bills and toggle active modules</p>
        </div>
        <button type="submit" className="btn btn-accent" disabled={saving}>
          {saving && <span className="spinner" />} Save Settings
        </button>
      </div>

      {/* Business Details */}
      <section className="card">
        <div className="card-head"><h3>Business &amp; Invoice Details</h3></div>
        <div className="card-body form-grid">
          <div className="field">
            <label>Store / Brand Name</label>
            <input className="input" required value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} />
          </div>
          <div className="field">
            <label>Legal Entity Name</label>
            <input className="input" required value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
          </div>
          <div className="field span-2">
            <label>Tagline / Subtitle (shown on bills)</label>
            <input className="input" placeholder="e.g. Fresh Groceries & Wholesale Mart" value={form.tagline ?? ''} onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
          </div>
          <div className="field">
            <label>GSTIN (optional)</label>
            <input className="input" maxLength={15} value={form.gstin ?? ''} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
          </div>
          <div className="field">
            <label>State Code (2 digits)</label>
            <input className="input" maxLength={2} required value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value })} />
          </div>
          <div className="field">
            <label>Phone</label>
            <input className="input" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="field">
            <label>Email</label>
            <input className="input" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="field">
            <label>Online Invoice Prefix</label>
            <input className="input" maxLength={16} required value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} />
          </div>
          <div className="field">
            <label>POS Bill Prefix</label>
            <input className="input" maxLength={16} required value={form.posPrefix ?? 'POS'} onChange={(e) => setForm({ ...form, posPrefix: e.target.value.toUpperCase() })} />
          </div>
          <div className="field span-2">
            <label>Store UPI ID (for receipt payment info)</label>
            <input className="input" placeholder="e.g. shopzone@upi" value={form.upiId ?? ''} onChange={(e) => setForm({ ...form, upiId: e.target.value })} />
          </div>
          <div className="field span-2">
            <label>Store Address</label>
            <textarea className="textarea" rows={2} value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="field span-2">
            <label>Receipt Footer Note</label>
            <input className="input" value={form.footerNote ?? ''} onChange={(e) => setForm({ ...form, footerNote: e.target.value })} />
          </div>
        </div>
      </section>

      {/* Self-Serve Store Subscription & Billing (for Rented Store Owners) */}
      {isRentedStoreAdmin && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h3>Your Store Subscription</h3>
              <span className="subtle">
                Pay your rent to the platform owner, then request renewal. They renew the store once the payment is
                confirmed.
              </span>
            </div>
            <span className={`badge ${settings?.rentStatus === 'ACTIVE' ? 'success' : 'danger'}`}>
              {settings?.rentStatus || 'ACTIVE'}
            </span>
          </div>
          <div className="card-body spread wrap" style={{ gap: 16 }}>
            <div className="row wrap" style={{ gap: 24 }}>
              <div>
                <div className="subtle">Plan Tier</div>
                <strong style={{ fontSize: '1.05rem' }}>{settings?.subscriptionPlan || plan}</strong>
              </div>
              <div>
                <div className="subtle">Monthly Rent</div>
                <strong style={{ fontSize: '1.15rem', color: 'var(--navy-900)' }}>
                  {formatINR(settings?.monthlyRent ?? 0)} / month
                </strong>
              </div>
              <div>
                <div className="subtle">Expires On</div>
                <strong>
                  {settings?.planExpiresAt
                    ? new Date(settings.planExpiresAt).toLocaleDateString()
                    : 'Active'}
                </strong>
              </div>
            </div>
            <div className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="renewal-ref">UPI or bank reference (optional)</label>
                <input
                  id="renewal-ref"
                  maxLength={80}
                  value={renewalRef}
                  onChange={(e) => setRenewalRef(e.target.value)}
                  placeholder="e.g. UTR number"
                />
              </div>
              <button type="button" className="btn btn-accent" disabled={renewing || (renewal?.requestStatus === 'PENDING' && !renewalRef.trim())} onClick={handleRequestRenewal}>
                {renewing
                  ? 'Sending...'
                  : renewal?.requestStatus === 'PENDING'
                    ? 'Add payment reference'
                    : 'Request renewal (+30 days)'}
              </button>
            </div>
          </div>
          {renewal && <RenewalOutcome renewal={renewal} />}
        </section>
      )}

      {/* Store Admin — Staff & Role Module Permissions (Your Location) */}
      {isStoreAdmin && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h3>Staff &amp; Role Module Permissions (Your Location)</h3>
              <span className="subtle">
                Choose which modules Managers, Cashiers, and Warehouse staff in your store can access. Modules disabled in your store&apos;s plan remain locked.
              </span>
            </div>
            <span className="badge info">Plan: {plan}</span>
          </div>
          <div className="card-body table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Module</th>
                  <th style={{ textAlign: 'center' }}>Manager</th>
                  <th style={{ textAlign: 'center' }}>Cashier</th>
                  <th style={{ textAlign: 'center' }}>Warehouse</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    { key: 'pos', label: 'POS Billing Terminal' },
                    { key: 'products', label: 'Products Catalog' },
                    { key: 'inventory', label: 'Stock & Batches' },
                    { key: 'onlineStore', label: 'Online Orders' },
                    { key: 'b2bMode', label: 'B2B Wholesale Mode' },
                    { key: 'khata', label: 'Customer Credit Account' },
                    { key: 'purchases', label: 'Suppliers & Purchases' },
                    { key: 'returns', label: 'Returns (RMA)' },
                    { key: 'promos', label: 'Promos & Schemes' },
                    { key: 'analytics', label: 'Profit, GST & Ledger' },
                  ] as Array<{ key: keyof StaffModuleFlags; label: string }>
                ).map((mod) => {
                  const storeAllowed =
                    mod.key === 'products' || mod.key === 'inventory' ? true : Boolean(flags[mod.key]);
                  return (
                    <tr key={mod.key} style={{ opacity: storeAllowed ? 1 : 0.55 }}>
                      <td>
                        <div className="strong">{mod.label}</div>
                        {!storeAllowed && <span className="badge danger">Disabled in Store Plan</span>}
                      </td>
                      {(['MANAGER', 'CASHIER', 'WAREHOUSE'] as StaffRoleKey[]).map((rk) => (
                        <td key={rk} style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            disabled={!storeAllowed}
                            checked={storeAllowed && Boolean(rolePerms[rk]?.[mod.key])}
                            onChange={(e) =>
                              setRolePerms((prev) => ({
                                ...prev,
                                [rk]: { ...prev[rk], [mod.key]: e.target.checked },
                              }))
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Super Admin Rent Plan & Feature Toggles — ONLY visible to Platform Super Admin */}
      {isSuperAdmin && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h3>Super Admin — Subscription Plan &amp; Module Toggles</h3>
              <span className="subtle">
                Choose a rent tier (Silver / Gold / Premium) or toggle individual modules On/Off
              </span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {(['SILVER', 'GOLD', 'PREMIUM'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={`btn btn-sm ${plan === tier ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => applyPlanPreset(tier)}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body form-grid">
            {FEATURE_META.map((item) => (
              <label
                key={item.key}
                className="row"
                style={{
                  padding: 12,
                  border: `1px solid ${flags[item.key] ? 'var(--blue-500)' : 'var(--border)'}`,
                  background: flags[item.key] ? 'var(--blue-50)' : undefined,
                  borderRadius: 'var(--radius)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={flags[item.key]}
                  onChange={(e) => setFlags({ ...flags, [item.key]: e.target.checked })}
                />
                <div className="grow">
                  <div className="strong">{item.label}</div>
                  <div className="subtle">{item.desc}</div>
                </div>
                <span className={`badge ${flags[item.key] ? 'success' : 'danger'}`}>
                  {flags[item.key] ? 'ON' : 'OFF'}
                </span>
              </label>
            ))}
          </div>
        </section>
      )}
    </form>
  );
}
