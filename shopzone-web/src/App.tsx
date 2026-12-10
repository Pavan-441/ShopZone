import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AdminAuditPage } from './admin/AdminAuditPage';
import { AdminDashboardPage } from './admin/AdminDashboardPage';
import { AdminInventoryPage } from './admin/AdminInventoryPage';
import { AdminKhataPage } from './admin/AdminKhataPage';
import { AdminLayout } from './admin/AdminLayout';
import { AdminLoginPage } from './admin/AdminLoginPage';
import { AdminOrdersPage } from './admin/AdminOrdersPage';
import { AdminPosPage } from './admin/AdminPosPage';
import { AdminCustomersPage, AdminMessagesPage } from './admin/AdminPeoplePages';
import { AdminProductsPage } from './admin/AdminProductsPage';
import { AdminPromosPage } from './admin/AdminPromosPage';
import { AdminPurchasesPage } from './admin/AdminPurchasesPage';
import { AdminReportsPage } from './admin/AdminReportsPage';
import { AdminReturnsPage } from './admin/AdminReturnsPage';
import { AdminSettingsPage } from './admin/AdminSettingsPage';
import { AdminStaffPage } from './admin/AdminStaffPage';
import { AdminTenantsPage } from './admin/AdminTenantsPage';
import { Footer } from './components/Footer';
import {
  RequireAdmin,
  RequireAuth,
  RequireGuest,
  RequireModule,
  RequireRole,
  RequireSuperAdmin,
} from './components/Guards';
import { Header } from './components/Header';
import { AddressProvider } from './context/AddressContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { LanguageProvider } from './context/LanguageContext';
import { SettingsProvider } from './context/SettingsContext';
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
import { PosLayout } from './pos/PosLayout';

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
      <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <SettingsProvider>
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
                    <Route path="/super-admin/login" element={<AdminLoginPage mode="super-admin" />} />
                    <Route path="/admin/login" element={<AdminLoginPage mode="admin" />} />
                    <Route path="/pos/login" element={<AdminLoginPage mode="staff" />} />
                    <Route path="/staff/login" element={<AdminLoginPage mode="staff" />} />
                    <Route path="/verify-invoice/:hash" element={<InvoiceVerifyPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>

                  <Route
                    path="/pos"
                    element={
                      <RequireAdmin>
                        <RequireModule module="pos">
                          <PosLayout />
                        </RequireModule>
                      </RequireAdmin>
                    }
                  >
                    <Route index element={<AdminPosPage />} />
                  </Route>

                  <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
                    <Route index element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminDashboardPage /></RequireRole>} />
                    <Route path="orders" element={<RequireRole roles={['ADMIN', 'MANAGER']}><RequireModule module="onlineStore"><AdminOrdersPage /></RequireModule></RequireRole>} />
                    <Route path="pos" element={<Navigate to="/pos" replace />} />
                    <Route path="products" element={<RequireModule module="products"><AdminProductsPage /></RequireModule>} />
                    <Route path="inventory" element={<RequireModule module="inventory"><AdminInventoryPage /></RequireModule>} />
                    <Route path="purchases" element={<RequireModule module="purchases"><AdminPurchasesPage /></RequireModule>} />
                    <Route path="promos" element={<RequireModule module="promos"><AdminPromosPage /></RequireModule>} />
                    <Route path="returns" element={<RequireModule module="returns"><AdminReturnsPage /></RequireModule>} />
                    <Route path="khata" element={<RequireModule module="khata"><AdminKhataPage /></RequireModule>} />
                    <Route path="reports" element={<RequireModule module="analytics"><AdminReportsPage /></RequireModule>} />
                    <Route path="audit" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminAuditPage /></RequireRole>} />
                    <Route path="staff" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminStaffPage /></RequireRole>} />
                    <Route path="tenants" element={<RequireSuperAdmin><AdminTenantsPage /></RequireSuperAdmin>} />
                    <Route path="customers" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminCustomersPage /></RequireRole>} />
                    <Route path="messages" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminMessagesPage /></RequireRole>} />
                    <Route path="settings" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminSettingsPage /></RequireRole>} />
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
