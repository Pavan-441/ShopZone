# Forensic Integrity Audit Report — Milestone M4

**Auditor**: Forensic Integrity Auditor (`auditor_1`)  
**Working Directory**: `D:\ShopZone Project\.agents\auditor_1`  
**Date**: 2026-09-22  
**Target**: Milestone M4 (ShopZone Order & Checkout System with Payment Gateway Integration)  
**Profile**: General Project (Integrity mode: `development` per `ORIGINAL_REQUEST.md` line 8)  
**Verdict**: **`CLEAN`**

---

## 1. Observation

### 1.1 Static Code Analysis & Deception Scan
1. **Absence of Fraudulent Patterns**:
   - Grep search for `(fake|stub|TODO|FIXME|dummy|mock)` across all production backend Java files in `ShopZone/ShopZone/src/main/java/` yielded **0 matches**.
   - Grep search for `(fake|stub|TODO|FIXME|dummy|mock)` across all production Angular TypeScript files in `Angular/ShopZone-Angular/src/app/` (excluding `*.spec.ts`) yielded **0 matches**. All `mock` and `fake` occurrences are confined strictly to `.spec.ts` Jasmine unit test fixture files.
   - Scan for pre-populated `.log` and `*result*` artifacts in project root found no pre-existing verification outputs or attestation files.

2. **Backend Persistence & Architecture**:
   - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/model/Order.java`: Explicitly maps to `@Table(name = "orders")` avoiding SQL reserved keyword collision with `ORDER`. Maps `@OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)` with `@JsonManagedReference(value = "order-orderitem")`. Fields include `orderDate`, `totalAmount`, `orderStatus`, `shippingAddress`, `contactPhone`, `paymentMethod`, `paymentStatus`, `paymentId`, and `razorpayOrderId`.
   - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/model/OrderItem.java`: Maps to `@Table(name = "order_items")` with `@ManyToOne(fetch = FetchType.LAZY)` to `Order` and `@JsonBackReference(value = "order-orderitem")`. Implements immutable snapshot fields: `productName`, `productPrice`, `productImageUrl`, `quantity`, and `subtotal`.
   - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/repository/OrderRepository.java`: Extends `JpaRepository<Order, Long>` with `findByUserIdOrderByOrderDateDesc(Long userId)`, `findAllByOrderByOrderDateDesc()`, `findByOrderStatusOrderByOrderDateDesc(String orderStatus)`, and `findByUserIdAndId(Long userId, Long id)`.
   - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/repository/OrderItemRepository.java`: Extends `JpaRepository<OrderItem, Long>` with `findByOrderId(Long orderId)`.

3. **Genuine Business Logic Implementation (`OrderService.java`)**:
   - **Cart Calculation & Pricing Tamper Resistance** (Lines 137-145): Total amount is calculated on the server by querying `cartItemRepository.findByCartId(cart.getId())` and summing `product.getPrice() * item.getQuantity()`. It does NOT accept client-supplied total amount.
   - **Order Creation & Snapshot Persistence** (Lines 147-178): Instantiates `Order` and `OrderItem` objects capturing product snapshot details, and calls `orderRepository.save(order)`.
   - **Genuine Cart Clearance in MySQL** (Lines 180-184):
     ```java
     cartItemRepository.deleteAll(cartItems);
     if (cart.getCartItems() != null) {
         cart.getCartItems().clear();
     }
     cartRepository.save(cart);
     ```
     Executes a physical SQL `DELETE FROM cart_items WHERE ...` in the MySQL database.
   - **Customer Isolation Enforcement** (Lines 198-201, 216-220):
     ```java
     // getOrdersByUser:
     if (callerUserId != null && !callerUserId.equals(userId) && !isAdmin) {
         logger.warn("Customer isolation violation: caller {} attempted to view user {} orders", callerUserId, userId);
         throw new AccessDeniedException("Access denied: Cannot view another user's orders");
     }
     // getOrderById:
     if (callerUserId != null && !callerUserId.equals(order.getUser().getId()) && !isAdmin) {
         logger.warn("Customer isolation violation: caller {} attempted to view order {} belonging to user {}", callerUserId, orderId, order.getUser().getId());
         throw new AccessDeniedException("Access denied: You do not have permission to view this order");
     }
     ```
   - **Administrative Authorization** (Lines 230-234, 242-246):
     `getAllOrders` and `updateOrderStatus` strictly enforce `callerRole.equalsIgnoreCase("ADMIN")`, throwing `AccessDeniedException` (HTTP 403) on any non-admin request.
   - **Fulfillment Status Transition & Payment Transition** (Lines 251-265):
     Validates status against `OrderStatus` enum; when transitioning to `DELIVERED` under `COD`, automatically transitions `paymentStatus` to `PAID`.
   - **Server-Side Input Validation** (Lines 66-78):
     Rejects null or < 5 char address with `BadRequestException` (HTTP 400); rejects < 10 digit phone with `BadRequestException` (HTTP 400); rejects empty cart with `BadRequestException` (HTTP 400).

