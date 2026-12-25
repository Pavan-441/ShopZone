import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { MAX_QTY, useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type CartItem } from '../core/models';
import { useStorePath } from '../core/storefront';

export function CartPage() {
  const cart = useCart();
  const toast = useToast();
  const pLink = useStorePath();
  const [busyId, setBusyId] = useState<number | null>(null);
  // What the store sells online now. A cart (above all a guest's, kept in this browser) can hold something hidden since.
  // Null until loaded, and if loading fails: then nothing is marked, and the checkout still refuses it.
  const [soldOnline, setSoldOnline] = useState<ReadonlySet<number> | null>(null);

  useEffect(() => {
    api
      .getProducts()
      .then((products) => setSoldOnline(new Set(products.map((p) => p.id))))
      .catch(() => {});
  }, []);

  const isUnavailable = (item: CartItem) => soldOnline !== null && !soldOnline.has(item.products.id);
  const blocked = cart.items.some(isUnavailable);

  async function updateQty(item: CartItem, qty: number) {
    setBusyId(item.id);
    try {
      await cart.setQuantity(item, qty);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: CartItem) {
    setBusyId(item.id);
    try {
      await cart.remove(item);
      toast.info(`${item.products.name} removed`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (!cart.loaded) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 240 }} />
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container page">
        <div className="card empty">
          <div className="empty-icon"><i className="fas fa-cart-shopping" /></div>
          <h2>Your cart is empty</h2>
          <p>Browse our catalog and add everyday essentials to your cart.</p>
          <Link to={pLink('/products')} className="btn btn-accent btn-lg">Browse products</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="layout-summary">
        <section className="card">
          <div className="card-head">
            <h1>Shopping Cart ({cart.count})</h1>
            <span className="subtle"><i className="fas fa-truck-fast" /> Free delivery</span>
          </div>

          {cart.isGuest && (
            <div className="alert info" style={{ margin: '12px 20px 0' }}>
              <i className="fas fa-circle-info" />
              <span>
                You are not logged in. Your cart is saved on this device — <Link to={`${pLink('/login')}?returnUrl=${encodeURIComponent(pLink('/cart'))}`}>log in</Link> or{' '}
                <Link to={`${pLink('/signup')}?returnUrl=${encodeURIComponent(pLink('/cart'))}`}>create an account</Link> to place your order.
              </span>
            </div>
          )}

          {blocked && (
            <div className="alert error" role="alert" style={{ margin: '12px 20px 0' }}>
              <span>Some items are no longer available online. Remove them to place your order.</span>
            </div>
          )}

          {cart.items.map((item) => (
            <article
              key={item.id}
              className="row wrap"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border)',
                gap: 14,
                opacity: busyId === item.id ? 0.6 : 1,
              }}
            >
              <Link to={pLink(`/products/${item.products.id}`)} className="img-frame thumb-sm">
                <ProductImage src={item.products.imageUrl} alt={item.products.name} />
              </Link>
              <div className="grow stack" style={{ gap: 4 }}>
                <Link to={pLink(`/products/${item.products.id}`)} className="strong" style={{ color: 'var(--text)' }}>
                  {item.products.name}
                </Link>
                {isUnavailable(item) ? (
                  <span style={{ color: 'var(--danger)' }}>No longer available online</span>
                ) : (
                  <span className="subtle">{formatINR(item.products.price)} each</span>
                )}
              </div>
              <div className="qty">
                <button type="button" onClick={() => updateQty(item, item.quantity - 1)} disabled={busyId === item.id || isUnavailable(item)}>-</button>
                <span>{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQty(item, item.quantity + 1)}
                  disabled={
                    item.quantity >= (item.products.availableStock !== undefined ? Math.min(MAX_QTY, item.products.availableStock) : MAX_QTY) ||
                    busyId === item.id ||
                    isUnavailable(item)
                  }
                >
                  +
                </button>
              </div>
              <div className="price" style={{ minWidth: 80, textAlign: 'right' }}>
                {formatINR(item.products.price * item.quantity)}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(item)} disabled={busyId === item.id}>
                Remove
              </button>
            </article>
          ))}

          <div className="spread card-body">
            <Link to={pLink('/products')} className="btn btn-outline"><i className="fas fa-arrow-left" /> Continue shopping</Link>
            {blocked ? (
              <button type="button" className="btn btn-accent btn-lg" disabled>Place order</button>
            ) : (
              <Link to={pLink('/checkout')} className="btn btn-accent btn-lg">{cart.isGuest ? 'Login to place order' : 'Place order'}</Link>
            )}
          </div>
        </section>

        <aside className="card sticky">
          <div className="card-head"><h3>Price details</h3></div>
          <div className="card-body price-rows">
            <div className="spread"><span className="muted">Items ({cart.count})</span><span>{formatINR(cart.subtotal)}</span></div>
            <div className="spread"><span className="muted">Delivery</span><span className="free">FREE</span></div>
            <div className="spread price-total"><span>Total amount</span><span>{formatINR(cart.subtotal)}</span></div>
            {blocked ? (
              <button type="button" className="btn btn-accent btn-block btn-lg" disabled>Proceed to checkout</button>
            ) : (
              <Link to={pLink('/checkout')} className="btn btn-accent btn-block btn-lg">
                {cart.isGuest ? 'Login to checkout' : 'Proceed to checkout'}
              </Link>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
