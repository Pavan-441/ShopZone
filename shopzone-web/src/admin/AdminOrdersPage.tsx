import { Fragment, useCallback, useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { OnlineTaxInvoice } from './OnlineTaxInvoice';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  ORDER_STATUSES,
  orderItemName,
  orderItemPrice,
  paymentMethodLabel,
  paymentStatusLabel,
  splitAddress,
  STATUS_LABEL,
  statusTone,
  type Order,
  type OrderStatus,
} from '../core/models';

const FLOW: OrderStatus[] = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

export function AdminOrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'ALL' | OrderStatus>('ALL');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const { settings, can } = useSettings();
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const stopPrinting = useCallback(() => setPrintOrder(null), []);
  const [saving, setSaving] = useState<number | null>(null);
  const [reviewing, setReviewing] = useState<number | null>(null);

  useEffect(() => {
    api
      .getAllOrders()
      .then(setOrders)
      .catch((e) => toast.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [toast]);

  const visible = orders.filter((o) => {
    if (tab !== 'ALL' && o.orderStatus !== tab) return false;
    const q = query.trim().toLowerCase().replace('#', '');
    if (!q) return true;
    return (
      String(o.id) === q ||
      (o.user?.name ?? '').toLowerCase().includes(q) ||
      (o.user?.email ?? '').toLowerCase().includes(q)
    );
  });

  // A UPI order can only be cancelled until its payment is confirmed (the API enforces this too).
  const awaitingUpi = (o: Order) => o.paymentMethod === 'UPI' && o.paymentStatus === 'PENDING' && o.orderStatus !== 'CANCELLED';
  // Cancelled before staff confirmed it: the customer may have paid, so staff check the bank and settle it.
  const refundCheck = (o: Order) => o.paymentMethod === 'UPI' && o.paymentStatus === 'REFUND_CHECK';

  function nextStatuses(o: Order): OrderStatus[] {
    const at = FLOW.indexOf(o.orderStatus);
    const forward = awaitingUpi(o) || !can('order.update') ? [o.orderStatus] : FLOW.slice(Math.max(at, 0));
    return can('order.delete') ? [...forward, 'CANCELLED'] : forward;
  }

  async function reviewPayment(o: Order, outcome: 'CONFIRMED' | 'REJECTED') {
    const question = refundCheck(o)
      ? outcome === 'CONFIRMED'
        ? `Did you find ${formatINR(o.totalAmount)} from UPI reference ${o.paymentId ?? 'unknown'} in the bank? The order will be marked Refund pending.`
        : `Is there no payment for UPI reference ${o.paymentId ?? 'unknown'}? Nothing is owed and the order will be marked Failed.`
      : outcome === 'CONFIRMED'
        ? `Confirm you received ${formatINR(o.totalAmount)} for order #${o.id} (UPI reference ${o.paymentId ?? 'unknown'})?`
        : `Reject the UPI payment for order #${o.id}? The order will be cancelled and its stock released.`;
    if (!window.confirm(question)) return;
    setReviewing(o.id);
    try {
      const updated = await api.reviewUpiPayment(o.id, outcome);
      setOrders((prev) => prev.map((x) => (x.id === o.id ? updated : x)));
      toast.success(
        refundCheck(o)
          ? `Order #${o.id} updated`
          : outcome === 'CONFIRMED'
            ? `Payment confirmed for order #${o.id}`
            : `Order #${o.id} cancelled`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setReviewing(null);
    }
  }

  async function changeStatus(o: Order, next: OrderStatus) {
    setSaving(o.id);
    try {
      const updated = await api.updateOrderStatus(o.id, next);
      setOrders((prev) => prev.map((x) => (x.id === o.id ? updated : x)));
      toast.success(`Order #${o.id} updated to ${STATUS_LABEL[next]}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="stack">
      {printOrder && <OnlineTaxInvoice order={printOrder} store={settings} onDone={stopPrinting} />}
      <div className="page-head">
        <h1>Manage Orders</h1>
        <input
          type="search"
          className="input"
          placeholder="Search #id or customer..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 260, minHeight: 38 }}
        />
      </div>

      <section className="card">
        <div className="tabs" style={{ padding: '0 14px' }}>
          {(['ALL', ...ORDER_STATUSES] as const).map((t) => (
            <button key={t} type="button" className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'ALL' ? 'All' : STATUS_LABEL[t]} ({t === 'ALL' ? orders.length : orders.filter((o) => o.orderStatus === t).length})
            </button>
          ))}
        </div>

        {loading ? (
          <div className="card-body"><div className="skeleton" style={{ height: 180 }} /></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th></th><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th></tr>
              </thead>
              <tbody>
                {visible.map((o) => {
                  const isFinal = o.orderStatus === 'DELIVERED' || o.orderStatus === 'CANCELLED';
                  const addr = splitAddress(o.shippingAddress);
                  return (
                    <Fragment key={o.id}>
                      <tr>
                        <td>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30 }}
                            onClick={() => setExpanded(expanded === o.id ? null : o.id)}
                          >
                            <i className={`fas ${expanded === o.id ? 'fa-chevron-up' : 'fa-chevron-down'}`} />
                          </button>
                        </td>
                        <td>
                          <strong>{o.orderNumber || `#${o.id}`}</strong>
                          {o.orderNumber && <div className="subtle">#{o.id}</div>}
                        </td>
                        <td>
                          <div>{o.user?.name || '—'}</div>
                          <div className="subtle">{o.user?.email}</div>
                        </td>
                        <td>{new Date(o.orderDate).toLocaleDateString()}</td>
                        <td><strong>{formatINR(o.totalAmount)}</strong></td>
                        <td>
                          <div>{paymentMethodLabel(o.paymentMethod)}</div>
                          <span className={`badge ${statusTone(o.paymentStatus)}`}>{paymentStatusLabel(o)}</span>
                          {can('orderPayment.authorize') && refundCheck(o) && (
                            <div className="row" style={{ gap: 6, marginTop: 6 }}>
                              <button type="button" className="btn btn-accent btn-sm" disabled={reviewing === o.id} onClick={() => reviewPayment(o, 'CONFIRMED')}>
                                Money received
                              </button>
                              <button type="button" className="btn btn-outline btn-sm" disabled={reviewing === o.id} onClick={() => reviewPayment(o, 'REJECTED')}>
                                Not received
                              </button>
                            </div>
                          )}
                          {can('orderPayment.authorize') && awaitingUpi(o) && (
                            <div className="row" style={{ gap: 6, marginTop: 6 }}>
                              <button type="button" className="btn btn-accent btn-sm" disabled={reviewing === o.id} onClick={() => reviewPayment(o, 'CONFIRMED')}>
                                Confirm
                              </button>
                              <button type="button" className="btn btn-outline btn-sm" disabled={reviewing === o.id} onClick={() => reviewPayment(o, 'REJECTED')}>
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                        <td>
                          {isFinal || nextStatuses(o).length === 1 ? (
                            <span className={`badge ${statusTone(o.orderStatus)}`}>
                              {isFinal && <i className="fas fa-lock" />} {STATUS_LABEL[o.orderStatus]}
                            </span>
                          ) : (
                            <select
                              className="select"
                              style={{ minHeight: 34, padding: '4px 8px', width: 150 }}
                              value={o.orderStatus}
                              disabled={saving === o.id}
                              onChange={(e) => changeStatus(o, e.target.value as OrderStatus)}
                            >
                              {nextStatuses(o).map((s) => (
                                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                      {expanded === o.id && (
                        <tr>
                          <td colSpan={7} style={{ background: 'var(--surface-muted)' }}>
                            <div className="stack" style={{ gap: 8 }}>
                              <div><strong>Address:</strong> {addr.recipient ? `${addr.recipient} — ` : ''}{addr.text} ({o.contactPhone})</div>
                              <div>
                                <strong>Items:</strong>{' '}
                                {(o.orderItems ?? []).map((i) => `${orderItemName(i)} × ${i.quantity} (${formatINR(orderItemPrice(i))})`).join(', ')}
                              </div>
                              <div className="row" style={{ gap: 8 }}>
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPrintOrder(o)}>
                                  <i className="fas fa-print" /> Print tax invoice
                                </button>
                              </div>
                              {o.paymentMethod === 'UPI' && o.paymentId && (
                                <div>
                                  <strong>UPI reference:</strong> <code>{o.paymentId}</code> · check it against the bank or UPI app before confirming
                                </div>
                              )}
                              {o.orderStatus === 'CANCELLED' && (
                                <div className="alert error">
                                  Cancelled{o.cancelledAt ? ` on ${new Date(o.cancelledAt).toLocaleString()}` : ''}
                                  {o.cancellationReason ? ` · ${o.cancellationReason}` : ''}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
