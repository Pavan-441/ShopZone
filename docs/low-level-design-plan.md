# ShopZone — Low-Level Design (LLD) & Development Plan

> **Architecture Goal:** Evolve ShopZone from a single-store B2C storefront into a **unified Omnichannel Commerce + Smart Retail/Wholesale ERP** — taking domain inspiration from **Marg ERP** (inventory batches, purchases, POS billing, GST compliance, party ledgers, MIS) while introducing modern, web-native **unique capabilities** (unified B2C + POS + B2B stock, automated FEFO Expiry-Rescue clearance, velocity-driven Smart Reorder Copilot, real-time batch margin analytics, digital customer Khata, and verifiable QR invoices).
>
> **Current Codebase Baseline:** Spring Boot 3.5.0 (Java 17, Spring Data JPA, MySQL 8) in [backend/](../backend/) + Angular 20 (standalone, signals, SSR) in [frontend/](../frontend/).

---

## 1. System Scope: Marg Reference vs. Unique ShopZone Differentiators

### 1.1 Capabilities Adopted (Marg ERP Reference)
1. **Batch-Level Inventory & Expiry Management:** Multi-batch stock per product with `batchNumber`, `mfgDate`, `expiryDate`, `purchaseRate`, `mrp`, `sellingPrice`, `wholesalePrice`, and warehouse/rack location.
2. **Supplier & Inward Purchase Lifecycle:** Vendor master (with GSTIN & credit terms), Purchase Orders (PO), Purchase Bills / Goods Receipt Notes (GRN), and Purchase Returns / Expiry-Breakage Claims.
3. **Fast Counter POS Billing:** Keyboard-driven billing grid, barcode/SKU scan lookup, walk-in or existing customer selection, hold/recall draft bills, and thermal/A4 invoice printing.
4. **GST & Tax Engine:** HSN codes, per-item GST slabs (`0%`, `5%`, `12%`, `18%`, `28%`), intra-state (`CGST + SGST`) vs. inter-state (`IGST`) automatic calculation, and GSTR-1 / GSTR-3B export summaries.
5. **Party Ledgers & Credit Control:** Customer & Supplier double-entry-style transaction ledgers, opening/closing balances, credit limits, partial payments, and aging dues.
6. **Multi-Tier Pricing & Schemes:** Retail vs. Wholesale/B2B pricing, quantity slab deals, and promo/coupon discounts.
7. **MIS & Audit Reports:** Stock valuation, low-stock, expiry/dead-stock, sales/purchase registers, and item-wise profitability.

### 1.2 Unique ShopZone Differentiators (Beyond Marg ERP)
1. **True Single-Ledger Omnichannel Engine:** One atomic `product_batches` inventory serves **Online B2C**, **In-Store POS**, and **B2B Wholesale Buyers** simultaneously—eliminating manual sync bridges and double-selling.
2. **FEFO Auto-Allocation + Expiry-Rescue Engine:**
   - Every online order and POS bill automatically allocates stock using **FEFO (First-Expired, First-Out)** via pessimistic DB row locking.
   - Configurable **Expiry-Rescue Rules** (e.g., 30 days → 10% off, 15 days → 25% off, 7 days → 40% off) automatically surface near-expiry stock in a *"Fresh Deals / Clearance"* storefront rail—converting potential dead-stock loss into cash flow.
3. **Smart Reorder & Margin Copilot:** Computes rolling 7/30-day sales velocity, `daysOfStockLeft`, and reorder suggestions grouped by preferred supplier so admins can generate a **1-click Draft Purchase Order**.
4. **Live Unit Economics & Batch-Level Profit Tracking:** Stores `costPriceSnapshot` on every `order_items` and `pos_bill_items` row at sale time, enabling true **Gross Profit & Margin %** per item, bill, category, and channel.
5. **Hybrid Cash/UPI/Khata Split Checkout & Self-Service Credit Repayment:** POS supports split tenders (`Cash + UPI + Store Credit`), and verified customers can view their **Khata statement** online and pay dues via Razorpay.
6. **Self-Service Post-Delivery Returns & RMA:** Customers can initiate returns/replacements from `/orders/:id` with reason + photo URL; admin approval automatically creates a **Credit Note**, restores sellable batch stock (or flags damaged/expired write-off), and triggers refund tracking.
7. **Verifiable QR Digital Invoices:** Every POS receipt and online tax invoice embeds a signed verification code (`invoiceNumber` + verification token) linking to a public read-only digital bill view.

---

## 2. Target Architecture & Bounded Contexts

```mermaid
flowchart LR
    subgraph Clients["Angular 20 Clients"]
        B2C["B2C Storefront"]
        B2B["B2B Trade Portal"]
        POS["Web POS Terminal"]
        ADM["ERP Admin Console"]
    end

    subgraph Security["Security Layer (Spring Security + JWT)"]
        JWT["JwtAuthFilter & RBAC (@PreAuthorize)"]
        ERR["GlobalExceptionHandler (@RestControllerAdvice)"]
    end

    subgraph Modules["Spring Boot Modular Services"]
        AUTH["Auth & Users"]
        CAT["Catalog & Pricing"]
        INV["Batch Inventory & FEFO"]
        PUR["Suppliers & Purchases"]
        ORD["Online Orders & RMA"]
        BIL["POS Billing & Shifts"]
        TAX["GST Tax & Invoice Engine"]
        LED["Ledgers, Khata & Payments"]
        RPT["Analytics & Copilot"]
    end

    DB[("MySQL 8 (shopzone_db)")]

    Clients --> Security
    Security --> Modules
    Modules --> DB
```

