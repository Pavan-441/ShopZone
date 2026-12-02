# Reviewer 2 Assignment — Full System Review & Robustness (Milestone M4)

MANDATORY FIRST STEP: Read the user request at:
D:\ShopZone Project\ORIGINAL_REQUEST.md

Read the project specifications and handoffs:
- D:\ShopZone Project\.agents\orchestrator_1\PROJECT.md
- D:\ShopZone Project\TEST_READY.md
- D:\ShopZone Project\.agents\worker_backend_m1\handoff.md
- D:\ShopZone Project\.agents\worker_frontend\handoff.md

Your Task:
Conduct an independent review with focus on edge cases, data integrity, error handling, and security:
1. Data Integrity & Concurrency:
   - Does placing an order clear the active cart immediately?
   - What happens if the cart is empty? Does it reject with 400 Bad Request?
   - Are product prices snapshotted in `OrderItem` so catalog price changes don't alter past receipts?
   - Are database transactions atomic (`@Transactional`)?
2. Security & Access Control:
   - Does customer isolation reject cross-user access to `/orders/user/{id}` and `/orders/{orderId}` with 403 Forbidden?
   - Does admin status update reject non-admin requests with 403 Forbidden?
3. Payment Gateway:
   - Does Razorpay HMAC-SHA256 signature verification correctly check authenticity?
   - Does the sandbox simulator work offline with deterministic mock tokens?
   - Is COD fallback cleanly supported?
4. Frontend Usability & Robustness:
   - Do form validations prevent empty address or malformed phone?
   - Does SSR prerender cleanly without window/localStorage ReferenceError?
   - Do status transitions in Admin view update dynamically?
5. Build & Test Verification:
   - Run `.\mvnw.cmd test` in `ShopZone/ShopZone`.
   - Run `npm run build` in `Angular/ShopZone-Angular`.
6. Verdict:
   - Provide an explicit verdict: `APPROVE` or `REQUEST_CHANGES`.
   - Document full evidence in `D:\ShopZone Project\.agents\reviewer_2\handoff.md`.
