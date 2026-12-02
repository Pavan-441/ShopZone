import { Routes } from '@angular/router';
import { Home } from './PagesComponents/home/home';
import { Products } from './PagesComponents/products/products';
import { Cart } from './PagesComponents/cart/cart';
import { Checkout } from './PagesComponents/checkout/checkout';
import { Orders } from './PagesComponents/orders/orders';
import { Contact } from './PagesComponents/contact/contact';
import { Login } from './PagesComponents/login/login';
import { Signup } from './PagesComponents/signup/signup';
import { Admin } from './AdminComponents/admin/admin';
import { AdminHome } from './AdminComponents/admin-home/admin-home';
import { AdminProducts } from './AdminComponents/admin-products/admin-products';
import { AdminOrders } from './AdminComponents/admin-orders/admin-orders';
import { authGuard } from './guards/auth.guard';
import { adminGuard } from './guards/admin.guard';


export const routes: Routes = [
    {path:"", component: Home, runGuardsAndResolvers: 'always'},
    {path:"home", component: Home, runGuardsAndResolvers: 'always'},
    {path: "products", component: Products, runGuardsAndResolvers: 'always'},
    {path:"cart", component: Cart, canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"checkout", component: Checkout, canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"orders", component: Orders, canActivate: [authGuard], runGuardsAndResolvers: 'always'},
    {path:"contact", component: Contact},
    {path:"login", component: Login},
    {path:"signup", component: Signup},
    {path:"admin", component: Admin},
    {path: "admin-home", component: AdminHome, canActivate: [adminGuard], runGuardsAndResolvers: 'always'},
    {path: "admin-products", component: AdminProducts, canActivate: [adminGuard], runGuardsAndResolvers: 'always'},
    {path: "admin-orders", component: AdminOrders, canActivate: [adminGuard], runGuardsAndResolvers: 'always'}
];
