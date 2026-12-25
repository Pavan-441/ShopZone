import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MAX_QTY, useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useWishlist } from '../context/WishlistContext';
import { errorMessage, formatINR, type Product } from '../core/models';
import { useStorePath } from '../core/storefront';
import { ProductImage } from './ProductImage';

export function ProductCard({ product }: { product: Product }) {
  const { isLoggedIn, promptLogin } = useAuth();
  const { add, itemFor, setQuantity } = useCart();
  const wishlist = useWishlist();
  const toast = useToast();
  const navigate = useNavigate();
  const pLink = useStorePath();
  const [busy, setBusy] = useState(false);

  const inCart = itemFor(product.id);
  const wished = wishlist.has(product.id);
  const stock = product.availableStock;
  const outOfStock = stock !== undefined && stock <= 0;
  const lowStock = stock !== undefined && stock > 0 && stock <= 5;
  const maxQty = stock !== undefined ? Math.min(MAX_QTY, stock) : MAX_QTY;

  async function handleAdd(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    try {
      await add(product, 1);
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
      toast.error(errorMessage(err, 'Could not add item to cart'));
    } finally {
      setBusy(false);
    }
  }

  async function handleChange(qty: number) {
    if (!inCart) return;
    setBusy(true);
    try {
      await setQuantity(inCart, qty);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the quantity.'));
    } finally {
      setBusy(false);
    }
  }

  function handleWish(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!isLoggedIn) {
      toast.info('Please log in to save items to your wishlist');
      navigate(pLink('/login'));
      return;
    }
    const added = wishlist.toggle(product);
    toast.info(added ? 'Saved to wishlist' : 'Removed from wishlist');
  }

  return (
    <article className="card sz-pcard">
      <Link to={pLink(`/products/${product.id}`)} className="sz-pcard-media img-frame" aria-label={product.name}>
        <ProductImage src={product.imageUrl} alt={product.name} />
      </Link>
      <button
        type="button"
        className={`sz-pcard-wish ${wished ? 'on' : ''}`}
        onClick={handleWish}
        aria-pressed={wished}
        aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
      >
        <i className={wished ? 'fas fa-heart' : 'far fa-heart'} />
      </button>
      <div className="sz-pcard-info">
        {product.category && <span className="subtle">{product.category}</span>}
        <Link to={pLink(`/products/${product.id}`)} className="sz-pcard-name line-clamp-2" title={product.name}>
          {product.name}
        </Link>
        <div className="price" style={{ fontSize: '1.05rem', marginTop: 2 }}>{formatINR(product.price)}</div>
        {outOfStock && <span className="badge danger" style={{ alignSelf: 'flex-start' }}>Out of stock</span>}
        {lowStock && <span className="badge warning" style={{ alignSelf: 'flex-start' }}>Only {stock} left</span>}
        <div className="sz-pcard-cta">
          {inCart ? (
            <div className="qty" role="group" aria-label={`Quantity of ${product.name}`}>
              <button type="button" onClick={() => handleChange(inCart.quantity - 1)} disabled={busy} aria-label="Decrease quantity">−</button>
              <span aria-live="polite">{inCart.quantity}</span>
              <button type="button" onClick={() => handleChange(inCart.quantity + 1)} disabled={busy || inCart.quantity >= maxQty} aria-label="Increase quantity">+</button>
            </div>
          ) : (
            <button type="button" className="btn btn-accent btn-sm btn-block" onClick={handleAdd} disabled={busy || outOfStock}>
              {busy ? <span className="spinner" /> : <i className="fas fa-cart-plus" />} {outOfStock ? 'Out of stock' : 'Add to cart'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