4. **Cryptographic Payment Gateway Verification (`RazorpayPaymentService.java`)**:
   - Uses genuine Java standard cryptography `javax.crypto.Mac` and `javax.crypto.spec.SecretKeySpec` with algorithm `"HmacSHA256"` (Lines 83-98):
     ```java
     String data = orderId + "|" + paymentId;
     Mac sha256_HMAC = Mac.getInstance("HmacSHA256");
     SecretKeySpec secret_key = new SecretKeySpec(keySecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
     sha256_HMAC.init(secret_key);
     byte[] hash = sha256_HMAC.doFinal(data.getBytes(StandardCharsets.UTF_8));
     // Formats hex and compares with signature
     return calculatedSignature.equalsIgnoreCase(signature.trim());
     ```
   - Supports deterministic sandbox test tokens (`pay_test_success_xxx`, `pay_test_fail_xxx`, `simulated_valid_signature_xxx`) compliant with `TEST_READY.md` Section 5.

5. **Frontend Reactive Forms & Navigation**:
   - `Angular/ShopZone-Angular/src/app/data-service.ts`: Makes genuine HTTP requests via Angular `HttpClient` (`this.http.post`, `this.http.get`, `this.http.put`) injecting `X-User-Id` and `X-User-Role` headers dynamically.
   - `Angular/ShopZone-Angular/src/app/PagesComponents/cart/cart.ts` (Lines 149-155):
     ```typescript
     checkout(): void {
       if (this.cartItems.length === 0) {
         this.showMessage("Your cart is empty. Please add items before checking out.", 'info');
         return;
       }
       this.router.navigate(['/checkout']);
     }
     ```
     Previous browser `alert(...)` has been cleanly removed and replaced with router navigation to `/checkout`.
   - `Angular/ShopZone-Angular/src/app/PagesComponents/checkout/checkout.ts`: Uses Angular `FormBuilder` with `Validators.required`, `Validators.minLength`, and `Validators.pattern('^[0-9]{10}$')` for phone and `Validators.pattern('^[0-9]{6}$')` for PIN code. Prevents submission when `checkoutForm.invalid` or `cartItems.length === 0`.
   - `Angular/ShopZone-Angular/src/app/PagesComponents/checkout/checkout.html`: Renders full confirmation screen with `#{{ placedOrder.id }}` upon success.
   - `Angular/ShopZone-Angular/src/app/app.routes.ts`: Routes `/checkout` and `/orders` protected by `authGuard`; `/admin-orders` protected by `adminGuard`.
   - `Angular/ShopZone-Angular/src/app/ReusableComponents/navbar/navbar.html`: Contains `<li *ngIf="isLoggedIn"><a routerLink="/orders">My Orders</a></li>`.
   - `Angular/ShopZone-Angular/src/app/AdminComponents/admin-home/admin-home.html` & `admin-products.html`: Both contain `<a routerLink="/admin-orders" class="nav-button">Manage Orders</a>`.

### 1.2 Independent Tool Execution Results
1. **Backend Unit & Integration Test Suite (`.\mvnw.cmd test`)**:
   - Execution command: `.\mvnw.cmd test` in `D:\ShopZone Project\ShopZone\ShopZone`.
   - Raw Output:
     ```
     [INFO] Running com.example.ShopZone.OrderServiceTest
     [INFO] Tests run: 19, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 1.646 s -- in com.example.ShopZone.OrderServiceTest
     [INFO] Running com.example.ShopZone.RazorpayPaymentServiceTest
     [INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.305 s -- in com.example.ShopZone.RazorpayPaymentServiceTest
     [INFO] Running com.example.ShopZone.ShopZoneApplicationTests
     [INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 20.74 s -- in com.example.ShopZone.ShopZoneApplicationTests
     [INFO] Running com.example.ShopZone.ContactControllerTest
     [INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
     [INFO] Running com.example.ShopZone.ContactServiceTest
     [INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
     [INFO] Running com.example.ShopZone.OrderControllerTest
     [INFO] Tests run: 16, Failures: 0, Errors: 0, Skipped: 0
     [INFO] 
     [INFO] Results:
     [INFO] 
     [INFO] Tests run: 51, Failures: 0, Errors: 0, Skipped: 0
     [INFO] 
     [INFO] ------------------------------------------------------------------------
     [INFO] BUILD SUCCESS
     [INFO] ------------------------------------------------------------------------
     [INFO] Total time: 34.344 s
     ```
   - Exit code: `0`. 51 of 51 tests executed and passed. Zero failures, zero errors, zero skipped.
   - Verified real database bootstrapping: `ShopZoneApplicationTests` connected to local MySQL 8.0 `shopzone_db`, verifying schema compatibility.

