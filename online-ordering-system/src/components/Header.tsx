import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useSettings } from '../context/SettingsContext';
import { useWishlist } from '../context/WishlistContext';
import { api } from '../core/api';
import { categoryIcon, formatINR, type Product } from '../core/models';
import { ProductImage } from './ProductImage';
import { StoreBrand } from './StoreBrand';

export function Header() {
  const { user, isLoggedIn, loginPrompt, logout } = useAuth();
  const { count: cartCount } = useCart();
  const { count: wishCount } = useWishlist();
  // With the online shop switched off only the account and past orders are left, so nothing here offers to shop.
  const { storeName, sellsOnline } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const slugMatch = location.pathname.match(/^\/s\/([^/]+)/);
  const base = slugMatch ? `/s/${slugMatch[1]}` : '';
  const pLink = (path: string) => (path === '/' ? base || '/' : `${base}${path}`);

  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [nudge, setNudge] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (sellsOnline) api.getProducts().then(setProducts).catch(() => {});
  }, [sellsOnline]);

  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
    setSuggestOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!loginPrompt) return;
    setNudge(true);
    const t = setTimeout(() => setNudge(false), 6000);
    return () => clearTimeout(t);
  }, [loginPrompt]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setSuggestOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean) as string[]));
  const currentCategory =
    location.pathname.endsWith('/products') ? new URLSearchParams(location.search).get('category') : undefined;

  const suggestions =
    query.trim().length < 2
      ? []
      : products
          .filter(
            (p) =>
              p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
              (p.category ?? '').toLowerCase().includes(query.trim().toLowerCase()),
          )
          .slice(0, 6);

  const returnUrl = /^\/(?:s\/[^/]+\/)?(login|signup)/.test(location.pathname)
    ? pLink('/')
    : location.pathname + location.search;

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    setSuggestOpen(false);
    navigate(query.trim() ? `${pLink('/products')}?q=${encodeURIComponent(query.trim())}` : pLink('/products'));
  }

  return (
    <header ref={headerRef} className="sz-header no-print">
      <div className="sz-topbar">
        <div className="container sz-bar">
          <button type="button" className="sz-hamburger" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <i className="fas fa-bars" />
          </button>

          <Link to={pLink('/')} className="sz-brand" aria-label={`${storeName} home`}>
            <StoreBrand size={40} />
          </Link>

          {sellsOnline && (
            <form className="sz-search" role="search" onSubmit={onSearch}>
              <input
                type="search"
                className="sz-search-input"
                placeholder="Search for products, brands and more"
                aria-label="Search products"
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => setSuggestOpen(true)}
              />
              <button type="submit" className="sz-search-btn" aria-label="Search">
                <i className="fas fa-magnifying-glass" />
              </button>

              {suggestOpen && suggestions.length > 0 && (
                <ul className="sz-suggestions card" role="listbox">
                  {suggestions.map((p) => (
                    <li
                      key={p.id}
                      role="option"
                      onMouseDown={() => {
                        setSuggestOpen(false);
                        navigate(pLink(`/products/${p.id}`));
                      }}
                    >
                      <ProductImage src={p.imageUrl} alt="" className="sz-s-thumb" />
                      <span className="grow">
                        <span className="sz-s-name">{p.name}</span>
                        <span className="subtle">in {p.category || 'All products'}</span>
                      </span>
                      <span className="price">{formatINR(p.price)}</span>
                    </li>
                  ))}
                  <li
                    className="sz-see-all"
                    onMouseDown={() => {
                      setSuggestOpen(false);
                      navigate(`${pLink('/products')}?q=${encodeURIComponent(query.trim())}`);
                    }}
                  >
                    <i className="fas fa-magnifying-glass" /> See all results for “{query.trim()}”
                  </li>
                </ul>
              )}
            </form>
          )}

          <nav className="sz-actions" aria-label="Account and cart">
            {isLoggedIn ? (
              <div className="sz-account">
                <button type="button" className="sz-action" onClick={() => setMenuOpen((o) => !o)}>
                  <i className="far fa-circle-user" />
                  <span className="label">
                    Hi, {user?.name.split(' ')[0]} <i className="fas fa-chevron-down" style={{ fontSize: '0.65rem' }} />
                  </span>
                </button>
                {menuOpen && (
                  <div className="sz-menu card" role="menu">
                    <div className="sz-menu-head">
                      <strong>{user?.name}</strong>
                      <span className="subtle">{user?.email}</span>
                    </div>
                    <Link to={pLink('/account')}><i className="far fa-user" /> My Profile</Link>
                    <Link to={pLink('/orders')}><i className="fas fa-box" /> Orders</Link>
                    {sellsOnline && <Link to={pLink('/wishlist')}><i className="far fa-heart" /> Wishlist</Link>}
                    <Link to={pLink('/help')}><i className="far fa-circle-question" /> Help Center</Link>
                    <button type="button" onClick={logout}>
                      <i className="fas fa-arrow-right-from-bracket" /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to={`${pLink('/login')}?returnUrl=${encodeURIComponent(returnUrl)}`} className={`sz-login-btn ${nudge ? 'nudge' : ''}`}>
                  Login
                </Link>
                {nudge && (
                  <div className="sz-nudge-tip card" role="status">
                    <i className="fas fa-cart-shopping" />
                    <span>
                      Your cart is saved. <Link to={`${pLink('/login')}?returnUrl=${encodeURIComponent(pLink('/cart'))}`}>Log in</Link> to place your order.
                    </span>
                    <button type="button" className="close" onClick={() => setNudge(false)} aria-label="Dismiss">
                      <i className="fas fa-xmark" />
                    </button>
                  </div>
                )}
              </>
            )}

            {sellsOnline && (
              <>
                <Link to={pLink('/wishlist')} className="sz-action sz-icon-only-sm" aria-label="Wishlist">
                  <span className="sz-icon-wrap">
                    <i className="far fa-heart" />
                    {wishCount > 0 && <span className="sz-count">{wishCount}</span>}
                  </span>
                  <span className="label">Wishlist</span>
                </Link>

                <Link to={pLink('/cart')} className="sz-action" aria-label={`Cart, ${cartCount} items`}>
                  <span className="sz-icon-wrap">
                    <i className="fas fa-cart-shopping" />
                    {cartCount > 0 && <span className="sz-count">{cartCount > 99 ? '99+' : cartCount}</span>}
                  </span>
                  <span className="label">Cart</span>
                </Link>
              </>
            )}
          </nav>
        </div>
      </div>

      {sellsOnline && (
        <nav className="sz-catbar" aria-label="Shop by category">
          <div className="container sz-cats">
            <Link to={pLink('/products')} className={currentCategory === null ? 'active' : ''}>
              All products
            </Link>
            {categories.map((c) => (
              <Link key={c} to={`${pLink('/products')}?category=${encodeURIComponent(c)}`} className={currentCategory === c ? 'active' : ''}>
                {c}
              </Link>
            ))}
            <span className="sz-cat-spacer" />
            <Link to={pLink('/help')} className="sz-aux">Help</Link>
            <Link to={pLink('/contact')} className="sz-aux">Contact</Link>
          </div>
        </nav>
      )}

      {drawerOpen && (
        <div className="backdrop drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu">
            <div className="drawer-head">
              <i className="far fa-circle-user" />
              {isLoggedIn ? <span>Hello, {user?.name.split(' ')[0]}</span> : <Link to={pLink('/login')}>Login &amp; Signup</Link>}
              <button type="button" className="close" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <i className="fas fa-xmark" />
              </button>
            </div>
            {sellsOnline && (
              <div className="drawer-section">
                <h4>Shop by category</h4>
                <Link to={pLink('/products')}><i className="fas fa-store" /> All products</Link>
                {categories.map((c) => (
                  <Link key={c} to={`${pLink('/products')}?category=${encodeURIComponent(c)}`}>
                    <i className={`fas ${categoryIcon(c)}`} /> {c}
                  </Link>
                ))}
              </div>
            )}
            <div className="drawer-section">
              <h4>My account</h4>
              <Link to={pLink('/orders')}><i className="fas fa-box" /> My Orders</Link>
              {sellsOnline && <Link to={pLink('/wishlist')}><i className="far fa-heart" /> Wishlist</Link>}
              {sellsOnline && <Link to={pLink('/cart')}><i className="fas fa-cart-shopping" /> Cart</Link>}
              <Link to={pLink('/account')}><i className="far fa-user" /> Profile</Link>
            </div>
            <div className="drawer-section">
              <h4>Help &amp; settings</h4>
              <Link to={pLink('/help')}><i className="far fa-circle-question" /> Help Center</Link>
              <Link to={pLink('/contact')}><i className="far fa-envelope" /> Contact us</Link>
              {isLoggedIn && (
                <button type="button" onClick={logout}>
                  <i className="fas fa-arrow-right-from-bracket" /> Logout
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