### 2.1 Backend Package Structure (`com.shopzone`)
Keep existing package root `com.shopzone` and organize cleanly as features grow:
* `com.shopzone.security` — `JwtService`, `JwtAuthenticationFilter`, `UserPrincipal`, `SecurityConfig` (replacing `permitAll()`).
* `com.shopzone.exception` — Existing exceptions + `ConflictException`, `InsufficientStockException`, `GlobalExceptionHandler` (`@RestControllerAdvice`).
* `com.shopzone.model` — Existing entities (extended safely) + new ERP entities and enums.
* `com.shopzone.dto` — Request/Response records & DTOs with Bean Validation (`@Valid`).
* `com.shopzone.repository` — Spring Data JPA repositories with `@Lock(LockModeType.PESSIMISTIC_WRITE)` queries for batch stock and invoice sequences.
* `com.shopzone.service` — Modular business services (`InventoryService`, `PricingService`, `GstCalculatorService`, `PurchaseService`, `PosBillingService`, `LedgerService`, `ReturnService`, `CopilotAnalyticsService`, `AuditService`).
* `com.shopzone.controller` — Domain REST controllers (`AuthController`, `ProductController`, `InventoryController`, `SupplierController`, `PurchaseController`, `PosController`, `LedgerController`, `ReturnController`, `AnalyticsController`, alongside refactored `OrderController`, `AddressController`).

---

## 3. Database Schema & Entity Low-Level Design (MySQL 8)

> **Migration & Backward-Compatibility Strategy:** Use `Flyway` (added to `pom.xml` with `spring.flyway.baseline-on-migrate=true`) or ordered SQL scripts in `database/migrations/` so existing `shopzone_db` rows (19 products, 10 users, orders, addresses) migrate cleanly without data loss. All new columns on existing tables must either be nullable or have safe defaults.

### 3.1 Entity-Relationship Overview

```mermaid
erDiagram
    user ||--o{ addresses : has
    user ||--o{ orders : places
    user ||--o{ party_ledgers : "has khata"
    user ||--o{ return_requests : initiates

    products ||--o{ product_batches : "stocked in"
    products ||--o{ stock_movements : tracks
    products ||--o{ scheme_rules : "eligible for"

    suppliers ||--o{ purchase_orders : receives
    suppliers ||--o{ purchase_bills : bills
    suppliers ||--o{ party_ledgers : "payable ledger"

    purchase_orders ||--o{ purchase_order_items : contains
    purchase_bills ||--o{ purchase_bill_items : contains
    purchase_bill_items ||--o| product_batches : "creates/updates"

    orders ||--o{ order_items : contains
    orders ||--o{ return_requests : "may have"
    order_items ||--o{ order_item_batch_allocations : "allocated from"
    product_batches ||--o{ order_item_batch_allocations : fulfills

    pos_shifts ||--o{ pos_bills : groups
    pos_bills ||--o{ pos_bill_items : contains
    pos_bill_items ||--o| product_batches : "deducted from"
```

### 3.2 Extensions to Existing Tables

#### A. `user` (Ref: [User.java](../backend/src/main/java/com/shopzone/model/User.java))
Add RBAC, B2B/Khata profile, and audit fields:
* `role` (`VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER'`) — Enum `Role`: `CUSTOMER`, `B2B_BUYER`, `CASHIER`, `WAREHOUSE`, `MANAGER`, `ADMIN`.
* `phone` (`VARCHAR(15) UNIQUE NULL`)
* `active` (`BOOLEAN NOT NULL DEFAULT TRUE`)
* `gstin` (`VARCHAR(15) NULL`) — For B2B wholesale buyers / GST billing.
* `business_name` (`VARCHAR(150) NULL`)
* `state_code` (`VARCHAR(2) NULL DEFAULT '36'`) — Used to determine CGST+SGST vs. IGST.
* `credit_limit` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`) — Approved Khata/credit limit.
* `current_balance` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`) — Positive = customer owes store.
* `loyalty_points` (`INT NOT NULL DEFAULT 0`)
* `created_at` (`DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`)
* **Admin Migration:** Seed an `ADMIN` user into `user` on startup from `.env` (`ADMIN_EMAIL` / BCrypt-hashed `ADMIN_PASSWORD`) if missing, eliminating `.env`-only runtime auth (`SEC-04`).

#### B. `Products` (Ref: [Product.java](../backend/src/main/java/com/shopzone/model/Product.java))
Add ERP catalog, tax, unit, and soft-delete fields:
* `sku` (`VARCHAR(50) UNIQUE NULL`) — Backfilled as `SZ-{id}` for existing items.
* `barcode` (`VARCHAR(64) UNIQUE NULL`) — EAN-13 / UPC / internal barcode.
* `brand` (`VARCHAR(80) NULL`)
* `unit` (`VARCHAR(20) NOT NULL DEFAULT 'PCS'`) — `PCS`, `BOX`, `KG`, `G`, `L`, `ML`, `STRIP`, `PACK`.
* `pack_size` (`INT NOT NULL DEFAULT 1`) — Units per wholesale pack/box.
* `hsn_code` (`VARCHAR(12) NULL`)
* `gst_rate` (`DECIMAL(5,2) NOT NULL DEFAULT 0.00`) — `0`, `5`, `12`, `18`, `28`.
* `tax_inclusive` (`BOOLEAN NOT NULL DEFAULT TRUE`) — Indian retail MRP is tax-inclusive; B2B can toggle exclusive.
* `mrp` (`DECIMAL(10,2) NULL`) — Backfilled to `price` if null.
* `wholesale_price` (`DECIMAL(10,2) NULL`)
* `min_b2b_qty` (`INT NOT NULL DEFAULT 1`)
* `reorder_level` (`INT NOT NULL DEFAULT 10`)
* `preferred_supplier_id` (`BIGINT NULL FK -> suppliers.id`)
* `active` (`BOOLEAN NOT NULL DEFAULT TRUE`) — Soft delete (`BIZ-06`).
* `track_expiry` (`BOOLEAN NOT NULL DEFAULT FALSE`)
* `created_at` (`DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`)
* `updated_at` (`DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`)
* *Note:* Keep `price` synced with default selling price (or computed from active default batch) so existing B2C flows remain 100% compatible.

