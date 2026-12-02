import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards';
import { Home } from './pages/home/home';

const t = (page: string) => `${page} | ShopZone`;

export const routes: Routes = [
  { path: '', component: Home, title: 'ShopZone | Everyday essentials, delivered free' },
  { path: 'home', redirectTo: '' },
  { path: 'products', title: t('Shop all products'), loadComponent: () => import('./pages/product-list/product-list').then(m => m.ProductList) },
  { path: 'products/:id', title: t('Product details'), loadComponent: () => import('./pages/product-detail/product-detail').then(m => m.ProductDetail) },

  { path: 'cart', title: t('Your cart'), canActivate: [authGuard], loadComponent: () => import('./pages/cart/cart').then(m => m.Cart) },
  { path: 'checkout', title: t('Checkout'), canActivate: [authGuard], loadComponent: () => import('./pages/checkout/checkout').then(m => m.Checkout) },
  { path: 'orders', title: t('My orders'), canActivate: [authGuard], loadComponent: () => import('./pages/orders/orders').then(m => m.Orders) },
  { path: 'orders/:id', title: t('Order details'), canActivate: [authGuard], loadComponent: () => import('./pages/order-detail/order-detail').then(m => m.OrderDetail) },
  { path: 'wishlist', title: t('My wishlist'), canActivate: [authGuard], loadComponent: () => import('./pages/wishlist/wishlist').then(m => m.Wishlist) },
  { path: 'account', title: t('My account'), canActivate: [authGuard], loadComponent: () => import('./pages/account/account').then(m => m.Account) },

  { path: 'login', title: t('Login'), canActivate: [guestGuard], loadComponent: () => import('./pages/auth/login').then(m => m.Login) },
  { path: 'signup', title: t('Create account'), canActivate: [guestGuard], loadComponent: () => import('./pages/auth/signup').then(m => m.Signup) },

  { path: 'contact', title: t('Contact us'), loadComponent: () => import('./pages/info/contact').then(m => m.Contact) },
  { path: 'help', title: t('Help Center'), loadComponent: () => import('./pages/info/help').then(m => m.Help) },
  { path: 'about', title: t('About us'), loadComponent: () => import('./pages/info/static-pages').then(m => m.About) },
  { path: 'terms', title: t('Terms of use'), data: { doc: 'terms' }, loadComponent: () => import('./pages/info/static-pages').then(m => m.Legal) },
  { path: 'privacy', title: t('Privacy policy'), data: { doc: 'privacy' }, loadComponent: () => import('./pages/info/static-pages').then(m => m.Legal) },

  { path: 'admin/login', title: t('Admin sign in'), loadComponent: () => import('./admin/admin-login').then(m => m.AdminLogin) },
  {
    path: 'admin',
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/admin-layout').then(m => m.AdminLayout),
    children: [
      { path: '', title: t('Admin dashboard'), data: { title: 'Dashboard' }, loadComponent: () => import('./admin/dashboard').then(m => m.AdminDashboard) },
      { path: 'orders', title: t('Manage orders'), data: { title: 'Orders' }, loadComponent: () => import('./admin/admin-orders').then(m => m.AdminOrders) },
      { path: 'products', title: t('Manage products'), data: { title: 'Products' }, loadComponent: () => import('./admin/admin-products').then(m => m.AdminProducts) },
      { path: 'customers', title: t('Customers'), data: { title: 'Customers' }, loadComponent: () => import('./admin/admin-people').then(m => m.AdminCustomers) },
      { path: 'messages', title: t('Messages'), data: { title: 'Customer messages' }, loadComponent: () => import('./admin/admin-people').then(m => m.AdminMessages) }
    ]
  },
  // Old admin URLs
  { path: 'admin-home', redirectTo: 'admin' },
  { path: 'admin-products', redirectTo: 'admin/products' },
  { path: 'admin-orders', redirectTo: 'admin/orders' },

  { path: '**', title: t('Page not found'), loadComponent: () => import('./pages/info/static-pages').then(m => m.NotFound) }
];
