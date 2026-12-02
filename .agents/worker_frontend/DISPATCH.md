# Frontend Worker Assignment — Milestones M2 & M3

MANDATORY FIRST STEP: Read the user request at:
D:\ShopZone Project\ORIGINAL_REQUEST.md

Read the frontend survey specifications at:
- D:\ShopZone Project\.agents\explorer_frontend_survey\handoff.md
- D:\ShopZone Project\.agents\orchestrator_1\PROJECT.md
- Backend handoff at D:\ShopZone Project\.agents\worker_backend_m1\handoff.md

DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your Task:
Implement the complete frontend Order & Checkout and Admin Order Management system in `Angular/ShopZone-Angular`:

1. TypeScript Models in `src/app/models/order.model.ts`:
   - `OrderStatus`: 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'
   - `PaymentStatus`: 'PENDING' | 'PAID' | 'FAILED'
   - `PaymentMethod`: 'RAZORPAY' | 'STRIPE' | 'COD'
   - `OrderItem`: id, orderId, productId, product/products snapshot { id, name, description, price, imageUrl, category }, quantity, price
   - `Order`: id, orderId, userId, userName, userEmail, orderDate, totalAmount, orderStatus, shippingAddress, contactPhone, paymentMethod, paymentStatus, paymentId, orderItems
   - `CheckoutPayload`: userId, shippingAddress, contactPhone, paymentMethod, paymentDetails

2. Extend `src/app/data-service.ts`:
   - `createOrder(orderData: CheckoutPayload): Observable<Order>` (POST /orders with X-User-Id, X-User-Role)
   - `getUserOrders(userId: number): Observable<Order[]>` (GET /orders/user/${userId} with X-User-Id, X-User-Role)
   - `getOrderById(orderId: number): Observable<Order>` (GET /orders/${orderId} with X-User-Id, X-User-Role)
   - `getAllOrders(): Observable<Order[]>` (GET /orders with X-User-Role: ADMIN)
   - `updateOrderStatus(orderId: number, status: string): Observable<any>` (PUT /orders/${orderId}/status with X-User-Role: ADMIN)
   - `createPaymentOrder(paymentData: { amount: number; currency: string }): Observable<any>` (POST /orders/create-payment)
   - `verifyPayment(verifyData: any): Observable<any>` (POST /orders/verify-payment)

3. Update Cart Component in `src/app/PagesComponents/cart/`:
   - In `cart.ts`, replace the alert in `checkout()` with:
     ```typescript
     checkout(): void {
       if (this.cartItems.length === 0) {
         this.showMessage("Your cart is empty. Please add items before checking out.", 'info');
         return;
       }
       this.router.navigate(['/checkout']);
     }
     ```

4. Create Checkout View in `src/app/PagesComponents/checkout/`:
   - Standalone component with `CommonModule`, `FormsModule`, `ReactiveFormsModule`, `RouterModule`.
   - Order summary: line items from user cart, subtotal, shipping fee, total amount.
   - Address & contact form with validation:
     - Recipient Full Name (required)
     - Contact Phone (required, 10-digit validation)
     - Shipping Street Address (required)
     - City, State, PIN Code (required)
     - Prevent form submission with error messages when invalid.
   - Payment Method Selector:
     - Cash on Delivery (COD)
     - Payment Gateway (Razorpay/Online)
   - For Payment Gateway:
     - Trigger payment initiation via `dataService.createPaymentOrder(...)`.
     - Support interactive sandbox modal/dialog with "Simulate Payment Success" (uses `pay_test_success_xxx`) and "Simulate Payment Failure" (uses `pay_test_fail_xxx`) and integration with Razorpay Checkout if window.Razorpay is available.
     - Upon payment verification, call `dataService.createOrder(...)` with `paymentMethod: 'RAZORPAY'` and payment details.
   - For COD:
     - Call `dataService.createOrder(...)` with `paymentMethod: 'COD'`.
   - On successful checkout:
     - Display order confirmation screen with Order ID, summary details, and buttons to "View My Orders" and "Continue Shopping".
   - Zoneless SSR compliance: guard `window` and `localStorage`, invoke `cdr.detectChanges()` on async completions.
   - Scoped CSS under 4kB.

5. Create "My Orders" View in `src/app/PagesComponents/orders/`:
   - Standalone component protected by `authGuard`.
   - Fetches past orders for logged in user (`dataService.getUserOrders(userId)`).
   - Order cards showing: Order ID, Order Date, Total Amount, Badge statuses (PaymentStatus and OrderStatus with appropriate colors).
   - Expandable order item breakdown: toggle to show/hide items with thumbnail, product name, unit price, quantity, line total, and shipping address.
   - Empty state when no orders exist ("You haven't placed any orders yet") with link to `/products`.
   - Scoped CSS under 4kB.

6. Create "Admin Orders" View in `src/app/AdminComponents/admin-orders/`:
   - Standalone component protected by `adminGuard`.
   - Styled to match the existing admin green theme (`admin-home` and `admin-products`).
   - Fetches all orders via `dataService.getAllOrders()`.
   - Status filter tabs: `ALL`, `PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED` with item counts.
   - Real-time search filter by customer name, email, phone, or order ID.
   - Real-time fulfillment status `<select>` dropdown (`PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
   - On change, calls `dataService.updateOrderStatus(order.id, newStatus)` and updates the order status in real time with visual feedback.
   - Expandable order item breakdown with product details.
   - Scoped CSS under 4kB.

7. Update Routing in `src/app/app.routes.ts`:
   - Import `Checkout`, `Orders`, `AdminOrders`.
   - Add routes:
     - `{ path: "checkout", component: Checkout, canActivate: [authGuard], runGuardsAndResolvers: 'always' }`
     - `{ path: "orders", component: Orders, canActivate: [authGuard], runGuardsAndResolvers: 'always' }`
     - `{ path: "admin-orders", component: AdminOrders, canActivate: [adminGuard], runGuardsAndResolvers: 'always' }`

8. Update Navigation:
   - In `src/app/ReusableComponents/navbar/navbar.html`: Add "My Orders" (`/orders`) link visible when logged in.
   - In `src/app/AdminComponents/admin-home/admin-home.html` and `admin-products.html`: Add "Manage Orders" (`/admin-orders`) button in admin header.

9. Verification:
   - Run `npm run build` in `Angular/ShopZone-Angular`.
   - Verify build completes with 0 errors and all static routes prerender successfully.
10. Write detailed handoff report to:
    `D:\ShopZone Project\.agents\worker_frontend\handoff.md`.