#### C. `orders` & `order_items` (Ref: [Order.java](../backend/src/main/java/com/shopzone/model/Order.java), [OrderItem.java](../backend/src/main/java/com/shopzone/model/OrderItem.java))
Extend `orders`:
* `order_number` (`VARCHAR(30) UNIQUE NULL`) — Sequential tax invoice/order number e.g. `ORD-2026-00001`.
* `channel` (`VARCHAR(20) NOT NULL DEFAULT 'B2C'`) — `B2C`, `B2B`.
* `address_id` (`BIGINT NULL FK -> addresses.id`) — Optional link alongside `shipping_address` snapshot.
* `subtotal_amount` (`DECIMAL(12,2) NULL`) — Taxable value before tax.
* `discount_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `coupon_code` (`VARCHAR(40) NULL`)
* `cgst_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `sgst_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `igst_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `round_off` (`DECIMAL(5,2) NOT NULL DEFAULT 0.00`)
* `buyer_gstin` (`VARCHAR(15) NULL`)
* `place_of_supply_state_code` (`VARCHAR(2) NULL DEFAULT '36'`)
* `verification_hash` (`VARCHAR(64) NULL`) — For QR invoice authenticity.

Extend `order_items`:
* `hsn_code` (`VARCHAR(12) NULL`)
* `gst_rate` (`DECIMAL(5,2) NOT NULL DEFAULT 0.00`)
* `taxable_amount` (`DECIMAL(12,2) NULL`)
* `tax_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `discount_amount` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `cost_price_snapshot` (`DECIMAL(12,2) NULL`) — Weighted average batch cost at checkout for live margin reporting.

### 3.3 New Tables

#### 1) `store_settings` (Single-row / Multi-branch configuration)
* `id` (`BIGINT PK`)
* `store_name`, `legal_name`, `gstin` (`VARCHAR(15)`), `state_code` (`VARCHAR(2)`), `address`, `phone`, `email`
* `invoice_prefix` (`VARCHAR(16)`), `pos_prefix` (`VARCHAR(16)`), `next_invoice_seq` (`BIGINT`)
* `expiry_rescue_rules_json` (`JSON` — e.g. `[{"daysLeft":30,"discountPct":10},{"daysLeft":15,"discountPct":25},{"daysLeft":7,"discountPct":40}]`)
* `low_stock_alert_enabled` (`BOOLEAN`)

#### 2) `product_batches` (Core Inventory Ledger)
* `id` (`BIGINT PK AI`)
* `product_id` (`BIGINT NOT NULL FK -> Products.id`)
* `batch_number` (`VARCHAR(50) NOT NULL`) — Default `'OPENING'` for legacy/non-batch items.
* `mfg_date` (`DATE NULL`)
* `expiry_date` (`DATE NULL`)
* `rack_location` (`VARCHAR(40) NULL`)
* `purchase_rate` (`DECIMAL(10,2) NOT NULL`) — Landed cost per unit.
* `mrp` (`DECIMAL(10,2) NOT NULL`)
* `selling_price` (`DECIMAL(10,2) NOT NULL`)
* `wholesale_price` (`DECIMAL(10,2) NULL`)
* `initial_qty` (`INT NOT NULL`)
* `available_qty` (`INT NOT NULL`) — Check constraint `available_qty >= 0`.
* `reserved_qty` (`INT NOT NULL DEFAULT 0`) — Optional short-hold during payment gateway step.
* `is_clearance` (`BOOLEAN NOT NULL DEFAULT FALSE`)
* `clearance_discount_pct` (`DECIMAL(5,2) NOT NULL DEFAULT 0.00`)
* `status` (`VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'`) — `ACTIVE`, `EXPIRED`, `QUARANTINE`, `DEPLETED`.
* `created_at` (`DATETIME NOT NULL`)
* **Unique Index:** `(product_id, batch_number)`
* **Composite Index:** `(product_id, status, expiry_date, available_qty)` for fast FEFO allocation.

#### 3) `order_item_batch_allocations`
* `id` (`BIGINT PK AI`)
* `order_item_id` (`BIGINT NOT NULL FK -> order_items.id`)
* `batch_id` (`BIGINT NOT NULL FK -> product_batches.id`)
* `quantity` (`INT NOT NULL`)
* `unit_cost` (`DECIMAL(10,2) NOT NULL`)
*(Enables exact batch restoration on order cancellation or return!)*

#### 4) `stock_movements` (Immutable Stock Audit Ledger)
* `id` (`BIGINT PK AI`)
* `product_id` (`BIGINT NOT NULL FK -> Products.id`)
* `batch_id` (`BIGINT NULL FK -> product_batches.id`)
* `movement_type` (`VARCHAR(30) NOT NULL`) — `OPENING`, `PURCHASE_IN`, `ONLINE_SALE`, `POS_SALE`, `ORDER_CANCEL_RESTORE`, `CUSTOMER_RETURN`, `PURCHASE_RETURN`, `DAMAGE_EXPIRED_WRITEOFF`, `MANUAL_ADJUSTMENT`
* `qty_delta` (`INT NOT NULL`) — `+` inward, `-` outward
* `balance_after` (`INT NOT NULL`)
* `reference_type` (`VARCHAR(30)`) — `ORDER`, `POS_BILL`, `PURCHASE_BILL`, `RETURN`, `ADJUSTMENT`
* `reference_id` (`BIGINT NULL`)
* `notes` (`VARCHAR(300) NULL`)
* `performed_by` (`BIGINT NULL FK -> user.id`)
* `created_at` (`DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`)

