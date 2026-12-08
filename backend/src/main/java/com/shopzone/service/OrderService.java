package com.shopzone.service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.exception.ResourceNotFoundException;
import com.shopzone.model.Cart;
import com.shopzone.model.CartItem;
import com.shopzone.model.Order;
import com.shopzone.model.OrderItem;
import com.shopzone.model.OrderStatus;
import com.shopzone.model.PaymentMethod;
import com.shopzone.model.PaymentStatus;
import com.shopzone.model.User;
import com.shopzone.repository.CartItemRepository;
import com.shopzone.repository.CartRepository;
import com.shopzone.repository.OrderItemRepository;
import com.shopzone.repository.OrderRepository;
import com.shopzone.repository.UserRepository;
import com.shopzone.dto.OrderRequestDTO;
import com.shopzone.dto.PaymentVerificationDTO;

@Service
@Transactional
public class OrderService {

    private static final Logger logger = LoggerFactory.getLogger(OrderService.class);

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private OrderItemRepository orderItemRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CartRepository cartRepository;

    @Autowired
    private CartItemRepository cartItemRepository;

    @Autowired
    private PaymentGatewayService paymentGatewayService;

    /**
     * Places a new order from current active cart items, validates inputs,
     * processes payment, saves order with snapshot line items, and clears active cart.
     */
    public Order createOrder(OrderRequestDTO request) {
        if (request == null) {
            throw new BadRequestException("Order request payload cannot be null");
        }

        // 1. Validate Shipping Address
        if (request.getShippingAddress() == null || request.getShippingAddress().trim().length() < 5) {
            throw new BadRequestException("Shipping address is required and must be at least 5 characters");
        }

        // 2. Validate Contact Phone (minimum 10 digits)
        if (request.getContactPhone() == null) {
            throw new BadRequestException("Valid contact phone number is required (at least 10 digits)");
        }
        String digitsOnly = request.getContactPhone().replaceAll("[^0-9]", "");
        if (digitsOnly.length() < 10) {
            throw new BadRequestException("Valid contact phone number is required (at least 10 digits)");
        }

        // 3. Validate User
        if (request.getUserId() == null) {
            throw new BadRequestException("User ID is required");
        }
        User user = userRepository.findById(request.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + request.getUserId()));

        // 4. Retrieve User Cart & Cart Items
        Cart cart = user.getCart();
        if (cart == null) {
            cart = cartRepository.findByUserId(user.getId()).orElse(null);
        }
        if (cart == null) {
            throw new BadRequestException("Cannot place order: Cart is empty");
        }

        List<CartItem> cartItems = cartItemRepository.findByCartId(cart.getId());
        if (cartItems == null || cartItems.isEmpty()) {
            throw new BadRequestException("Cannot place order: Cart is empty");
        }

        // 5. Payment Processing Handling
        String rawMethod = request.getPaymentMethod();
        boolean isGateway = PaymentMethod.isGateway(rawMethod);

        String paymentStatus;
        String orderStatus;
        String paymentId;
        String razorpayOrderId;

        if (isGateway) {
            String pId = request.getEffectivePaymentId();
            String rzOrderId = request.getEffectiveRazorpayOrderId();
            String sig = request.getEffectiveRazorpaySignature();

            PaymentVerificationDTO verificationDTO = new PaymentVerificationDTO(rzOrderId, pId, sig);
            boolean verified = paymentGatewayService.verifyPayment(verificationDTO);

            if (!verified) {
                logger.warn("Order checkout failed: payment verification failed for user {}", user.getId());
                throw new BadRequestException("Payment verification failed");
            }

            paymentStatus = PaymentStatus.PAID.name();
            orderStatus = OrderStatus.PROCESSING.name();
            paymentId = pId;
            razorpayOrderId = rzOrderId;
        } else {
            // Cash on Delivery
            paymentStatus = PaymentStatus.PENDING.name();
            orderStatus = OrderStatus.PENDING.name();
            paymentId = (request.getPaymentId() != null && !request.getPaymentId().isBlank())
                    ? request.getPaymentId()
                    : "COD-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
            razorpayOrderId = null;
        }

