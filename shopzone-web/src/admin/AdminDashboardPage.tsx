import { useCallback, useEffect, useState } from 'react';
import { ScreenButton } from '../components/ScreenButton';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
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
} from '../core/models';
import { TILE_COLORS } from '../core/tileColors';

/** What a request brought back: `undefined` while it runs, `null` when it failed, so a failure is never shown as a zero. */
type Loaded<T> = T | null | undefined;

/** The owner's and manager's overview. It shows, and asks the API for, only what this store and this person can use. */
export function AdminDashboardPage() {
  const toast = useToast();
  const { admin } = useAuth();
  const { canAccessModule, can } = useSettings();
  const [orders, setOrders] = useState<Loaded<Order[]>>();
  const [messages, setMessages] = useState<Loaded<ContactMessage[]>>();
  const [pnl, setPnl] = useState<Loaded<PnlReport>>();
  const [copilot, setCopilot] = useState<Loaded<CopilotResponse>>();
  const [overview, setOverview] = useState<Loaded<OwnerOverview>>();
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [renewing, setRenewing] = useState(false);
  const [runningRescue, setRunningRescue] = useState(false);
  const [creatingPoFor, setCreatingPoFor] = useState<number | null>(null);

  const showOrders = canAccessModule(admin?.role, 'onlineStore');
  const showProfit = can('profitReport.view');
  const showReorder = can('reorder.view');
  const showStock = showProfit && canAccessModule(admin?.role, 'inventory');

  const loadInsights = useCallback(async () => {
    const [p, c] = await Promise.all([
      showProfit ? api.getPnlReport().catch(() => null) : null,
      showReorder ? api.getCopilot().catch(() => null) : null,
    ]);
    setPnl(p);
    setCopilot(c);
  }, [showProfit, showReorder]);

  useEffect(() => {
    api.getContactMessages().then(setMessages, () => setMessages(null));
  }, []);

  useEffect(() => {
    if (showOrders) api.getAllOrders().then(setOrders, () => setOrders(null));
  }, [showOrders]);

  useEffect(() => {
    if (showProfit || showReorder) void loadInsights();
  }, [showProfit, showReorder, loadInsights]);

  useEffect(() => {
    // A slow reply for the period picked before must not replace the one picked last.
    let latest = true;
    const show = (next: OwnerOverview | null) => {
      if (latest) setOverview(next);
    };
    api.getOwnerOverview(days).then(show, () => show(null));
    return () => {
      latest = false;
    };
  }, [days]);

  const handleRunExpiryRescue = async () => {
    setRunningRescue(true);
    try {
      const res = await api.runExpiryRescue();
      toast.success(
        `Expiry Rescue complete: ${res.expiredCount} expired, ${res.clearanceTaggedCount} tagged for clearance.`,
      );
      await loadInsights();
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
    if (!overview) return;
    const { days: covered, periodSummary } = overview;
    const rows = [
      ['Metric', 'Value'],
      [`Period (${covered}d) POS Revenue`, String(periodSummary.posRevenue)],
      [`Period (${covered}d) POS Bills`, String(periodSummary.posBills)],
      [`Period (${covered}d) Online Revenue`, String(periodSummary.onlineRevenue)],
      [`Period (${covered}d) Online Orders`, String(periodSummary.onlineOrders)],
      [`Period (${covered}d) Total Revenue`, String(periodSummary.totalRevenue)],
      ...(pnl ? [['Gross Profit', String(pnl.grossProfit)]] : []),
      ['Open Shifts', String(overview.openShifts.length)],
      [`Voided Bills (${covered}d)`, String(overview.voidedBills.length)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `owner-summary-${covered}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const revenue = orders?.filter((o) => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0);
  const needsAction = orders?.filter((o) => o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING').length;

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
              onClick={() => setDays(d)}
            >
              {d === 1 ? 'Today' : `${d} Days`}
            </button>
          ))}
          <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCsv} disabled={!overview}>
            <i className="fas fa-download" /> Export CSV
          </button>
          {can('expiryRescue.authorize') && (
            <button
              type="button"
              className="btn btn-accent btn-sm"
              onClick={handleRunExpiryRescue}
              disabled={runningRescue}
            >
              <i className="fas fa-bolt" /> {runningRescue ? 'Running...' : 'Run Expiry Rescue'}
            </button>
          )}
        </div>
      </div>

      {overview?.subscription && (
        <section className="card card-body spread wrap" style={{ gap: 12 }}>
          <div>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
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

      {(showOrders || showProfit) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
          {showOrders && (
            <>
              <FigureTile
                to="/terminal/orders" icon="fa-bag-shopping" color={TILE_COLORS.SALES}
                label="Online revenue" value={revenue === undefined ? '—' : formatINR(revenue)} note="All time"
              />
              <FigureTile
                to="/terminal/orders" icon="fa-clock" color={TILE_COLORS.SALES}
                label="Awaiting action" value={needsAction ?? '—'} note="Orders placed or processing"
              />
            </>
          )}
          {showProfit && (
            <FigureTile
              to="/terminal/reports" icon="fa-chart-line" color={TILE_COLORS.MONEY}
              label="Gross profit" value={pnl ? formatINR(pnl.grossProfit) : '—'}
              note={pnl ? `${pnl.grossMarginPct}% margin, all time` : 'All time'}
            />
          )}
          {showStock && (
            <>
              <FigureTile
                to="/terminal/inventory" icon="fa-warehouse" color={TILE_COLORS.STOCK}
                label="Low stock" value={pnl?.lowStockCount ?? '—'} note="At or below reorder level"
              />
              <FigureTile
                to="/terminal/inventory" icon="fa-hourglass-half" color={TILE_COLORS.STOCK}
                label="Expiring soon" value={pnl ? formatINR(pnl.expiringSoonValue) : '—'} note="Stock value, next 30 days"
              />
            </>
          )}
        </div>
      )}

      <div className="wrap" style={{ display: 'flex', gap: 16 }}>
        {showOrders && (
          <section className="card" style={{ flex: '2 1 480px', minWidth: 0 }}>
            <div className="card-head">
              <h2>Recent orders</h2>
              <ScreenButton to="/terminal/orders" className="btn btn-quiet btn-sm">View all</ScreenButton>
            </div>
            {orders === undefined ? (
              <div className="card-body"><div className="skeleton" style={{ height: 140 }} /></div>
            ) : !orders?.length ? (
              <p className="card-body muted">{orders ? 'No online orders yet.' : 'Could not load the orders.'}</p>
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
        )}

        <div className="stack" style={{ flex: '1 1 280px', minWidth: 0 }}>
          {showOrders && orders && (
            <section className="card">
              <div className="card-head">
                <h2>Orders by status</h2>
                <span className="badge">{orders.length} total</span>
              </div>
              <div className="card-body stack">
                {ORDER_STATUSES.map((s) => (
                  <div key={s} className="spread">
                    <span>{STATUS_LABEL[s]}</span>
                    <span className={`badge ${statusTone(s)}`}>{orders.filter((o) => o.orderStatus === s).length}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>Latest messages</h2>
              {admin?.role === 'ADMIN' && (
                <ScreenButton to="/terminal/messages" className="btn btn-quiet btn-sm">View all</ScreenButton>
              )}
            </div>
            <div className="card-body stack">
              {messages?.slice(0, 3).map((m) => (
                <div key={m.id}>
                  <div className="strong">{m.subject}</div>
                  <div className="subtle">{m.name}</div>
                </div>
              ))}
              {messages?.length === 0 && <p className="muted">No messages yet.</p>}
              {messages === null && <p className="muted">Could not load the messages.</p>}
            </div>
          </section>
        </div>
      </div>

      {overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live Shift &amp; Counter Monitor</h2>
                <p className="subtle">
                  {overview.days === 1 ? 'Today' : `Last ${overview.days}d`} POS: {formatINR(overview.periodSummary.posRevenue)} ({overview.periodSummary.posBills} bills)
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
                {overview.voidedBills.length} {overview.voidedBills.length === 1 ? 'void' : 'voids'}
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
                    <div key={l.id} className="spread wrap" style={{ fontSize: '0.82rem' }}>
                      <span style={{ overflowWrap: 'anywhere' }}>{l.email || '—'}</span>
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

      {showReorder && (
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
            {copilot === undefined ? (
              <div className="skeleton" style={{ height: 60 }} />
            ) : !copilot?.suppliers.length ? (
              <p className="muted">
                {copilot
                  ? 'Nothing to reorder now. Products appear here when they are low or will run out within 7 days.'
                  : 'Could not load the reorder suggestions.'}
              </p>
            ) : (
              copilot.suppliers.map((group) => (
                <div key={group.supplierName} className="card card-pad stack" style={{ gap: 10 }}>
                  <div className="spread wrap">
                    <strong>{group.supplierName}</strong>
                    {group.supplierId !== null ? can('purchaseOrder.create') && (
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
      )}
    </div>
  );
}

interface FigureTileProps {
  to: string;
  icon: string;
  color: string;
  label: string;
  value: string | number;
  note: string;
}

/** One headline figure, as a button that opens the screen it comes from. */
function FigureTile({ to, icon, color, label, value, note }: FigureTileProps) {
  return (
    <ScreenButton to={to} color={color} className="tile figure">
      <span className="spread">
        <span className="tile-note">{label}</span>
        <i className={`fas ${icon} tile-icon`} />
      </span>
      <strong className="tile-value">{value}</strong>
      <span className="tile-note">{note}</span>
    </ScreenButton>
  );
}
