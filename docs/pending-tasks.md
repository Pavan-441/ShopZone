> **Out of date:** this list was written for the earlier Angular and Spring Boot version. The code is now NestJS
> (`shopzone-api`) and React (`shopzone-web`, `online-ordering-system`). Check an item against the code before acting on it.

# 📋 ShopZone: Pending Tasks, Gaps & Bug Tracker

> **Last Updated:** December 2, 2026  
> **Project Scope:** E-Commerce Platform (Angular 20 Frontend + Spring Boot 3.5 Backend + MySQL Database)  
> **Status:** Phase 1 (Core Store & Order Flow) Complete; Ready for Hardening & Feature Polish.

---

## 📌 Executive Summary

The core shopping flow — including product catalog browsing, user authentication, cart management, checkout with Razorpay sandbox / Cash on Delivery, order persistence with immutable line-item snapshots, and customer order history — has been successfully implemented and verified with **51 passing backend tests** and **clean Angular production builds**.

However, several **critical security vulnerabilities**, **inventory edge-cases**, **missing user experience flows**, and **administrative gaps** remain before the application is production-ready.

### ✅ Resolved in the December 2026 UI redesign

The Angular app was rebuilt with a shared design system, a global header/footer, and new pages: product details, wishlist, account, order details with tracking, Help Center, About, Terms, Privacy, 404, and a new admin panel (dashboard, orders, products, customers, messages). This closed **DEV-01, DEV-02, DEV-03, UX-01, UX-02, UX-05, ADM-01, ADM-03**, and **UX-03** in part (the wishlist is stored per user in the browser, not on the server yet).

Bugs fixed along the way:
- `PUT /users/{id}` and `PUT /products/{id}` always failed with HTTP 415 because they bound JPA entities whose JSON back-references Jackson can't deserialize. They now take `UserUpdateDTO` / `ProductDTO`; user updates also reject emails owned by another account.
- Checkout showed and charged a ₹40 delivery fee under ₹500 that the backend never added to the order total. Delivery is now free everywhere, matching what is stored.
- The payment dialog showed the backend's paise amount as rupees (₹3,500 for a ₹35 order).

### ✅ Resolved in the December 2026 checkout and orders update

- **Order cancellation:** customers can cancel from the order page until it ships (COD or paid online), with a reason. Paid orders move to *Refund pending*. Admins see the date and reason.
- **Address book:** addresses are stored on the server (`addresses` table, up to 10 per account, one default). Checkout preselects the default, and customers can add a new one there or manage them in My Account.
- **Checkout:** a single page with no Login step: address, items, payment, and a sticky summary.
- **Guest cart:** shoppers can add to cart without logging in. The cart is kept in the browser, the header Login button is highlighted, and the items move to the account on login or signup.
- **Sessions:** logging in as a customer no longer signs the admin out (and vice versa), which looked like “refresh logs me out” when both were open in two tabs. Logins and logouts now sync across tabs.
- **Admin orders:** the status dropdown showed “Order placed” for every order (the `<select>` value was bound before its options rendered). Delivered and cancelled orders are now final, locked in the UI and rejected by `PUT /orders/{id}/status`.

### 🆕 New items found during the redesign

