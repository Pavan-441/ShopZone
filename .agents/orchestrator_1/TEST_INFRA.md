# E2E Test Infra: ShopZone Order & Checkout System

## Test Philosophy
- Opaque-box, requirement-driven. No dependency on implementation design.
- Methodology: Category-Partition + BVA + Pairwise + Workload Testing.

## Feature Inventory & Test Coverage
| # | Feature | Source | Tier 1 (Coverage) | Tier 2 (Boundary) | Tier 3 (Cross-Feature) | Tier 4 (Workload) |
|---|---------|--------|:-----------------:|:-----------------:|:----------------------:|:-----------------:|
| 1 | Order & OrderItem Entities | R1 | 5 | 5 | ✓ | ✓ |
| 2 | POST /orders & Cart Clearing | R1 | 5 | 5 | ✓ | ✓ |
| 3 | Order History & Details APIs | R1 | 5 | 5 | ✓ | ✓ |
| 4 | Admin Status Transition (PUT) | R1 | 5 | 5 | ✓ | ✓ |
| 5 | Customer Security & Isolation | Acceptance | 5 | 5 | ✓ | ✓ |
| 6 | Payment Gateway (Razorpay/COD) | R2 | 5 | 5 | ✓ | ✓ |
| 7 | Frontend Checkout View | R3 | 5 | 5 | ✓ | ✓ |
| 8 | Frontend My Orders View | R3 | 5 | 5 | ✓ | ✓ |
| 9 | Frontend Admin Orders View | R4 | 5 | 5 | ✓ | ✓ |

## Test Architecture
- Test Runner:
  - Backend API: REST Client (`requests/08-orders.http`) compatible with VS Code / IntelliJ / CLI http clients
  - Unit Tests: JUnit 5 + Mockito in `ShopZone/ShopZone/src/test/java/` (`.\mvnw.cmd test`)
  - Frontend Build & SSR: `npm run build`
- Directory layout:
  - `ShopZone/ShopZone/requests/08-orders.http`
  - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderServiceTest.java`
  - `ShopZone/ShopZone/src/test/java/com/example/ShopZone/OrderControllerTest.java`

## Coverage Thresholds
- Tier 1: Feature Coverage (COD order, Gateway order, Order history, Order details, Admin update, Cart clear)
- Tier 2: Boundary & Corner Cases (Empty address, invalid phone, non-existent order, empty cart checkout, invalid status)
- Tier 3: Security & Cross-Feature (Customer cross-access forbidden 403, customer status update forbidden 403, admin access allowed)
- Tier 4: Real-World E2E Scenario (Full lifecycle: Browse -> Add to Cart -> Verify Cart -> Checkout with Payment -> Verify Cart Cleared -> Check My Orders -> Admin Review & Status Transitions to DELIVERED)
