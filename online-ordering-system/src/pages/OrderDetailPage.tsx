import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { OnlineTaxInvoice } from '../components/OnlineTaxInvoice';
import { ProductImage } from '../components/ProductImage';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { useStorePath } from '../core/storefront';
import {
  canCancelOrder,
  errorMessage,
  formatINR,
  orderItemImage,
  orderItemName,
  orderItemPrice,
  paymentMethodLabel,
  paymentStatusLabel,
  splitAddress,
  STATUS_LABEL,
  statusTone,
  type Order,
} from '../core/models';

const FLOW = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const;
const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Delivery is taking too long',
  'Want to change the address or items',
  'Other',
];

export function OrderDetailPage() {
  const pLink = useStorePath();
  const { id } = useParams();
  const [params] = useSearchParams();
  const toast = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const { settings, storeName } = useSettings();
  const [printingInvoice, setPrintingInvoice] = useState(false);
  const stopPrinting = useCallback(() => setPrintingInvoice(false), []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelNote, setCancelNote] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnResolution, setReturnResolution] = useState<'REFUND' | 'REPLACEMENT'>('REFUND');
  const [returnQtyByProduct, setReturnQtyByProduct] = useState<Record<number, number>>({});
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  useEffect(() => {
    const oid = Number(id);
    if (!oid) return;
    api
      .getOrder(oid)
      .then(setOrder)
      .catch((e) => setError(errorMessage(e, 'Order not found')))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 280 }} />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container page">
        <div className="card empty">
          <h2>{error || 'Order not found'}</h2>
          <Link to={pLink('/orders')} className="btn btn-primary">Back to My Orders</Link>
        </div>
      </div>
    );
  }

  const cancelled = order.orderStatus === 'CANCELLED';
  const cancellable = canCancelOrder(order);
  const delivered = order.orderStatus === 'DELIVERED';
  const flowIdx = FLOW.indexOf(order.orderStatus as (typeof FLOW)[number]);
  const addr = splitAddress(order.shippingAddress);

  function openReturnModal() {
    if (!order) return;
    const initial: Record<number, number> = {};
    for (const item of order.orderItems ?? []) {
      const pid = item.productId ?? item.product?.id;
      if (pid) initial[pid] = item.quantity;
    }
    setReturnQtyByProduct(initial);
    setReturnReason('');
    setReturnResolution('REFUND');
    setReturnError(null);
    setReturnOpen(true);
  }

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    const items = Object.entries(returnQtyByProduct)
      .map(([pid, qty]) => ({ productId: Number(pid), qty: Number(qty) }))
      .filter((i) => i.productId > 0 && i.qty > 0);
    if (items.length === 0) {
      setReturnError('Select at least 1 item quantity to return.');
      return;
    }
    if (!returnReason.trim()) {
      setReturnError('Please provide a reason for return.');
      return;
    }
    setSubmittingReturn(true);
    setReturnError(null);
    try {
      const rma = await api.createOrderReturn(order.id, {
        reason: returnReason.trim(),
        // Without a resolution the API refunds the order the way it was paid.
        resolution: returnResolution === 'REPLACEMENT' ? 'REPLACEMENT' : undefined,
        items,
      });
      setReturnOpen(false);
      toast.success(`Return request ${rma.returnNumber} submitted`);
    } catch (err) {
      setReturnError(errorMessage(err, 'Could not submit return request'));
    } finally {
      setSubmittingReturn(false);
    }
  }

  async function confirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !cancelReason) return;
    const reason = cancelNote.trim() ? `${cancelReason}: ${cancelNote.trim()}` : cancelReason;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await api.cancelOrder(order.id, reason.slice(0, 300));
      setOrder(updated);
      setCancelOpen(false);
      toast.success(`Order #${order.id} has been cancelled`);
    } catch (err) {
      setCancelError(errorMessage(err, 'Could not cancel order'));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="container page stack" style={{ gap: 16 }}>
      {printingInvoice && order && <OnlineTaxInvoice order={order} store={settings} onDone={stopPrinting} />}
      {params.get('placed') === '1' && !cancelled && (
        <div className="alert success no-print">
          <i className="fas fa-circle-check" />
          <div>
            <strong>Order #{order.id} placed!</strong> Thank you for shopping with {storeName}.
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-head wrap">
          <div>
            <h1>{order.orderNumber ? `Invoice ${order.orderNumber}` : `Order #${order.id}`}</h1>
            <span className="subtle">Order #{order.id} · Placed on {new Date(order.orderDate).toLocaleString()}</span>
          </div>
          <div className="row no-print">
            <span className={`badge ${statusTone(order.orderStatus)}`}>
              <span className="dot" /> {STATUS_LABEL[order.orderStatus] || order.orderStatus}
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPrintingInvoice(true)}>
              <i className="fas fa-print" /> Tax invoice
            </button>
            {cancellable && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setCancelReason('');
                  setCancelNote('');
                  setCancelError(null);
                  setCancelOpen(true);
                }}
              >
                <i className="fas fa-ban" /> Cancel order
              </button>
            )}
            {delivered && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={openReturnModal}
              >
                <i className="fas fa-rotate-left" /> Request Return / Replacement
              </button>
            )}
          </div>
        </div>
        <div className="card-body stack">
          {!cancelled ? (
            <ol className="timeline" style={{ listStyle: 'none', margin: '8px 0', padding: 0 }}>
              {FLOW.map((step, i) => (
                <li key={step} className={`step ${i <= flowIdx ? 'done' : ''}`}>
                  <span className="marker">{i <= flowIdx && <i className="fas fa-check" />}</span>
                  <span>{STATUS_LABEL[step]}</span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="alert error">
              <i className="fas fa-circle-info" />
              <div>
                <strong>Cancelled{order.cancelledAt ? ` on ${new Date(order.cancelledAt).toLocaleString()}` : ''}</strong>
                {order.cancellationReason && <div>Reason: {order.cancellationReason}</div>}
                {order.paymentStatus === 'REFUND_CHECK' && (
                  <div>If you already paid by UPI, we will check our bank and refund you. This can take a few days.</div>
                )}
                {order.paymentStatus === 'REFUND_PENDING' && (
                  <div>Your refund of {formatINR(order.totalAmount)} will go back to your original payment method (5–7 working days).</div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="layout-summary">
        <section className="card">
          <div className="card-head"><h3>Items ({order.orderItems?.length ?? 0})</h3></div>
          {(order.orderItems ?? []).map((item, idx) => (
            <div key={item.id ?? idx} className="row" style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', gap: 14 }}>
              <div className="img-frame thumb-sm">
                <ProductImage src={orderItemImage(item)} alt={orderItemName(item)} />
              </div>
              <div className="grow">
                <div className="strong">{orderItemName(item)}</div>
                <div className="subtle">
                  Qty {item.quantity} × {formatINR(orderItemPrice(item))}
                  {item.hsnCode ? ` · HSN ${item.hsnCode}` : ''}
                  {item.gstRate != null ? ` · GST ${item.gstRate}%` : ''}
                </div>
              </div>
              <div className="price">{formatINR(item.subtotal ?? orderItemPrice(item) * item.quantity)}</div>
            </div>
          ))}
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head"><h3>Delivery</h3></div>
            <div className="card-body stack" style={{ gap: 6 }}>
              {addr.recipient && <div className="strong">{addr.recipient}</div>}
              <div className="muted">{addr.text}</div>
              <div className="subtle">Phone: {order.contactPhone}</div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h3>Tax Invoice &amp; Payment</h3></div>
            <div className="card-body price-rows">
              <div className="spread"><span className="muted">Method</span><span>{paymentMethodLabel(order.paymentMethod)}</span></div>
              <div className="spread">
                <span className="muted">Status</span>
                <span className={`badge ${statusTone(order.paymentStatus)}`}>{paymentStatusLabel(order)}</span>
              </div>
              {order.paymentMethod === 'UPI' && order.paymentId && (
                <div className="spread"><span className="muted">UPI reference</span><code>{order.paymentId}</code></div>
              )}
              {order.paymentMethod === 'UPI' && order.paymentStatus === 'PENDING' && order.orderStatus !== 'CANCELLED' && (
                <div className="alert info">
                  <i className="fas fa-hourglass-half" />
                  <div>We&apos;re confirming your UPI payment. Your order starts processing once it&apos;s confirmed.</div>
                </div>
              )}
              {order.buyerGstin && (
                <div className="spread"><span className="muted">Buyer GSTIN</span><code>{order.buyerGstin}</code></div>
              )}
              {order.subtotalAmount != null && (
                <div className="spread"><span className="muted">Subtotal (incl. tax)</span><span>{formatINR(order.subtotalAmount)}</span></div>
              )}
              {order.discountAmount != null && order.discountAmount > 0 && (
                <div className="spread" style={{ color: 'var(--success)' }}>
                  <span>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</span>
                  <span>−{formatINR(order.discountAmount)}</span>
                </div>
              )}
              {order.cgstAmount != null && order.cgstAmount > 0 && (
                <div className="spread"><span className="muted">CGST</span><span>{formatINR(order.cgstAmount)}</span></div>
              )}
              {order.sgstAmount != null && order.sgstAmount > 0 && (
                <div className="spread"><span className="muted">SGST</span><span>{formatINR(order.sgstAmount)}</span></div>
              )}
              {order.igstAmount != null && order.igstAmount > 0 && (
                <div className="spread"><span className="muted">IGST</span><span>{formatINR(order.igstAmount)}</span></div>
              )}
              {order.roundOff != null && order.roundOff !== 0 && (
                <div className="spread"><span className="muted">Round off</span><span>{order.roundOff > 0 ? `+${order.roundOff}` : order.roundOff}</span></div>
              )}
              <div className="spread price-total"><span>Total</span><span>{formatINR(order.totalAmount)}</span></div>
              {order.verificationHash && (
                <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }} className="spread">
                  <span className="subtle">QR / Verification</span>
                  <Link to={pLink(`/verify-invoice/${order.verificationHash}`)} className="btn btn-outline btn-sm no-print">
                    <i className="fas fa-shield-check" /> Verify Invoice
                  </Link>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {cancelOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={confirmCancel}>
            <div className="card-head">
              <h2>Cancel order #{order.id}?</h2>
              <button type="button" className="icon-btn" onClick={() => setCancelOpen(false)} disabled={cancelling}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack">
              {cancelError && <div className="alert error"><i className="fas fa-circle-exclamation" /> {cancelError}</div>}
              <p className="muted">
                {order.paymentStatus === 'PAID'
                  ? `You paid ${formatINR(order.totalAmount)} online. It will be refunded to your original payment method.`
                  : 'You will not be charged for this order.'}
              </p>
              <div className="stack" style={{ gap: 4 }}>
                <span className="strong">Why are you cancelling?</span>
                {CANCEL_REASONS.map((r) => (
                  <label key={r} className="check">
                    <input type="radio" name="reason" checked={cancelReason === r} onChange={() => setCancelReason(r)} /> {r}
                  </label>
                ))}
              </div>
              <div className="field">
                <label>Anything else? (optional)</label>
                <textarea className="textarea" rows={2} maxLength={200} value={cancelNote} onChange={(e) => setCancelNote(e.target.value)} />
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCancelOpen(false)} disabled={cancelling}>Keep order</button>
                <button type="submit" className="btn btn-danger" disabled={!cancelReason || cancelling}>
                  {cancelling && <span className="spinner" />} Cancel order
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {returnOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={submitReturn}>
            <div className="card-head">
              <h2>Request Return / Replacement</h2>
              <button type="button" className="icon-btn" onClick={() => setReturnOpen(false)} disabled={submittingReturn}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack">
              {returnError && <div className="alert error"><i className="fas fa-circle-exclamation" /> {returnError}</div>}
              <div className="stack" style={{ gap: 8 }}>
                <span className="strong">Select items &amp; quantities to return</span>
                {(order.orderItems ?? []).map((item, idx) => {
                  const pid = item.productId ?? item.product?.id ?? 0;
                  const val = returnQtyByProduct[pid] ?? 0;
                  return (
                    <div key={item.id ?? idx} className="spread" style={{ gap: 10, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                      <div>
                        <div className="strong">{orderItemName(item)}</div>
                        <div className="subtle">Ordered: {item.quantity} × {formatINR(orderItemPrice(item))}</div>
                      </div>
                      <input
                        type="number"
                        className="input"
                        style={{ width: 84 }}
                        min={0}
                        max={item.quantity}
                        value={val}
                        onChange={(e) =>
                          setReturnQtyByProduct((prev) => ({
                            ...prev,
                            [pid]: Math.max(0, Math.min(item.quantity, Number(e.target.value) || 0)),
                          }))
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <div className="field">
                <label>Preferred Resolution</label>
                <select
                  className="input"
                  value={returnResolution}
                  onChange={(e) => setReturnResolution(e.target.value === 'REPLACEMENT' ? 'REPLACEMENT' : 'REFUND')}
                >
                  <option value="REFUND">Refund</option>
                  <option value="REPLACEMENT">Replacement</option>
                </select>
              </div>

              <div className="field">
                <label>Reason for return</label>
                <textarea
                  className="textarea"
                  rows={2}
                  maxLength={300}
                  required
                  placeholder="Describe the issue (e.g., damaged seal, wrong item, expired)..."
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
              </div>

              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setReturnOpen(false)} disabled={submittingReturn}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={submittingReturn}>
                  {submittingReturn && <span className="spinner" />} Submit Return Request
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
