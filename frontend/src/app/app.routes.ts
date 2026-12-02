import { Routes } from '@angular/router';
import { Home } from './PagesComponents/home/home';
import { authGuard } from './guards/auth.guard';
import { adminGuard } from './guards/admin.guard';


export const routes: Routes = [
    {path:"", component: Home, runGuardsAndResolvers: 'always'},
    {path:"home", component: Home, runGuardsAndResolvers: 'always'},
    {path: "products", loadComponent: () => import('./PagesComponents/products/products').then(m => m.Products), runGuardsAndResolvers: 'always'},
    {path:"cart", loadComponent: () => import('./PagesComponents/cart/cart').then(m => m.Cart), canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"checkout", loadComponent: () => import('./PagesComponents/checkout/checkout').then(m => m.Checkout), canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"orders", loadComponent: () => import('./PagesComponents/orders/orders').then(m => m.Orders), canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"contact", loadComponent: () => import('./PagesComponents/contact/contact').then(m => m.Contact)},
    {path:"login", loadComponent: () => import('./PagesComponents/login/login').then(m => m.Login)},
    {path:"signup", loadComponent: () => import('./PagesComponents/signup/signup').then(m => m.Signup)},
    {path:"admin", loadComponent: () => import('./AdminComponents/admin/admin').then(m => m.Admin)},
    {path: "admin-home", loadComponent: () => import('./AdminComponents/admin-home/admin-home').then(m => m.AdminHome), canActivate: [adminGuard], runGuardsAndResolvers: 'always'},
    {path: "admin-products", loadComponent: () => import('./AdminComponents/admin-products/admin-products').then(m => m.AdminProducts), canActivate: [adminGuard], runGuardsAndResolvers: 'always'},
    {path: "admin-orders", loadComponent: () => import('./AdminComponents/admin-orders/admin-orders').then(m => m.AdminOrders), canActivate: [adminGuard], runGuardsAndResolvers: 'always'}
];
