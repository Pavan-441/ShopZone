import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { Footer } from './components/Footer';
import { RequireAuth, RequireGuest } from './components/Guards';
import { Header } from './components/Header';
import { AddressProvider } from './context/AddressContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { LanguageProvider } from './context/LanguageContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { WishlistProvider } from './context/WishlistContext';
import { api } from './core/api';
import { UNNAMED_STORE, storeLogo } from './core/storeBrand';
import { AccountPage } from './pages/AccountPage';
import { LoginPage, SignupPage } from './pages/AuthPages';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { HomePage } from './pages/HomePage';
import { ContactPage, HelpPage, NotFoundPage, StaticPage, WishlistPage } from './pages/InfoPages';
import { InvoiceVerifyPage } from './pages/InvoiceVerifyPage';
import { OrderDetailPage } from './pages/OrderDetailPage';
import { OrdersPage } from './pages/OrdersPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ProductsPage } from './pages/ProductsPage';
import { ShopClosedPage } from './pages/ShopClosedPage';

function extractSubdomainSlug(hostname: string): string | null {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return null;
  }
  const parts = host.split('.');
  // e.g. banu-mart.localhost (2 parts) or banu-mart.shopzone.in (3+ parts)
  if ((parts.length === 2 && parts[1] === 'localhost') || parts.length >= 3) {
    const sub = parts[0];
    if (sub && sub !== 'www' && sub !== 'admin' && sub !== 'pos') {
      return sub;
    }
  }
  return null;
}

type GateState =
  | { readonly status: 'loading' | 'ready' | 'missing' }
  | { readonly status: 'resolved'; readonly storeId: number; readonly storeName: string };

/**
 * Works out which store this address belongs to before showing anything. An unknown address is an error, never another
 * store. A shopper signed in to a different store has to choose: their cart, orders and payments belong to the store of
 * their account, so showing this store's details (its UPI id above all) next to them would send money to the wrong shop.
 */
function StoreSlugGate() {
  const { slug } = useParams<{ slug?: string }>();
  const { settings, storeName, sellsOnline, refreshSettings } = useSettings();
  const { user, logout } = useAuth();
  const [gate, setGate] = useState<GateState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    async function resolve() {
      const targetSlug = slug || extractSubdomainSlug(window.location.hostname);
      if (!targetSlug) {
        localStorage.removeItem('publicStoreId');
        await refreshSettings();
        if (active) setGate({ status: 'ready' });
        return;
      }
      try {
        const res = await api.resolveStoreBySlug(targetSlug);
        localStorage.setItem('publicStoreId', String(res.storeId));
        await refreshSettings();
        if (active) {
          setGate({ status: 'resolved', storeId: res.storeId, storeName: res.storeName });
        }
      } catch {
        localStorage.removeItem('publicStoreId');
        if (active) setGate({ status: 'missing' });
      }
    }
    setGate({ status: 'loading' });
    void resolve();
    return () => {
      active = false;
    };
  }, [slug, refreshSettings]);

  // The browser tab names the store being shown, and no store while the address is being looked up or is unknown.
  const shown = gate.status === 'ready' || gate.status === 'resolved' ? settings : null;
  useEffect(() => {
    document.title = shown ? [shown.storeName, shown.tagline].filter(Boolean).join(' | ') : UNNAMED_STORE;
    document.querySelector('link[rel="icon"]')?.setAttribute('href', storeLogo(shown));
  }, [shown]);

  if (gate.status === 'loading') {
    return <div className="container" style={{ padding: 48, textAlign: 'center' }}>Loading store...</div>;
  }
  if (gate.status === 'missing') {
    return (
      <div className="container page">
        <div className="card empty">
          <h1>There is no store at this address</h1>
          <p>Check the link you were given, or ask the shop for its address.</p>
        </div>
      </div>
    );
  }
  if (gate.status === 'resolved' && user && (user.storeId ?? 1) !== gate.storeId) {
    return (
      <div className="container page">
        <div className="card empty">
          <h1>You are signed in to another store</h1>
          <p>Your account, cart and orders belong to a different store. Sign out to shop at {gate.storeName}.</p>
          <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
            <button type="button" className="btn btn-primary" onClick={logout}>Sign out and shop at {gate.storeName}</button>
            <Link to="/" className="btn btn-outline">Go to my store</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Header />
      {sellsOnline && settings?.openForOrders === false && (
        <div className="alert info" role="status" style={{ borderRadius: 0 }}>
          {storeName} is not taking new orders right now. You can still see your past orders.
        </div>
      )}
      <main style={{ flex: 1 }}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

/** The pages for browsing, buying and joining. They are closed while the store has its online shop switched off. */
function ShoppingPages() {
  const { sellsOnline } = useSettings();
  return sellsOnline ? <Outlet /> : <ShopClosedPage />;
}

function StorefrontRoutes() {
  return (
    <>
      <Route element={<ShoppingPages />}>
        <Route index element={<HomePage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductDetailPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
        <Route path="wishlist" element={<RequireAuth><WishlistPage /></RequireAuth>} />
        <Route path="signup" element={<RequireGuest><SignupPage /></RequireGuest>} />
      </Route>
      <Route path="orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
      <Route path="orders/:id" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
      <Route path="account" element={<RequireAuth><AccountPage /></RequireAuth>} />
      <Route path="login" element={<RequireGuest><LoginPage /></RequireGuest>} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="help" element={<HelpPage />} />
      <Route path="about" element={<StaticPage mode="about" />} />
      <Route path="terms" element={<StaticPage mode="terms" />} />
      <Route path="privacy" element={<StaticPage mode="privacy" />} />
      <Route path="verify-invoice/:hash" element={<InvoiceVerifyPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <SettingsProvider>
              <CartProvider>
                <WishlistProvider>
                  <AddressProvider>
                    <Routes>
                      <Route path="/s/:slug" element={<StoreSlugGate />}>
                        {StorefrontRoutes()}
                      </Route>
                      <Route path="/" element={<StoreSlugGate />}>
                        {StorefrontRoutes()}
                      </Route>
                    </Routes>
                  </AddressProvider>
                </WishlistProvider>
              </CartProvider>
            </SettingsProvider>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