#### 5) `suppliers`
* `id` (`BIGINT PK AI`)
* `name` (`VARCHAR(150) NOT NULL`)
* `contact_person` (`VARCHAR(100) NULL`)
* `phone` (`VARCHAR(15) NOT NULL`)
* `email` (`VARCHAR(120) NULL`)
* `gstin` (`VARCHAR(15) NULL`)
* `state_code` (`VARCHAR(2) NOT NULL DEFAULT '36'`)
* `address` (`VARCHAR(400) NULL`)
* `payment_terms_days` (`INT NOT NULL DEFAULT 30`)
* `current_payable` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`)
* `active` (`BOOLEAN NOT NULL DEFAULT TRUE`)
* `created_at` (`DATETIME NOT NULL`)

#### 6) `purchase_orders` & `purchase_order_items`
* `purchase_orders`: `id`, `po_number` (`UNIQUE`), `supplier_id`, `status` (`DRAFT`, `SENT`, `PARTIAL`, `RECEIVED`, `CANCELLED`), `expected_date`, `notes`, `total_estimated`, `created_by`, `created_at`.
* `purchase_order_items`: `id`, `purchase_order_id`, `product_id`, `ordered_qty`, `received_qty`, `expected_rate`.

#### 7) `purchase_bills` & `purchase_bill_items` (Inward Stock + Supplier Invoice)
* `purchase_bills`: `id`, `bill_number` (`UNIQUE`), `supplier_bill_no`, `supplier_id`, `purchase_order_id` (`NULL`), `bill_date`, `due_date`, `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `discount_amount`, `total_amount`, `paid_amount`, `payment_status` (`UNPAID`, `PARTIAL`, `PAID`), `created_by`, `created_at`.
* `purchase_bill_items`: `id`, `purchase_bill_id`, `product_id`, `batch_id`, `batch_number`, `mfg_date`, `expiry_date`, `qty`, `free_qty` (`INT DEFAULT 0` — Marg-style scheme bonus units!), `purchase_rate`, `mrp`, `selling_price`, `gst_rate`, `tax_amount`, `line_total`.

#### 8) `pos_shifts`, `pos_bills`, `pos_bill_items`, `pos_payments`
* `pos_shifts`: `id`, `cashier_id` (`FK -> user.id`), `opened_at`, `closed_at`, `opening_cash`, `expected_cash`, `actual_cash`, `variance`, `status` (`OPEN`, `CLOSED`), `notes`.
* `pos_bills`: `id`, `bill_number` (`UNIQUE`, e.g. `POS-2026-00001`), `shift_id`, `customer_id` (`NULL` for walk-in), `customer_name`, `customer_phone`, `buyer_gstin`, `status` (`HELD`, `COMPLETED`, `VOIDED`, `RETURNED`), `subtotal`, `discount_amount`, `cgst_amount`, `sgst_amount`, `igst_amount`, `round_off`, `total_amount`, `total_cost`, `verification_hash`, `created_at`.
* `pos_bill_items`: `id`, `pos_bill_id`, `product_id`, `batch_id`, `product_name`, `hsn_code`, `qty`, `mrp`, `unit_price`, `discount_amount`, `gst_rate`, `tax_amount`, `line_total`, `unit_cost`.
* `pos_payments`: `id`, `pos_bill_id`, `method` (`CASH`, `UPI`, `CARD`, `KHATA_CREDIT`, `LOYALTY`), `amount`, `reference_no`, `paid_at`. *(Supports split payments on a single bill!)*

#### 9) `coupons` & `scheme_rules`
* `coupons`: `id`, `code` (`UNIQUE`), `type` (`PERCENT`, `FLAT`), `value`, `min_order_amount`, `max_discount`, `valid_from`, `valid_to`, `usage_limit`, `used_count`, `channel` (`ALL`, `B2C`, `POS`, `B2B`), `active`.
* `scheme_rules`: `id`, `name`, `product_id` (`NULL` for category-wide), `category` (`NULL`), `rule_type` (`BUY_X_GET_Y`, `QTY_SLAB_DISCOUNT`), `min_qty`, `free_qty`, `discount_pct`, `channel`, `valid_from`, `valid_to`, `active`.

#### 10) `party_ledgers` (Unified Customer Khata & Supplier Payables)
* `id` (`BIGINT PK AI`)
* `party_type` (`VARCHAR(20) NOT NULL`) — `CUSTOMER`, `SUPPLIER`
* `party_id` (`BIGINT NOT NULL`) — `user.id` or `suppliers.id`
* `entry_type` (`VARCHAR(20) NOT NULL`) — `DEBIT`, `CREDIT`
* `amount` (`DECIMAL(12,2) NOT NULL`)
* `balance_after` (`DECIMAL(12,2) NOT NULL`)
* `payment_mode` (`VARCHAR(20) NULL`) — `CASH`, `UPI`, `BANK`, `RAZORPAY`, `CREDIT_NOTE`, `BILL`
* `reference_type` (`VARCHAR(30)`) — `ORDER`, `POS_BILL`, `PURCHASE_BILL`, `PAYMENT_RECEIPT`, `SUPPLIER_PAYMENT`, `RETURN_CREDIT_NOTE`
* `reference_id` (`BIGINT NULL`)
* `notes` (`VARCHAR(300) NULL`)
* `created_by` (`BIGINT NULL`)
* `created_at` (`DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`)