        // 6. Compute Total Order Amount from Database Cart Items
        double totalAmount = 0.0;
        for (CartItem item : cartItems) {
            double price = (item.getProducts() != null && item.getProducts().getPrice() != null)
                    ? item.getProducts().getPrice()
                    : 0.0;
            totalAmount += price * item.getQuantity();
        }

        // 7. Instantiate Order & OrderItems Snapshot
        Order order = new Order();
        order.setUser(user);
        order.setOrderDate(LocalDateTime.now());
        order.setTotalAmount(totalAmount);
        order.setOrderStatus(orderStatus);
        order.setShippingAddress(request.getShippingAddress().trim());
        order.setContactPhone(request.getContactPhone().trim());
        order.setPaymentMethod(isGateway ? PaymentMethod.RAZORPAY.name() : PaymentMethod.COD.name());
        order.setPaymentStatus(paymentStatus);
        order.setPaymentId(paymentId);
        order.setRazorpayOrderId(razorpayOrderId);

        List<OrderItem> orderItems = new ArrayList<>();
        for (CartItem item : cartItems) {
            OrderItem orderItem = new OrderItem();
            orderItem.setOrder(order);
            orderItem.setProduct(item.getProducts());
            orderItem.setProductName(item.getProducts() != null ? item.getProducts().getName() : "Unknown Product");
            double unitPrice = (item.getProducts() != null && item.getProducts().getPrice() != null)
                    ? item.getProducts().getPrice()
                    : 0.0;
            orderItem.setProductPrice(unitPrice);
            orderItem.setProductImageUrl(item.getProducts() != null ? item.getProducts().getImageUrl() : null);
            orderItem.setQuantity(item.getQuantity());
            orderItem.setSubtotal(unitPrice * item.getQuantity());
            orderItems.add(orderItem);
        }
        order.setOrderItems(orderItems);

        // 8. Persist Order and Items
        Order savedOrder = orderRepository.save(order);

        // 9. Clear Active Cart Items in Database
        cartItemRepository.deleteAll(cartItems);
        if (cart.getCartItems() != null) {
            cart.getCartItems().clear();
        }
        cartRepository.save(cart);

