import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR } from '../core/models';

const PLAN_MATRIX = [
  {
    tier: 'SILVER',
    badge: 'info',
    tagline: 'Starter POS & Credit Ledger for small kirana & retail shops',
    modules: ['POS Billing Terminal', 'Customer Credit Account', 'Inventory & Batches'],
  },
  {
    tier: 'GOLD',
    badge: 'warning',
    tagline: 'Full Omnichannel Retail: POS + Online Storefront + GST & Suppliers',
    modules: [
      'Everything in Silver',
      'Online Storefront (OOS)',
      'Suppliers & Purchases (GRN)',
      'Returns (RMA) & Credit Notes',
      'Coupons & Schemes',
      'Reports, GST & Ledger Book',
    ],
  },
  {
    tier: 'PREMIUM',
    badge: 'success',
    tagline: 'Enterprise Wholesale & Multi-Channel ERP with B2B Slabs & Copilot',
    modules: [
      'Everything in Gold',
      'B2B Wholesale Mode',
      'Wholesale Slab Pricing',
      'E-Way Bill / E-Invoice JSON',
      'Priority Multi-Counter Support',
    ],
  },
] as const;

export function SuperAdminPlansPage() {
  const toast = useToast();
  const [prices, setPrices] = useState({ SILVER: '499', GOLD: '999', PREMIUM: '1999' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getPlanPrices()
      .then((p) =>
        setPrices({
          SILVER: String(p.SILVER ?? 499),
          GOLD: String(p.GOLD ?? 999),
          PREMIUM: String(p.PREMIUM ?? 1999),
        }),
      )
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await api.updatePlanPrices({
        SILVER: Number(prices.SILVER || 0),
        GOLD: Number(prices.GOLD || 0),
        PREMIUM: Number(prices.PREMIUM || 0),
      });
      setPrices({
        SILVER: String(saved.SILVER),
        GOLD: String(saved.GOLD),
        PREMIUM: String(saved.PREMIUM),
      });
      toast.success('Default SaaS plan prices updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="skeleton" style={{ height: 260 }} />;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Plans &amp; Pricing</h1>
          <p className="subtle">Configure default monthly INR pricing for Silver, Gold, and Premium plans.</p>
        </div>
      </div>

      <form className="card card-body stack" style={{ gap: 14 }} onSubmit={save}>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <div className="field">
            <label>SILVER (INR / Month)</label>
            <input
              className="input"
              type="number"
              min="0"
              required
              value={prices.SILVER}
              onChange={(e) => setPrices({ ...prices, SILVER: e.target.value })}
            />
          </div>
          <div className="field">
            <label>GOLD (INR / Month)</label>
            <input
              className="input"
              type="number"
              min="0"
              required
              value={prices.GOLD}
              onChange={(e) => setPrices({ ...prices, GOLD: e.target.value })}
            />
          </div>
          <div className="field">
            <label>PREMIUM (INR / Month)</label>
            <input
              className="input"
              type="number"
              min="0"
              required
              value={prices.PREMIUM}
              onChange={(e) => setPrices({ ...prices, PREMIUM: e.target.value })}
            />
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner" />} Save Default Plan Prices
          </button>
        </div>
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        {PLAN_MATRIX.map((p) => (
          <div key={p.tier} className="card card-body stack" style={{ gap: 10 }}>
            <div className="spread">
              <span className={`badge ${p.badge}`}>{p.tier}</span>
              <strong>{formatINR(Number(prices[p.tier] || 0))} / mo</strong>
            </div>
            <p className="subtle" style={{ margin: 0 }}>{p.tagline}</p>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: '0.9rem' }}>
              {p.modules.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