#### 11) `return_requests` & `return_items` (Post-Delivery RMA + Credit Notes)
* `return_requests`: `id`, `return_number` (`UNIQUE`), `order_id` (`NULL`), `pos_bill_id` (`NULL`), `user_id`, `status` (`REQUESTED`, `APPROVED`, `REJECTED`, `COMPLETED`), `reason`, `resolution` (`REFUND_RAZORPAY`, `REFUND_KHATA`, `REPLACEMENT`), `refund_amount`, `credit_note_no`, `reviewed_by`, `created_at`, `resolved_at`.
* `return_items`: `id`, `return_request_id`, `product_id`, `batch_id`, `qty`, `condition` (`SEALED_RESELLABLE`, `DAMAGED`, `EXPIRED`), `refund_line_amount`.

#### 12) `audit_logs` & `wishlist_items`
* `audit_logs`: `id`, `actor_id`, `actor_role`, `action` (`PRICE_CHANGE`, `STOCK_ADJUST`, `ORDER_STATUS`, `CREDIT_LIMIT_UPDATE`, `ROLE_CHANGE`, `BILL_VOID`), `entity_type`, `entity_id`, `before_json`, `after_json`, `created_at`.
* `wishlist_items`: `id`, `user_id`, `product_id`, `created_at` (resolves `UX-06` by moving wishlist to DB!).

---

## 4. Core Algorithms & Business Logic Specifications

### 4.1 FEFO Batch Allocation & Concurrency Control (`InventoryService`)
When an Online Order (`POST /orders`) or POS Bill (`POST /pos/bills`) commits:
1. Sort requested line items by `productId` ascending (prevents DB deadlocks across concurrent checkouts).
2. For each line item:
   - Query `product_batches` with **`PESSIMISTIC_WRITE`** lock:
     `WHERE product_id = :pid AND status = 'ACTIVE' AND available_qty > 0 AND (expiry_date IS NULL OR expiry_date > CURRENT_DATE) ORDER BY expiry_date ASC NULLS LAST, id ASC`
   - If total `available_qty` across valid batches `< requestedQty`, throw `InsufficientStockException` (`409 Conflict`) naming the product and available count.
   - Deduct sequentially across batches (`alloc = Math.min(remaining, batch.availableQty)`), creating `order_item_batch_allocations` / `pos_bill_items` and a `stock_movements` row (`-alloc`), marking batch `DEPLETED` if `available_qty == 0`.
   - Compute weighted average `costPriceSnapshot = sum(alloc * batch.purchaseRate) / requestedQty`.
3. **Cancellation / Return Restoration:**
   - Pre-shipment cancel looks up `order_item_batch_allocations`, increments `batch.available_qty`, resets `DEPLETED -> ACTIVE` if needed, and logs `ORDER_CANCEL_RESTORE` (`+alloc`).
   - Post-delivery return checks `condition`: `SEALED_RESELLABLE` restores to the original `batch_id` (if not expired); `DAMAGED` or `EXPIRED` logs `DAMAGE_EXPIRED_WRITEOFF` without returning to sellable stock.

### 4.2 Dynamic Pricing, Schemes & GST Engine (`PricingService` + `GstCalculatorService`)
For every line item `(product, batch, qty, channel, buyer)`:
1. **Base Unit Rate Selection:**
   - If `channel == 'B2B'` and `qty >= product.minB2bQty` and `batch.wholesalePrice != null` → `wholesalePrice`.
   - Else → `batch.sellingPrice` (or `product.price`).
2. **Expiry-Rescue Clearance Override:**
   - If `batch.isClearance` (or `daysUntilExpiry <= rule.daysLeft`), apply `max(schemeDiscount, clearanceDiscountPct)` and tag item `clearanceApplied = true`.
3. **Scheme / Slab Evaluation:**
   - Apply active `scheme_rules` (`BUY_X_GET_Y`: the free units are among those in the cart or bill, so "buy 2 get 1" charges 2 of 3; `QTY_SLAB_DISCOUNT` applies % off). Offers do not add up: the best one per line wins.
   - _Decision 2026-12-22:_ khata is a counter-only feature with no credit limit; online orders cannot use it.
4. **Coupon Evaluation (Order-level):**
   - Validate `active`, date window, `usage_limit`, `min_order_amount`, and `channel`, then distribute discount proportionally across taxable lines so GST is calculated on the post-discount taxable value (GST compliant!).
5. **GST Split Calculation (`GstCalculatorService`):**
   - If `product.taxInclusive == true`:
     `lineGross = (unitRate * qty) - lineDiscount`
     `taxableAmount = round2(lineGross / (1 + gstRate / 100))`
     `totalTax = round2(lineGross - taxableAmount)`
   - If `product.taxInclusive == false` (typical B2B exclusive quote):
     `taxableAmount = round2((unitRate * qty) - lineDiscount)`
     `totalTax = round2(taxableAmount * gstRate / 100)`
   - **Intra-state vs. Inter-state:** Compare `store_settings.state_code` vs. `place_of_supply_state_code`:
     - Same state → `cgst = round2(totalTax / 2)`, `sgst = totalTax - cgst`, `igst = 0`.
     - Different state → `cgst = 0`, `sgst = 0`, `igst = totalTax`.
   - **Invoice Rounding:** `grandTotal = Math.round(sum(taxable + tax))`, `roundOff = grandTotal - rawTotal`.