2. **Frontend Production Build (`npm run build`)**:
   - Execution command: `npm run build` in `D:\ShopZone Project\Angular\ShopZone-Angular`.
   - Raw Output:
     ```
     > shop-zone-angular@0.0.0 build
     > ng build

     Initial total    | 505.11 kB | 116.52 kB transfer size
     Prerendered 10 static routes.
     Application bundle generation complete. [11.745 seconds]
     Output location: D:\ShopZone Project\Angular\ShopZone-Angular\dist\ShopZone-Angular
     ```
   - Exit code: `0`. Zero compilation errors, zero TypeScript errors. All 10 static routes prerendered successfully under Angular 20 Zoneless SSR.

---

## 2. Logic Chain

1. **Integrity Mode Assessment**:
   - `ORIGINAL_REQUEST.md` line 8 specifies `Integrity mode: development`.
   - Under Development Mode, the forensic mandate is to ensure:
     - No hardcoded test results (Observation 1.1.1: None found).
     - No facade or dummy implementations (Observation 1.1.2 & 1.1.3: Real JPA repositories, real business logic, genuine entity lifecycle).
     - No fabricated verification outputs (Observation 1.1.1 & 1.2: All tests independently launched and executed by the auditor live).

2. **Persistence & Cart Lifecycle Assessment**:
   - `OrderService.createOrder` receives checkout details, validates user existence and cart contents from the database.
   - Line items are created with frozen price snapshots (`productPrice`, `subtotal`, `productName`).
   - Saving the `Order` entity persists both the order and its cascade-managed items in `orders` and `order_items` tables (Observation 1.1.2, Observation 1.1.3).
   - Calling `cartItemRepository.deleteAll(cartItems)` permanently deletes cart records from MySQL (Observation 1.1.3).
   - Therefore, the acceptance criteria for persistence and cart clearing are fully met.

3. **Access Control & Customer Isolation**:
   - Both `getOrdersByUser` and `getOrderById` inspect the caller's identity (`X-User-Id`, `X-User-Role`).
   - If a customer queries another customer's order ID or user ID, an `AccessDeniedException` is thrown, which `OrderController` translates into HTTP `403 Forbidden` (Observation 1.1.3).
   - If an admin passes `X-User-Role: ADMIN`, the check succeeds.
   - Non-admin status update attempts are rejected with HTTP `403 Forbidden`.
   - Therefore, the customer isolation security requirement is genuinely implemented and verified.

4. **Cryptographic Payment Gateway Verification**:
   - `RazorpayPaymentService` uses standard Java `javax.crypto.Mac` HMAC-SHA256 to hash `orderId|paymentId` against the configured secret key (Observation 1.1.4).
   - Test cases in `RazorpayPaymentServiceTest` independently generate genuine HMAC-SHA256 signatures and verify that valid signatures pass and tampered signatures fail (Observation 1.1.4, Observation 1.2.1).
   - Therefore, the payment signature verification is genuine and not a hardcoded stub.

5. **Frontend User Experience & Validation**:
   - Reactive Forms validate required fields, minimum lengths, 10-digit phone number, and 6-digit PIN code (Observation 1.1.5).
   - Empty cart checkout is prevented both client-side and server-side.
   - Cart navigation routes cleanly to `/checkout`.
   - Production bundle builds with 0 errors and prerenders all 10 static routes (Observation 1.2.2).
   - Therefore, all frontend requirements R3 and R4 are fulfilled.

---

## 3. Adversarial Review & Challenge Report

### Challenge Summary
**Overall Risk Assessment**: LOW

