# Frontend Architecture Survey & Specification Handoff Report

## 1. Observation

### 1.1 Project Setup, Dependencies & Build Status
- **Framework & Version**: Angular 20.0 (`@angular/core: ^20.0.0`, `@angular/router: ^20.0.0`, `@angular/ssr: ^20.0.4`) in `Angular/ShopZone-Angular/package.json`.
- **Change Detection**: Zoneless change detection (`provideZonelessChangeDetection()`) in `src/app/app.config.ts` (line 11).
- **Rendering Mode**: SSR with event replay (`provideClientHydration(withEventReplay())`) in `src/app/app.config.ts` (line 17) and Express-based SSR server in `src/server.ts`.
- **Styling & Assets**: FontAwesome 6 loaded via CDN in `src/index.html` (lines 11-14). No Bootstrap or Tailwind npm packages or stylesheets are loaded. All component styles use scoped CSS with `'Inter', sans-serif` and `'Segoe UI', sans-serif`.
- **Build Status**: Verified via `npm run build` in `Angular/ShopZone-Angular`:
  ```
  Prerendered 7 static routes.
  Application bundle generation complete. [13.896 seconds]
  Exit code 0.
  ```
  Note: Angular budgets in `angular.json` set `maximumWarning: 4kB` and `maximumError: 8kB` for component styles.

### 1.2 Routing & Route Guards
- **Route Definitions (`src/app/app.routes.ts`)**:
  ```typescript
  export const routes: Routes = [
      {path:"", component: Home, runGuardsAndResolvers: 'always'},
      {path:"home", component: Home, runGuardsAndResolvers: 'always'},
      {path: "products", component: Products, runGuardsAndResolvers: 'always'},
      {path:"cart", component: Cart, canActivate: [authGuard], runGuardsAndResolvers: 'always'},
      {path:"contact", component: Contact},
      {path:"login", component: Login},
      {path:"signup", component: Signup},
      {path:"admin", component: Admin},
      {path: "admin-home", component: AdminHome, canActivate: [adminGuard], runGuardsAndResolvers: 'always'},
      {path: "admin-products", component: AdminProducts, canActivate: [adminGuard], runGuardsAndResolvers: 'always'}
  ];
  ```
- **Auth Guard (`src/app/guards/auth.guard.ts`)**:
  - Checks SSR platform: `if (!isPlatformBrowser(platformId) || typeof window === 'undefined') return true;` (lines 10-12).
  - Checks customer login: `localStorage.getItem('isLoggedIn') === 'true'` (line 19).
  - Redirects to `/login` if unauthenticated (line 25).
- **Admin Guard (`src/app/guards/admin.guard.ts`)**:
  - Checks SSR platform: `if (!isPlatformBrowser(platformId) || typeof window === 'undefined') return true;` (lines 10-12).
  - Checks admin login: `localStorage.getItem('isAdminLoggedIn') === 'true'` (line 19).
  - Redirects to `/admin` if unauthenticated (line 25).

### 1.3 Authentication State Storage
- **Customer Login (`src/app/PagesComponents/login/login.ts`, lines 47-66)**:
  - `localStorage.setItem('userId', userId.toString())`
  - `localStorage.setItem('isLoggedIn', 'true')`
  - `localStorage.setItem('userName', response.name)`
  - `localStorage.setItem('userEmail', response.email)`
  - `localStorage.setItem('cartId', response.cartId.toString())`
  - Clears `isAdminLoggedIn` and `adminEmail`.
- **Admin Login (`src/app/AdminComponents/admin/admin.ts`, lines 44-51)**:
  - `localStorage.setItem('isAdminLoggedIn', 'true')`
  - `localStorage.setItem('adminEmail', loginData.email)`
  - Clears customer keys: `isLoggedIn`, `userId`, `userName`, `userEmail`, `cartId`.

### 1.4 DataService Architecture (`src/app/data-service.ts`)
- Target file location: `src/app/data-service.ts` (directly under `src/app/`, provided in root).
- Base URL: `private baseUrl = "http://localhost:8080"` (line 9).
- Currently provides: `getConnection()`, `login()`, `register()`, `getUsers()`, `getUserById()`, `getProducts()`, `addToCart()`, `getCartItems()`, `updateCartItemQuantity()`, `deleteCartItem()`, `submitContact()`.
- Observations:
  - Uses `Observable<any>` or `Observable<string>` with `{ responseType: 'text' }`.
  - No authorization headers are attached; requests rely on endpoint path parameters (e.g. `/cartitems/user/${userId}`).
  - No Order or Payment methods currently exist.

