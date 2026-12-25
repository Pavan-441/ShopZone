import { useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type Coupon, type Product, type SchemeRule, type StoreSettings } from '../core/models';

type Tab = 'coupons' | 'schemes' | 'settings';

export function AdminPromosPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [tab, setTab] = useState<Tab>('coupons');
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [schemes, setSchemes] = useState<SchemeRule[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [couponForm, setCouponForm] = useState({
    code: '',
    type: 'PERCENT' as 'PERCENT' | 'FLAT',
    value: '10',
    minOrderAmount: '0',
    maxDiscount: '',
    usageLimit: '',
    channel: 'ALL',
  });

  const [schemeForm, setSchemeForm] = useState({
    name: '',
    productId: '',
    category: '',
    ruleType: 'QTY_SLAB_DISCOUNT' as 'QTY_SLAB_DISCOUNT' | 'BUY_X_GET_Y',
    minQty: '2',
    freeQty: '0',
    discountPct: '10',
    channel: 'ALL',
  });

  async function loadAll() {
    try {
      const [c, s, st, p] = await Promise.all([
        api.getCoupons(),
        api.getSchemes(),
        api.getManagedSettings(),
        api.getProducts(),
      ]);
      setCoupons(c);
      setSchemes(s);
      setSettings(st);
      setProducts(p);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function addCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createCoupon({
        code: couponForm.code.trim().toUpperCase(),
        type: couponForm.type,
        value: Number(couponForm.value),
        minOrderAmount: Number(couponForm.minOrderAmount || 0),
        maxDiscount: couponForm.maxDiscount ? Number(couponForm.maxDiscount) : undefined,
        usageLimit: couponForm.usageLimit ? Number(couponForm.usageLimit) : undefined,
        channel: couponForm.channel,
        active: true,
      });
      toast.success('Coupon created');
      setCouponForm({ code: '', type: 'PERCENT', value: '10', minOrderAmount: '0', maxDiscount: '', usageLimit: '', channel: 'ALL' });
      setCoupons(await api.getCoupons());
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function removeCoupon(id: number) {
    try {
      await api.deleteCoupon(id);
      toast.info('Coupon deleted');
      setCoupons(await api.getCoupons());
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function addScheme(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createScheme({
        name: schemeForm.name.trim(),
        productId: schemeForm.productId ? Number(schemeForm.productId) : undefined,
        category: schemeForm.category.trim() || undefined,
        ruleType: schemeForm.ruleType,
        minQty: Number(schemeForm.minQty || 1),
        freeQty: Number(schemeForm.freeQty || 0),
        discountPct: Number(schemeForm.discountPct || 0),
        channel: schemeForm.channel,
        active: true,
      });
      toast.success('Scheme rule created');
      setSchemeForm({ name: '', productId: '', category: '', ruleType: 'QTY_SLAB_DISCOUNT', minQty: '2', freeQty: '0', discountPct: '10', channel: 'ALL' });
      setSchemes(await api.getSchemes());
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function removeScheme(id: number) {
    try {
      await api.deleteScheme(id);
      toast.info('Scheme deleted');
      setSchemes(await api.getSchemes());
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await api.updateStoreSettings({
        storeName: settings.storeName,
        legalName: settings.legalName,
        gstin: settings.gstin || undefined,
        stateCode: settings.stateCode,
        address: settings.address || undefined,
        phone: settings.phone || undefined,
        email: settings.email || undefined,
        invoicePrefix: settings.invoicePrefix ?? 'ORD',
      });
      setSettings(updated);
      toast.success('Store GST & Invoice settings saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Promos, Schemes &amp; GST Settings</h1>
        <div className="row">
          <button type="button" className={`btn btn-sm ${tab === 'coupons' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('coupons')}>
            Coupons ({coupons.length})
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'schemes' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('schemes')}>
            Schemes ({schemes.length})
          </button>
          {can('gstDetails.update') && (
            <button type="button" className={`btn btn-sm ${tab === 'settings' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('settings')}>
              Store GST Settings
            </button>
          )}
        </div>
      </div>

      {tab === 'coupons' && (
        <div className="stack">
          {can('coupon.create') && (
            <form className="card" onSubmit={addCoupon}>
              <div className="card-head"><h3>Create Coupon</h3></div>
              <div className="card-body form-grid">
                <div className="field">
                  <label>Code</label>
                  <input className="input" required placeholder="SAVE10" value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} />
                </div>
                <div className="field">
                  <label>Type</label>
                  <select className="input" value={couponForm.type} onChange={(e) => setCouponForm({ ...couponForm, type: e.target.value as 'PERCENT' | 'FLAT' })}>
                    <option value="PERCENT">Percent (%)</option>
                    <option value="FLAT">Flat (INR)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Value</label>
                  <input className="input" type="number" step="0.01" min="0.01" required value={couponForm.value} onChange={(e) => setCouponForm({ ...couponForm, value: e.target.value })} />
                </div>
                <div className="field">
                  <label>Min Order (INR)</label>
                  <input className="input" type="number" step="0.01" min="0" value={couponForm.minOrderAmount} onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: e.target.value })} />
                </div>
                <div className="field">
                  <label>Max Discount (INR)</label>
                  <input className="input" type="number" step="0.01" min="0" placeholder="Optional" value={couponForm.maxDiscount} onChange={(e) => setCouponForm({ ...couponForm, maxDiscount: e.target.value })} />
                </div>
                <div className="field">
                  <label>Usage Limit</label>
                  <input className="input" type="number" min="1" placeholder="Optional" value={couponForm.usageLimit} onChange={(e) => setCouponForm({ ...couponForm, usageLimit: e.target.value })} />
                </div>
                <div className="field">
                  <label>Channel</label>
                  <select className="input" value={couponForm.channel} onChange={(e) => setCouponForm({ ...couponForm, channel: e.target.value })}>
                    <option value="ALL">ALL</option>
                    <option value="ONLINE">ONLINE</option>
                    <option value="POS">POS</option>
                  </select>
                </div>
                <div className="field" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-accent">Add Coupon</button>
                </div>
              </div>
            </form>
          )}

          <section className="card table-wrap">
            <table className="table">
              <thead>
                <tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Usage</th><th>Channel</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.code}</strong></td>
                    <td>{c.type === 'PERCENT' ? `${c.value}%` : formatINR(c.value)}{c.maxDiscount ? ` (max ${formatINR(c.maxDiscount)})` : ''}</td>
                    <td>{formatINR(c.minOrderAmount)}</td>
                    <td>{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ''}</td>
                    <td>{c.channel}</td>
                    <td><span className={`badge ${c.active ? 'success' : 'danger'}`}>{c.active ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      {can('coupon.delete') && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => removeCoupon(c.id)}>Delete</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {tab === 'schemes' && (
        <div className="stack">
          {can('scheme.create') && (
            <form className="card" onSubmit={addScheme}>
              <div className="card-head"><h3>Create Scheme Rule</h3></div>
              <div className="card-body form-grid">
                <div className="field">
                  <label>Name</label>
                  <input className="input" required placeholder="Buy 2 Get 10% Off" value={schemeForm.name} onChange={(e) => setSchemeForm({ ...schemeForm, name: e.target.value })} />
                </div>
                <div className="field">
                  <label>Rule Type</label>
                  <select className="input" value={schemeForm.ruleType} onChange={(e) => setSchemeForm({ ...schemeForm, ruleType: e.target.value as 'QTY_SLAB_DISCOUNT' | 'BUY_X_GET_Y' })}>
                    <option value="QTY_SLAB_DISCOUNT">Qty Slab Discount (%)</option>
                    <option value="BUY_X_GET_Y">Buy X Get Y Free</option>
                  </select>
                </div>
                <div className="field">
                  <label>Product (optional)</label>
                  <select className="input" value={schemeForm.productId} onChange={(e) => setSchemeForm({ ...schemeForm, productId: e.target.value })}>
                    <option value="">Any / Category-based</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Category (optional)</label>
                  <input className="input" placeholder="e.g. Snacks" value={schemeForm.category} onChange={(e) => setSchemeForm({ ...schemeForm, category: e.target.value })} />
                </div>
                <div className="field">
                  <label>Min Qty</label>
                  <input className="input" type="number" min="1" required value={schemeForm.minQty} onChange={(e) => setSchemeForm({ ...schemeForm, minQty: e.target.value })} />
                </div>
                <div className="field">
                  <label>Free Qty</label>
                  <input className="input" type="number" min="0" value={schemeForm.freeQty} onChange={(e) => setSchemeForm({ ...schemeForm, freeQty: e.target.value })} />
                  {schemeForm.ruleType === 'BUY_X_GET_Y' && (
                    <span className="subtle">
                      Free units are among those in the bill or cart: with buy 2 get 1, taking 3 costs 2.
                    </span>
                  )}
                </div>
                <div className="field">
                  <label>Discount %</label>
                  <input className="input" type="number" step="0.01" min="0" max="100" value={schemeForm.discountPct} onChange={(e) => setSchemeForm({ ...schemeForm, discountPct: e.target.value })} />
                </div>
                <div className="field" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-accent">Add Scheme</button>
                </div>
              </div>
            </form>
          )}

          <section className="card table-wrap">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Type</th><th>Target</th><th>Rule</th><th>Channel</th><th /></tr>
              </thead>
              <tbody>
                {schemes.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong></td>
                    <td>{s.ruleType}</td>
                    <td>{s.product?.name || s.category || 'All'}</td>
                    <td>Min {s.minQty} · {s.ruleType === 'BUY_X_GET_Y' ? `Free ${s.freeQty}` : `${s.discountPct}% off`}</td>
                    <td>{s.channel}</td>
                    <td>
                      {can('scheme.delete') && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => removeScheme(s.id)}>Delete</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {tab === 'settings' && settings && (
        <form className="card" onSubmit={saveSettings}>
          <div className="card-head"><h3>Store GST &amp; Invoice Settings</h3></div>
          <div className="card-body form-grid">
            <div className="field">
              <label>Store Name</label>
              <input className="input" required value={settings.storeName} onChange={(e) => setSettings({ ...settings, storeName: e.target.value })} />
            </div>
            <div className="field">
              <label>Legal Name</label>
              <input className="input" required value={settings.legalName} onChange={(e) => setSettings({ ...settings, legalName: e.target.value })} />
            </div>
            <div className="field">
              <label>GSTIN</label>
              <input className="input" maxLength={15} value={settings.gstin ?? ''} onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })} />
            </div>
            <div className="field">
              <label>State Code (2 digits)</label>
              <input className="input" maxLength={2} required value={settings.stateCode} onChange={(e) => setSettings({ ...settings, stateCode: e.target.value })} />
            </div>
            <div className="field">
              <label>Invoice Prefix</label>
              <input className="input" maxLength={16} required value={settings.invoicePrefix ?? ''} onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value.toUpperCase() })} />
            </div>
            <div className="field">
              <label>Phone</label>
              <input className="input" value={settings.phone ?? ''} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} />
            </div>
            <div className="field">
              <label>Email</label>
              <input className="input" type="email" value={settings.email ?? ''} onChange={(e) => setSettings({ ...settings, email: e.target.value })} />
            </div>
            <div className="field span-2">
              <label>Store Address</label>
              <textarea className="textarea" rows={2} value={settings.address ?? ''} onChange={(e) => setSettings({ ...settings, address: e.target.value })} />
            </div>
            <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-accent" disabled={savingSettings}>
                {savingSettings && <span className="spinner" />} Save Settings
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
