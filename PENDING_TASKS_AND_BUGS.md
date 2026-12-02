# 📋 ShopZone: Pending Tasks, Gaps & Bug Tracker

> **Last Updated:** September 22, 2026  
> **Project Scope:** E-Commerce Platform (Angular 20 Frontend + Spring Boot 3.5 Backend + MySQL Database)  
> **Status:** Phase 1 (Core Store & Order Flow) Complete; Ready for Hardening & Feature Polish.

---

## 📌 Executive Summary

The core shopping flow — including product catalog browsing, user authentication, cart management, checkout with Razorpay sandbox / Cash on Delivery, order persistence with immutable line-item snapshots, and customer order history — has been successfully implemented and verified with **51 passing backend tests** and **clean Angular production builds**.

However, several **critical security vulnerabilities**, **inventory edge-cases**, **missing user experience flows**, and **administrative gaps** remain before the application is production-ready.

---

## 🚨 1. Critical Bugs & Security Vulnerabilities (High Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **Open Endpoints (`permitAll()`)** | 🔴 Critical | Backend: `SecurityConfig.java` | Spring Security currently permits all requests unconditionally. Anyone can invoke administrative and destructive endpoints (`DELETE /products/{id}`, `GET /users`, `PUT /orders/{id}/status`, `GET /contact`) without logging in. |
| **SEC-02** | **No JWT Authentication** | 🔴 Critical | Backend & Frontend | Login returns raw user data rather than a signed JWT token. The Angular app relies on `localStorage.getItem('isLoggedIn')`, which can be trivially faked in browser DevTools to bypass route guards. |
| **SEC-03** | **No Role-Based Authorization (RBAC)** | 🔴 Critical | Backend: Controllers | Endpoints lack `@PreAuthorize("hasRole('ADMIN')")`. Any client sending requests to admin endpoints will succeed because the server does not verify authorization headers. |
| **SEC-04** | **Single Hardcoded/Env Admin** | 🟠 High | Backend: `ShopZoneController.java` | Admin authentication checks against static credentials in `.env` instead of a database-backed `user` table with `role = 'ROLE_ADMIN'`. This prevents multi-admin accounts, password resets, or audit logging. |

---

## 📦 2. Core Business Logic & Data Integrity Gaps (High Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **BIZ-01** | **No Stock / Inventory Tracking** | 🔴 Critical | Backend: `Products.java` & DB | `Products` entity lacks a `stockQuantity` or `inStock` column. Customers can order unlimited units even if the product is out of stock, leading to overselling and negative inventory. |
| **BIZ-02** | **No Stock Decrement on Order** | 🔴 Critical | Backend: `OrderService.java` | When an order is placed (`POST /orders`), quantities are not deducted from available product stock. |
| **BIZ-03** | **Missing Out-of-Stock UI Handling** | 🟠 High | Frontend: `products.ts`, `cart.ts` | The UI has no "Out of Stock" or "Only X Left!" badges. The "Add to Cart" button remains clickable regardless of availability. |
| **BIZ-04** | **Unrestricted Cart Quantity** | 🟡 Medium | Frontend: `cart.ts` & Backend | Customers can increment cart quantities infinitely without validation against warehouse limits. |

---

## 🛍️ 3. Customer Experience & Frontend Features (Medium Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **UX-01** | **Missing Product Details Page** | 🟠 High | Frontend: `app.routes.ts` | Clicking on a product card does not open a dedicated details view (`/products/:id`). Backend already supports `GET /products/{id}`, but the Angular route, template, and controller are missing. |
| **UX-02** | **Non-Reactive Cart Badge** | 🟡 Medium | Frontend: `navbar.ts`, `data-service.ts` | The cart item counter in the navbar does not update in real-time when items are added from the catalog without a route transition or page refresh. Needs a `BehaviorSubject<number>`. |
| **UX-03** | **No Wishlist Feature** | 🟡 Medium | Frontend & Backend | Logged-in customers cannot bookmark or save favorite products for future purchase. |
| **UX-04** | **No Ratings & Reviews System** | 🟡 Medium | Frontend & Backend | Products have no customer feedback mechanism (e.g. 1-5 star ratings and reviews). |
| **UX-05** | **Profile / Account Settings Page** | 🟢 Low | Frontend: New `/profile` | Customers cannot update their personal details (name, delivery address, phone number, password) from a dedicated profile page. |

---

## 👨‍💼 4. Admin Portal Gaps (Medium Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **ADM-01** | **Missing Contact Messages Dashboard** | 🟠 High | Frontend: New `/admin-contacts` | The backend saves customer inquiries to the MySQL `contacts` table via `POST /contact` and provides `GET /contact`, but the admin portal has no screen to read, search, or mark messages as resolved. |
| **ADM-02** | **Product Image File Upload** | 🟡 Medium | Backend & Frontend | Currently, product images are specified by raw external URL strings. There is no file upload mechanism (local storage or S3/Cloudinary) for admins to upload image files directly. |
| **ADM-03** | **Sales & Revenue Dashboard** | 🟢 Low | Frontend: `admin-home.ts` | The admin home only lists users. There are no revenue analytics, top-selling products, or daily order charts. |

