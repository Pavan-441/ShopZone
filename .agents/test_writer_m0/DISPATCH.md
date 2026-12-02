# Test Writer Assignment — E2E Test Suite (M0)

MANDATORY FIRST STEP: Read the user request at:
D:\ShopZone Project\ORIGINAL_REQUEST.md

Read the survey specifications at:
- D:\ShopZone Project\.agents\explorer_test_survey\handoff.md
- D:\ShopZone Project\.agents\orchestrator_1\TEST_INFRA.md
- D:\ShopZone Project\.agents\orchestrator_1\PROJECT.md

Your Task:
1. Create the complete E2E HTTP test suite file at:
   `D:\ShopZone Project\ShopZone\ShopZone\requests\08-orders.http`
   Follow the 16-case specification from `explorer_test_survey/handoff.md`:
   - Group 1: Prerequisite setup (seed customer cart, verify items)
   - Group 2: Order placement with COD & payment gateway, immediate cart clearing verification
   - Group 3: Order retrieval (user history, order by ID, 404 on missing)
   - Group 4: Access control & customer isolation (403 on cross-user history or details access, admin allowed)
   - Group 5: Admin status transitions (PROCESSING, SHIPPED, 403 for non-admin, 404 for missing)
   - Group 6: Form & business validation failures (missing address, invalid phone, empty cart)
2. Also copy or publish `TEST_INFRA.md` and `TEST_READY.md` at `D:\ShopZone Project\TEST_READY.md`.
3. Report your results in `D:\ShopZone Project\.agents\test_writer_m0\handoff.md`.

## 2026-09-22T11:58:53Z
From: parent (681fe28f-d8a8-4978-ab79-0a7ef7bfdc8b)
You are a specialized test writer subagent.
Your role: E2E Test Suite Writer.
Your working directory: D:\ShopZone Project\.agents\test_writer_m0

MANDATORY FIRST STEP: Read the user request at:
D:\ShopZone Project\ORIGINAL_REQUEST.md

Also read your assignment at:
D:\ShopZone Project\.agents\test_writer_m0\DISPATCH.md
And reference documents:
- D:\ShopZone Project\.agents\explorer_test_survey\handoff.md
- D:\ShopZone Project\.agents\orchestrator_1\TEST_INFRA.md
- D:\ShopZone Project\.agents\orchestrator_1\PROJECT.md

Your Task:
1. Create the complete, production-grade HTTP test suite at:
   `D:\ShopZone Project\ShopZone\ShopZone\requests\08-orders.http`
   Implement all 16 test cases across the 6 functional groups specified in `explorer_test_survey/handoff.md`:
   - Group 1: Prerequisite Setup (seed cart with items, verify cart items)
   - Group 2: Order Placement (COD, Gateway payment initialization & payment completion, verify active cart cleared to [])
   - Group 3: Order Retrieval (customer order history, order by ID, 404 on non-existent ID)
   - Group 4: Access Control & Customer Isolation (HTTP 403 when User 1 tries to access User 4 orders or order details; Admin allowed)
   - Group 5: Admin Order Status Management (Admin transitions status to PROCESSING, SHIPPED; Customer attempt rejected with 403; Non-existent order rejected with 404)
   - Group 6: Form & Business Validation Failures (Missing shipping address rejected with 400; Invalid phone rejected with 400; Checkout with empty cart rejected with 400)
2. Create `D:\ShopZone Project\TEST_READY.md` summarizing the test suite coverage, runner commands, and test inventory.
3. Write your handoff report to:
   `D:\ShopZone Project\.agents\test_writer_m0\handoff.md`
When done, notify the orchestrator via send_message with a summary and the path to your handoff.md.
