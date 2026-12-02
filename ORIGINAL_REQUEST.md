# Original User Request

## Initial Request — 2026-09-22T11:34:23Z

Implement an end-to-end Order & Checkout system with Payment Gateway integration for ShopZone, allowing users to place orders from their cart with shipping address and payment processing, persist order history in MySQL via Spring Boot, and manage/view orders across Angular customer and admin views.

Working directory: D:\ShopZone Project
Integrity mode: development

## Requirements

### R1. Backend Order & OrderItem Entities & REST APIs
- Create database-persisted `Order` and `OrderItem` JPA entities mapped to `User` and `Products`. Include fields: `orderDate`, `totalAmount`, `orderStatus` (e.g. `PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`), `shippingAddress`, `contactPhone`, `paymentStatus` (`PENDING`, `PAID`, `FAILED`), and `paymentId`.
- Implement `POST /orders` endpoint that takes checkout payload (shipping address, payment details), converts current cart items into order items, persists the order, and clears the user's cart in the database.
- Implement `GET /orders/user/{userId}` to fetch the authenticated customer's order history with nested items.
- Implement `GET /orders/{orderId}` to fetch individual order details.
- Implement `PUT /orders/{orderId}/status` to allow administrators to transition order fulfillment status.

### R2. Payment Gateway Integration
- Integrate a standard payment processing gateway (such as Razorpay or Stripe) in test/sandbox mode.
- Provide backend endpoints to initialize payment orders and verify payment signatures/tokens.
- Handle fallback payment method (Cash on Delivery) alongside the gateway.

### R3. Frontend Checkout & Customer Order History
- Build a dedicated Checkout view/page (`/checkout`) with:
  - Order summary (line items, item count, subtotal, tax/shipping, total amount).
  - Shipping address and contact information form with validation.
  - Payment method selector (Payment Gateway / Cash on Delivery).
- Update the Cart page to navigate to `/checkout` instead of triggering an alert.
- Build a "My Orders" page (`/orders`) protected by `authGuard` showing:
  - List of past orders with dates, order IDs, total cost, and badge statuses.
  - Expandable order item breakdown with product thumbnail, unit price, and quantity.
- Integrate order and payment operations in `DataService`.

### R4. Admin Order Management
- Create an Admin Orders view (`/admin-orders`) protected by `adminGuard` allowing administrators to:
  - View all customer orders with customer details, order date, and total.
  - Filter orders by status (`PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
  - Update the status of any order in real time.

## Verification Resources
- Spring Boot test suite and REST client `.http` test files in `ShopZone/requests/` (`08-orders.http`).
- Existing entity patterns in `ShopZone/src/main/java/com/example/ShopZone/model/` (`Cart.java`, `CartItem.java`, `User.java`).
- Existing frontend route patterns in `Angular/ShopZone-Angular/src/app/app.routes.ts`.

## Acceptance Criteria

### Data Persistence & Business Logic
- [ ] Placing an order creates records in `orders` and `order_items` tables with accurate prices, quantities, and foreign keys.
- [ ] Placing an order immediately clears the user's active cart in the database.
- [ ] Non-admin users can only fetch their own orders (`/orders/user/{userId}`); access to another user's order details is forbidden.

### Payment & Checkout Experience
- [ ] Payment gateway test checkout flow successfully validates and transitions order `paymentStatus` to `PAID`.
- [ ] Form validation prevents submitting empty or malformed shipping addresses and phone numbers.
- [ ] Successful checkout redirects to order confirmation with the generated order ID and details.

### Build & Code Quality
- [ ] Spring Boot application builds without error (`.\mvnw.cmd compile`) and starts successfully.
- [ ] Angular frontend builds without TypeScript or compilation errors (`npm run build`).
- [ ] Unit/API tests or `.http` request specs verify `POST /orders`, `GET /orders/user/{userId}`, and `PUT /orders/{id}/status`.
