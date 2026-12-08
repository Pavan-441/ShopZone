package com.shopzone.controller;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.exception.ResourceNotFoundException;
import com.shopzone.model.Order;
import com.shopzone.service.OrderService;
import com.shopzone.service.PaymentGatewayService;
import com.shopzone.dto.OrderRequestDTO;
import com.shopzone.dto.OrderStatusUpdateDTO;
import com.shopzone.dto.PaymentOrderDTO;
import com.shopzone.dto.PaymentVerificationDTO;

import jakarta.validation.Valid;

@CrossOrigin(origins = "http://localhost:4200")
@RestController
public class OrderController {

    @Autowired
    private OrderService orderService;

    @Autowired
    private PaymentGatewayService paymentGatewayService;

    /**
     * POST /orders: Places a new order and clears the user's active cart.
     */
    @PostMapping("/orders")
    public ResponseEntity<?> placeOrder(
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole,
            @RequestBody @Valid OrderRequestDTO request) {
        try {
            if (callerUserId != null && !callerUserId.equals(request.getUserId())
                    && (callerRole == null || !"ADMIN".equalsIgnoreCase(callerRole))) {
                Map<String, Object> error = new HashMap<>();
                error.put("message", "Access denied: Cannot place order for another user");
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
            }

            Order order = orderService.createOrder(request);
            return ResponseEntity.status(HttpStatus.CREATED).body(order);
        } catch (BadRequestException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(error);
        } catch (ResourceNotFoundException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(error);
        } catch (AccessDeniedException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", "Failed to place order: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * GET /orders/user/{userId}: Retrieves customer order history with isolation enforcement.
     */
    @GetMapping("/orders/user/{userId}")
    public ResponseEntity<?> getOrdersByUser(
            @PathVariable Long userId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        try {
            List<Order> orders = orderService.getOrdersByUser(userId, callerUserId, callerRole);
            return ResponseEntity.ok(orders);
        } catch (AccessDeniedException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * GET /orders/{orderId}: Retrieves specific order details by ID.
     */
    @GetMapping("/orders/{orderId}")
    public ResponseEntity<?> getOrderById(
            @PathVariable Long orderId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        try {
            Order order = orderService.getOrderById(orderId, callerUserId, callerRole);
            return ResponseEntity.ok(order);
        } catch (ResourceNotFoundException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(error);
        } catch (AccessDeniedException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * GET /orders: Retrieves all orders across the system. Administrator only.
     */
    @GetMapping("/orders")
    public ResponseEntity<?> getAllOrders(
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        try {
            List<Order> orders = orderService.getAllOrders(callerRole);
            return ResponseEntity.ok(orders);
        } catch (AccessDeniedException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * PUT /orders/{orderId}/status: Updates order fulfillment status. Administrator only.
     */
    @PutMapping("/orders/{orderId}/status")
    public ResponseEntity<?> updateOrderStatus(
            @PathVariable Long orderId,
            @RequestBody @Valid OrderStatusUpdateDTO dto,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        try {
            Order updatedOrder = orderService.updateOrderStatus(orderId, dto.getStatus(), callerRole);
            return ResponseEntity.ok(updatedOrder);
        } catch (BadRequestException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(error);
        } catch (ResourceNotFoundException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(error);
        } catch (AccessDeniedException e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(error);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * POST /orders/{orderId}/cancel: Customer cancels their own order before it ships.
     */
    @PostMapping("/orders/{orderId}/cancel")
    public ResponseEntity<Order> cancelOrder(
            @PathVariable Long orderId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole,
            @RequestBody(required = false) Map<String, String> body) {
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(orderService.cancelOrder(orderId, callerUserId, callerRole, reason));
    }

    /**
     * POST /orders/create-payment (and alias /payments/create-order):
     * Generates a payment order token for checkout.
     */
    @PostMapping(value = {"/orders/create-payment", "/payments/create-order"})
    public ResponseEntity<?> createPaymentOrder(
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestBody Map<String, Object> payload) {
        try {
            Long userId = null;
            if (payload != null && payload.get("userId") != null) {
                userId = Long.valueOf(payload.get("userId").toString());
            } else if (callerUserId != null) {
                userId = callerUserId;
            }

            Double amount = 0.0;
            if (payload != null && payload.get("amount") != null) {
                amount = Double.valueOf(payload.get("amount").toString());
            }

            String currency = (payload != null && payload.get("currency") != null)
                    ? payload.get("currency").toString()
                    : "INR";

            PaymentOrderDTO response = paymentGatewayService.createPaymentOrder(userId, amount, currency);
            return ResponseEntity.ok(response);
        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("message", "Failed to create payment order: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    /**
     * POST /orders/verify-payment (and alias /payments/verify):
     * Verifies payment gateway signature and returns verification status.
     */
    @PostMapping(value = {"/orders/verify-payment", "/payments/verify"})
    public ResponseEntity<Map<String, Object>> verifyPayment(@RequestBody PaymentVerificationDTO dto) {
        boolean verified = paymentGatewayService.verifyPayment(dto);
        Map<String, Object> response = new HashMap<>();
        response.put("verified", verified);
        response.put("status", verified ? "PAID" : "FAILED");
        return ResponseEntity.ok(response);
    }

    // --- Exception Handlers for Spring MVC container-level handling ---

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<Map<String, Object>> handleBadRequest(BadRequestException ex) {
        Map<String, Object> map = new HashMap<>();
        map.put("message", ex.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(map);
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNotFound(ResourceNotFoundException ex) {
        Map<String, Object> map = new HashMap<>();
        map.put("message", ex.getMessage());
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(map);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleAccessDenied(AccessDeniedException ex) {
        Map<String, Object> map = new HashMap<>();
        map.put("message", ex.getMessage());
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(map);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidationExceptions(MethodArgumentNotValidException ex) {
        Map<String, Object> map = new HashMap<>();
        String errorMsg = ex.getBindingResult().getFieldErrors().stream()
                .map(err -> err.getDefaultMessage())
                .findFirst()
                .orElse("Validation error");
        map.put("message", errorMsg);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(map);
    }
}
