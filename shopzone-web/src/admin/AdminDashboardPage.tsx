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
  const [runningRescue, setRunningRescue] = useState(false);
  const [creatingPoFor, setCreatingPoFor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    const [p, c] = await Promise.all([
      api.getPnlReport().catch(() => null),
      api.getCopilot().catch(() => null),
    ]);
    setPnl(p);
    setCopilot(c);
  }, []);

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

  const revenue = orders.filter((o) => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0);
  const needsAction = orders.filter((o) => o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING').length;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="spread">
        <h1>Admin Dashboard</h1>
        <div className="row" style={{ gap: 10 }}>
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={handleRunExpiryRescue}
            disabled={runningRescue}
          >
            <i className="fas fa-bolt" /> {runningRescue ? 'Running...' : 'Run Expiry Rescue'}
          </button>
          <Link to="/admin/reports" className="btn btn-outline btn-sm">
            <i className="fas fa-chart-line" /> P&amp;L &amp; GST Reports
          </Link>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Online Revenue</span>
          <strong style={{ fontSize: '1.4rem' }}>{formatINR(revenue)}</strong>
        </Link>
        <Link to="/admin/reports" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Gross Profit &amp; Margin</span>
          <strong style={{ fontSize: '1.4rem' }}>
            {pnl ? `${formatINR(pnl.grossProfit)} (${pnl.grossMarginPct}%)` : '—'}
          </strong>
        </Link>
        <Link to="/admin/inventory" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Expiring Soon Value</span>
          <strong style={{ fontSize: '1.4rem' }}>{pnl ? formatINR(pnl.expiringSoonValue) : '—'}</strong>
        </Link>
        <Link to="/admin/inventory" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Low Stock Count</span>
          <strong style={{ fontSize: '1.4rem' }}>{pnl ? pnl.lowStockCount : '—'}</strong>
        </Link>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Total orders</span>
          <strong style={{ fontSize: '1.4rem' }}>{orders.length}</strong>
        </Link>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Awaiting action</span>
          <strong style={{ fontSize: '1.4rem' }}>{needsAction}</strong>
        </Link>
        <Link to="/admin/customers" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Users</span>
          <strong style={{ fontSize: '1.4rem' }}>{users.length}</strong>
        </Link>
        <Link to="/admin/products" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Products</span>
          <strong style={{ fontSize: '1.4rem' }}>{products.length}</strong>
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 16 }}>
        <section className="card">
          <div className="card-head">
            <h2>Recent orders</h2>
            <Link to="/admin/orders" className="btn btn-ghost btn-sm">View all</Link>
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

          <section className="card">
            <div className="card-head">
              <h2>Latest messages</h2>
              <Link to="/admin/messages" className="btn btn-ghost btn-sm">View all</Link>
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
          {!copilot || copilot.suppliers.length === 0 ? (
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
