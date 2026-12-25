import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../context/SettingsContext';
import { api } from '../core/api';
import { RAZORPAY_ENABLED } from '../core/razorpay';
import { eitherOf, paymentMethods } from '../core/storeBrand';
import { useStorePath } from '../core/storefront';
import type { Product } from '../core/models';
import { StoreBrand } from './StoreBrand';

const PORTAL_URL = import.meta.env.VITE_PORTAL_URL || 'http://localhost:5173/pos/login';

export function Footer() {
  const [products, setProducts] = useState<Product[]>([]);
  const pLink = useStorePath();
  const { settings, storeName, sellsOnline } = useSettings();
  const payBy = paymentMethods(settings);
  const year = new Date().getFullYear();

  useEffect(() => {
    if (sellsOnline) api.getProducts().then(setProducts).catch(() => {});
  }, [sellsOnline]);

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean) as string[])).slice(0, 5);

  return (
    <footer className="sz-footer no-print">
      {sellsOnline && (
        <div className="sz-perks">
          <div className="container sz-perk-row">
            <div className="sz-perk">
              <i className="fas fa-truck-fast" />
              <div><strong>Free delivery</strong><span>On every order, no minimum</span></div>
            </div>
            <div className="sz-perk">
              <i className="fas fa-money-bill-wave" />
              <div><strong>Cash on delivery</strong><span>Pay when your order arrives</span></div>
            </div>
            <div className="sz-perk">
              <i className="fas fa-shield-halved" />
              <div><strong>Secure payments</strong><span>Pay by {eitherOf(payBy)}</span></div>
            </div>
            <div className="sz-perk">
              <i className="fas fa-headset" />
              <div><strong>Friendly support</strong><span>Mon–Fri, 9 AM – 6 PM</span></div>
            </div>
          </div>
        </div>
      )}

      <div className="sz-footer-main">
        <div className="container sz-footer-cols">
          <div className="sz-footer-col">
            <Link to={pLink('/')} className="sz-footer-brand">
              <StoreBrand size={34} />
            </Link>
            {sellsOnline && (
              <p style={{ color: '#aab4cc', lineHeight: 1.6, maxWidth: 320 }}>
                Your friendly neighbourhood store for everyday essentials — groceries, snacks, personal care and more, delivered to your door.
              </p>
            )}
          </div>
          {sellsOnline && (
            <div className="sz-footer-col">
              <h4>Shop</h4>
              <Link to={pLink('/products')}>All products</Link>
              {categories.map((c) => (
                <Link key={c} to={`${pLink('/products')}?category=${encodeURIComponent(c)}`}>{c}</Link>
              ))}
            </div>
          )}
          <div className="sz-footer-col">
            <h4>Help</h4>
            <Link to={pLink('/help')}>Help Center &amp; FAQ</Link>
            <Link to={pLink('/help#delivery')}>Delivery</Link>
            <Link to={pLink('/help#payments')}>Payments</Link>
            <Link to={pLink('/help#cancellations')}>Cancellations &amp; returns</Link>
            <Link to={pLink('/contact')}>Contact us</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Account</h4>
            <Link to={pLink('/account')}>My profile</Link>
            <Link to={pLink('/orders')}>My orders</Link>
            {sellsOnline && <Link to={pLink('/wishlist')}>Wishlist</Link>}
            {sellsOnline && <Link to={pLink('/cart')}>Cart</Link>}
          </div>
          <div className="sz-footer-col">
            <h4>Company</h4>
            <Link to={pLink('/about')}>About us</Link>
            <Link to={pLink('/terms')}>Terms of use</Link>
            <Link to={pLink('/privacy')}>Privacy policy</Link>
            <a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--orange-500)' }}>Store Terminal</a>
          </div>
        </div>
      </div>

      <div className="sz-footer-bottom">
        <div className="container spread wrap">
          <span>© {year} {storeName}. All rights reserved.</span>
          <span className="sz-pay" aria-label="Accepted payment methods">
            {RAZORPAY_ENABLED && <i className="fab fa-cc-visa" title="Visa" />}
            {RAZORPAY_ENABLED && <i className="fab fa-cc-mastercard" title="Mastercard" />}
            {payBy.includes('UPI') && <span className="sz-pill">UPI</span>}
            {RAZORPAY_ENABLED && <span className="sz-pill">Net Banking</span>}
            <span className="sz-pill">COD</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
