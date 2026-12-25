import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { useWishlist } from '../context/WishlistContext';
import { api } from '../core/api';
import { errorMessage } from '../core/models';
import { useStorePath } from '../core/storefront';

export function WishlistPage() {
  const pLink = useStorePath();
  const wishlist = useWishlist();

  return (
    <div className="container page stack">
      <div className="page-head">
        <div>
          <h1>My Wishlist</h1>
          <p>{wishlist.count} saved item{wishlist.count === 1 ? '' : 's'}</p>
        </div>
      </div>

      {wishlist.items.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon"><i className="far fa-heart" /></div>
          <h2>Your wishlist is empty</h2>
          <p>Tap the heart icon on any product to save it for later.</p>
          <Link to={pLink('/products')} className="btn btn-accent">Browse products</Link>
        </div>
      ) : (
        <div className="product-grid">
          {wishlist.items.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitContact(form);
      setForm({ name: '', email: '', subject: '', message: '' });
      toast.success('Message sent! Our team will get back to you.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 640 }}>
      <form className="card card-body stack" onSubmit={submit}>
        <h1>Contact Us</h1>
        <p className="muted">Have a question about an order, product, or delivery? Send us a message.</p>
        <div className="field">
          <label>Name</label>
          <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="field">
          <label>Email</label>
          <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="field">
          <label>Subject</label>
          <input className="input" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </div>
        <div className="field">
          <label>Message</label>
          <textarea className="textarea" required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </div>
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy && <span className="spinner" />} Send message
        </button>
      </form>
    </div>
  );
}

export function HelpPage() {
  const pLink = useStorePath();
  const faqs = [
    { q: 'How do I track my order?', a: 'Go to My Orders and open any order to see live status progress and your printable invoice.' },
    { q: 'Can I cancel an order?', a: 'Yes — open the order in My Orders and click Cancel Order before it ships. Paid online orders move to Refund pending.' },
    { q: 'How much does delivery cost?', a: 'Delivery is free on every order with no minimum order value.' },
    { q: 'Can I save multiple addresses?', a: 'Yes, manage up to 10 saved addresses in My Account and pick any of them at checkout.' },
  ];

  return (
    <div className="container page stack" style={{ maxWidth: 760 }}>
      <h1>Help Center</h1>
      {faqs.map((f) => (
        <div key={f.q} className="card card-body stack" style={{ gap: 6 }}>
          <h3>{f.q}</h3>
          <p className="muted">{f.a}</p>
        </div>
      ))}
      <div>
        <Link to={pLink('/contact')} className="btn btn-primary">Still need help? Contact us</Link>
      </div>
    </div>
  );
}

export function StaticPage({ mode }: { mode: 'about' | 'terms' | 'privacy' }) {
  const { storeName } = useSettings();
  const title = mode === 'about' ? `About ${storeName}` : mode === 'terms' ? 'Terms of Use' : 'Privacy Policy';
  return (
    <div className="container page stack" style={{ maxWidth: 760 }}>
      <div className="card card-body stack">
        <h1>{title}</h1>
        {mode === 'about' && <p className="muted">{storeName} brings everyday groceries, drinks, snacks, and essentials straight to your door with transparent pricing and free delivery.</p>}
        {mode === 'terms' && <p className="muted">Orders may be cancelled from My Orders prior to shipment. Online payments for cancelled orders are refunded to the original payment method within 5–7 working days.</p>}
        {mode === 'privacy' && <p className="muted">Your saved addresses and order history are stored securely on the server. Browser storage is used only for your active session, wishlist, and guest cart.</p>}
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const pLink = useStorePath();
  return (
    <div className="container page">
      <div className="card empty">
        <h1>404 — Page not found</h1>
        <p>The page you are looking for does not exist.</p>
        <Link to={pLink('/')} className="btn btn-primary">Go home</Link>
      </div>
    </div>
  );
}
