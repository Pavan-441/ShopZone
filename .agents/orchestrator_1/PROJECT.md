# Project: ShopZone Order & Checkout System

## Architecture
- Backend: Spring Boot 3.5.0, Java 17, Maven (`ShopZone/ShopZone/`)
- Frontend: Angular 20 standalone zoneless SSR (`Angular/ShopZone-Angular/`)
- Database: MySQL 8.0 `shopzone_db` (`spring.jpa.hibernate.ddl-auto=update`)
- Security: Role-based caller context (`X-User-Id`, `X-User-Role`), `authGuard` & `adminGuard` in frontend
- Payment: Adapter pattern with `RazorpayPaymentService` (HMAC-SHA256 verification + Sandbox simulator) and Cash on Delivery (`COD`)

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Order & OrderItem Entities | JPA models mapped to User and Products with timestamps, snapshot fields, and status enums | M1 | ORIGINAL_REQUEST §R1 |
| 2 | POST /orders | Checkout payload -> Cart items to Order items -> Persist order -> Clear active cart | M1 | ORIGINAL_REQUEST §R1 |
| 3 | GET /orders/user/{userId} | Authenticated customer order history with nested items | M1 | ORIGINAL_REQUEST §R1 |
| 4 | GET /orders/{orderId} | Individual order details | M1 | ORIGINAL_REQUEST §R1 |
| 5 | PUT /orders/{orderId}/status | Admin transitions fulfillment status (PENDING -> PROCESSING -> SHIPPED -> DELIVERED -> CANCELLED) | M1 | ORIGINAL_REQUEST §R1 |
| 6 | Customer Isolation Security | Non-admin can only access own orders; 403 Forbidden for cross-user or unauthorized access | M1 | Acceptance Criteria |
| 7 | Payment Gateway Integration | Razorpay order creation, HMAC-SHA256 signature verification, deterministic sandbox tokens, COD fallback | M1 | ORIGINAL_REQUEST §R2 |
| 8 | Checkout View (/checkout) | Order summary, validated reactive address & phone form, payment method selector, confirmation screen | M2 | ORIGINAL_REQUEST §R3 |
| 9 | Cart Checkout Navigation | Update Cart page "Proceed to Checkout" to navigate to /checkout instead of alert | M2 | ORIGINAL_REQUEST §R3 |
| 10 | My Orders View (/orders) | Customer past orders, status badges, expandable order item breakdown with thumbnails | M2 | ORIGINAL_REQUEST §R3 |
| 11 | DataService Extension | Angular methods for orders and payments (createOrder, getUserOrders, getOrderById, getAllOrders, updateOrderStatus, createPaymentOrder, verifyPayment) | M2 | ORIGINAL_REQUEST §R3 |
| 12 | Navigation Updates | Add "My Orders" to customer navbar and "Manage Orders" to admin header | M2, M3 | Frontend Survey |
| 13 | Admin Orders View (/admin-orders) | Admin order management, status filter tabs, search bar, real-time fulfillment status dropdown | M3 | ORIGINAL_REQUEST §R4 |
| 14 | E2E HTTP Test Suite | 16-case test suite in `08-orders.http` covering all positive, negative, security, and edge flows | M0 | Acceptance Criteria |
| 15 | Backend Unit Test Suite | Mockito unit tests in OrderServiceTest and OrderControllerTest | M1 | Acceptance Criteria |
| 16 | Final E2E Pass & Coverage Hardening | 100% test pass verification and adversarial verification | M4 | Final Milestone |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M0 | E2E Test Suite Specification | Publish `TEST_INFRA.md` and complete `08-orders.http` | None | IN_PROGRESS |
| M1 | Backend Core & Payment | Order/OrderItem entities, repositories, payment service, order service, order controller, unit tests | M0 | PLANNED |
| M2 | Frontend Checkout & Customer Orders | order.model.ts, data-service updates, /checkout, /orders, cart navigation, customer navbar | M1 | PLANNED |
| M3 | Frontend Admin Order Management | /admin-orders, admin navigation, status filtering, real-time status update dropdown | M1 | PLANNED |
| M4 | Final Verification & Audit | 100% E2E test verification, adversarial tests, forensic audit, build checks | M1, M2, M3 | PLANNED |

