import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  ORDER_STATUSES,
  STATUS_LABEL,
  statusTone,
  type ContactMessage,
  type CopilotResponse,
  type CopilotSupplierGroup,
  type Order,
  type OwnerOverview,
  type PnlReport,
  type Product,
  type UserRecord,
} from '../core/models';

export function AdminDashboardPage() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [pnl, setPnl] = useState<PnlReport | null>(null);
  const [copilot, setCopilot] = useState<CopilotResponse | null>(null);
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [renewing, setRenewing] = useState(false);
  const [runningRescue, setRunningRescue] = useState(false);
  const [creatingPoFor, setCreatingPoFor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async (selectedDays = days) => {
    const [p, c, ov] = await Promise.all([
      api.getPnlReport().catch(() => null),
      api.getCopilot().catch(() => null),
      api.getOwnerOverview(selectedDays).catch(() => null),
    ]);
    setPnl(p);
    setCopilot(c);
    setOverview(ov);
  }, [days]);

  useEffect(() => {
    Promise.all([
      api.getAllOrders(),
      api.getUsers(),
      api.getProducts(),
      api.getContactMessages(),
      loadAnalytics(),
    ])
      .then(([o, u, p, m]) => {
        setOrders(o);
        setUsers(u);
        setProducts(p);
        setMessages(m);
      })
      .finally(() => setLoading(false));
  }, [loadAnalytics]);

  const handleRunExpiryRescue = async () => {
    setRunningRescue(true);
    try {
      const res = await api.runExpiryRescue();
      toast.success(
        `Expiry Rescue complete: ${res.expiredCount} expired, ${res.clearanceTaggedCount} tagged for clearance.`,
      );
      await loadAnalytics();
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to run Expiry Rescue'));
    } finally {
      setRunningRescue(false);
    }
  };

  const handleCreateDraftPo = async (group: CopilotSupplierGroup) => {
    if (!group.supplierId) return;
    setCreatingPoFor(group.supplierId);
    try {
      const po = await api.createDraftPoFromCopilot({
        supplierId: group.supplierId,
        items: group.items.map((i) => ({
          productId: i.productId,
          orderedQty: i.suggestedOrderQty,
          expectedRate: i.expectedRate,
        })),
      });
      toast.success(`Draft PO ${po.poNumber} created for ${group.supplierName}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to create Draft PO'));
    } finally {
      setCreatingPoFor(null);
    }
  };

  const handleSelfServeRenew = async () => {
    setRenewing(true);
    try {
      const res = await api.requestRenewal({ days: 30 });
      toast.success(res.message);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the renewal request'));
    } finally {
      setRenewing(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      [`Period (${days}d) POS Revenue`, String(overview?.periodSummary.posRevenue ?? 0)],
      [`Period (${days}d) POS Bills`, String(overview?.periodSummary.posBills ?? 0)],
      [`Period (${days}d) Online Revenue`, String(overview?.periodSummary.onlineRevenue ?? 0)],
      [`Period (${days}d) Online Orders`, String(overview?.periodSummary.onlineOrders ?? 0)],
      [`Period (${days}d) Total Revenue`, String(overview?.periodSummary.totalRevenue ?? 0)],
      ['Gross Profit', String(pnl?.grossProfit ?? 0)],
      ['Open Shifts', String(overview?.openShifts.length ?? 0)],
      [`Voided Bills (${days}d)`, String(overview?.voidedBills.length ?? 0)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `owner-summary-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const revenue = orders.filter((o) => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0);
  const needsAction = orders.filter((o) => o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING').length;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="spread wrap" style={{ gap: 10 }}>
        <h1>Admin Dashboard</h1>
        <div className="row wrap" style={{ gap: 8 }}>
          {([1, 7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`btn btn-sm ${days === d ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => {
                setDays(d);
                void loadAnalytics(d);
              }}
            >
              {d === 1 ? 'Today' : `${d} Days`}
            </button>
          ))}
          <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCsv}>
            <i className="fas fa-download" /> Export CSV
          </button>
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={handleRunExpiryRescue}
            disabled={runningRescue}
          >
            <i className="fas fa-bolt" /> {runningRescue ? 'Running...' : 'Run Expiry Rescue'}
          </button>
          <Link to="/terminal/reports" className="btn btn-outline btn-sm">
            <i className="fas fa-chart-line" /> P&amp;L &amp; GST Reports
          </Link>
        </div>
      </div>

      {overview?.subscription && (
        <section className="card card-body spread wrap" style={{ gap: 12 }}>
          <div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <strong>Subscription Plan:</strong>
              <span className="badge info">{overview.subscription.plan}</span>
              <span className={`badge ${overview.subscription.rentStatus === 'ACTIVE' ? 'success' : 'danger'}`}>
                {overview.subscription.rentStatus}
              </span>
            </div>
            <div className="subtle" style={{ marginTop: 4 }}>
              Monthly Rent: <strong>{formatINR(overview.subscription.monthlyRent)}</strong> · Expires:{' '}
              {overview.subscription.planExpiresAt
                ? new Date(overview.subscription.planExpiresAt).toLocaleDateString()
                : 'Lifetime (Root)'}
            </div>
          </div>
          {overview.subscription.planExpiresAt && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={renewing}
              onClick={handleSelfServeRenew}
            >
              {renewing ? 'Sending...' : 'Request renewal'}
            </button>
          )}
        </section>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
        <Link to="/terminal/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Online Revenue</span>
          <strong style={{ fontSize: '1.4rem' }}>{formatINR(revenue)}</strong>
        </Link>
        <Link to="/terminal/reports" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Gross Profit &amp; Margin</span>
          <strong style={{ fontSize: '1.4rem' }}>
            {pnl ? `${formatINR(pnl.grossProfit)} (${pnl.grossMarginPct}%)` : '—'}
          </strong>
        </Link>
        <Link to="/terminal/inventory" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Expiring Soon Value</span>
          <strong style={{ fontSize: '1.4rem' }}>{pnl ? formatINR(pnl.expiringSoonValue) : '—'}</strong>
        </Link>
        <Link to="/terminal/inventory" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Low Stock Count</span>
          <strong style={{ fontSize: '1.4rem' }}>{pnl ? pnl.lowStockCount : '—'}</strong>
        </Link>
        <Link to="/terminal/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Total orders</span>
          <strong style={{ fontSize: '1.4rem' }}>{orders.length}</strong>
        </Link>
        <Link to="/terminal/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Awaiting action</span>
          <strong style={{ fontSize: '1.4rem' }}>{needsAction}</strong>
        </Link>
        <Link to="/terminal/customers" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Users</span>
          <strong style={{ fontSize: '1.4rem' }}>{users.length}</strong>
        </Link>
        <Link to="/terminal/products" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Products</span>
          <strong style={{ fontSize: '1.4rem' }}>{products.length}</strong>
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 16 }}>
        {overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live Shift &amp; Counter Monitor</h2>
                <p className="subtle">
                  {days === 1 ? 'Today' : `Last ${days}d`} POS: {formatINR(overview.periodSummary.posRevenue)} ({overview.periodSummary.posBills} bills)
                </p>
              </div>
              <span className="badge info">{overview.openShifts.length} Open</span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.openShifts.length === 0 ? (
                <p className="muted">No POS shift currently open.</p>
              ) : (
                overview.openShifts.map((s) => (
                  <div key={s.id} className="card card-pad stack" style={{ gap: 4 }}>
                    <div className="spread">
                      <strong>{s.cashierName} <span className="badge success">{s.cashierRole}</span></strong>
                      <strong>{formatINR(s.totalSales)}</strong>
                    </div>
                    <div className="subtle" style={{ fontSize: '0.82rem' }}>
                      Opening: {formatINR(s.openingCash)} · Cash: {formatINR(s.cashSales)} · UPI: {formatINR(s.upiSales)} · {s.billCount} bills
                    </div>
                  </div>
                ))
              )}
              {overview.recentClosedShifts.length > 0 && (
                <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong style={{ fontSize: '0.85rem' }}>Recent Closed Shifts</strong>
                  {overview.recentClosedShifts.slice(0, 3).map((cs) => (
                    <div key={cs.id} className="spread" style={{ fontSize: '0.84rem' }}>
                      <span>{cs.cashierName} · {new Date(cs.closedAt).toLocaleDateString()}</span>
                      <span className={`badge ${Math.abs(cs.variance) > 1 ? (cs.variance < 0 ? 'danger' : 'warning') : 'success'}`}>
                        Var: {formatINR(cs.variance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Owner Alerts &amp; Login History</h2>
              <span className={`badge ${overview.voidedBills.length > 0 ? 'danger' : 'success'}`}>
                {overview.voidedBills.length} Voids
              </span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.voidedBills.length === 0 ? (
                <p className="muted">No voided bills in this period.</p>
              ) : (
                overview.voidedBills.slice(0, 4).map((v) => (
                  <div key={v.id} className="spread" style={{ fontSize: '0.86rem' }}>
                    <span><strong>{v.billNumber}</strong> {v.notes ? `— ${v.notes}` : ''}</span>
                    <span className="badge danger">{formatINR(v.totalAmount)}</span>
                  </div>
                ))
              )}
              <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <strong style={{ fontSize: '0.85rem' }}>Recent Owner Sign-Ins</strong>
                {overview.recentLogins.length === 0 ? (
                  <span className="subtle">No sign-ins logged yet.</span>
                ) : (
                  overview.recentLogins.slice(0, 4).map((l) => (
                    <div key={l.id} className="spread" style={{ fontSize: '0.82rem' }}>
                      <span>{l.email || '—'}</span>
                      <span className={`badge ${l.action.includes('FAILED') ? 'danger' : 'info'}`}>
                        {l.action.replace('ADMIN_', '')} · {new Date(l.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <section className="card">
          <div className="card-head">
            <h2>Recent orders</h2>
            <Link to="/terminal/orders" className="btn btn-ghost btn-sm">View all</Link>
          </div>
          {loading ? (
            <div className="card-body"><div className="skeleton" style={{ height: 140 }} /></div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id}>
                      <td><strong>#{o.id}</strong></td>
                      <td>{o.user?.name || '—'}</td>
                      <td>{formatINR(o.totalAmount)}</td>
                      <td><span className={`badge ${statusTone(o.orderStatus)}`}>{STATUS_LABEL[o.orderStatus]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="stack">
          {overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live Shift &amp; Counter Monitor</h2>
                <p className="subtle">
                  {days === 1 ? 'Today' : `Last ${days}d`} POS: {formatINR(overview.periodSummary.posRevenue)} ({overview.periodSummary.posBills} bills)
                </p>
              </div>
              <span className="badge info">{overview.openShifts.length} Open</span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.openShifts.length === 0 ? (
                <p className="muted">No POS shift currently open.</p>
              ) : (
                overview.openShifts.map((s) => (
                  <div key={s.id} className="card card-pad stack" style={{ gap: 4 }}>
                    <div className="spread">
                      <strong>{s.cashierName} <span className="badge success">{s.cashierRole}</span></strong>
                      <strong>{formatINR(s.totalSales)}</strong>
                    </div>
                    <div className="subtle" style={{ fontSize: '0.82rem' }}>
                      Opening: {formatINR(s.openingCash)} · Cash: {formatINR(s.cashSales)} · UPI: {formatINR(s.upiSales)} · {s.billCount} bills
                    </div>
                  </div>
                ))
              )}
              {overview.recentClosedShifts.length > 0 && (
                <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong style={{ fontSize: '0.85rem' }}>Recent Closed Shifts</strong>
                  {overview.recentClosedShifts.slice(0, 3).map((cs) => (
                    <div key={cs.id} className="spread" style={{ fontSize: '0.84rem' }}>
                      <span>{cs.cashierName} · {new Date(cs.closedAt).toLocaleDateString()}</span>
                      <span className={`badge ${Math.abs(cs.variance) > 1 ? (cs.variance < 0 ? 'danger' : 'warning') : 'success'}`}>
                        Var: {formatINR(cs.variance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Owner Alerts &amp; Login History</h2>
              <span className={`badge ${overview.voidedBills.length > 0 ? 'danger' : 'success'}`}>
                {overview.voidedBills.length} Voids
              </span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.voidedBills.length === 0 ? (
                <p className="muted">No voided bills in this period.</p>
              ) : (
                overview.voidedBills.slice(0, 4).map((v) => (
                  <div key={v.id} className="spread" style={{ fontSize: '0.86rem' }}>
                    <span><strong>{v.billNumber}</strong> {v.notes ? `— ${v.notes}` : ''}</span>
                    <span className="badge danger">{formatINR(v.totalAmount)}</span>
                  </div>
                ))
              )}
              <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <strong style={{ fontSize: '0.85rem' }}>Recent Owner Sign-Ins</strong>
                {overview.recentLogins.length === 0 ? (
                  <span className="subtle">No sign-ins logged yet.</span>
                ) : (
                  overview.recentLogins.slice(0, 4).map((l) => (
                    <div key={l.id} className="spread" style={{ fontSize: '0.82rem' }}>
                      <span>{l.email || '—'}</span>
                      <span className={`badge ${l.action.includes('FAILED') ? 'danger' : 'info'}`}>
                        {l.action.replace('ADMIN_', '')} · {new Date(l.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <section className="card">
            <div className="card-head"><h2>Orders by status</h2></div>
            <div className="card-body stack">
              {ORDER_STATUSES.map((s) => {
                const count = orders.filter((o) => o.orderStatus === s).length;
                return (
                  <div key={s} className="spread">
                    <span>{STATUS_LABEL[s]}</span>
                    <span className={`badge ${statusTone(s)}`}>{count}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live Shift &amp; Counter Monitor</h2>
                <p className="subtle">
                  {days === 1 ? 'Today' : `Last ${days}d`} POS: {formatINR(overview.periodSummary.posRevenue)} ({overview.periodSummary.posBills} bills)
                </p>
              </div>
              <span className="badge info">{overview.openShifts.length} Open</span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.openShifts.length === 0 ? (
                <p className="muted">No POS shift currently open.</p>
              ) : (
                overview.openShifts.map((s) => (
                  <div key={s.id} className="card card-pad stack" style={{ gap: 4 }}>
                    <div className="spread">
                      <strong>{s.cashierName} <span className="badge success">{s.cashierRole}</span></strong>
                      <strong>{formatINR(s.totalSales)}</strong>
                    </div>
                    <div className="subtle" style={{ fontSize: '0.82rem' }}>
                      Opening: {formatINR(s.openingCash)} · Cash: {formatINR(s.cashSales)} · UPI: {formatINR(s.upiSales)} · {s.billCount} bills
                    </div>
                  </div>
                ))
              )}
              {overview.recentClosedShifts.length > 0 && (
                <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong style={{ fontSize: '0.85rem' }}>Recent Closed Shifts</strong>
                  {overview.recentClosedShifts.slice(0, 3).map((cs) => (
                    <div key={cs.id} className="spread" style={{ fontSize: '0.84rem' }}>
                      <span>{cs.cashierName} · {new Date(cs.closedAt).toLocaleDateString()}</span>
                      <span className={`badge ${Math.abs(cs.variance) > 1 ? (cs.variance < 0 ? 'danger' : 'warning') : 'success'}`}>
                        Var: {formatINR(cs.variance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Owner Alerts &amp; Login History</h2>
              <span className={`badge ${overview.voidedBills.length > 0 ? 'danger' : 'success'}`}>
                {overview.voidedBills.length} Voids
              </span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.voidedBills.length === 0 ? (
                <p className="muted">No voided bills in this period.</p>
              ) : (
                overview.voidedBills.slice(0, 4).map((v) => (
                  <div key={v.id} className="spread" style={{ fontSize: '0.86rem' }}>
                    <span><strong>{v.billNumber}</strong> {v.notes ? `— ${v.notes}` : ''}</span>
                    <span className="badge danger">{formatINR(v.totalAmount)}</span>
                  </div>
                ))
              )}
              <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <strong style={{ fontSize: '0.85rem' }}>Recent Owner Sign-Ins</strong>
                {overview.recentLogins.length === 0 ? (
                  <span className="subtle">No sign-ins logged yet.</span>
                ) : (
                  overview.recentLogins.slice(0, 4).map((l) => (
                    <div key={l.id} className="spread" style={{ fontSize: '0.82rem' }}>
                      <span>{l.email || '—'}</span>
                      <span className={`badge ${l.action.includes('FAILED') ? 'danger' : 'info'}`}>
                        {l.action.replace('ADMIN_', '')} · {new Date(l.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <section className="card">
            <div className="card-head">
              <h2>Latest messages</h2>
              <Link to="/terminal/messages" className="btn btn-ghost btn-sm">View all</Link>
            </div>
            <div className="card-body stack">
              {messages.slice(0, 3).map((m) => (
                <div key={m.id}>
                  <div className="strong">{m.subject}</div>
                  <div className="subtle">{m.name}</div>
                </div>
              ))}
              {messages.length === 0 && <p className="muted">No messages yet.</p>}
            </div>
          </section>
        </div>
      </div>

      {overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live Shift &amp; Counter Monitor</h2>
                <p className="subtle">
                  {days === 1 ? 'Today' : `Last ${days}d`} POS: {formatINR(overview.periodSummary.posRevenue)} ({overview.periodSummary.posBills} bills)
                </p>
              </div>
              <span className="badge info">{overview.openShifts.length} Open</span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.openShifts.length === 0 ? (
                <p className="muted">No POS shift currently open.</p>
              ) : (
                overview.openShifts.map((s) => (
                  <div key={s.id} className="card card-pad stack" style={{ gap: 4 }}>
                    <div className="spread">
                      <strong>{s.cashierName} <span className="badge success">{s.cashierRole}</span></strong>
                      <strong>{formatINR(s.totalSales)}</strong>
                    </div>
                    <div className="subtle" style={{ fontSize: '0.82rem' }}>
                      Opening: {formatINR(s.openingCash)} · Cash: {formatINR(s.cashSales)} · UPI: {formatINR(s.upiSales)} · {s.billCount} bills
                    </div>
                  </div>
                ))
              )}
              {overview.recentClosedShifts.length > 0 && (
                <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong style={{ fontSize: '0.85rem' }}>Recent Closed Shifts</strong>
                  {overview.recentClosedShifts.slice(0, 3).map((cs) => (
                    <div key={cs.id} className="spread" style={{ fontSize: '0.84rem' }}>
                      <span>{cs.cashierName} · {new Date(cs.closedAt).toLocaleDateString()}</span>
                      <span className={`badge ${Math.abs(cs.variance) > 1 ? (cs.variance < 0 ? 'danger' : 'warning') : 'success'}`}>
                        Var: {formatINR(cs.variance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Owner Alerts &amp; Login History</h2>
              <span className={`badge ${overview.voidedBills.length > 0 ? 'danger' : 'success'}`}>
                {overview.voidedBills.length} Voids
              </span>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {overview.voidedBills.length === 0 ? (
                <p className="muted">No voided bills in this period.</p>
              ) : (
                overview.voidedBills.slice(0, 4).map((v) => (
                  <div key={v.id} className="spread" style={{ fontSize: '0.86rem' }}>
                    <span><strong>{v.billNumber}</strong> {v.notes ? `— ${v.notes}` : ''}</span>
                    <span className="badge danger">{formatINR(v.totalAmount)}</span>
                  </div>
                ))
              )}
              <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <strong style={{ fontSize: '0.85rem' }}>Recent Owner Sign-Ins</strong>
                {overview.recentLogins.length === 0 ? (
                  <span className="subtle">No sign-ins logged yet.</span>
                ) : (
                  overview.recentLogins.slice(0, 4).map((l) => (
                    <div key={l.id} className="spread" style={{ fontSize: '0.82rem' }}>
                      <span>{l.email || '—'}</span>
                      <span className={`badge ${l.action.includes('FAILED') ? 'danger' : 'info'}`}>
                        {l.action.replace('ADMIN_', '')} · {new Date(l.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Smart Reorder Copilot</h2>
            <p className="subtle">30-day sales velocity &amp; low-stock alerts grouped by preferred supplier</p>
          </div>
          {copilot && (
            <span className="badge info">{copilot.totalFlagged} item{copilot.totalFlagged === 1 ? '' : 's'} flagged</span>
          )}
        </div>
        <div className="card-body stack" style={{ gap: 16 }}>
          {products.length === 0 ? (
            <p className="muted">No products added yet. Add products to track stock and reorder alerts.</p>
          ) : !copilot || copilot.suppliers.length === 0 ? (
            <p className="muted">All active products are well-stocked above reorder levels.</p>
          ) : (
            copilot.suppliers.map((group) => (
              <div key={group.supplierName} className="card card-pad stack" style={{ gap: 10 }}>
                <div className="spread">
                  <strong>{group.supplierName}</strong>
                  {group.supplierId !== null ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={creatingPoFor === group.supplierId}
                      onClick={() => handleCreateDraftPo(group)}
                    >
                      <i className="fas fa-file-invoice" />{' '}
                      {creatingPoFor === group.supplierId ? 'Creating PO...' : 'Create Draft PO'}
                    </button>
                  ) : (
                    <span className="badge warning">Assign preferred supplier to create PO</span>
                  )}
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Stock</th>
                        <th>Reorder Lvl</th>
                        <th>30d Sold</th>
                        <th>Days Left</th>
                        <th>Suggested Qty</th>
                        <th>Est. Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => (
                        <tr key={item.productId}>
                          <td>
                            <div className="strong">{item.name}</div>
                            {item.sku && <div className="subtle">{item.sku}</div>}
                          </td>
                          <td>{item.availableStock}</td>
                          <td>{item.reorderLevel}</td>
                          <td>{item.sold30d} ({item.avgDailySales}/day)</td>
                          <td>
                            <span className={`badge ${item.daysLeft <= 3 ? 'danger' : 'warning'}`}>
                              {item.daysLeft}d
                            </span>
                          </td>
                          <td><strong>{item.suggestedOrderQty}</strong></td>
                          <td>{formatINR(item.expectedRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
