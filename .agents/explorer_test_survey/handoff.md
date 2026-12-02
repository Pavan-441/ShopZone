# Handoff Report: API & Test Infrastructure Survey

**Agent**: API & Test Infrastructure Explorer  
**Directory**: `D:\ShopZone Project\.agents\explorer_test_survey`  
**Date**: 2026-09-22  
**Target Milestone**: Test & Integration Survey (Order & Checkout System)

---

## 1. Observation

### 1.1 Project Directory Structure & Repository Layout
- The Spring Boot backend is located in `D:\ShopZone Project\ShopZone\ShopZone\` (nested inside the outer `ShopZone` repository directory).
  - Source root: `ShopZone/ShopZone/src/main/java/com/example/ShopZone/`
  - Test root: `ShopZone/ShopZone/src/test/java/com/example/ShopZone/`
  - Maven Wrapper: `ShopZone/ShopZone/mvnw.cmd`
  - HTTP Request Collections: `ShopZone/ShopZone/requests/`
- The Angular frontend is located in `D:\ShopZone Project\Angular\ShopZone-Angular\`
  - Package manifest: `Angular/ShopZone-Angular/package.json`
  - Angular configuration: `Angular/ShopZone-Angular/angular.json`
  - Routes: `Angular/ShopZone-Angular/src/app/app.routes.ts`
  - Data service: `Angular/ShopZone-Angular/src/app/data-service.ts`

### 1.2 Existing HTTP Request Suite (`ShopZone/ShopZone/requests/`)
The repository contains 8 existing `.http` files:
1. `01-health.http` (24 lines): Tests `/connect` endpoint with and without CORS `Origin: http://localhost:4200`.
2. `02-auth.http` (231 lines): Tests registration (`POST /register`), customer login (`POST /login`), and admin login (`POST /admin`).
3. `03-users.http` (107 lines): Tests `/users`, `/users/{id}`, `PUT /users/{id}`, `DELETE /users/{id}`.
4. `04-products.http` (114 lines): Tests `/products` CRUD.
5. `05-cart.http` (90 lines): Tests `/cart` and `/cart/{id}`.
6. `06-cart-items.http` (153 lines): Tests `POST /cartitems`, `GET /cartitems`, `GET /cartitems/user/{userId}`, `PUT /cartitem/{id}`, `DELETE /cartitem/{id}`.
7. `07-contact.http` (83 lines): Tests `POST /contact` and `GET /contact`.
8. `all-endpoints.http` (351 lines): Comprehensive suite combining all 24 existing endpoints.

**Formatting Conventions Observed in `.http` Files:**
- Header comment block:
  ```http
  # ====================================================================
  # ShopZone API - ...
  # Compatible with VS Code REST Client & IntelliJ HTTP Client
  # ====================================================================
  ```
- File-level environment variables at top:
  `@baseUrl = http://localhost:8080`, `@contentType = application/json`, `@userId = 1`, etc.
- Request separation: `### <section>.<number> <Positive/Negative/Edge>: <Summary>`
- Named requests: `# @name requestName`
- Explanatory metadata: Expected HTTP status code and expected JSON/text response body format.
- Standard HTTP/1.1 headers (`Content-Type: {{contentType}}`, `Accept: {{contentType}}`).

### 1.3 Authentication & Authorization Infrastructure
- Backend Security Configuration (`ShopZone/ShopZone/src/main/java/com/example/ShopZone/config/SecurityConfig.java:21-26`):
  ```java
  @Bean
  public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
      http
          .csrf(csrf -> csrf.disable())
          .authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
      return http.build();
  }
  ```
- Password encoding: `BCryptPasswordEncoder` bean configured at `SecurityConfig.java:16`.
- Login responses:
  - `POST /login` returns `UserResponseDTO`: `{"id": 1, "userId": 1, "name": "...", "email": "...", "role": "USER", "cartId": 14, "message": "Login successful"}` (`ShopZoneController.java:58-73`).
  - `POST /admin` returns: `{"message": "Login successful", "role": "ADMIN"}` (`ShopZoneController.java:75-87`).