### 1.5 Existing Cart Component & Checkout Trigger (`src/app/PagesComponents/cart/`)
- In `src/app/PagesComponents/cart/cart.ts` lines 149-160:
  ```typescript
  checkout(): void {
    if (this.cartItems.length === 0) {
      this.showMessage("Your cart is empty. Please add items before checking out.", 'info');
      return;
    }
    this.showMessage('Ordered Successfully', 'success');
    if (typeof window !== 'undefined') {
      alert("Order has been placed successfully.");
    }
    console.log('Checkout initiated. Total:', this.totalPrice);
    this.cdr.detectChanges();
  }
  ```
  The button in `cart.html` (line 82) calls `(click)="checkout()"` and says "Proceed to Checkout". It currently triggers a browser alert instead of routing to `/checkout`.

### 1.6 UI Layout, Navbar & Admin Navigation
- **Customer Navbar (`src/app/ReusableComponents/navbar/navbar.html`)**:
  - Links: Home (`/`), Products (`/products`), Cart (`/cart`), Contact (`/contact`).
  - Displays user greeting and Logout button when `isLoggedIn === true`.
  - Does NOT yet link to "My Orders" (`/orders`).
- **Admin Layout (`src/app/AdminComponents/admin-home/` & `admin-products/`)**:
  - Custom header `.admin-header` with green gradient `#4CAF50` -> `#8BC34A`.
  - Nav buttons: `Manage Products` (`/admin-products`), `Dashboard` (`/admin-home`), `Logout`.
  - Does NOT yet link to "Manage Orders" (`/admin-orders`).

---

## 2. Logic Chain

1. **Routing & Protection**:
   - Because customers need to place orders and view their history, routes `/checkout` and `/orders` must be added to `app.routes.ts`.
   - Because both require user context (`userId` from `localStorage`), both must be guarded by `canActivate: [authGuard]`.
   - Because administrators need to manage all orders and modify fulfillment status, `/admin-orders` must be added to `app.routes.ts` guarded by `canActivate: [adminGuard]`.

2. **Transition from Cart to Checkout (R3)**:
   - In `cart.ts`, replacing the alert logic with `this.router.navigate(['/checkout'])` allows users to seamlessly progress from cart inspection to shipping address entry and payment.
   - The Cart button already says "Proceed to Checkout", so the transition is natural and non-breaking.

3. **Checkout Experience (`/checkout`)**:
   - Must fetch current user's cart items via `dataService.getCartItems(+userId)` to calculate subtotal, shipping fee (free or standard), and total amount.
   - Must validate recipient info via Reactive Forms (`FormBuilder`):
     - `fullName` (required, min 2 chars)
     - `contactPhone` (required, 10-digit regex)
     - `shippingAddress` (required, street address)
     - `city`, `state`, `pincode` (required, 6-digit regex)
   - Must allow payment method selection: `COD` (Cash on Delivery) vs `ONLINE` (Razorpay/Stripe test sandbox).
   - On submission:
     - If COD: directly calls `dataService.createOrder(...)`.
     - If Online/Razorpay: initiates payment order with gateway, triggers sandbox modal / verification, and upon success completes order creation with `paymentStatus = 'PAID'` and `paymentId`.
   - Upon completion, redirects to order confirmation or `/orders` with active confirmation notification.

4. **Customer Order History (`/orders`)**:
   - Fetches orders for the logged-in user via `dataService.getUserOrders(+userId)` (`GET /orders/user/{userId}`).
   - Displays orders as modern cards with Order ID, Date, Total Amount, and Color-coded Status Badges:
     - `PENDING` (warning amber)
     - `PROCESSING` (info blue)
     - `SHIPPED` (primary indigo)
     - `DELIVERED` (success green)
     - `CANCELLED` (danger red)
     - Payment badge: `PAID` (green) / `PENDING` (amber) / `FAILED` (red)
   - Allows expanding an order to view the list of items with thumbnails, product names, unit prices, quantities, and line totals, plus shipping address.
   - Includes an empty state with a "Start Shopping" button (`/products`) when no orders exist.

5. **Admin Order Management (`/admin-orders`)**:
   - Fetches all orders via `dataService.getAllOrders()` (`GET /orders`).
   - Uses the standard green admin header layout matching `admin-home` and `admin-products`.
   - Provides status filtering tabs (`ALL`, `PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`) with counts.
   - Search bar filtering by customer name, email, phone, or order ID.
   - Interactive fulfillment status dropdown for each order:
     `<select [ngModel]="order.orderStatus" (change)="updateOrderStatus(order.id, $event.target.value)">`
     Immediately calls `dataService.updateOrderStatus(order.id, newStatus)` (`PUT /orders/{orderId}/status`), providing real-time feedback without page reload.

6. **SSR & Zoneless Change Detection Compliance**:
   - Because `provideZonelessChangeDetection()` is enabled, all asynchronous completions (HTTP responses, timers, route events) MUST trigger `this.cdr.detectChanges()`.
   - Because Angular SSR prerenders routes at build time, all browser-specific globals (`window`, `localStorage`, `document`, Razorpay script loading) MUST be guarded with `typeof window !== 'undefined' && typeof localStorage !== 'undefined'`.

