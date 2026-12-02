# BRIEFING — 2026-09-22T11:38:00Z

## Mission
Investigate ShopZone Spring Boot backend architecture, existing models, controllers, services, security/auth, configuration, and design the complete technical specification for R1 (Order & OrderItem entities and REST APIs) and R2 (Payment Gateway integration).

## 🔒 My Identity
- Archetype: explorer
- Roles: Backend Architecture Explorer
- Working directory: D:\ShopZone Project\.agents\explorer_backend_survey
- Original parent: 681fe28f-d8a8-4978-ab79-0a7ef7bfdc8b
- Milestone: Backend Architecture Survey for Orders & Payments

## 🔒 Key Constraints
- Read-only investigation — do NOT modify project source code
- Files for content delivery (handoff.md, progress.md, briefing.md in own directory)
- Must inspect existing models, repos, services, controllers, DTOs, security, pom.xml, application.properties
- Must deliver comprehensive design for Order/OrderItem JPA entities, endpoints, payment gateway sandbox & verification, COD fallback, security authorization

## Current Parent
- Conversation ID: 681fe28f-d8a8-4978-ab79-0a7ef7bfdc8b
- Updated: not yet

## Investigation State
- **Explored paths**: `ShopZone/ShopZone/pom.xml`, `application.properties`, `database_backup.sql`, all models (`User.java`, `Cart.java`, `CartItem.java`, `Products.java`, `Contact.java`), repositories, controllers (`ShopZoneController.java`), services (`ShopZoneService.java`), DTOs (`com.example.dto`), `SecurityConfig.java`, `crossConfig.java`, Angular routes, guards, `data-service.ts`, test handoff report.
- **Key findings**:
  - Spring Boot 3.5.0 on Java 17, `spring.jpa.hibernate.ddl-auto=update` connects to `shopzone_db`.
  - No JWT library in pom.xml; auth uses plain JSON with BCrypt password encoder and `permitAll()` in SecurityFilterChain.
  - SQL reserved keyword `order` requires `@Table(name = "orders")`.
  - `OrderItem` requires product snapshot fields (`productName`, `productPrice`, `productImageUrl`) to prevent historical price mutation.
  - Cart clearing requires immediate deletion via `cartitemrepo.deleteAll(items)` and `cart.getCartItems().clear()`.
  - Payment gateway design uses Strategy pattern with `RazorpayPaymentService` supporting standard wire format + deterministic sandbox simulation + Java `javax.crypto.Mac` HMAC-SHA256 signature verification (zero external jar/network dependencies).
  - Security authorization enforces customer isolation (`403 Forbidden`) using `X-User-Id` and `X-User-Role` headers.
- **Unexplored areas**: None. Complete technical specification delivered.

## Key Decisions Made
- Chose `@Table(name = "orders")` to prevent MySQL reserved keyword collision.
- Chose standard Java `javax.crypto.Mac` for Razorpay HMAC-SHA256 verification and sandbox token simulation to guarantee 100% offline, deterministic CI/local build testing without third-party SDK JAR bloat.
- Placed all new DTOs in `com.example.dto` to match existing codebase package conventions.
- Preserved backward compatibility for frontend and test suite by making caller identity headers flexible.

## Artifact Index
- D:\ShopZone Project\.agents\explorer_backend_survey\DISPATCH.md — Assignment instructions
- D:\ShopZone Project\.agents\explorer_backend_survey\BRIEFING.md — Working memory
- D:\ShopZone Project\.agents\explorer_backend_survey\progress.md — Liveness & task progress
- D:\ShopZone Project\.agents\explorer_backend_survey\handoff.md — Final investigation & architecture handoff report