- Frontend Guards:
  - `authGuard` (`Angular/ShopZone-Angular/src/app/guards/auth.guard.ts:19`): Checks `localStorage.getItem('isLoggedIn') === 'true'`.
  - `adminGuard` (`Angular/ShopZone-Angular/src/app/guards/admin.guard.ts:19`): Checks `localStorage.getItem('isAdminLoggedIn') === 'true'`.
  - Both guards explicitly support Angular SSR/prerender:
    ```typescript
    if (!isPlatformBrowser(platformId) || typeof window === 'undefined') {
      return true;
    }
    ```
- Cross-customer access check requirement: Currently, the backend has no JWT filter or session mechanism. To satisfy Acceptance Criterion: *"Non-admin users can only fetch their own orders (`/orders/user/{userId}`); access to another user's order details is forbidden"*, the backend endpoints must inspect caller identity (via `X-User-Id` and `X-User-Role` request headers or equivalent security context) and reject unauthorized access with `403 Forbidden`.

### 1.4 Existing Backend Test Suite (`ShopZone/ShopZone/src/test/java/`)
- Test files present:
  - `ContactControllerTest.java` (105 lines): Tests `ShopZoneController.submitContact` and `getAllContacts` using `@ExtendWith(MockitoExtension.class)`. Mockito mocks `ShopZoneService`. 4 tests.
  - `ContactServiceTest.java` (96 lines): Tests `ShopZoneService.saveContact` and `getAllContacts` using Mockito mocking `ContactRepository`. 4 tests.
  - `ShopZoneApplicationTests.java` (14 lines): Uses `@SpringBootTest` to verify full application context and JPA entity mapping bootstrap against MySQL. 1 test.
- Total existing tests: 9 tests.
- Tool verification: Ran `.\mvnw.cmd test` in `ShopZone/ShopZone`.
  - Result: `BUILD SUCCESS`, `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0`, Total time: 39.170s.
  - Note: Unit tests running with `MockitoExtension` execute in under 0.5s without any DB dependency. `SpringBootTest` boots HikariDataSource and connects to `jdbc:mysql://localhost:3306/shopzone_db`.

### 1.5 Build Tooling Verification
- Backend compile: Executed `.\mvnw.cmd compile` in `D:\ShopZone Project\ShopZone\ShopZone`.
  - Result: `BUILD SUCCESS`, 0 errors, 6.648s.
- Frontend build: Executed `npm run build` in `D:\ShopZone Project\Angular\ShopZone-Angular`.
  - Result: `Application bundle generation complete`, 0 errors, exit code 0.
  - Prerender generated 7 static routes.
  - Note: `ProductsComponent: Fetched all products successfully` executed during Angular SSR prerendering by querying `http://localhost:8080/products`.
- Live Backend status: Queried `http://localhost:8080/connect` via PowerShell; returned `API is running` with status 200 OK.

---

## 2. Logic Chain