---

## 3. Caveats

1. **Backend Dependency Coordination**:
   - Frontend models and `DataService` methods assume REST API contracts:
     - `POST /orders`: Checkout payload returning created `Order`.
     - `GET /orders/user/{userId}`: List of orders for user.
     - `GET /orders/{orderId}`: Single order details.
     - `GET /orders`: All orders for admin.
     - `PUT /orders/{orderId}/status`: Status transition endpoint.
     - `POST /payments/create-order` & `POST /payments/verify`: Gateway endpoints (or direct test simulator if backend creates order directly).
   - If the backend returns `products` rather than `product` inside `OrderItem`, the frontend model handles both aliases cleanly (`item.product || item.products`).
2. **Payment Gateway Sandbox**:
   - For sandbox payment, the frontend can load `https://checkout.razorpay.com/v1/checkout.js` on demand in browser mode. A robust fallback/simulator mode should be included so checkout can be tested and automated even without an internet connection or if Razorpay script loading is blocked.
3. **No External CSS Frameworks**:
   - The application does not use Bootstrap or Tailwind CSS classes. All components must include self-contained CSS adhering to the existing design system. Component CSS size must stay under 4kB/8kB budgets.

---

## 4. Conclusion & Detailed Specification

### 4.1 New Files and Locations
```
Angular/ShopZone-Angular/src/app/
├── models/
│   └── order.model.ts                          # TypeScript contracts for Order, OrderItem, DTOs
├── PagesComponents/
│   ├── checkout/
│   │   ├── checkout.ts                         # Standalone Checkout component
│   │   ├── checkout.html                       # Order summary, address form, payment selector
│   │   ├── checkout.css                        # Scoped CSS (< 4kB)
│   │   └── checkout.spec.ts                    # Unit test specs
│   └── orders/
│       ├── orders.ts                           # Standalone My Orders component
│       ├── orders.html                         # Order list, status badges, expandable items
│       ├── orders.css                          # Scoped CSS (< 4kB)
│       └── orders.spec.ts                      # Unit test specs
└── AdminComponents/
    └── admin-orders/
        ├── admin-orders.ts                     # Standalone Admin Orders component
        ├── admin-orders.html                   # Orders listing, status filter, real-time dropdown
        ├── admin-orders.css                    # Scoped CSS (< 4kB)
        └── admin-orders.spec.ts                # Unit test specs
```

### 4.2 Existing Files to Modify
1. `src/app/app.routes.ts`:
   - Import `Checkout`, `Orders`, `AdminOrders`.
   - Add routes:
     ```typescript
     { path: "checkout", component: Checkout, canActivate: [authGuard], runGuardsAndResolvers: 'always' },
     { path: "orders", component: Orders, canActivate: [authGuard], runGuardsAndResolvers: 'always' },
     { path: "admin-orders", component: AdminOrders, canActivate: [adminGuard], runGuardsAndResolvers: 'always' }
     ```
2. `src/app/data-service.ts`:
   - Add methods: `createOrder(data)`, `getUserOrders(userId)`, `getOrderById(orderId)`, `getAllOrders()`, `updateOrderStatus(orderId, status)`, `createPaymentOrder(data)`, `verifyPayment(data)`.
3. `src/app/PagesComponents/cart/cart.ts`:
   - Replace alert in `checkout()` with:
     ```typescript
     checkout(): void {
       if (this.cartItems.length === 0) {
         this.showMessage("Your cart is empty. Please add items before checking out.", 'info');
         return;
       }
       this.router.navigate(['/checkout']);
     }
     ```
4. `src/app/ReusableComponents/navbar/navbar.html`:
   - Add `<li *ngIf="isLoggedIn"><a routerLink="/orders">My Orders</a></li>`.
5. `src/app/AdminComponents/admin-home/admin-home.html` & `admin-products.html`:
   - Add `<a routerLink="/admin-orders" class="nav-button">Manage Orders</a>` in header navigation.

### 4.3 Data Model Specification (`src/app/models/order.model.ts`)
```typescript
export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';
export type PaymentMethod = 'RAZORPAY' | 'STRIPE' | 'COD';

export interface OrderItem {
  id?: number;
  orderId?: number;
  productId?: number;
  product?: {
    id: number;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string;
    category?: string;
  };
  products?: {
    id: number;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string;
    category?: string;
  };
  quantity: number;
  price: number;
}

export interface Order {
  id: number;
  orderId?: number;
  userId: number;
  userName?: string;
  userEmail?: string;
  orderDate: string;
  totalAmount: number;
  orderStatus: OrderStatus;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  orderItems?: OrderItem[];
}

export interface CheckoutPayload {
  userId: number;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentId?: string;
}
```

