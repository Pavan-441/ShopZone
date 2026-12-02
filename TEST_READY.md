# Test Suite Specification & Readiness: ShopZone Order & Checkout System

## Executive Summary
This document establishes the official test architecture, verification methodology, and comprehensive test inventory for the **ShopZone End-to-End Order & Checkout System with Payment Gateway Integration**.

The test specification is requirement-driven, opaque-box, and independent of internal implementation details. It defines authoritative expected outputs for all features specified in `ORIGINAL_REQUEST.md` (R1-R4 and Acceptance Criteria) and `PROJECT.md`.

---

## 1. Test Architecture & Runner Guide

### 1.1 Backend E2E HTTP Test Suite (`08-orders.http`)
- **Location**: `ShopZone/ShopZone/requests/08-orders.http`
- **Format**: Standard HTTP/1.1 request specification compatible with:
  - **VS Code REST Client** (`humao.rest-client` extension): Click "Send Request" above any numbered request block.
  - **IntelliJ IDEA HTTP Client**: Click the green run icon (▶) in the gutter.
  - **CLI / Automated HTTP Runner**: Run via `httpyac`, `dotenv-cli`, or PowerShell `Invoke-RestMethod` script.
- **Environment Configuration**:
  ```http
  @baseUrl = http://localhost:8080
  @contentType = application/json
  @customer1Id = 1
  @customer2Id = 4
  @productId1 = 1
  @productId2 = 2
  @existingOrderId = 1
  @nonExistentOrderId = 99999
  ```