## Interface Contracts

### Backend REST API Endpoints
1. `POST /orders`
   - Headers: `X-User-Id: <number>`, `X-User-Role: <string>`
   - Request Body:
     ```json
     {
       "userId": 1,
       "shippingAddress": "123 Main St, City, 560001",
       "contactPhone": "9876543210",
       "paymentMethod": "COD" | "RAZORPAY",
       "paymentDetails": {
         "gateway": "RAZORPAY",
         "razorpayOrderId": "order_xxx",
         "razorpayPaymentId": "pay_test_success_xxx",
         "razorpaySignature": "sig_xxx"
       }
     }
     ```
   - Response: `201 Created` / `200 OK` with full `Order` JSON.
   - Side Effects: Cart items deleted from DB, cart cleared.

2. `GET /orders/user/{userId}`
   - Headers: `X-User-Id: <number>`, `X-User-Role: <string>`
   - Security: Returns `403 Forbidden` if caller is not userId and not ADMIN.
   - Response: `200 OK` with Array of `Order` JSON.

3. `GET /orders/{orderId}`
   - Headers: `X-User-Id: <number>`, `X-User-Role: <string>`
   - Security: Returns `403 Forbidden` if caller does not own order and not ADMIN.
   - Response: `200 OK` with `Order` JSON.

4. `GET /orders`
   - Headers: `X-User-Role: ADMIN`
   - Response: `200 OK` with Array of all `Order` JSON.

5. `PUT /orders/{orderId}/status`
   - Headers: `X-User-Role: ADMIN`
   - Security: Returns `403 Forbidden` if non-admin.
   - Request Body: `{ "status": "PROCESSING" }`
   - Response: `200 OK` with updated `Order`.

6. `POST /orders/create-payment` (or `POST /payments/create-order`)
   - Request Body: `{ "amount": 1200.0, "currency": "INR" }`
   - Response: `{ "gateway": "RAZORPAY", "razorpayOrderId": "order_sim_xxx", "amount": 120000, "currency": "INR", "keyId": "rzp_test_shopzone" }`

7. `POST /orders/verify-payment` (or `POST /payments/verify`)
   - Request Body: `{ "razorpayOrderId": "...", "razorpayPaymentId": "...", "razorpaySignature": "..." }`
   - Response: `{ "verified": true, "status": "PAID" }`

## Code Layout
- Backend Source: `ShopZone/ShopZone/src/main/java/com/example/ShopZone/`
  - Models: `model/Order.java`, `model/OrderItem.java`, `model/OrderStatus.java`, `model/PaymentStatus.java`, `model/PaymentMethod.java`
  - Repositories: `repository/OrderRepository.java`, `repository/OrderItemRepository.java`
  - DTOs: `com.example.dto.OrderRequestDTO.java`, `com.example.dto.PaymentOrderDTO.java`, `com.example.dto.PaymentVerificationDTO.java`
  - Services: `service/PaymentGatewayService.java`, `service/RazorpayPaymentService.java`, `service/OrderService.java`
  - Controllers: `controller/OrderController.java`
  - Tests: `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderServiceTest.java`, `OrderControllerTest.java`
- Backend Requests: `ShopZone/ShopZone/requests/08-orders.http`
- Frontend Source: `Angular/ShopZone-Angular/src/app/`
  - Models: `models/order.model.ts`
  - Services: `data-service.ts`
  - Components:
    - `PagesComponents/checkout/` (checkout.ts, checkout.html, checkout.css, checkout.spec.ts)
    - `PagesComponents/orders/` (orders.ts, orders.html, orders.css, orders.spec.ts)
    - `AdminComponents/admin-orders/` (admin-orders.ts, admin-orders.html, admin-orders.css, admin-orders.spec.ts)
    - `PagesComponents/cart/cart.ts` (update checkout method)
    - `ReusableComponents/navbar/navbar.html` (add My Orders link)
    - `AdminComponents/admin-home/admin-home.html` & `admin-products.html` (add Manage Orders link)
  - Routes: `app.routes.ts`
