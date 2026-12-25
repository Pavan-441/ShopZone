import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type TenantStore } from '../core/models';

export function SuperAdminDashboardPage() {
  const toast = useToast();
  const [tenants, setTenants] = useState<TenantStore[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const list = await api.getTenants();
      setTenants(list);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function renew(t: TenantStore) {
    try {
      await api.renewTenant(t.id, 30);
      toast.success(`Renewed ${t.storeName} for +30 days`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (loading) return <div className="skeleton" style={{ height: 260 }} />;

  const rented = tenants.filter((t) => t.id !== 1);
  const activeStores = rented.filter((t) => t.rentStatus === 'ACTIVE');
  const suspendedStores = rented.filter((t) => t.rentStatus !== 'ACTIVE');
  const mrr = activeStores.reduce((s, t) => s + Number(t.monthlyRent || 0), 0);

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const expiringSoon = rented.filter((t) => {
    if (!t.planExpiresAt) return false;
    const exp = new Date(t.planExpiresAt).getTime();
    return exp - now <= sevenDaysMs;
  });

  const totalUsers = tenants.reduce((s, t) => s + (t.stats?.userCount ?? 0), 0);
  const totalProducts = tenants.reduce((s, t) => s + (t.stats?.productCount ?? 0), 0);
  const totalBills = tenants.reduce((s, t) => s + (t.stats?.billCount ?? 0), 0);

  const planCounts = {
    SILVER: rented.filter((t) => (t.subscriptionPlan || 'GOLD').toUpperCase() === 'SILVER').length,
    GOLD: rented.filter((t) => (t.subscriptionPlan || 'GOLD').toUpperCase() === 'GOLD').length,
    PREMIUM: rented.filter((t) => (t.subscriptionPlan || 'GOLD').toUpperCase() === 'PREMIUM').length,
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Platform Overview</h1>
          <p className="subtle">SaaS revenue, store subscriptions, and platform-wide usage across all tenants.</p>
        </div>
        <Link to="/super-admin/tenants" className="btn btn-accent">
          <i className="fas fa-building" /> Manage Stores
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <span className="subtle">Monthly Recurring Revenue (MRR)</span>
          <strong style={{ fontSize: '1.55rem' }}>{formatINR(mrr)}</strong>
          <span className="subtle">{activeStores.length} active paying stores</span>
        </div>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <span className="subtle">Rented Stores</span>
          <strong style={{ fontSize: '1.55rem' }}>{rented.length}</strong>
          <span className="subtle">
            {activeStores.length} Active · {suspendedStores.length} Suspended/Expired
          </span>
        </div>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <span className="subtle">Platform Scale</span>
          <strong style={{ fontSize: '1.55rem' }}>{totalBills} Bills</strong>
          <span className="subtle">
            {totalUsers} users · {totalProducts} products
          </span>
        </div>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <span className="subtle">Expiring Within 7 Days</span>
          <strong style={{ fontSize: '1.55rem', color: expiringSoon.length > 0 ? 'var(--danger)' : undefined }}>
            {expiringSoon.length}
          </strong>
          <span className="subtle">Needs renewal follow-up</span>
        </div>
      </div>

      <section className="card">
        <div className="card-head wrap">
          <h2>Plan Tier Breakdown</h2>
          <Link to="/super-admin/plans" className="btn btn-outline btn-sm">
            Configure Plan Prices
          </Link>
        </div>
        <div className="card-body row wrap" style={{ gap: 16 }}>
          <div className="card card-body" style={{ flex: 1, minWidth: 180 }}>
            <span className="badge info">SILVER</span>
            <strong style={{ fontSize: '1.5rem', marginTop: 6 }}>{planCounts.SILVER} stores</strong>
          </div>
          <div className="card card-body" style={{ flex: 1, minWidth: 180 }}>
            <span className="badge warning">GOLD</span>
            <strong style={{ fontSize: '1.5rem', marginTop: 6 }}>{planCounts.GOLD} stores</strong>
          </div>
          <div className="card card-body" style={{ flex: 1, minWidth: 180 }}>
            <span className="badge success">PREMIUM</span>
            <strong style={{ fontSize: '1.5rem', marginTop: 6 }}>{planCounts.PREMIUM} stores</strong>
          </div>
        </div>
      </section>

      <section className="card table-wrap">
        <div className="card-head">
          <h2>Renewals &amp; Attention Needed ({expiringSoon.length})</h2>
        </div>
        {expiringSoon.length === 0 ? (
          <div className="card-body subtle">All rented stores have active plans with more than 7 days remaining.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Store</th>
                <th>Owner</th>
                <th>Plan</th>
                <th>Monthly Rent</th>
                <th>Expires On</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {expiringSoon.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.storeName}</strong></td>
                  <td className="subtle">{t.ownerName} · {t.email}</td>
                  <td><span className="badge info">{t.subscriptionPlan}</span></td>
                  <td>{formatINR(t.monthlyRent ?? 0)}</td>
                  <td>{t.planExpiresAt ? new Date(t.planExpiresAt).toLocaleDateString() : '—'}</td>
                  <td><span className={`badge ${t.rentStatus === 'ACTIVE' ? 'success' : 'danger'}`}>{t.rentStatus}</span></td>
                  <td>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => renew(t)}>
                      +30d Renew
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