### 1.2 Backend Unit & Integration Tests
- **Framework**: JUnit 5 + Mockito (`@ExtendWith(MockitoExtension.class)`)
- **Test Locations**:
  - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderServiceTest.java`
  - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderControllerTest.java`
  - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/ShopZoneApplicationTests.java`
- **Execution Command**:
  ```powershell
  cd "D:\ShopZone Project\ShopZone\ShopZone"
  .\mvnw.cmd test
  ```

### 1.3 Frontend Compilation & SSR Prerender Verification
- **Framework**: Angular 20 Standalone Zoneless SSR
- **Execution Command**:
  ```powershell
  cd "D:\ShopZone Project\Angular\ShopZone-Angular"
  npm run build
  ```

---

## 2. Complete Test Inventory (`08-orders.http`)

The E2E suite comprises 16 primary test specifications across 6 functional groups:

| Test ID | Functional Group | Endpoint | Method | Expected Status | Description & Purpose |
|:---:|:---|:---|:---:|:---:|:---|
| **1.1** | **Group 1: Prerequisite Setup** | `/cartitems` | `POST` | `200 OK` | Seed Customer 1's shopping cart with items prior to checkout |
| **1.2** | **Group 1: Prerequisite Setup** | `/cartitems/user/1` | `GET` | `200 OK` | Verify Customer 1 cart contains active items before placing order |
| **2.1** | **Group 2: Order Placement & Cart Clearing** | `/orders` | `POST` | `200 OK` / `201 Created` | Place order using **Cash on Delivery (COD)**; persists order & line items |
| **2.2** | **Group 2: Order Placement & Cart Clearing** | `/cartitems/user/1` | `GET` | `200 OK` | **Verify active cart cleared**: Returns empty array `[]` immediately after COD checkout |
| *2.3* | *Group 2: Setup* | `/cartitems` | `POST` | `200 OK` | Add new items to cart for subsequent Payment Gateway checkout test |
| **2.4** | **Group 2: Order Placement & Cart Clearing** | `/orders/create-payment` | `POST` | `200 OK` | Initialize Payment Gateway order (returns `gateway`, `razorpayOrderId`, `amount`, `currency`) |
| **2.5** | **Group 2: Order Placement & Cart Clearing** | `/orders` | `POST` | `200 OK` / `201 Created` | Place order via **Payment Gateway** with verification tokens; validates `paymentStatus = PAID` |
| *2.6* | *Group 2: Verification* | `/cartitems/user/1` | `GET` | `200 OK` | Verify active cart cleared: Returns empty array `[]` immediately after gateway checkout |
| **3.1** | **Group 3: Order Retrieval** | `/orders/user/1` | `GET` | `200 OK` | Retrieve customer order history for authenticated User 1 with nested `orderItems` |
| **3.2** | **Group 3: Order Retrieval** | `/orders/{orderId}` | `GET` | `200 OK` | Retrieve single order details by ID for authorized customer |
| **3.3** | **Group 3: Order Retrieval** | `/orders/99999` | `GET` | `404 Not Found` | Negative: Retrieve order with non-existent ID |
| **4.1** | **Group 4: Access Control & Isolation** | `/orders/user/4` | `GET` | `403 Forbidden` | Negative: Customer 1 (`X-User-Id: 1`) forbidden from accessing Customer 2's (`user/4`) order history |
| **4.2** | **Group 4: Access Control & Isolation** | `/orders/2` | `GET` | `403 Forbidden` | Negative: Customer 1 (`X-User-Id: 1`) forbidden from viewing another customer's order details |
| **4.3** | **Group 4: Access Control & Isolation** | `/orders/user/4` | `GET` | `200 OK` | Positive: Administrator (`X-User-Role: ADMIN`) authorized to access any customer's orders |
| **5.1** | **Group 5: Admin Order Management** | `/orders/{id}/status` | `PUT` | `200 OK` | Admin transitions fulfillment status to `PROCESSING` |
| **5.2** | **Group 5: Admin Order Management** | `/orders/{id}/status` | `PUT` | `200 OK` | Admin transitions fulfillment status to `SHIPPED` |
| **5.3** | **Group 5: Admin Order Management** | `/orders/{id}/status` | `PUT` | `403 Forbidden` | Negative: Customer attempt to transition order status rejected |
| **5.4** | **Group 5: Admin Order Management** | `/orders/99999/status` | `PUT` | `404 Not Found` | Negative: Admin status transition on non-existent order ID |
| *5.5* | *Group 5: Complementary Admin View* | `/orders` | `GET` | `200 OK` | Admin retrieves all orders across the entire system |
| **6.1** | **Group 6: Validation Failures** | `/orders` | `POST` | `400 Bad Request` | Negative: Reject checkout with missing or blank shipping address |
| **6.2** | **Group 6: Validation Failures** | `/orders` | `POST` | `400 Bad Request` | Negative: Reject checkout with malformed or invalid contact phone |
| **6.3** | **Group 6: Validation Failures** | `/orders` | `POST` | `400 Bad Request` | Negative: Reject checkout when active shopping cart is empty |

---

## 3. Requirements Traceability Matrix

| Requirement | Description | Primary Test Cases | Acceptance Assertion |
|:---|:---|:---|:---|
| **R1.1** | Order & OrderItem Entities & Persistence | 2.1, 2.5, 3.1, 3.2 | Order persisted with accurate `totalAmount`, `orderDate`, `orderStatus`, `paymentStatus`, `shippingAddress`, and nested `orderItems` |
| **R1.2** | POST /orders & Cart Clearing | 2.1, 2.2, 2.5, 2.6 | Cart items converted to order items; user's active cart cleared in DB immediately after order |
| **R1.3** | GET /orders/user/{userId} Order History | 3.1, 4.1 | Returns user's order history with nested items; enforces customer isolation |
| **R1.4** | GET /orders/{orderId} Order Details | 3.2, 3.3, 4.2 | Returns single order details; returns 404 for missing; 403 for unauthorized users |
| **R1.5** | PUT /orders/{orderId}/status Admin Fulfillment | 5.1, 5.2, 5.3, 5.4 | Admin can transition status (`PROCESSING`, `SHIPPED`, etc.); non-admin rejected with 403 |
| **R2.1** | Payment Gateway Initialization | 2.4 | Generates gateway order ID and payload for Razorpay / Sandbox simulator |
| **R2.2** | Payment Gateway Verification & Transition | 2.5 | Validates signature/token and transitions `paymentStatus` to `PAID` |
| **R2.3** | Cash on Delivery (COD) Fallback | 2.1 | Orders created with `paymentMethod: COD` and `paymentStatus: PENDING` |
| **Acceptance** | Customer Isolation Security | 4.1, 4.2, 4.3 | Non-admin users can only fetch their own orders; cross-user access returns 403; admin allowed |
| **Acceptance** | Form & Business Validation | 6.1, 6.2, 6.3 | Missing address returns 400; invalid phone returns 400; empty cart checkout returns 400 |

---

## 4. Coverage Tiers

- **Tier 1: Feature Coverage**
  - Cash on Delivery order placement
  - Payment Gateway order placement with verified status `PAID`
  - Active shopping cart cleared to `[]` immediately post-checkout
  - Authenticated customer order history retrieval with nested order items
  - Individual order details retrieval
  - Admin fulfillment status updates (`PROCESSING`, `SHIPPED`)
  - Admin view of all orders across the system
- **Tier 2: Boundary & Corner Cases**
  - Blank/empty shipping address rejected with HTTP 400
  - Malformed phone number (short length, invalid chars) rejected with HTTP 400
  - Checkout attempt on empty cart rejected with HTTP 400
  - Non-existent order retrieval rejected with HTTP 404
  - Status transition on non-existent order rejected with HTTP 404
- **Tier 3: Security & Cross-Feature Isolation**
  - Customer 1 forbidden (HTTP 403) from accessing Customer 2 order history
  - Customer 1 forbidden (HTTP 403) from accessing another customer's order details
  - Non-admin user forbidden (HTTP 403) from updating order status
  - Admin role authorized (HTTP 200) to view any customer's orders and change any status
- **Tier 4: End-to-End Lifecycle Scenario**
  - Seed Cart -> Verify Cart -> Checkout COD -> Verify Cart Cleared -> Seed Cart -> Init Payment -> Checkout Gateway -> Verify Cart Cleared -> Check History -> Admin Status Processing -> Admin Status Shipped -> Admin View All

---

## 5. Deterministic Payment Gateway Contract

To ensure 100% deterministic, offline-capable, and reliable test execution without dependency on third-party live secrets:
- **Sandbox Token Convention**:
  - `razorpayPaymentId` starting with `pay_test_success_` evaluates as verified (`PAID`).
  - `razorpayPaymentId` starting with `pay_test_fail_` evaluates as rejected (`FAILED`).
  - Production mode computes standard HMAC-SHA256(`orderId|paymentId`, `secret`).
- This guarantees automated test runners and evaluators can verify the entire payment lifecycle in any environment.