### 4.4 DataService Extension Specification
```typescript
// Add to src/app/data-service.ts:

createOrder(orderData: CheckoutPayload): Observable<Order> {
  return this.http.post<Order>(`${this.baseUrl}/orders`, orderData);
}

getUserOrders(userId: number): Observable<Order[]> {
  return this.http.get<Order[]>(`${this.baseUrl}/orders/user/${userId}`);
}

getOrderById(orderId: number): Observable<Order> {
  return this.http.get<Order>(`${this.baseUrl}/orders/${orderId}`);
}

getAllOrders(): Observable<Order[]> {
  return this.http.get<Order[]>(`${this.baseUrl}/orders`);
}

updateOrderStatus(orderId: number, status: string): Observable<any> {
  return this.http.put<any>(`${this.baseUrl}/orders/${orderId}/status`, { status });
}

createPaymentOrder(paymentData: { amount: number; currency: string }): Observable<any> {
  return this.http.post<any>(`${this.baseUrl}/payments/create-order`, paymentData);
}

verifyPayment(verifyData: { paymentId: string; orderId?: number; signature?: string }): Observable<any> {
  return this.http.post<any>(`${this.baseUrl}/payments/verify`, verifyData);
}
```

### 4.5 Component Specifications

#### 1. Checkout (`PagesComponents/checkout/`)
- **Structure**:
  - Left column:
    - Address Form: Recipient Name, Phone, Street Address, City, State, PIN Code.
    - Payment Method Selector: Radio choices for COD and Online Payment (Razorpay/Cards/UPI).
  - Right column:
    - Order summary card with line items (item name, quantity, unit price, item subtotal), subtotal, shipping, grand total.
    - Place Order button with disabled state during submission.
  - Confirmation screen state: Shows order confirmation card upon successful placement with Order ID, summary, and action links.

#### 2. My Orders (`PagesComponents/orders/`)
- **Structure**:
  - Header: "My Orders" with order count.
  - Orders list:
    - Card header: Order `#{{ order.id }}`, Order Date (`MMM d, y, h:mm a`), Total Amount (`₹{{ order.totalAmount }}`), Status Badges (Payment badge + Fulfillment badge).
    - Expandable toggle button: "View Details (N items) <i class="fas fa-chevron-down"></i>".
    - Expandable items section:
      - Line items with product image, title, unit price, quantity, line total.
      - Delivery address & contact number summary.
  - Empty state: When `orders.length === 0`, shows illustration with "Continue Shopping" button.

#### 3. Admin Orders (`AdminComponents/admin-orders/`)
- **Structure**:
  - Header: Admin green gradient bar with Dashboard, Manage Products, and Logout buttons.
  - Control bar:
    - Filter tabs: `All`, `Pending`, `Processing`, `Shipped`, `Delivered`, `Cancelled`.
    - Live Search: Filter by customer name, email, phone, or order ID.
  - Order table/card grid:
    - Order ID, Customer info (Name, Email, Phone), Date, Total.
    - Payment status & method badge.
    - Real-time fulfillment status `<select>` dropdown (`PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
    - Expandable item breakdown button with chevron.

---

## 5. Verification Method

### 5.1 Compilation & Build Verification
Execute Angular production build:
```powershell
cd "D:\ShopZone Project\Angular\ShopZone-Angular"
npm run build
```
Expected output:
- Application bundle generation completes with Exit Code 0.
- All 10 static routes prerender successfully (`/`, `/home`, `/products`, `/cart`, `/contact`, `/login`, `/signup`, `/admin`, `/checkout`, `/orders`, `/admin-orders`).
- No TypeScript or Angular template syntax errors.

### 5.2 Unit Test Execution
Execute Angular test runner:
```powershell
cd "D:\ShopZone Project\Angular\ShopZone-Angular"
npm test -- --watch=false --browsers=ChromeHeadless
```
Verify tests pass for `Cart`, `Checkout`, `Orders`, `AdminOrders`, and `DataService`.

### 5.3 Manual Walkthrough & Route Verification
1. **Cart Navigation**: Log in as customer -> Add product to cart -> Open `/cart` -> Click "Proceed to Checkout" -> Confirm navigation to `/checkout` (no alert).
2. **Checkout Flow**: Fill shipping address & phone -> Select COD -> Click "Place Order" -> Verify order creation and redirection to confirmation or `/orders`.
3. **My Orders**: Open `/orders` -> Verify placed order appears with date, total, and status badges -> Expand order items and verify thumbnail, price, and quantity.
4. **Admin Orders**: Log in as admin (`/admin`) -> Navigate to `/admin-orders` -> Verify order is visible with customer details -> Switch status filter tabs -> Change fulfillment status to `PROCESSING` or `SHIPPED` -> Verify status updates in real time.