        logger.info("Order {} successfully placed for user {}. Total amount: {}",
                savedOrder.getId(), user.getId(), savedOrder.getTotalAmount());
        return savedOrder;
    }

    /**
     * Retrieves all orders for a specific user with customer isolation enforcement.
     */
    @Transactional(readOnly = true)
    public List<Order> getOrdersByUser(Long userId, Long callerUserId, String callerRole) {
        boolean isAdmin = (callerRole != null && callerRole.equalsIgnoreCase("ADMIN"));

        if (callerUserId != null && !callerUserId.equals(userId) && !isAdmin) {
            logger.warn("Customer isolation violation: caller {} attempted to view user {} orders", callerUserId, userId);
            throw new AccessDeniedException("Access denied: Cannot view another user's orders");
        }

        return orderRepository.findByUserIdOrderByOrderDateDesc(userId);
    }

    /**
     * Retrieves individual order details by ID with customer isolation enforcement.
     */
    @Transactional(readOnly = true)
    public Order getOrderById(Long orderId, Long callerUserId, String callerRole) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found with id: " + orderId));

        boolean isAdmin = (callerRole != null && callerRole.equalsIgnoreCase("ADMIN"));

        if (callerUserId != null && !callerUserId.equals(order.getUser().getId()) && !isAdmin) {
            logger.warn("Customer isolation violation: caller {} attempted to view order {} belonging to user {}",
                    callerUserId, orderId, order.getUser().getId());
            throw new AccessDeniedException("Access denied: You do not have permission to view this order");
        }

        return order;
    }

    /**
     * Retrieves all customer orders across the entire system. Administrator only.
     */
    @Transactional(readOnly = true)
    public List<Order> getAllOrders(String callerRole) {
        boolean isAdmin = (callerRole != null && callerRole.equalsIgnoreCase("ADMIN"));
        if (!isAdmin) {
            logger.warn("Unauthorized access attempt to getAllOrders with role: {}", callerRole);
            throw new AccessDeniedException("Access denied: Administrator privileges required");
        }
        return orderRepository.findAllByOrderByOrderDateDesc();
    }

    /**
     * Updates fulfillment status of an order. Administrator only.
     */
    public Order updateOrderStatus(Long orderId, String newStatus, String callerRole) {
        boolean isAdmin = (callerRole != null && callerRole.equalsIgnoreCase("ADMIN"));
        if (!isAdmin) {
            logger.warn("Unauthorized access attempt to updateOrderStatus for order {} with role: {}", orderId, callerRole);
            throw new AccessDeniedException("Access denied: Only administrators can update order status");
        }

        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found with id: " + orderId));

        if (newStatus == null || !OrderStatus.isValid(newStatus)) {
            throw new BadRequestException("Invalid order status: " + newStatus);
        }

        // Delivered and cancelled orders are final.
        String currentStatus = order.getOrderStatus() == null ? "" : order.getOrderStatus().toUpperCase();
        if (OrderStatus.DELIVERED.name().equals(currentStatus) || OrderStatus.CANCELLED.name().equals(currentStatus)) {
            throw new BadRequestException("Order #" + orderId + " is already "
                    + currentStatus.toLowerCase() + " and can no longer be changed");
        }

        String targetStatus = newStatus.trim().toUpperCase();
        if (OrderStatus.CANCELLED.name().equals(targetStatus)
                && !OrderStatus.CANCELLED.name().equalsIgnoreCase(order.getOrderStatus())) {
            markCancelled(order, "Cancelled by the store");
        }
        order.setOrderStatus(targetStatus);

        // If delivered under COD, mark payment as paid
        if (OrderStatus.DELIVERED.name().equalsIgnoreCase(targetStatus)
                && PaymentMethod.COD.name().equalsIgnoreCase(order.getPaymentMethod())) {
            order.setPaymentStatus(PaymentStatus.PAID.name());
        }

        Order updated = orderRepository.save(order);
        logger.info("Order {} status updated to {} by admin", orderId, targetStatus);
        return updated;
    }

    /**
     * Lets a customer cancel their own order before it ships. Paid orders move to REFUND_PENDING.
     */
    public Order cancelOrder(Long orderId, Long callerUserId, String callerRole, String reason) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found with id: " + orderId));

        boolean isAdmin = callerRole != null && callerRole.equalsIgnoreCase("ADMIN");
        boolean isOwner = callerUserId != null && order.getUser() != null && callerUserId.equals(order.getUser().getId());
        if (!isOwner && !isAdmin) {
            logger.warn("Cancel denied: caller {} does not own order {}", callerUserId, orderId);
            throw new AccessDeniedException("Access denied: You can only cancel your own orders");
        }

        String status = order.getOrderStatus() == null ? "" : order.getOrderStatus().toUpperCase();
        if (OrderStatus.CANCELLED.name().equals(status)) {
            throw new BadRequestException("This order has already been cancelled");
        }
        if (!OrderStatus.PENDING.name().equals(status) && !OrderStatus.PROCESSING.name().equals(status)) {
            throw new BadRequestException("This order has already shipped and can no longer be cancelled");
        }

        String cleanReason = (reason == null || reason.isBlank()) ? "Cancelled by customer" : reason.trim();
        markCancelled(order, cleanReason.length() > 300 ? cleanReason.substring(0, 300) : cleanReason);
        order.setOrderStatus(OrderStatus.CANCELLED.name());

        Order saved = orderRepository.save(order);
        logger.info("Order {} cancelled by {} ({})", orderId, isOwner ? "customer" : "admin", saved.getCancellationReason());
        return saved;
    }

    private void markCancelled(Order order, String reason) {
        order.setCancelledAt(LocalDateTime.now());
        if (order.getCancellationReason() == null) {
            order.setCancellationReason(reason);
        }
        if (PaymentStatus.PAID.name().equalsIgnoreCase(order.getPaymentStatus())) {
            order.setPaymentStatus(PaymentStatus.REFUND_PENDING.name());
        }
    }
}
