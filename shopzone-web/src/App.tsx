import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import { AdminDashboardPage } from './admin/AdminDashboardPage';
import { AdminInventoryPage } from './admin/AdminInventoryPage';
import { AdminLayout } from './admin/AdminLayout';
import { AdminLoginPage } from './admin/AdminLoginPage';
import { AdminOrdersPage } from './admin/AdminOrdersPage';
import { AdminCustomersPage, AdminMessagesPage } from './admin/AdminPeoplePages';
import { AdminProductsPage } from './admin/AdminProductsPage';
import { AdminPromosPage } from './admin/AdminPromosPage';
import { AdminPurchasesPage } from './admin/AdminPurchasesPage';
import { Footer } from './components/Footer';
import { RequireAdmin, RequireAuth, RequireGuest } from './components/Guards';
import { Header } from './components/Header';
import { AddressProvider } from './context/AddressContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import { WishlistProvider } from './context/WishlistContext';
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

function StorefrontLayout() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Header />
      <main style={{ flex: 1 }}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <AddressProvider>
                <Routes>
                  <Route element={<StorefrontLayout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/products" element={<ProductsPage />} />
                    <Route path="/products/:id" element={<ProductDetailPage />} />
                    <Route path="/cart" element={<CartPage />} />
                    <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
                    <Route path="/orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
                    <Route path="/orders/:id" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
                    <Route path="/wishlist" element={<RequireAuth><WishlistPage /></RequireAuth>} />
                    <Route path="/account" element={<RequireAuth><AccountPage /></RequireAuth>} />
                    <Route path="/login" element={<RequireGuest><LoginPage /></RequireGuest>} />
                    <Route path="/signup" element={<RequireGuest><SignupPage /></RequireGuest>} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/help" element={<HelpPage />} />
                    <Route path="/about" element={<StaticPage mode="about" />} />
                    <Route path="/terms" element={<StaticPage mode="terms" />} />
                    <Route path="/privacy" element={<StaticPage mode="privacy" />} />
                    <Route path="/admin/login" element={<AdminLoginPage />} />
                    <Route path="/verify-invoice/:hash" element={<InvoiceVerifyPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>

                  <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
                    <Route index element={<AdminDashboardPage />} />
                    <Route path="orders" element={<AdminOrdersPage />} />
                    <Route path="products" element={<AdminProductsPage />} />
                    <Route path="inventory" element={<AdminInventoryPage />} />
                    <Route path="purchases" element={<AdminPurchasesPage />} />
                    <Route path="promos" element={<AdminPromosPage />} />
                    <Route path="customers" element={<AdminCustomersPage />} />
                    <Route path="messages" element={<AdminMessagesPage />} />
                  </Route>
                </Routes>
              </AddressProvider>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
