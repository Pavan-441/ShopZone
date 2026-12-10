import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AddressForm } from '../components/AddressForm';
import { ProductImage } from '../components/ProductImage';
import { useAddresses } from '../context/AddressContext';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { useSettings } from '../context/SettingsContext';
import { payWithRazorpay, RAZORPAY_ENABLED } from '../core/razorpay';
import { buildUpiLink, isValidUpiReference } from '../core/upi';
import {
  errorMessage,
  formatAddress,
  formatINR,
  type OrderQuote,
  type PaymentMethod,
  type PaymentOrderResponse,
  type SavedAddress,
} from '../core/models';

export function CheckoutPage() {
  const { user } = useAuth();
  const cart = useCart();
  const addressBook = useAddresses();
  const toast = useToast();
  const navigate = useNavigate();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod>('COD');
  const [upiReference, setUpiReference] = useState('');
  const { settings } = useSettings();
  // UPI is offered only when the store has set the UPI id customers should pay to.
  const upiId = settings?.upiId?.trim() ?? '';
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<PaymentOrderResponse | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [buyerGstin, setBuyerGstin] = useState('');
  const [availableKhata, setAvailableKhata] = useState<number>(0);
  // The API's price for this cart. Everything the page shows as payable, and every payment, uses this figure.
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  // Bumped by the Retry button to ask for the price again.
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const couponCodeForQuote = appliedCoupon?.code;
  // Re-price only when what is in the cart really changes, not every time the cart list is refreshed.
  const cartSignature = cart.items.map((i) => `${i.products.id}:${i.quantity}`).join(',');

  useEffect(() => {
    if (!user || !cart.loaded || cartSignature === '') {
      setQuote(null);
      setQuoting(false);
      return;
    }
    let stale = false;
    // The previous quote stays on screen while the new one loads; the button is disabled meanwhile (`quoting`).
    setQuoting(true);
    setQuoteError(null);
    api
      .quoteOrder({ couponCode: couponCodeForQuote })
      .then((next) => {
        if (!stale) setQuote(next);
      })
      .catch((err) => {
        if (stale) return;
        setQuote(null);
        setQuoteError(errorMessage(err, 'Could not price your cart. Please try again.'));
      })
      .finally(() => {
        if (!stale) setQuoting(false);
      });
    return () => {
      stale = true;
    };
  }, [user, cart.loaded, cartSignature, couponCodeForQuote, quoteAttempt]);

  useEffect(() => {
    void cart.refresh();
  }, [cart.refresh]);

  useEffect(() => {
    if (!user) return;
    api
      .getMyKhata()
      .then((res) => setAvailableKhata(res.availableCredit ?? 0))
      .catch(() => setAvailableKhata(0));
  }, [user]);

  useEffect(() => {
    if (!addressBook.loaded) return;
    if (!selectedId && addressBook.defaultAddress) setSelectedId(addressBook.defaultAddress.id);
    if (addressBook.addresses.length === 0) setAdding(true);
  }, [addressBook.loaded, addressBook.defaultAddress, addressBook.addresses.length, selectedId]);

  const selected = addressBook.addresses.find((a) => a.id === selectedId) ?? null;
  const visibleAddresses = showAll || addressBook.addresses.length <= 3 ? addressBook.addresses : addressBook.addresses.slice(0, 3);
  const upiReady = payment !== 'UPI' || isValidUpiReference(upiReference);
  const ready = Boolean(selected) && cart.items.length > 0 && !adding && upiReady && quote !== null && !quoting;
  const discountAmount = quote?.discountAmount ?? 0;
  const payable = quote?.totalAmount ?? 0;
  // GST on tax-exclusive items, wholesale prices and whole-rupee rounding all show up here.
  const adjustment = quote ? Number((quote.totalAmount - (cart.subtotal - quote.discountAmount)).toFixed(2)) : 0;

  async function applyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setValidatingCoupon(true);
    setCouponError(null);
    try {
      const res = await api.validateCoupon({ code, orderAmount: cart.subtotal, channel: 'ONLINE' });
      setAppliedCoupon({ code: res.coupon.code, discountAmount: res.discountAmount });
      setCouponInput(res.coupon.code);
      toast.success(`Coupon ${res.coupon.code} applied (-${formatINR(res.discountAmount)})`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(errorMessage(err, 'Invalid coupon code'));
    } finally {
      setValidatingCoupon(false);
    }
  }

  // Places the order. For online payments `extra` carries the Razorpay ids and signature; the API verifies
  // them and recomputes the total itself, so nothing sent from here can lower the price.
  async function submitOrder(extra: { paymentMethod: PaymentMethod; upiReference?: string; razorpayOrderId?: string; razorpayPaymentId?: string; razorpaySignature?: string }) {
    if (!user || !selected) return;
    const order = await api.createOrder({
      userId: user.id,
      shippingAddress: `${selected.street}, ${selected.city}, ${selected.state} - ${selected.pinCode} (Recipient: ${selected.fullName})`,
      contactPhone: selected.phone,
      couponCode: appliedCoupon?.code,
      buyerGstin: buyerGstin.trim() ? buyerGstin.trim().toUpperCase() : undefined,
      ...extra,
    });
    setSession(null);
    cart.reset();
    navigate(`/orders/${order.id}?placed=1`, { replace: true });
  }

  async function placeOrder() {
    if (!user || !selected || cart.items.length === 0) return;
    setError(null);
    setPlacing(true);
    try {
      if (payment === 'COD') {
        await submitOrder({ paymentMethod: 'COD' });
        return;
      }
      if (payment === 'KHATA') {
        await submitOrder({ paymentMethod: 'KHATA' });
        return;
      }
      if (payment === 'UPI') {
        // Already paid in the customer's UPI app; the order waits for staff to confirm the payment.
        await submitOrder({ paymentMethod: 'UPI', upiReference: upiReference.replace(/\s+/g, '').toUpperCase() });
        return;
      }
      const orderSession = await api.createPaymentOrder({ currency: 'INR', couponCode: appliedCoupon?.code });
      if (orderSession.mode === 'live') {
        await payLive(orderSession);
        return;
      }
      // Sandbox: show the simulated payment dialog below instead of contacting Razorpay.
      setSession(orderSession);
    } catch (err) {
      setError(errorMessage(err, 'Could not place order. Please try again.'));
    } finally {
      setPlacing(false);
    }
  }

  // Live mode: open Razorpay's checkout, then place the order with the signed result it returns.
  async function payLive(orderSession: PaymentOrderResponse) {
    if (!orderSession.keyId) throw new Error('Online payments are not configured. Please choose another payment method.');
    const result = await payWithRazorpay({
      key: orderSession.keyId,
      amount: orderSession.amount,
      currency: orderSession.currency,
      order_id: orderSession.razorpayOrderId,
      name: 'ShopZone',
      prefill: { name: user?.name, email: user?.email, contact: selected?.phone },
    });
    setVerifying(true);
    try {
      await submitOrder({
        paymentMethod: 'RAZORPAY',
        razorpayOrderId: result.razorpay_order_id,
        razorpayPaymentId: result.razorpay_payment_id,
        razorpaySignature: result.razorpay_signature,
      });
    } finally {
      setVerifying(false);
    }
  }

  // Sandbox only: fakes the two outcomes Razorpay can return. The API accepts these `pay_test_*` ids only
  // when PAYMENT_MODE=sandbox, so this dialog cannot be used to get a free order on a live deployment.
  async function simulatePayment(succeed: boolean) {
    if (!session) return;
    setVerifying(true);
    setError(null);
    try {
      const paymentId = succeed ? `pay_test_success_${Date.now()}` : `pay_test_fail_${Date.now()}`;
      const signature = succeed ? `simulated_valid_signature_${Date.now()}` : 'invalid_sig';
      const verified = await api.verifyPayment({
        razorpayOrderId: session.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      });
      if (!verified.verified) {
        setSession(null);
        setError('Payment was declined. You can try again or choose Cash on Delivery.');
        return;
      }
      await submitOrder({
        paymentMethod: 'RAZORPAY',
        razorpayOrderId: session.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      });
    } catch (err) {
      setError(errorMessage(err, 'Payment verification failed.'));
    } finally {
      setVerifying(false);
    }
  }

  if (!cart.loaded) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 320 }} />
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container page">
        <div className="card empty">
          <h2>Your cart is empty</h2>
          <p>Add some products before checking out.</p>
          <Link to="/products" className="btn btn-accent btn-lg">Browse products</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Checkout</h1>
          <p><i className="fas fa-lock" style={{ color: 'var(--success)' }} /> Secure checkout · {cart.count} item{cart.count === 1 ? '' : 's'}</p>
        </div>
        <Link to="/cart" className="btn btn-ghost"><i className="fas fa-arrow-left" /> Back to cart</Link>
      </div>

      <div className="layout-summary">
        <div className="stack">
          {error && <div className="alert error" role="alert"><i className="fas fa-circle-exclamation" /> {error}</div>}

          <section className="card">
            <div className="card-head">
              <h2>1. Delivery address</h2>
              {addressBook.addresses.length > 0 && (
                <Link to="/account#addresses" className="btn btn-ghost btn-sm">Manage addresses</Link>
              )}
            </div>
            {!addressBook.loaded ? (
              <div className="card-body"><div className="skeleton" style={{ height: 90 }} /></div>
            ) : (
              <div className="card-body stack">
                {visibleAddresses.map((a: SavedAddress) => (
                  <label
                    key={a.id}
                    className="row"
                    style={{
                      alignItems: 'flex-start',
                      padding: 14,
                      border: `1px solid ${selectedId === a.id ? 'var(--blue-500)' : 'var(--border-strong)'}`,
                      background: selectedId === a.id ? 'var(--blue-50)' : undefined,
                      borderRadius: 'var(--radius)',
                      cursor: 'pointer',
                    }}
                  >
                    <input type="radio" name="address" checked={selectedId === a.id} onChange={() => setSelectedId(a.id)} />
                    <div className="grow">
                      <div className="row wrap">
                        <strong>{a.fullName}</strong>
                        {a.defaultAddress && <span className="badge info">Default</span>}
                        <span className="muted">{a.phone}</span>
                      </div>
                      <div className="muted" style={{ fontSize: '0.92rem', marginTop: 4 }}>{formatAddress(a)}</div>
                    </div>
                  </label>
                ))}
                {addressBook.addresses.length > visibleAddresses.length && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAll(true)}>
                    Show all {addressBook.addresses.length} addresses
                  </button>
                )}
                {adding ? (
                  <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    <AddressForm
                      submitLabel="Save and deliver here"
                      cancellable={addressBook.addresses.length > 0}
                      onSaved={(saved) => {
                        setSelectedId(saved.id);
                        setAdding(false);
                        toast.success('Address saved and selected');
                      }}
                      onCancel={() => setAdding(false)}
                    />
                  </div>
                ) : (
                  addressBook.canAdd && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}>
                      <i className="fas fa-plus" /> Add a new address
                    </button>
                  )
                )}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>2. Review items</h2>
              <Link to="/cart" className="btn btn-ghost btn-sm">Edit cart</Link>
            </div>
            {cart.items.map((item) => (
              <div key={item.id} className="row" style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', gap: 14 }}>
                <div className="img-frame thumb-sm">
                  <ProductImage src={item.products.imageUrl} alt={item.products.name} />
                </div>
                <div className="grow">
                  <div className="strong">{item.products.name}</div>
                  <div className="subtle">Qty {item.quantity} × {formatINR(item.products.price)}</div>
                </div>
                <div className="price">{formatINR(item.products.price * item.quantity)}</div>
              </div>
            ))}
            <div className="card-body" style={{ color: 'var(--success)', fontSize: '0.88rem' }}>
              <i className="fas fa-truck-fast" /> Free delivery · usually arrives in 2–3 working days
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2>3. Payment method</h2></div>
            <div className="card-body stack">
              <label
                className="row"
                style={{
                  padding: 14,
                  border: `1px solid ${payment === 'COD' ? 'var(--blue-500)' : 'var(--border-strong)'}`,
                  background: payment === 'COD' ? 'var(--blue-50)' : undefined,
                  borderRadius: 'var(--radius)',
                  cursor: 'pointer',
                }}
              >
                <input type="radio" name="payment" checked={payment === 'COD'} onChange={() => setPayment('COD')} />
                <i className="fas fa-money-bill-wave" />
                <div className="grow">
                  <div className="strong">Cash on Delivery</div>
                  <div className="subtle">Pay with cash or UPI when your order arrives</div>
                </div>
              </label>

              {upiId && (
                <div
                  style={{
                    border: `1px solid ${payment === 'UPI' ? 'var(--blue-500)' : 'var(--border-strong)'}`,
                    background: payment === 'UPI' ? 'var(--blue-50)' : undefined,
                    borderRadius: 'var(--radius)',
                  }}
                >
                  <label className="row" style={{ padding: 14, cursor: 'pointer' }}>
                    <input type="radio" name="payment" checked={payment === 'UPI'} onChange={() => setPayment('UPI')} />
                    <i className="fas fa-mobile-screen-button" />
                    <div className="grow">
                      <div className="strong">Pay with UPI</div>
                      <div className="subtle">Pay {settings?.storeName ?? 'the store'} directly from any UPI app</div>
                    </div>
                  </label>
                  {payment === 'UPI' && !quote && <div className="subtle" style={{ padding: '0 14px 14px' }}>Calculating your total…</div>}
                  {payment === 'UPI' && quote && (
                    <div className="stack" style={{ padding: '0 14px 14px' }}>
                      <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
                        <li>
                          Pay <strong>{formatINR(payable)}</strong> to <code>{upiId}</code>
                        </li>
                        <li>Enter the UPI reference (UTR) shown in your app after paying</li>
                        <li>Place your order. We confirm the payment, usually within a few hours</li>
                      </ol>
                      <div className="row wrap">
                        <a
                          className="btn btn-outline"
                          href={buildUpiLink({
                            upiId,
                            payeeName: settings?.storeName ?? 'ShopZone',
                            amount: payable,
                            note: 'ShopZone order',
                          })}
                        >
                          <i className="fas fa-up-right-from-square" /> Open UPI app
                        </a>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => {
                            navigator.clipboard
                              ?.writeText(upiId)
                              .then(() => toast.success('UPI ID copied'))
                              .catch(() => toast.error('Could not copy. Select the UPI ID and copy it.'));
                          }}
                        >
                          <i className="far fa-copy" /> Copy UPI ID
                        </button>
                      </div>
                      <div className="field">
                        <label htmlFor="upi-reference">UPI reference (UTR)</label>
                        <input
                          id="upi-reference"
                          className={`input ${upiReference && !upiReady ? 'invalid' : ''}`}
                          inputMode="text"
                          autoComplete="off"
                          maxLength={22}
                          placeholder="12-digit reference, e.g. 412345678901"
                          value={upiReference}
                          onChange={(e) => setUpiReference(e.target.value)}
                        />
                        {upiReference && !upiReady && (
                          <span className="field-error">Enter the 12 to 22 letters and digits shown in your UPI app.</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Razorpay is hidden for now (see RAZORPAY_ENABLED); the code below is kept so it can be switched back on. */}
              {RAZORPAY_ENABLED && (
                <label
                  className="row"
                  style={{
                    padding: 14,
                    border: `1px solid ${payment === 'RAZORPAY' ? 'var(--blue-500)' : 'var(--border-strong)'}`,
                    background: payment === 'RAZORPAY' ? 'var(--blue-50)' : undefined,
                    borderRadius: 'var(--radius)',
                    cursor: 'pointer',
                  }}
                >
                  <input type="radio" name="payment" checked={payment === 'RAZORPAY'} onChange={() => setPayment('RAZORPAY')} />
                  <i className="fas fa-credit-card" />
                  <div className="grow">
                    <div className="strong">Pay online (Razorpay)</div>
                    <div className="subtle">UPI, cards and netbanking</div>
                  </div>
                  <span className="badge info">Test mode</span>
                </label>
              )}

              {availableKhata >= payable && payable > 0 && (
                <label
                  className="row"
                  style={{
                    padding: 14,
                    border: `1px solid ${payment === 'KHATA' ? 'var(--blue-500)' : 'var(--border-strong)'}`,
                    background: payment === 'KHATA' ? 'var(--blue-50)' : undefined,
                    borderRadius: 'var(--radius)',
                    cursor: 'pointer',
                  }}
                >
                  <input type="radio" name="payment" checked={payment === 'KHATA'} onChange={() => setPayment('KHATA')} />
                  <i className="fas fa-book" />
                  <div className="grow">
                    <div className="strong">Pay via ShopZone Khata</div>
                    <div className="subtle">Available credit: {formatINR(availableKhata)}</div>
                  </div>
                  <span className="badge success">Instant</span>
                </label>
              )}
            </div>
          </section>
        </div>

        <aside className="card sticky">
          <div className="card-head"><h3>Order summary</h3></div>
          <div className="card-body price-rows">
            {selected && (
              <div style={{ paddingBottom: 10, borderBottom: '1px solid var(--border)', fontSize: '0.88rem' }}>
                <span className="subtle">Delivering to</span>
                <div className="strong">{selected.fullName}</div>
                <div className="muted">{formatAddress(selected)}</div>
              </div>
            )}
            <div className="spread"><span className="muted">Items ({cart.count})</span><span>{formatINR(cart.subtotal)}</span></div>
            {appliedCoupon && discountAmount > 0 && (
              <div className="spread" style={{ color: 'var(--success)' }}>
                <span>Discount ({appliedCoupon.code})</span>
                <span>−{formatINR(discountAmount)}</span>
              </div>
            )}
            {adjustment !== 0 && (
              <div className="spread">
                <span className="muted">Tax &amp; rounding</span>
                <span>{adjustment > 0 ? '+' : '−'}{formatINR(Math.abs(adjustment))}</span>
              </div>
            )}
            <div className="spread"><span className="muted">Delivery</span><span className="free">FREE</span></div>
            <div className="spread price-total">
              <span>Total payable</span>
              <span>{quote ? formatINR(payable) : '…'}</span>
            </div>
            {quoteError && (
              <div className="alert error" role="alert">
                <span>{quoteError}</span>{' '}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setQuoteAttempt((n) => n + 1)}>
                  Retry
                </button>
              </div>
            )}

            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }} className="stack">
              <div className="row" style={{ gap: 6 }}>
                <input
                  className="input"
                  placeholder="Coupon code"
                  value={couponInput}
                  disabled={Boolean(appliedCoupon)}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  style={{ minHeight: 36 }}
                />
                {appliedCoupon ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                      setCouponError(null);
                    }}
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={!couponInput.trim() || validatingCoupon}
                    onClick={applyCoupon}
                  >
                    {validatingCoupon ? '...' : 'Apply'}
                  </button>
                )}
              </div>
              {couponError && <span className="subtle" style={{ color: 'var(--danger)' }}>{couponError}</span>}

              <input
                className="input"
                placeholder="Buyer GSTIN (optional, 15 chars)"
                maxLength={15}
                value={buyerGstin}
                onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                style={{ minHeight: 36, fontSize: '0.85rem' }}
              />
            </div>

            <button type="button" className="btn btn-accent btn-block btn-lg" disabled={!ready || placing} onClick={placeOrder}>
              {placing && <span className="spinner" />}
              {payment === 'COD' || payment === 'UPI' ? 'Place order' : `Pay ${formatINR(payable)}`}
            </button>
          </div>
        </aside>
      </div>

      {/* Sandbox payment dialog (see simulatePayment); live mode uses Razorpay's own window instead. */}
      {session && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <div className="card-head">
              <h2>Razorpay Sandbox Checkout</h2>
              <button type="button" className="icon-btn" onClick={() => setSession(null)} disabled={verifying}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack">
              <p className="muted">Simulating online payment for order <code>{session.razorpayOrderId}</code></p>
              <div className="price-lg">{formatINR(session.amount / 100)}</div>
              <div className="row wrap">
                <button type="button" className="btn btn-accent" disabled={verifying} onClick={() => simulatePayment(true)}>
                  {verifying && <span className="spinner" />} Simulate Payment Success
                </button>
                <button type="button" className="btn btn-danger" disabled={verifying} onClick={() => simulatePayment(false)}>
                  Simulate Payment Failure
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
