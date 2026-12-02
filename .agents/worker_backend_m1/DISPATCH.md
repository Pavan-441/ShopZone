# Backend Worker Assignment — Milestone M1

MANDATORY FIRST STEP: Read the user request at:
D:\ShopZone Project\ORIGINAL_REQUEST.md

Read the survey specifications at:
- D:\ShopZone Project\.agents\explorer_backend_survey\handoff.md
- D:\ShopZone Project\.agents\orchestrator_1\PROJECT.md

DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your Task:
Implement the complete backend Order & Checkout system with Payment Gateway integration in `ShopZone/ShopZone`:
1. JPA Entities in `com.example.ShopZone.model`:
   - `OrderStatus.java`: PENDING, PROCESSING, SHIPPED, DELIVERED, CANCELLED
   - `PaymentStatus.java`: PENDING, PAID, FAILED
   - `PaymentMethod.java`: COD, RAZORPAY, STRIPE
   - `Order.java`: Table `orders` (to avoid SQL reserved word), mapped to `User`, fields: id, orderDate, totalAmount, orderStatus, shippingAddress, contactPhone, paymentMethod, paymentStatus, paymentId, razorpayOrderId. List<OrderItem> with CascadeType.ALL and orphanRemoval = true.
   - `OrderItem.java`: Table `order_items`, mapped to `Order` and `Products`. Snapshots: productName, productPrice, productImageUrl, quantity, subtotal.
   - Avoid JSON circular references with `@JsonManagedReference` and `@JsonBackReference` or dedicated DTOs.
2. Repositories in `com.example.ShopZone.repository`:
   - `OrderRepository.java`: findByUserIdOrderByOrderDateDesc(Long userId), findByUserIdAndId(Long userId, Long id), findAllByOrderByOrderDateDesc().
   - `OrderItemRepository.java`.
3. DTOs in `com.example.dto`:
   - `OrderRequestDTO.java`: userId, shippingAddress, contactPhone, paymentMethod, paymentDetails (gateway, razorpayOrderId, razorpayPaymentId, razorpaySignature).
   - `PaymentOrderDTO.java`: amount, currency.
   - `PaymentVerificationDTO.java`: razorpayOrderId, razorpayPaymentId, razorpaySignature.
   - `OrderStatusUpdateDTO.java`: status.
4. Services in `com.example.ShopZone.service`:
   - `PaymentGatewayService.java` (interface) and `RazorpayPaymentService.java`:
     - Creates payment order: returns gateway order id, amount in paise, currency INR, keyId.
     - Verifies payment: uses Java `javax.crypto.Mac` HMAC-SHA256 verification when secret is present, AND validates sandbox mock tokens (`pay_test_success_xxx` -> true, `pay_test_fail_xxx` -> false).
   - `OrderService.java`:
     - `createOrder(OrderRequestDTO request)`:
       - Validates shippingAddress not blank.
       - Validates contactPhone (10 digits).
       - Finds user and user's cart. Validates cart has items (throws 400 Bad Request if empty).
       - If paymentMethod is RAZORPAY/GATEWAY: verifies payment; sets paymentStatus = PAID; throws if payment verification fails.
       - If COD: sets paymentStatus = PENDING.
       - Calculates totalAmount from cart items.
       - Creates Order and OrderItem records with product snapshots.
       - Saves order.
       - CLEARS active cart: deletes cart items from CartItemRepository and clears cart list.
     - `getOrdersByUser(Long userId, Long callerUserId, String callerRole)`:
       - Customer isolation: if callerRole != "ADMIN" && callerUserId != userId -> throw AccessDeniedException / 403 Forbidden.
     - `getOrderById(Long orderId, Long callerUserId, String callerRole)`:
       - Customer isolation: if callerRole != "ADMIN" && order.getUser().getId() != callerUserId -> throw 403 Forbidden.
     - `getAllOrders(String callerRole)`:
       - Admin only: if callerRole != "ADMIN" -> throw 403 Forbidden.
     - `updateOrderStatus(Long orderId, String newStatus, String callerRole)`:
       - Admin only: if callerRole != "ADMIN" -> throw 403 Forbidden.
       - Validates newStatus is a valid OrderStatus. Updates and saves.
5. Controller in `com.example.ShopZone.controller`:
   - `OrderController.java`:
     - `@PostMapping("/orders")`
     - `@GetMapping("/orders/user/{userId}")`
     - `@GetMapping("/orders/{orderId}")`
     - `@GetMapping("/orders")`
     - `@PutMapping("/orders/{orderId}/status")`
     - `@PostMapping("/orders/create-payment")` (and alias `/payments/create-order`)
     - `@PostMapping("/orders/verify-payment")` (and alias `/payments/verify`)
     - Resolves `X-User-Id` and `X-User-Role` request headers with sensible defaults for backward compatibility.
6. Unit Tests in `ShopZone/ShopZone/src/test/java/com/example/ShopZone/`:
   - `OrderServiceTest.java` (Mockito): Tests COD order creation, Gateway order creation, cart clearing, empty cart rejection, security customer isolation (403), admin status updates.
   - `OrderControllerTest.java` (Mockito): Tests HTTP status codes, endpoints, error handling.
7. Verification:
   - Run `.\mvnw.cmd compile` and ensure zero errors.
   - Run `.\mvnw.cmd test` and ensure all tests pass.
8. Report your results in `D:\ShopZone Project\.agents\worker_backend_m1\handoff.md`.

## 2026-09-22T11:58:53Z
You are an implementation worker subagent.
Your role: Backend Core & Payment Worker.
Your working directory: D:\ShopZone Project\.agents\worker_backend_m1
Task: Implement the complete backend Order & Checkout system with Payment Gateway integration in ShopZone/ShopZone.