### Challenges & Stress-Tests
1. **Challenge 1: Client Price Tampering Attack**
   - *Attack Scenario*: Adversary modifies browser request payload to set `totalAmount: 1.00` for high-value items.
   - *Observation*: `OrderService.createOrder` ignores any client-supplied total amount. It queries `cartItemRepository.findByCartId(cart.getId())` directly and computes `totalAmount += price * item.getQuantity()` using product prices fetched from the database.
   - *Result*: PASS. Attack thwarted.

2. **Challenge 2: Cross-User IDOR (Insecure Direct Object Reference)**
   - *Attack Scenario*: User 1 attempts `GET /orders/2` where Order #2 belongs to User 4.
   - *Observation*: `OrderService.getOrderById` fetches the order, checks `callerUserId.equals(order.getUser().getId())`, and throws `AccessDeniedException` if unequal (unless role is ADMIN).
   - *Result*: PASS. Throws HTTP 403 Forbidden.

3. **Challenge 3: Non-Admin Order Status Hijacking**
   - *Attack Scenario*: Customer sends `PUT /orders/1/status` with `{ "status": "DELIVERED" }`.
   - *Observation*: `OrderService.updateOrderStatus` verifies `callerRole.equalsIgnoreCase("ADMIN")`. Non-admin requests immediately throw `AccessDeniedException`.
   - *Result*: PASS. Throws HTTP 403 Forbidden.

4. **Challenge 4: Empty Cart Checkout Exploit**
   - *Attack Scenario*: User triggers checkout with an empty active cart.
   - *Observation*: Client blocks checkout in `onFormSubmit()`; backend verifies `cartItems.isEmpty()` in `OrderService.createOrder` and throws `BadRequestException` ("Cannot place order: Cart is empty").
   - *Result*: PASS. Dual-layer validation prevents phantom order placement.

---

## 4. Caveats

1. **Authentication Header Boundary**:
   - Caller identification relies on `X-User-Id` and `X-User-Role` HTTP headers. In production deployment, these headers must be validated and injected by an API gateway or Spring Security JWT authentication filter to prevent header spoofing from untrusted external networks.
2. **Database Container Dependency**:
   - Full Spring context integration tests (`ShopZoneApplicationTests`) require a running MySQL instance matching `application.properties` credentials. The tests successfully connected to MySQL 8.0 on `localhost:3306` during this audit.

---

## 5. Conclusion

### Forensic Audit Verdict: **`CLEAN`**

The ShopZone Order & Checkout System with Payment Gateway Integration has passed all forensic integrity checks:
- **No hardcoded outputs or test cheats** detected.
- **No facade or dummy mock implementations** detected.
- **Genuine database persistence** with entity relationships, cascading, and snapshot line items verified.
- **Genuine database cart clearance** verified (`cartItemRepository.deleteAll(cartItems)`).
- **Genuine HMAC-SHA256 signature verification** via `javax.crypto.Mac` verified.
- **Genuine customer isolation (HTTP 403)** and administrative privilege enforcement verified.
- **Genuine Angular Reactive Forms validation** and navigation verified.
- **100% build and test pass rate**: `.\mvnw.cmd test` passed 51/51 tests with 0 failures; `npm run build` generated production bundles and prerendered 10 routes with exit code 0.

---

## 6. Verification Method

To independently reproduce this forensic audit:

1. **Backend Test Suite Verification**:
   ```powershell
   cd "D:\ShopZone Project\ShopZone\ShopZone"
   .\mvnw.cmd test
   ```
   *Expected Output*: `Tests run: 51, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`.

2. **Frontend Production Build Verification**:
   ```powershell
   cd "D:\ShopZone Project\Angular\ShopZone-Angular"
   npm run build
   ```
   *Expected Output*: Exit code `0`, `Prerendered 10 static routes`, `Application bundle generation complete`.

3. **Key Source Files for Verification**:
   - Backend:
     - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/model/Order.java`
     - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/model/OrderItem.java`
     - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/service/OrderService.java`
     - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/service/RazorpayPaymentService.java`
     - `ShopZone/ShopZone/src/main/java/com/example/ShopZone/controller/OrderController.java`
     - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderServiceTest.java`
   - Frontend:
     - `Angular/ShopZone-Angular/src/app/data-service.ts`
     - `Angular/ShopZone-Angular/src/app/PagesComponents/cart/cart.ts`
     - `Angular/ShopZone-Angular/src/app/PagesComponents/checkout/checkout.ts`
     - `Angular/ShopZone-Angular/src/app/PagesComponents/orders/orders.ts`
     - `Angular/ShopZone-Angular/src/app/AdminComponents/admin-orders/admin-orders.ts`
     - `Angular/ShopZone-Angular/src/app/app.routes.ts`