| ID | Issue / Gap | Severity | Description |
| :--- | :--- | :--- | :--- |
| **SEC-05** | **Stack traces in API errors** | 🟠 High | Spring returns full Java stack traces in error responses (e.g. any 4xx/5xx). Set `server.error.include-stacktrace=never` before going live. |
| **BIZ-05** | **Errors returned as HTTP 200** | 🟡 Medium | Product create/update/delete and user update return failure text with status 200. The frontend checks the text, but the API should use proper status codes. |
| **BIZ-06** | **Products in past orders can’t be deleted** | 🟡 Medium | `order_items.product_id` is a required foreign key, so deleting an ordered product fails. Consider an `active` flag (soft delete) instead. |
| **CNT-01** | **Policy and FAQ text is placeholder** | 🟡 Medium | Help Center answers, Terms and Privacy pages describe sensible defaults (e.g. 48-hour damage reports, 5–7 day refunds). Confirm or replace them with your real policies. |
| **DATA-01** | **“Diary Products” category typo** | 🟢 Low | The category is stored as “Diary Products”; fix it to “Dairy Products” in Admin → Products. |
| **UX-06** | **Wishlist is per browser** | 🟢 Low | Saved addresses are now on the server; the wishlist still has no backend table, so it doesn’t follow the user across devices. |
| **PAY-04** | **Refunds aren’t issued automatically** | 🟠 High | Cancelling a paid order marks it *Refund pending* but doesn’t call the Razorpay refund API. Issue refunds from the Razorpay dashboard until this is automated. |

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
| **UX-01** | **Missing Product Details Page** | 🟠 High | Frontend: `app.routes.ts` | ✅ **Resolved:** `/products/:id` page with gallery, buy box and similar products. ~~Clicking on a product card does not open a dedicated details view (`/products/:id`). Backend already supports `GET /products/{id}`, but the Angular route, template, and controller are missing.~~ |
| **UX-02** | **Non-Reactive Cart Badge** | 🟡 Medium | Frontend: `navbar.ts`, `data-service.ts` | ✅ **Resolved:** Cart badge is backed by a signal-based `CartService` and updates instantly. ~~The cart item counter in the navbar does not update in real-time when items are added from the catalog without a route transition or page refresh. Needs a `BehaviorSubject<number>`.~~ |
| **UX-03** | **No Wishlist Feature** | 🟡 Medium | Frontend & Backend | ✅ **Resolved:** Partially — per-user wishlist stored in the browser (see UX-06). ~~Logged-in customers cannot bookmark or save favorite products for future purchase.~~ |
| **UX-04** | **No Ratings & Reviews System** | 🟡 Medium | Frontend & Backend | Products have no customer feedback mechanism (e.g. 1-5 star ratings and reviews). |
| **UX-05** | **Profile / Account Settings Page** | 🟢 Low | Frontend: New `/profile` | ✅ **Resolved:** `/account` page: edit name/email, change password (verifies the current one), manage saved address. ~~Customers cannot update their personal details (name, delivery address, phone number, password) from a dedicated profile page.~~ |

---

## 👨‍💼 4. Admin Portal Gaps (Medium Priority)

| ID | Issue / Gap | Severity | Location | Description & Impact |
| :--- | :--- | :--- | :--- | :--- |
| **ADM-01** | **Missing Contact Messages Dashboard** | 🟠 High | Frontend: New `/admin-contacts` | ✅ **Resolved:** `/admin/messages` lists inquiries with search and reply-by-email. ~~The backend saves customer inquiries to the MySQL `contacts` table via `POST /contact` and provides `GET /contact`, but the admin portal has no screen to read, search, or mark messages as resolved.~~ |
| **ADM-02** | **Product Image File Upload** | 🟡 Medium | Backend & Frontend | Currently, product images are specified by raw external URL strings. There is no file upload mechanism (local storage or S3/Cloudinary) for admins to upload image files directly. |
| **ADM-03** | **Sales & Revenue Dashboard** | 🟢 Low | Frontend: `admin-home.ts` | ✅ **Resolved:** `/admin` dashboard with revenue, order counts, status breakdown and recent orders. ~~The admin home only lists users. There are no revenue analytics, top-selling products, or daily order charts.~~ |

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
| **DEV-01** | **No Root Git Commit & Missing Root `.gitignore`** | 🟠 High | Workspace Root | ✅ **Resolved:** Repo restructured into `backend/`, `frontend/`, `docs/` with a root `.gitignore`. ~~The Git repository currently has 0 commits (`main` has no commits). Untracked files (`.agents/`, `.vscode/`, `dist/`) need clean ignore rules, and a baseline commit should be created.~~ |
| **DEV-02** | **Product API Method Fragmentation** | 🟡 Medium | Frontend: `admin-products.ts` | ✅ **Resolved:** All HTTP calls go through `core/api.service.ts`. ~~`admin-products.ts` calls `http.post`/`http.put`/`http.delete` directly instead of delegating to [data-service.ts](../frontend/src/app/data-service.ts). All HTTP logic should be centralized.~~ |
| **DEV-03** | **CSS Bundle Size Warnings** | 🟢 Low | Frontend: Angular Build | ✅ **Resolved:** Shared design system keeps every component stylesheet under budget; the build has no warnings. ~~Angular build outputs warnings that style budgets for `checkout.css` (5.88 kB) and `products.css` (5.63 kB) exceed the default 4 kB warning threshold.~~ |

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

- **Run Spring Boot Backend:** `cd backend && .\mvnw.cmd spring-boot:run`
- **Run Angular Frontend:** `cd frontend && npm start`
- **Run Backend Tests:** `cd backend && .\mvnw.cmd test`
- **Run Frontend Build:** `cd frontend && npm run build`
- **Run Frontend Tests:** `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless`