### 4.3 Expiry-Rescue & Smart Reorder Copilot (`CopilotAnalyticsService`)
1. **Scheduled Nightly Job (`@Scheduled(cron = "0 0 2 * * *")`) + On-Demand Trigger:**
   - Marks batches with `expiry_date <= CURRENT_DATE` as `status = 'EXPIRED'` and removes them from sellable storefront stock.
   - Evaluates active batches against `store_settings.expiry_rescue_rules_json`: sets `is_clearance = true` and `clearance_discount_pct` for near-expiry batches.
2. **Reorder Velocity Algorithm:**
   - `avgDailySales = totalUnitsSoldLast30Days / 30.0` (combining `ONLINE_SALE` + `POS_SALE` from `stock_movements`).
   - `daysLeft = totalAvailableStock / max(avgDailySales, 0.01)`.
   - Flag `NEEDS_REORDER` when `totalAvailableStock <= reorderLevel` OR `daysLeft <= 7`.
   - `suggestedOrderQty = ceil(avgDailySales * 14) - totalAvailableStock` (target 14-day cover, rounded up to `product.packSize`).
   - Group suggestions by `preferredSupplier` for **1-click Draft PO generation**.

### 4.4 State Machines

```mermaid
stateDiagram-v2
    [*] --> PENDING : Checkout Placed
    PENDING --> PROCESSING : Admin Confirms
    PROCESSING --> SHIPPED : Dispatched
    SHIPPED --> DELIVERED : Delivered (COD -> PAID)
    PENDING --> CANCELLED : Customer / Admin Cancel
    PROCESSING --> CANCELLED : Customer / Admin Cancel
    DELIVERED --> RETURN_REQUESTED : Customer RMA
    RETURN_REQUESTED --> RETURN_APPROVED : Admin Inspects
    RETURN_APPROVED --> REFUNDED_OR_REPLACED : Credit Note + Stock Reconciled
```

```mermaid
stateDiagram-v2
    [*] --> DRAFT : PO Created (Manual / Copilot)
    DRAFT --> SENT : Sent to Supplier
    SENT --> PARTIAL : Partial GRN Received
    SENT --> RECEIVED : Full GRN Posted
    PARTIAL --> RECEIVED : Remaining GRN Posted
    DRAFT --> CANCELLED : Cancelled
```

---

## 5. Security, Auth & API Standards (Closing `SEC-01`..`SEC-05`, `BIZ-05`)

### 5.1 JWT + Spring Security RBAC
* **Dependencies:** Add `io.jsonwebtoken:jjwt-api`, `jjwt-impl`, `jjwt-jackson` (`0.12.x`) and `spring-boot-starter-validation` (already present).
* **Auth Flow:**
  * `POST /api/v1/auth/login` (and `/login` compat alias) & `POST /api/v1/auth/register` return `{ accessToken, refreshToken, expiresIn, user: { id, name, email, role, businessName, creditLimit, currentBalance } }`.
  * `JwtAuthenticationFilter` parses `Authorization: Bearer <token>` and populates `SecurityContextHolder` with `ROLE_<role>` and `userId` principal—**never trusting client-supplied `X-User-Id` or `X-User-Role` headers**.
* **Endpoint RBAC Matrix:**
  * **Public (`permitAll`):** `GET /products/**`, `GET /deals/clearance`, `GET /invoices/verify/**`, `POST /auth/**`, `POST /contact`.
  * **Customer / B2B (`hasAnyRole('CUSTOMER','B2B_BUYER','ADMIN','MANAGER')`):** `/cart/**`, `/orders/**`, `/users/{id}/addresses/**`, `/wishlist/**`, `/returns/**`, `/khata/my/**`.
  * **POS Cashier (`hasAnyRole('CASHIER','MANAGER','ADMIN')`):** `/pos/**`, `GET /products/lookup`.
  * **Warehouse / Inventory (`hasAnyRole('WAREHOUSE','MANAGER','ADMIN')`):** `/inventory/**`, `/purchases/**`, `/suppliers/**`.
  * **Admin / Manager (`hasAnyRole('MANAGER','ADMIN')`):** `/analytics/**`, `/admin/**`, `/settings/**`, `/users/**`, `POST/PUT/DELETE /products/**`, `/coupons/**`, `/schemes/**`.

### 5.2 Unified Error Contract (`GlobalExceptionHandler`)
Replace string-returning HTTP 200 error endpoints (`BIZ-05`) and stack-trace leaks (`SEC-05`) with:
* `server.error.include-stacktrace=never` in `application.properties`.
* `@RestControllerAdvice` returning standard payload `{ "timestamp", "status", "error", "message", "fieldErrors" }`:
  * `400 Bad Request` (`BadRequestException`, `MethodArgumentNotValidException`)
  * `401 Unauthorized` (`InvalidCredentialException`)
  * `403 Forbidden` (`AccessDeniedException`)
  * `404 Not Found` (`ResourceNotFoundException`)
  * `409 Conflict` (`InsufficientStockException`, `UserAlreadyExistsException`, optimistic/constraint violations)

---

## 6. REST API Specification (Complete Contract)