---

## 💳 5. Payment Gateway & Production Readiness (Launch Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **PAY-01** | **Sandbox to Live Key Migration** | 🟠 High | `.env` & `environment.ts` | Sandbox test keys (`rzp_test_*`) must be swapped with approved Razorpay Live API keys (`rzp_live_*`) after merchant KYC verification. |
| **PAY-02** | **Razorpay Script Tag in HTML** | 🟡 Medium | Frontend: `index.html` | The official `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>` needs to be added to `index.html` for the popup modal in live mode. |
| **PAY-03** | **Webhook Support for Async Payments** | 🟡 Medium | Backend: `OrderController.java` | If a customer's payment succeeds on Razorpay but their browser disconnects before the return redirect, the order status could stay `PENDING`. An asynchronous webhook endpoint (`POST /orders/razorpay-webhook`) ensures order status is always synced. |

---

## 🛠️ 6. Code Quality, DevOps & Architecture (Housekeeping)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **DEV-01** | **No Root Git Commit & Missing Root `.gitignore`** | 🟠 High | Workspace Root | The Git repository currently has 0 commits (`main` has no commits). Untracked files (`.agents/`, `.vscode/`, `dist/`) need clean ignore rules, and a baseline commit should be created. |
| **DEV-02** | **Product API Method Fragmentation** | 🟡 Medium | Frontend: `admin-products.ts` | `admin-products.ts` calls `http.post`/`http.put`/`http.delete` directly instead of delegating to [data-service.ts](file:///D:/ShopZone%20Project/Angular/ShopZone-Angular/src/app/data-service.ts). All HTTP logic should be centralized. |
| **DEV-03** | **CSS Bundle Size Warnings** | 🟢 Low | Frontend: Angular Build | Angular build outputs warnings that style budgets for `checkout.css` (5.88 kB) and `products.css` (5.63 kB) exceed the default 4 kB warning threshold. |

---

## 📊 7. Recommended Priority Execution Matrix

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: Immediate Safeguards & Data Integrity (Current Focus)                   │
├──────────────────────────────────────────────────────────────────────────────────┤
│ 1. [DEV-01] Create root .gitignore and commit initial baseline to Git.           │
│ 2. [BIZ-01] Add stockQuantity to Products entity & DB schema.                    │
│ 3. [BIZ-02] Enforce stock check and decrement in POST /orders.                   │
│ 4. [BIZ-03] Add "In Stock" / "Out of Stock" badges & disable buttons when 0.     │
├──────────────────────────────────────────────────────────────────────────────────┤
│ PHASE 2: Security & Authentication Hardening                                     │
├──────────────────────────────────────────────────────────────────────────────────┤
│ 5. [SEC-01 to SEC-03] Implement JWT authentication and Spring Security RBAC.     │
│ 6. [SEC-02] Add Angular HTTP Interceptor to attach Authorization Bearer tokens.  │
│ 7. [SEC-04] Migrate Admin credentials into the database User model.             │
├──────────────────────────────────────────────────────────────────────────────────┤
│ PHASE 3: User Experience Polish                                                  │
├──────────────────────────────────────────────────────────────────────────────────┤
│ 8. [UX-01] Build dedicated Product Details Page (/products/:id).                 │
│ 9. [UX-02] Implement reactive BehaviorSubject cart badge in Navbar.              │
│ 10. [ADM-01] Build Admin Inquiries Dashboard (/admin-contacts).                  │
├──────────────────────────────────────────────────────────────────────────────────┤
│ PHASE 4: Extended Features & Production Go-Live                                  │
├──────────────────────────────────────────────────────────────────────────────────┤
│ 11. [PAY-01 & PAY-02] Plug in live Razorpay keys and checkout script.            │
│ 12. [PAY-03] Implement Razorpay Webhook endpoint.                                │
│ 13. [UX-03 & UX-04] Add Wishlist and Product Reviews/Ratings.                   │
└──────────────────────────────────────────────────────────────────────────────────┘
```

---

## 📌 Quick Commands Reference

- **Run Spring Boot Backend:** `cd "D:\ShopZone Project\ShopZone\ShopZone" && .\mvnw.cmd spring-boot:run`
- **Run Angular Frontend:** `cd "D:\ShopZone Project\Angular\ShopZone-Angular" && npm start`
- **Run Backend Tests:** `cd "D:\ShopZone Project\ShopZone\ShopZone" && .\mvnw.cmd test`
- **Run Frontend Build:** `cd "D:\ShopZone Project\Angular\ShopZone-Angular" && npm run build`