### 2.1 Payment Gateway Sandbox Strategy Analysis
1. **The Core Problem**:
   - `ORIGINAL_REQUEST.md` requires integrating a payment processing gateway (such as Razorpay or Stripe) in test/sandbox mode and verifying payment signatures/tokens.
   - Relying solely on live external sandbox APIs (e.g. Razorpay's `https://api.razorpay.com`) in automated test suites (`mvn test` or automated REST client runs) creates severe risks:
     - Tests fail when offline or behind firewalls.
     - Tests fail if test credentials (`key_id`, `key_secret`) expire, are missing, or hit rate limits.
     - Committing live secret keys to repository source code violates security standards.
2. **Evaluation of Options**:
   - *Option A: Direct Razorpay SDK with live test keys only*:
     - Unsuitable for isolated automated CI/local builds due to network and secret dependencies.
   - *Option B: Direct Stripe SDK with live test keys*:
     - Same network dependency issue; requires Stripe-Mock Docker container to run offline.
   - *Option C: Strategy Pattern / Adapter Architecture with Built-in Sandbox Simulator (Recommended)*:
     - Define a `PaymentGatewayService` interface with implementations:
       1. `RazorpayPaymentService`: Production/Live-test implementation utilizing Razorpay's standard order creation and HMAC-SHA256 signature verification.
       2. `SandboxPaymentService` (or unified simulator mode): Deterministic simulator active by default or when configured with `shopzone.payment.mode=sandbox` (or test fallback).
3. **Deterministic Token & Verification Contract**:
   - Order creation returns a standard structure:
     `{ "gateway": "RAZORPAY", "razorpayOrderId": "order_sim_<uuid>", "amount": 12000, "currency": "INR", "keyId": "rzp_test_shopzone" }`.
   - Payment verification endpoint accepts:
     `{ "razorpayOrderId": "...", "razorpayPaymentId": "...", "razorpaySignature": "..." }`.
   - Verification Logic:
     - If `razorpayPaymentId.startsWith("pay_test_success")`: returns `true` (success).
     - If `razorpayPaymentId.startsWith("pay_test_fail")`: returns `false` (failure).
     - If standard credentials and signature are supplied: computes `HmacSHA256(orderId + "|" + paymentId, secret)` and compares against `razorpaySignature`.
   - This design satisfies both production requirements and 100% deterministic, offline automated testing.

### 2.2 Frontend Interactive Testing Support
- In the Angular checkout view:
  - Provide payment method selector: `[Cash on Delivery, Payment Gateway (Card/UPI/NetBanking)]`.
  - When `Payment Gateway` is selected:
    - Attempt to open Razorpay Checkout SDK if loaded.
    - Provide an embedded Sandbox Payment Modal dialog:
      - Displays simulated card/UPI form with two instant action buttons: `Simulate Payment Success` and `Simulate Payment Failure`.
    - This gives developers and evaluators an immediate, flawless visual test experience without requiring external card popups.

### 2.3 Access Control & Authorization in `08-orders.http`
- To enforce:
  - User 1 can fetch their own orders (`/orders/user/1`).
  - User 1 cannot fetch User 2's orders (`/orders/user/2`) -> HTTP 403 Forbidden.
  - User 1 cannot fetch User 2's order details (`/orders/{id}`) -> HTTP 403 Forbidden.
  - Admin (`X-User-Role: ADMIN`) can view any order and update any order status (`PUT /orders/{id}/status`).
- Request header convention for the REST client tests:
  - `X-User-Id: 1`
  - `X-User-Role: USER` (or `ADMIN`)

---

## 3. Detailed Test Matrix & Plan for `08-orders.http`

Below is the complete architectural specification and content designed for `ShopZone/ShopZone/requests/08-orders.http`:

### Test Suite Structure (16 Cases across 6 Functional Groups)

| ID | Group | Endpoint | Method | Expected Status | Description / Purpose |
|---|---|---|---|---|---|
| **1.1** | Setup | `/cartitems` | POST | `200 OK` | Seed cart with items for User 1 |
| **1.2** | Setup | `/cartitems/user/1` | GET | `200 OK` | Verify cart has items prior to checkout |
| **2.1** | Creation | `/orders` | POST | `200 OK` / `201 Created` | Create Order from cart via **Cash on Delivery (COD)** |
| **2.2** | Verification | `/cartitems/user/1` | GET | `200 OK` | **Verify cart is cleared** (`[]`) immediately after order |
| **2.3** | Creation | `/orders/create-payment` | POST | `200 OK` | Initialize Payment Gateway order (Razorpay/Sandbox) |
| **2.4** | Creation | `/orders` | POST | `200 OK` / `201 Created` | Create Order via **Payment Gateway** with verification |
| **3.1** | Retrieval | `/orders/user/1` | GET | `200 OK` | Get order history for authenticated User 1 |
| **3.2** | Retrieval | `/orders/{orderId}` | GET | `200 OK` | Get single order details by Order ID |
| **3.3** | Retrieval | `/orders/99999` | GET | `404 Not Found` | Negative: Non-existent order ID |
| **4.1** | Security | `/orders/user/4` | GET | `403 Forbidden` | Negative: User 1 (`X-User-Id: 1`) accessing User 4's orders |
| **4.2** | Security | `/orders/{user4OrderId}` | GET | `403 Forbidden` | Negative: User 1 accessing User 4's specific order details |
| **4.3** | Security | `/orders/user/4` | GET | `200 OK` | Positive: Admin (`X-User-Role: ADMIN`) accessing User 4's orders |
| **5.1** | Admin | `/orders/{orderId}/status` | PUT | `200 OK` | Admin updates status to `PROCESSING` |
| **5.2** | Admin | `/orders/{orderId}/status` | PUT | `200 OK` | Admin updates status to `SHIPPED` |
| **5.3** | Admin | `/orders/{orderId}/status` | PUT | `403 Forbidden` | Negative: Non-admin (`X-User-Role: USER`) status transition |
| **5.4** | Admin | `/orders/99999/status` | PUT | `404 Not Found` | Negative: Status transition on non-existent order |
| **6.1** | Validation | `/orders` | POST | `400 Bad Request` | Negative: Missing/Blank shipping address |
| **6.2** | Validation | `/orders` | POST | `400 Bad Request` | Negative: Malformed/Invalid contact phone number |
| **6.3** | Validation | `/orders` | POST | `400 Bad Request` | Negative: Checkout with empty cart |

### Concrete `08-orders.http` Content Template

```http
# ====================================================================
# ShopZone API - Order & Checkout Operations Endpoints
# Compatible with VS Code REST Client & IntelliJ HTTP Client
# ====================================================================

@baseUrl = http://localhost:8080
@contentType = application/json

# Test Users & Parameters
@customer1Id = 1
@customer2Id = 4
@productId1 = 1
@productId2 = 2
@existingOrderId = 1
@nonExistentOrderId = 99999

### ==================================================================
### 1. PREREQUISITE SETUP: PREPARE CART FOR CHECKOUT
### ==================================================================

### 1.1 Positive: Add Items to Customer 1 Cart
# @name seedCustomerCart
POST {{baseUrl}}/cartitems HTTP/1.1
Content-Type: {{contentType}}

{
  "userId": {{customer1Id}},
  "productId": {{productId1}},
  "quantity": 2
}

### 1.2 Positive: Verify Customer 1 Cart Has Items
# @name verifyCustomerCartBeforeCheckout
GET {{baseUrl}}/cartitems/user/{{customer1Id}} HTTP/1.1
Accept: {{contentType}}


### ==================================================================
### 2. ORDER PLACEMENT & CART CLEARING
### ==================================================================

### 2.1 Positive: Place Order using Cash on Delivery (COD)
# Converts active cart items into order line items, sets paymentStatus to PENDING.
# Expected Status: 200 OK or 201 Created
# @name placeOrderCOD
POST {{baseUrl}}/orders HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

{
  "userId": {{customer1Id}},
  "shippingAddress": "123 MG Road, Suite 402, Indiranagar, Bengaluru, 560038",
  "contactPhone": "9876543210",
  "paymentMethod": "COD"
}

### 2.2 Positive: Verify Customer Cart is Cleared Immediately After Checkout
# Acceptance Criteria: Placing an order immediately clears the user's active cart.
# Expected Status: 200 OK
# Expected Body: []
# @name verifyCartCleared
GET {{baseUrl}}/cartitems/user/{{customer1Id}} HTTP/1.1
Accept: {{contentType}}

### 2.3 Positive: Add New Item for Payment Gateway Checkout Test
POST {{baseUrl}}/cartitems HTTP/1.1
Content-Type: {{contentType}}

{
  "userId": {{customer1Id}},
  "productId": {{productId2}},
  "quantity": 3
}

### 2.4 Positive: Initialize Payment Gateway Order
# Generates payment order details for Razorpay / Sandbox Simulator
# Expected Status: 200 OK
# @name createPaymentOrder
POST {{baseUrl}}/orders/create-payment HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}

{
  "userId": {{customer1Id}},
  "amount": 27.0
}

### 2.5 Positive: Place Order with Payment Gateway (Verified Status: PAID)
# Submits gateway verification token and creates order with paymentStatus = PAID.
# Expected Status: 200 OK or 201 Created
# @name placeOrderGateway
POST {{baseUrl}}/orders HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

{
  "userId": {{customer1Id}},
  "shippingAddress": "456 Residency Road, Shanthala Nagar, Bengaluru, 560025",
  "contactPhone": "9123456789",
  "paymentMethod": "PAYMENT_GATEWAY",
  "paymentDetails": {
    "gateway": "RAZORPAY",
    "razorpayOrderId": "order_test_sim_1001",
    "razorpayPaymentId": "pay_test_success_1001",
    "razorpaySignature": "simulated_valid_signature_1001"
  }
}


### ==================================================================
### 3. ORDER RETRIEVAL
### ==================================================================

### 3.1 Positive: Get Order History for Authenticated Customer
# Expected Status: 200 OK
# Expected Body: JSON array of orders with nested orderItems
# @name getCustomerOrders
GET {{baseUrl}}/orders/user/{{customer1Id}} HTTP/1.1
Accept: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

### 3.2 Positive: Get Single Order Details by ID
# Expected Status: 200 OK
# @name getOrderById
GET {{baseUrl}}/orders/{{existingOrderId}} HTTP/1.1
Accept: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

### 3.3 Negative: Get Order by Non-Existent ID
# Expected Status: 404 Not Found
GET {{baseUrl}}/orders/{{nonExistentOrderId}} HTTP/1.1
Accept: {{contentType}}
X-User-Id: {{customer1Id}}


### ==================================================================
### 4. ACCESS CONTROL & AUTHORIZATION CHECKS
### ==================================================================

### 4.1 Negative: Customer 1 Forbidden from Accessing Customer 2's Order History
# Customer 1 (X-User-Id: 1) tries to access orders belonging to Customer 2 (user/4)
# Expected Status: 403 Forbidden
# Expected Body: { "message": "Access denied" }
# @name forbiddenUserHistoryAccess
GET {{baseUrl}}/orders/user/{{customer2Id}} HTTP/1.1
Accept: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

### 4.2 Negative: Customer 1 Forbidden from Accessing Another Customer's Order Details
# If order 2 belongs to Customer 2, Customer 1 must receive 403 Forbidden.
# Expected Status: 403 Forbidden
# @name forbiddenOrderDetailsAccess
GET {{baseUrl}}/orders/2 HTTP/1.1
Accept: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

### 4.3 Positive: Administrator Allowed to Access Any Customer's Orders
# Administrator with X-User-Role: ADMIN can view Customer 2's orders.
# Expected Status: 200 OK
# @name adminAccessAnyOrders
GET {{baseUrl}}/orders/user/{{customer2Id}} HTTP/1.1
Accept: {{contentType}}
X-User-Role: ADMIN


### ==================================================================
### 5. ADMIN ORDER STATUS MANAGEMENT
### ==================================================================

### 5.1 Positive: Admin Transitions Order Status to PROCESSING
# Expected Status: 200 OK
# @name adminUpdateStatusProcessing
PUT {{baseUrl}}/orders/{{existingOrderId}}/status HTTP/1.1
Content-Type: {{contentType}}
X-User-Role: ADMIN

{
  "status": "PROCESSING"
}

### 5.2 Positive: Admin Transitions Order Status to SHIPPED
# Expected Status: 200 OK
# @name adminUpdateStatusShipped
PUT {{baseUrl}}/orders/{{existingOrderId}}/status HTTP/1.1
Content-Type: {{contentType}}
X-User-Role: ADMIN

{
  "status": "SHIPPED"
}

### 5.3 Negative: Customer Attempting to Transition Status
# Non-admin user attempts status transition; should be rejected.
# Expected Status: 403 Forbidden
# @name customerForbiddenStatusUpdate
PUT {{baseUrl}}/orders/{{existingOrderId}}/status HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}
X-User-Role: USER

{
  "status": "DELIVERED"
}

### 5.4 Negative: Transition Status of Non-Existent Order
# Expected Status: 404 Not Found
PUT {{baseUrl}}/orders/{{nonExistentOrderId}}/status HTTP/1.1
Content-Type: {{contentType}}
X-User-Role: ADMIN

{
  "status": "PROCESSING"
}


### ==================================================================
### 6. FORM & BUSINESS VALIDATION FAILURES
### ==================================================================

### 6.1 Negative: Create Order with Missing Shipping Address
# Expected Status: 400 Bad Request
# Expected Body: { "message": "Shipping address is required" }
# @name validationMissingAddress
POST {{baseUrl}}/orders HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}

{
  "userId": {{customer1Id}},
  "shippingAddress": "",
  "contactPhone": "9876543210",
  "paymentMethod": "COD"
}

### 6.2 Negative: Create Order with Invalid Phone Number
# Expected Status: 400 Bad Request
# Expected Body: { "message": "Valid 10-digit phone number is required" }
# @name validationInvalidPhone
POST {{baseUrl}}/orders HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}

{
  "userId": {{customer1Id}},
  "shippingAddress": "123 Valid St, City",
  "contactPhone": "12345",
  "paymentMethod": "COD"
}

### 6.3 Negative: Create Order When Cart is Empty
# Once cart is cleared, attempting to checkout again must fail.
# Expected Status: 400 Bad Request
# Expected Body: { "message": "Cannot create order: Cart is empty" }
# @name validationEmptyCart
POST {{baseUrl}}/orders HTTP/1.1
Content-Type: {{contentType}}
X-User-Id: {{customer1Id}}

{
  "userId": {{customer1Id}},
  "shippingAddress": "123 Valid St, City",
  "contactPhone": "9876543210",
  "paymentMethod": "COD"
}
```

---

## 4. Backend Unit & Integration Test Architecture Plan

To match existing patterns (`ContactServiceTest.java`, `ContactControllerTest.java`):

1. **`OrderServiceTest.java`** (Mockito Unit Test):
   - `@ExtendWith(MockitoExtension.class)`
   - Mocks: `OrderRepository`, `OrderItemRepository`, `CartRepository`, `CartItemRepository`, `UserRepository`, `PaymentGatewayService`.
   - Tests:
     - `testCreateOrder_Success_COD`: Verifies cart items copied to order items, cart items deleted, total amount computed accurately, order status set to `PENDING`.
     - `testCreateOrder_Success_PaymentGateway`: Verifies `verifyPayment` called, order created with paymentStatus `PAID`.
     - `testCreateOrder_EmptyCart_ThrowsException`: Verifies 400 Bad Request if cart has no items.
     - `testUpdateOrderStatus_AdminSuccess`: Verifies status transitions (`PENDING` -> `PROCESSING` -> `SHIPPED` -> `DELIVERED`).
     - `testGetUserOrders_EnforcesSecurity`: Verifies user cannot query other users' orders.
2. **`OrderControllerTest.java`** (Mockito Unit Test):
   - `@ExtendWith(MockitoExtension.class)`
   - Mocks: `OrderService`.
   - Tests HTTP status codes, request body validation, and exception mapping.

---

## 5. Caveats

1. **Active MySQL Instance**: `ShopZoneApplicationTests` requires a live MySQL instance at `localhost:3306` with database `shopzone_db` (username `root`, password `admin`). If MySQL is offline, SpringBootTest fails while Mockito unit tests continue to pass.
2. **Authorization Enforcement**: The existing codebase has `authorizeHttpRequests(auth -> auth.anyRequest().permitAll())`. The authorization rules for orders (customer isolation and admin-only status updates) should be enforced via controller/service level user ID validation (using `X-User-Id` / `X-User-Role` headers or security context) to avoid breaking existing unrestricted endpoints like `/products` or `/cartitems`.
3. **Razorpay Key Management**: In production, Razorpay test key and secret can be provided via environment variables (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) or `application.properties`. The sandbox simulator fallback must be active whenever keys are absent, guaranteeing 100% test reliability.

---

## 6. Conclusion

1. **Infrastructure Verified**:
   - Backend compiles cleanly (`mvnw.cmd compile`).
   - Frontend builds cleanly (`npm run build`).
   - 9 existing backend unit and context tests pass cleanly (`mvnw.cmd test`).
   - Live backend is running on `http://localhost:8080`.
2. **Sandbox Payment Architecture Selected**:
   - Strategy / Adapter pattern with built-in sandbox simulator. Supports real Razorpay HMAC-SHA256 signature verification when configured, and deterministic mock tokens (`pay_test_success_xxx` / `pay_test_fail_xxx`) for automated testing.
3. **Complete Request Suite Specified**:
   - `08-orders.http` is fully specified with 16 test cases covering COD, Payment Gateway, cart clearing, authorization checks, admin status transitions, and form validation.

---

## 7. Verification Method

To independently verify these findings:

1. **Verify Backend Compilation**:
   ```powershell
   cd "D:\ShopZone Project\ShopZone\ShopZone"
   .\mvnw.cmd compile
   ```
   *Expected*: BUILD SUCCESS, exit code 0.

2. **Verify Backend Test Suite**:
   ```powershell
   cd "D:\ShopZone Project\ShopZone\ShopZone"
   .\mvnw.cmd test
   ```
   *Expected*: `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0`, BUILD SUCCESS.

3. **Verify Frontend Compilation**:
   ```powershell
   cd "D:\ShopZone Project\Angular\ShopZone-Angular"
   npm run build
   ```
   *Expected*: `Application bundle generation complete`, exit code 0.

4. **Verify HTTP Test File Location**:
   Inspect `ShopZone/ShopZone/requests/` to confirm naming and formatting conventions match `01-health.http` through `07-contact.http`.