| Domain | Method & Endpoint | Purpose | Auth Role |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` | JWT auth + role-aware session | Public |
| **Catalog & Deals** | `GET /products`, `GET /products/{id}`, `GET /products/lookup?code=` | Catalog + barcode/SKU lookup + live stock/clearance price | Public |
| | `POST /products`, `PUT /products/{id}`, `DELETE /products/{id}` | Create, update (tax/HSN/MRP/wholesale), soft-delete (`active=false`) | Admin/Manager |
| | `GET /deals/clearance` | Expiry-Rescue discounted items rail | Public |
| **Inventory** | `GET /inventory/batches?productId=&status=`, `POST /inventory/adjust` | View batches, manual stock adjustment + audit log | Warehouse+ |
| | `GET /inventory/movements?productId=`, `GET /inventory/alerts` | Stock ledger, low-stock & expiring-soon alerts | Warehouse+ |
| **Suppliers & PO** | `GET/POST/PUT /suppliers`, `GET /suppliers/{id}/ledger` | Vendor CRUD & payable ledger | Warehouse+ |
| | `GET/POST /purchases/orders`, `POST /purchases/orders/{id}/receive` | Create PO (or from Copilot) & convert to GRN/Purchase Bill | Warehouse+ |
| | `GET/POST /purchases/bills`, `POST /purchases/bills/{id}/payments` | Post direct supplier bill (creates batches) & record payments | Warehouse+ |
| **POS Billing** | `POST /pos/shifts/open`, `POST /pos/shifts/close`, `GET /pos/shifts/current` | Cash drawer shift open/close & variance reconciliation | Cashier+ |
| | `POST /pos/bills`, `PUT /pos/bills/{id}/hold`, `POST /pos/bills/{id}/void` | Complete split-tender POS bill, hold/recall draft, or void (restores stock) | Cashier+ |
| | `GET /pos/bills`, `GET /pos/bills/{id}` | Shift/day POS bills & receipt data | Cashier+ |
| **Orders & RMA** | `POST /orders`, `POST /orders/{id}/cancel`, `PUT /orders/{id}/status` | FEFO stock allocation, GST invoice calc, cancel/restore | Customer / Admin |
| | `POST /orders/{id}/returns`, `GET /returns`, `PUT /returns/{id}/review` | Customer RMA request, admin approve/reject, credit note & stock restore | Customer / Admin |
| | `POST /payments/razorpay-webhook` | Async HMAC-verified Razorpay webhook (`PAY-03`) | Webhook Sig |
| **Khata & Wishlist** | `GET /khata/my`, `POST /khata/my/pay` | Customer credit statement & Razorpay repayment | Customer / B2B |
| | `GET/POST /admin/khata/{userId}/adjust` | Record offline payment or update credit limit | Manager/Admin |
| | `GET/POST/DELETE /wishlist/{productId}` | Server-persisted wishlist (`UX-06`) | Customer+ |
| **Promos & GST** | `GET/POST/PUT /coupons`, `POST /coupons/validate`, `GET/POST /schemes` | Coupon & slab/BOGO scheme management | Public / Admin |
| | `GET /analytics/copilot`, `GET /analytics/pnl`, `GET /analytics/gst?month=` | Reorder Copilot, batch profit/margin, GSTR-1/3B export JSON/CSV | Manager/Admin |
| | `GET /invoices/verify/{hash}` | Public QR invoice verification endpoint | Public |

---

## 7. Frontend Architecture (Angular 20)

### 7.1 Route Map Extensions ([app.routes.ts](../frontend/src/app/app.routes.ts))
* **Customer Storefront:**
  * `/` (`Home`) — Adds *"Fresh Deals (Expiry Rescue)"* rail and *"In Stock / Only X left / Out of Stock"* badges on `sz-product-card`.
  * `/products/:id` (`ProductDetail`) — Shows live stock, MRP vs. selling price (savings %), GST included note, and wholesale slab hint for `B2B_BUYER`.
  * `/checkout` (`Checkout`) — Adds coupon input, live GST breakdown (`CGST + SGST` or `IGST`), and *"Pay via ShopZone Khata"* option when `creditLimit - currentBalance >= total`.
  * `/orders/:id` (`OrderDetail`) — Shows GST tax invoice with QR verification code + *"Request Return / Replacement"* modal for `DELIVERED` orders.
  * `/account` (`Account`) — Adds **My Khata (Credit Statement & Pay Dues)** tab and **My Returns** list.
  * `/verify-invoice/:hash` (`InvoiceVerify`) — Public QR receipt/invoice verifier page.
* **Admin & ERP Workspace (`/admin/...`, guarded by role-aware `staffGuard`):**
  * `/admin` (`AdminDashboard`) — Upgrades KPIs with **Net Profit & Gross Margin %**, **Expiring Soon Value**, **Low Stock Count**, and **Smart Reorder Copilot** widget.
  * `/admin/pos` (`PosTerminal`) — **Keyboard-first POS counter screen** (`F2` barcode focus, `F4` customer lookup, `F8` hold bill, `F9` checkout/split tender, `Ctrl+P` thermal 80mm / A4 receipt print).
  * `/admin/inventory` (`AdminInventory`) — Batch list, expiry calendar, clearance toggles, manual adjustment modal, and stock movement history.
  * `/admin/purchases` (`AdminPurchases`) — Suppliers, Draft/Active POs (with 1-click *"Generate from Copilot"*), and Purchase Bill/GRN entry form (supports `freeQty` schemes).
  * `/admin/returns` (`AdminReturns`) — Customer RMA approval queue & inspection (Resellable vs. Damaged/Expired).
  * `/admin/khata` (`AdminKhata`) — Customer credit limits, outstanding dues, and supplier payable settlements.
  * `/admin/reports` (`AdminReports`) — Profit & Loss by category/channel, GST summary (GSTR-1/3B CSV export), and dead/slow-moving stock report.
  * `/admin/settings` (`AdminSettings`) — Store GSTIN, state code, invoice prefix, and Expiry-Rescue rule builder.

### 7.2 Frontend Core Services & Interceptor
* `core/auth.interceptor.ts` — Functional `HttpInterceptorFn` attaching `Authorization: Bearer <token>` and handling `401` token refresh/logout cleanly.
* `core/auth.service.ts` — Stores JWT + decoded `role` (`CUSTOMER | B2B_BUYER | CASHIER | WAREHOUSE | MANAGER | ADMIN`), keeping independent storefront vs. ERP staff sessions across tabs.
* `core/pos.service.ts` — Signal-based POS state managing multiple open/held bill tabs, instant local calculation, barcode buffer listener, and offline queue fallback (`IndexedDB`/`localStorage`) if network blips during counter rush.

---

## 8. Phased Development Plan (Milestones M0 – M7)

```mermaid
flowchart LR
    M0["M0: Security, Flyway & Error Hygiene"] --> M1["M1: Batch Inventory, FEFO & Stock UI"]
    M1 --> M2["M2: Suppliers, Purchases & GRN"]
    M1 --> M3["M3: GST Tax Engine, Coupons & Schemes"]
    M2 --> M4["M4: Web POS Terminal & Shifts"]
    M3 --> M4
    M3 --> M5["M5: Returns/RMA, Khata & Razorpay Webhook"]
    M4 --> M6["M6: Unique Copilot, Expiry-Rescue & Reports"]
    M5 --> M6
    M6 --> M7["M7: B2B Trade Mode, Wishlist Sync & Hardening"]
