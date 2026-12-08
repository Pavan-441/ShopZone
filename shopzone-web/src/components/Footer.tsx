import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../core/api';
import type { Product } from '../core/models';

export function Footer() {
  const [products, setProducts] = useState<Product[]>([]);
  const year = new Date().getFullYear();

  useEffect(() => {
    api.getProducts().then(setProducts).catch(() => {});
  }, []);

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean) as string[])).slice(0, 5);

  return (
    <footer className="sz-footer no-print">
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
            <div><strong>Secure payments</strong><span>UPI, cards &amp; netbanking via Razorpay</span></div>
          </div>
          <div className="sz-perk">
            <i className="fas fa-headset" />
            <div><strong>Friendly support</strong><span>Mon–Fri, 9 AM – 6 PM</span></div>
          </div>
        </div>
      </div>

      <div className="sz-footer-main">
        <div className="container sz-footer-cols">
          <div className="sz-footer-col">
            <Link to="/" className="sz-footer-brand">
              <img src="/assets/ShopZone Logo.png" alt="" width={34} height={34} style={{ borderRadius: 6, background: '#fff', padding: 2 }} />
              <span>Shop<b>Zone</b></span>
            </Link>
            <p style={{ color: '#aab4cc', lineHeight: 1.6, maxWidth: 320 }}>
              Your friendly neighbourhood store for everyday essentials — groceries, snacks, personal care and more, delivered to your door.
            </p>
          </div>
          <div className="sz-footer-col">
            <h4>Shop</h4>
            <Link to="/products">All products</Link>
            {categories.map((c) => (
              <Link key={c} to={`/products?category=${encodeURIComponent(c)}`}>{c}</Link>
            ))}
          </div>
          <div className="sz-footer-col">
            <h4>Help</h4>
            <Link to="/help">Help Center &amp; FAQ</Link>
            <Link to="/help#delivery">Delivery</Link>
            <Link to="/help#payments">Payments</Link>
            <Link to="/help#cancellations">Cancellations &amp; returns</Link>
            <Link to="/contact">Contact us</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Account</h4>
            <Link to="/account">My profile</Link>
            <Link to="/orders">My orders</Link>
            <Link to="/wishlist">Wishlist</Link>
            <Link to="/cart">Cart</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Company</h4>
            <Link to="/about">About us</Link>
            <Link to="/terms">Terms of use</Link>
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/admin/login" style={{ color: 'var(--orange-500)' }}>Admin portal</Link>
          </div>
        </div>
      </div>

      <div className="sz-footer-bottom">
        <div className="container spread wrap">
          <span>© {year} ShopZone. All rights reserved.</span>
          <span className="sz-pay" aria-label="Accepted payment methods">
            <i className="fab fa-cc-visa" title="Visa" />
            <i className="fab fa-cc-mastercard" title="Mastercard" />
            <span className="sz-pill">UPI</span>
            <span className="sz-pill">Net Banking</span>
            <span className="sz-pill">COD</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
