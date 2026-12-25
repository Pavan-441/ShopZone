import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { useWishlist } from '../context/WishlistContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type Product } from '../core/models';
import { useStorePath } from '../core/storefront';

export function ProductDetailPage() {
  const pLink = useStorePath();
  const { storeName } = useSettings();
  const { id } = useParams();
  const navigate = useNavigate();
  const { isLoggedIn, promptLogin } = useAuth();
  const { add, itemFor } = useCart();
  const wishlist = useWishlist();
  const toast = useToast();

  const [product, setProduct] = useState<Product | null>(null);
  const [similar, setSimilar] = useState<Product[]>([]);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const pid = Number(id);
    if (!pid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([api.getProduct(pid), api.getProducts()])
      .then(([p, all]) => {
        setProduct(p);
        setSimilar(all.filter((x) => x.id !== p.id && x.category === p.category).slice(0, 4));
        try {
          const raw = localStorage.getItem('recently_viewed');
          const prev = raw ? (JSON.parse(raw) as Product[]) : [];
          const next = [p, ...prev.filter((x) => x.id !== p.id)].slice(0, 12);
          localStorage.setItem('recently_viewed', JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 360 }} />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container page">
        <div className="card empty">
          <h2>Product not found</h2>
          <Link to={pLink('/products')} className="btn btn-primary">Browse products</Link>
        </div>
      </div>
    );
  }

  const wished = wishlist.has(product.id);
  const inCart = itemFor(product.id);
  const stock = product.availableStock;
  const outOfStock = stock !== undefined && stock <= 0;
  const maxSelectable = stock !== undefined ? Math.max(1, Math.min(10, stock)) : 10;

  async function handleAdd(goCheckout = false) {
    if (!product) return;
    setBusy(true);
    try {
      await add(product, qty);
      if (goCheckout) {
        if (!isLoggedIn) toast.info('Log in to place your order. Your cart is saved.');
        navigate(pLink('/checkout'));
        return;
      }
      if (!isLoggedIn) {
        promptLogin();
        toast.success(`${product.name} added to cart. Log in to place your order.`, {
          label: 'Login',
          run: () => navigate(`${pLink('/login')}?returnUrl=${encodeURIComponent(pLink('/cart'))}`),
        });
      } else {
        toast.success(`${product.name} added to cart`, {
          label: 'View cart',
          run: () => navigate(pLink('/cart')),
        });
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page stack" style={{ gap: 24 }}>
      <div className="card card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 28 }}>
        <div className="img-frame" style={{ height: 320, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
          <ProductImage src={product.imageUrl} alt={product.name} />
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <div className="row wrap">
            {product.category && <span className="badge info">{product.category}</span>}
            {outOfStock ? (
              <span className="badge danger">Out of stock</span>
            ) : stock !== undefined && stock <= 5 ? (
              <span className="badge warning">Only {stock} left!</span>
            ) : stock !== undefined ? (
              <span className="badge success">In stock ({stock})</span>
            ) : null}
          </div>
          <h1>{product.name}</h1>
          <div className="price-lg">{formatINR(product.price)}</div>
          {(product.gstRate ?? 0) > 0 && (
            <div className="subtle">
              {(product.taxInclusive ?? true) ? 'Inclusive of' : 'Plus'} {product.gstRate}% GST
            </div>
          )}
          {product.wholesalePrice != null && (product.minB2bQty ?? 1) > 1 && (
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="badge info">
                <i className="fas fa-boxes-stacked" /> B2B Wholesale: {formatINR(product.wholesalePrice)} / {product.unit || 'unit'} (Min {product.minB2bQty} qty
                {(product.gstRate ?? 0) > 0 ? `, ${(product.taxInclusive ?? true) ? 'incl.' : 'plus'} ${product.gstRate}% GST` : ''})
              </span>
            </div>
          )}
          <p className="muted">{product.description || `Fresh everyday essential from ${storeName}.`}</p>
          {!outOfStock && (
            <div className="row" style={{ gap: 12 }}>
              <span className="strong">Quantity</span>
              <select className="select" value={qty} onChange={(e) => setQty(Number(e.target.value))} style={{ width: 90 }}>
                {Array.from({ length: maxSelectable }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              {inCart && <span className="subtle">({inCart.quantity} already in cart)</span>}
            </div>
          )}
          <div className="row wrap" style={{ gap: 10 }}>
            <button type="button" className="btn btn-accent btn-lg" onClick={() => handleAdd(false)} disabled={busy || outOfStock}>
              {busy ? <span className="spinner" /> : <i className="fas fa-cart-plus" />} {outOfStock ? 'Out of stock' : 'Add to cart'}
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => handleAdd(true)} disabled={busy || outOfStock}>
              Buy now
            </button>
            <button
              type="button"
              className="btn btn-outline btn-lg"
              onClick={() => {
                if (!isLoggedIn) {
                  toast.info('Log in to save items to your wishlist');
                  navigate(pLink('/login'));
                  return;
                }
                const added = wishlist.toggle(product);
                toast.info(added ? 'Saved to wishlist' : 'Removed from wishlist');
              }}
            >
              <i className={wished ? 'fas fa-heart' : 'far fa-heart'} style={wished ? { color: 'var(--danger)' } : undefined} />
              {wished ? 'Saved' : 'Wishlist'}
            </button>
          </div>
          <p className="subtle"><i className="fas fa-truck-fast" /> Free delivery · Cash on delivery & Razorpay available</p>
        </div>
      </div>

      {similar.length > 0 && (
        <section className="stack">
          <h2>Similar products</h2>
          <div className="product-grid">
            {similar.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