```

### Milestone Details & Acceptance Criteria

| Milestone | Scope & Deliverables | Key Acceptance Criteria |
| :--- | :--- | :--- |
| **M0: Foundation & Security** | Add Flyway migrations; `Role` enum & DB-seeded Admin; JWT auth (`AuthController`, `JwtAuthFilter`, Angular `authInterceptor`); `@RestControllerAdvice` (`SEC-01..05`, `BIZ-05`); `Product.active` soft-delete (`BIZ-06`). | Unauthenticated calls to `/admin/**`, `/orders/**`, `/inventory/**` return `401/403`; zero stack traces in error JSON; existing 70+ backend & 25 frontend tests updated and passing. |
| **M1: Batch Inventory & FEFO** | `product_batches`, `order_item_batch_allocations`, `stock_movements`, `sku`/`barcode`/`unit`/`reorderLevel`; FEFO pessimistic-lock deduction on order & restoration on cancel; Out-of-Stock / "Only X left" badges & cart max-stock cap (`BIZ-01..04`). | Concurrent checkouts cannot drive `available_qty < 0`; cancelling restores exact batch quantities; storefront disables Add-to-Cart when stock = 0. |
| **M2: Suppliers & Purchases** | `suppliers`, `purchase_orders`, `purchase_bills` + GRN posting (creates/updates batches with `purchaseRate`, `mrp`, `expiryDate`, `freeQty`), supplier payable ledger. | Posting a Purchase Bill atomically creates batches, logs `PURCHASE_IN` movements, and updates supplier payable balance. |
| **M3: GST, Coupons & Schemes** | `store_settings`, HSN & GST rates on products/orders, `GstCalculatorService` (CGST+SGST vs. IGST, inclusive/exclusive), `coupons`, `scheme_rules`, printable GST Tax Invoice + QR verification page. | Tax invoice sums match `subtotal + cgst + sgst + igst + roundOff == totalAmount` to the paisa; verification URL validates real invoice hash. |
| **M4: Web POS & Shift Mgmt** | `pos_shifts`, `pos_bills`, `pos_bill_items`, `pos_payments`; `/admin/pos` keyboard-first terminal, barcode scan, hold/recall bills, split payment (`Cash + UPI + Khata`), 80mm thermal/A4 print. | Cashier can complete a multi-item split-tender POS bill in < 5 keystrokes/actions; shift close flags cash variance accurately; POS deducts from shared FEFO batches. |
| **M5: RMA Returns & Khata** | `return_requests`, `party_ledgers`, `POST /payments/razorpay-webhook`; customer self-service RMA + Khata statement/repayment; admin return inspection & credit note issuance. | Approved `SEALED_RESELLABLE` return restores batch stock & credits customer Khata/refund; `DAMAGED` writes off stock without polluting sellable qty. |
| **M6: Copilot & Expiry-Rescue** | Nightly/on-demand Expiry-Rescue clearance engine + storefront *"Fresh Deals"* rail; Smart Reorder Copilot (velocity, days-left, 1-click Draft PO); live Gross Margin & GSTR-1/3B CSV reports. | Near-expiry batches auto-receive clearance badge & discount; Copilot groups low-stock items by supplier into valid Draft POs; P&L matches batch `costPriceSnapshot`. |
| **M7: B2B Mode & Polish** | `B2B_BUYER` wholesale pricing slabs & MOQs; server-backed `wishlist_items` (`UX-06`); product reviews (`UX-04`); audit log viewer & CSV bulk product/opening-stock import. | B2B buyers see wholesale slab rates & can check out on Khata within credit limit; wishlist syncs across browsers. |

---

## 9. Testing & Verification Strategy
* **Backend Unit & Slice Tests (JUnit 5 + Mockito + `@WebMvcTest`):**
  * FEFO multi-batch split allocation, expired-batch exclusion, concurrency/insufficient-stock `409`, and cancellation restoration.
  * GST inclusive vs. exclusive, intra-state vs. inter-state, and coupon-proportioned rounding invariants.
  * JWT/RBAC authorization matrix tests across all 6 roles (`CUSTOMER`, `B2B_BUYER`, `CASHIER`, `WAREHOUSE`, `MANAGER`, `ADMIN`).
* **Integration Tests (`Testcontainers` or MySQL test schema):** Flyway migrations + pessimistic lock race test (`ExecutorService` parallel checkouts).
* **Frontend Unit & Build Checks:** Angular Karma/Jasmine specs for `CartService`, `PosService`, `authInterceptor`, and `ng build` zero-warning budget compliance.
