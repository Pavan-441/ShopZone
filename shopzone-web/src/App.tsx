import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AdminAuditPage } from './admin/AdminAuditPage';
import { AdminDashboardPage } from './admin/AdminDashboardPage';
import { AdminInventoryPage } from './admin/AdminInventoryPage';
import { AdminKhataPage } from './admin/AdminKhataPage';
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
import { SuperAdminAuditPage } from './admin/SuperAdminAuditPage';
import { SuperAdminDashboardPage } from './admin/SuperAdminDashboardPage';
import { SuperAdminLayout } from './admin/SuperAdminLayout';
import { SuperAdminMessagesPage } from './admin/SuperAdminMessagesPage';
import { SuperAdminPlansPage } from './admin/SuperAdminPlansPage';
import { Footer } from './components/Footer';
import {
  RequireAdmin,
  RequireModule,
  RequireRole,
  RequireSuperAdmin,
} from './components/Guards';
import { Header } from './components/Header';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { SettingsProvider } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { NotFoundPage } from './pages/InfoPages';
import { InvoiceVerifyPage } from './pages/InvoiceVerifyPage';
import { TerminalHomePage } from './pos/TerminalHomePage';
import { TerminalLayout } from './pos/TerminalLayout';

function PortalShell() {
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

/** An activated counter shows only its lock screen, without the portal's header and footer. */
function CounterShell() {
  const { boundLocation } = useAuth();
  return boundLocation ? <Outlet /> : <PortalShell />;
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <SettingsProvider>
                <Routes>
                  <Route element={<PortalShell />}>
                    <Route path="/" element={<Navigate to="/pos/login" replace />} />
                    <Route path="/login" element={<Navigate to="/pos/login" replace />} />
                    <Route path="/super-admin/login" element={<AdminLoginPage mode="super-admin" />} />
                    <Route path="/admin/*" element={<Navigate to="/pos/login" replace />} />
                    <Route path="/verify-invoice/:hash" element={<InvoiceVerifyPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>

                  <Route element={<CounterShell />}>
                    <Route path="/pos/login" element={<AdminLoginPage mode="staff" />} />
                    <Route path="/staff/login" element={<AdminLoginPage mode="staff" />} />
                  </Route>

                  <Route path="/terminal" element={<RequireAdmin><TerminalLayout /></RequireAdmin>}>
                    <Route index element={<TerminalHomePage />} />
                    <Route path="dashboard" element={<RequireRole roles={['ADMIN', 'MANAGER']}><AdminDashboardPage /></RequireRole>} />
                    <Route path="pos" element={<RequireModule module="pos"><AdminPosPage /></RequireModule>} />
                    <Route path="orders" element={<RequireModule module="onlineStore"><AdminOrdersPage /></RequireModule>} />
                    <Route path="products" element={<RequireModule module="products"><AdminProductsPage /></RequireModule>} />
                    <Route path="inventory" element={<RequireModule module="inventory"><AdminInventoryPage /></RequireModule>} />
                    <Route path="purchases" element={<RequireModule module="purchases"><AdminPurchasesPage /></RequireModule>} />
                    <Route path="promos" element={<RequireModule module="promos"><AdminPromosPage /></RequireModule>} />
                    <Route path="returns" element={<RequireModule module="returns"><AdminReturnsPage /></RequireModule>} />
                    <Route path="khata" element={<RequireModule module="khata"><AdminKhataPage /></RequireModule>} />
                    <Route path="reports" element={<RequireModule module="analytics"><AdminReportsPage /></RequireModule>} />
                    <Route path="audit" element={<RequireRole roles={['ADMIN']}><AdminAuditPage /></RequireRole>} />
                    <Route path="staff" element={<RequireRole roles={['ADMIN']}><AdminStaffPage /></RequireRole>} />
                    <Route path="customers" element={<RequireRole roles={['ADMIN']}><AdminCustomersPage /></RequireRole>} />
                    <Route path="messages" element={<RequireRole roles={['ADMIN']}><AdminMessagesPage /></RequireRole>} />
                    <Route path="settings" element={<RequireRole roles={['ADMIN']}><AdminSettingsPage /></RequireRole>} />
                  </Route>

                  <Route path="/pos" element={<Navigate to="/terminal/pos" replace />} />

                  <Route path="/super-admin" element={<RequireSuperAdmin><SuperAdminLayout /></RequireSuperAdmin>}>
                    <Route index element={<SuperAdminDashboardPage />} />
                    <Route path="tenants" element={<AdminTenantsPage />} />
                    <Route path="plans" element={<SuperAdminPlansPage />} />
                    <Route path="audit" element={<SuperAdminAuditPage />} />
                    <Route path="messages" element={<SuperAdminMessagesPage />} />
                  </Route>
                </Routes>
          </SettingsProvider>
        </AuthProvider>
      </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
