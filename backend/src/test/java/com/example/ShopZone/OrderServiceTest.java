package com.example.ShopZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.example.ShopZone.Exceptions.AccessDeniedException;
import com.example.ShopZone.Exceptions.BadRequestException;
import com.example.ShopZone.Exceptions.ResourceNotFoundException;
import com.example.ShopZone.model.Cart;
import com.example.ShopZone.model.CartItem;
import com.example.ShopZone.model.Order;
import com.example.ShopZone.model.OrderStatus;
import com.example.ShopZone.model.PaymentMethod;
import com.example.ShopZone.model.PaymentStatus;
import com.example.ShopZone.model.Products;
import com.example.ShopZone.model.User;
import com.example.ShopZone.repository.CartItemRepository;
import com.example.ShopZone.repository.CartRepository;
import com.example.ShopZone.repository.OrderItemRepository;
import com.example.ShopZone.repository.OrderRepository;
import com.example.ShopZone.repository.UserRepository;
import com.example.ShopZone.service.OrderService;
import com.example.ShopZone.service.PaymentGatewayService;
import com.example.dto.OrderRequestDTO;
import com.example.dto.PaymentVerificationDTO;

@ExtendWith(MockitoExtension.class)
public class OrderServiceTest {

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private OrderItemRepository orderItemRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private CartRepository cartRepository;

    @Mock
    private CartItemRepository cartItemRepository;

    @Mock
    private PaymentGatewayService paymentGatewayService;

    @InjectMocks
    private OrderService orderService;

    private User testUser;
    private Cart testCart;
    private Products product1;
    private Products product2;
    private CartItem cartItem1;
    private CartItem cartItem2;
    private List<CartItem> cartItems;

    @BeforeEach
    void setUp() {
        testUser = new User();
        testUser.setId(1L);
        testUser.setName("John Doe");
        testUser.setEmail("john@example.com");

        testCart = new Cart();
        testCart.setId(10L);
        testCart.setUser(testUser);
        testUser.setCart(testCart);

        product1 = new Products();
        product1.setId(101L);
        product1.setName("Wireless Mouse");
        product1.setPrice(500.0);
        product1.setImageUrl("https://example.com/mouse.jpg");

        product2 = new Products();
        product2.setId(102L);
        product2.setName("Keyboard");
        product2.setPrice(1500.0);
        product2.setImageUrl("https://example.com/kb.jpg");

        cartItem1 = new CartItem(1L, testCart, product1, 2);
        cartItem2 = new CartItem(2L, testCart, product2, 1);

        cartItems = new ArrayList<>(Arrays.asList(cartItem1, cartItem2));
        testCart.setCartItems(cartItems);
    }

    @Test
    void testCreateOrder_COD_Success() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("123 Main Street, Bangalore, 560001");
        request.setContactPhone("9876543210");
        request.setPaymentMethod("COD");

        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(cartItemRepository.findByCartId(10L)).thenReturn(cartItems);
        when(orderRepository.save(any(Order.class))).thenAnswer(invocation -> {
            Order o = invocation.getArgument(0);
            o.setId(100L);
            return o;
        });

        Order createdOrder = orderService.createOrder(request);

        assertNotNull(createdOrder);
        assertEquals(100L, createdOrder.getId());
        assertEquals("COD", createdOrder.getPaymentMethod());
        assertEquals(PaymentStatus.PENDING.name(), createdOrder.getPaymentStatus());
        assertEquals(OrderStatus.PENDING.name(), createdOrder.getOrderStatus());
        assertEquals(2500.0, createdOrder.getTotalAmount()); // 500*2 + 1500*1
        assertTrue(createdOrder.getPaymentId().startsWith("COD-"));
        assertEquals(2, createdOrder.getOrderItems().size());

        // Snapshot field assertions
        assertEquals("Wireless Mouse", createdOrder.getOrderItems().get(0).getProductName());
        assertEquals(500.0, createdOrder.getOrderItems().get(0).getProductPrice());
        assertEquals(1000.0, createdOrder.getOrderItems().get(0).getSubtotal());

        // Verify cart is cleared
        verify(cartItemRepository).deleteAll(cartItems);
        verify(cartRepository).save(testCart);
        verify(orderRepository).save(any(Order.class));
    }

    @Test
    void testCreateOrder_PaymentGateway_Success() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("456 Residency Road, Bengaluru, 560025");
        request.setContactPhone("9123456789");
        request.setPaymentMethod("PAYMENT_GATEWAY");

        OrderRequestDTO.PaymentDetailsDTO details = new OrderRequestDTO.PaymentDetailsDTO();
        details.setGateway("RAZORPAY");
        details.setRazorpayOrderId("order_test_sim_1001");
        details.setRazorpayPaymentId("pay_test_success_1001");
        details.setRazorpaySignature("simulated_valid_signature_1001");
        request.setPaymentDetails(details);

        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(cartItemRepository.findByCartId(10L)).thenReturn(cartItems);
        when(paymentGatewayService.verifyPayment(any(PaymentVerificationDTO.class))).thenReturn(true);
        when(orderRepository.save(any(Order.class))).thenAnswer(invocation -> {
            Order o = invocation.getArgument(0);
            o.setId(101L);
            return o;
        });

        Order createdOrder = orderService.createOrder(request);

        assertNotNull(createdOrder);
        assertEquals("RAZORPAY", createdOrder.getPaymentMethod());
        assertEquals(PaymentStatus.PAID.name(), createdOrder.getPaymentStatus());
        assertEquals(OrderStatus.PROCESSING.name(), createdOrder.getOrderStatus());
        assertEquals("pay_test_success_1001", createdOrder.getPaymentId());
        assertEquals("order_test_sim_1001", createdOrder.getRazorpayOrderId());

        verify(cartItemRepository).deleteAll(cartItems);
        verify(orderRepository).save(any(Order.class));
    }

    @Test
    void testCreateOrder_PaymentGateway_VerificationFailed_ThrowsBadRequest() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("456 Residency Road, Bengaluru, 560025");
        request.setContactPhone("9123456789");
        request.setPaymentMethod("RAZORPAY");
        request.setPaymentId("pay_test_fail_9999");
        request.setRazorpayOrderId("order_test_sim_9999");
        request.setRazorpaySignature("invalid_sig");

        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(cartItemRepository.findByCartId(10L)).thenReturn(cartItems);
        when(paymentGatewayService.verifyPayment(any(PaymentVerificationDTO.class))).thenReturn(false);

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orderService.createOrder(request));
        assertEquals("Payment verification failed", ex.getMessage());

        verify(orderRepository, never()).save(any(Order.class));
        verify(cartItemRepository, never()).deleteAll(any());
    }

    @Test
    void testCreateOrder_EmptyCart_ThrowsBadRequest() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("123 Valid Street");
        request.setContactPhone("9876543210");
        request.setPaymentMethod("COD");

        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(cartItemRepository.findByCartId(10L)).thenReturn(new ArrayList<>());

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orderService.createOrder(request));
        assertEquals("Cannot place order: Cart is empty", ex.getMessage());
    }

    @Test
    void testCreateOrder_InvalidAddress_ThrowsBadRequest() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("   ");
        request.setContactPhone("9876543210");
        request.setPaymentMethod("COD");

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orderService.createOrder(request));
        assertTrue(ex.getMessage().contains("Shipping address is required"));
    }

    @Test
    void testCreateOrder_InvalidPhone_ThrowsBadRequest() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(1L);
        request.setShippingAddress("123 Valid Street");
        request.setContactPhone("12345");
        request.setPaymentMethod("COD");

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orderService.createOrder(request));
        assertTrue(ex.getMessage().contains("Valid contact phone number is required"));
    }

    @Test
    void testCreateOrder_UserNotFound_ThrowsNotFound() {
        OrderRequestDTO request = new OrderRequestDTO();
        request.setUserId(999L);
        request.setShippingAddress("123 Valid Street");
        request.setContactPhone("9876543210");
        request.setPaymentMethod("COD");

        when(userRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> orderService.createOrder(request));
    }

    @Test
    void testGetOrdersByUser_CustomerIsolation_SameUser_Success() {
        Order order = new Order();
        order.setId(1L);
        order.setUser(testUser);

        when(orderRepository.findByUserIdOrderByOrderDateDesc(1L)).thenReturn(Arrays.asList(order));

        List<Order> result = orderService.getOrdersByUser(1L, 1L, "USER");
        assertEquals(1, result.size());
        assertEquals(1L, result.get(0).getId());
    }

    @Test
    void testGetOrdersByUser_CustomerIsolation_OtherUser_ThrowsAccessDenied() {
        AccessDeniedException ex = assertThrows(AccessDeniedException.class,
                () -> orderService.getOrdersByUser(4L, 1L, "USER"));
        assertEquals("Access denied: Cannot view another user's orders", ex.getMessage());
    }

    @Test
    void testGetOrdersByUser_AdminAllowedForAnyUser() {
        Order order = new Order();
        order.setId(2L);
        User user2 = new User();
        user2.setId(4L);
        order.setUser(user2);

        when(orderRepository.findByUserIdOrderByOrderDateDesc(4L)).thenReturn(Arrays.asList(order));

        List<Order> result = orderService.getOrdersByUser(4L, 1L, "ADMIN");
        assertEquals(1, result.size());
        assertEquals(2L, result.get(0).getId());
    }

    @Test
    void testGetOrderById_CustomerIsolation_Owner_Success() {
        Order order = new Order();
        order.setId(10L);
        order.setUser(testUser);

        when(orderRepository.findById(10L)).thenReturn(Optional.of(order));

        Order result = orderService.getOrderById(10L, 1L, "USER");
        assertNotNull(result);
        assertEquals(10L, result.getId());
    }

    @Test
    void testGetOrderById_CustomerIsolation_NonOwner_ThrowsAccessDenied() {
        User otherUser = new User();
        otherUser.setId(4L);

        Order order = new Order();
        order.setId(20L);
        order.setUser(otherUser);

        when(orderRepository.findById(20L)).thenReturn(Optional.of(order));

        AccessDeniedException ex = assertThrows(AccessDeniedException.class,
                () -> orderService.getOrderById(20L, 1L, "USER"));
        assertEquals("Access denied: You do not have permission to view this order", ex.getMessage());
    }

    @Test
    void testGetOrderById_NotFound_ThrowsNotFound() {
        when(orderRepository.findById(99999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class,
                () -> orderService.getOrderById(99999L, 1L, "USER"));
    }

    @Test
    void testGetAllOrders_Admin_Success() {
        Order o1 = new Order();
        o1.setId(1L);
        Order o2 = new Order();
        o2.setId(2L);

        when(orderRepository.findAllByOrderByOrderDateDesc()).thenReturn(Arrays.asList(o1, o2));

        List<Order> orders = orderService.getAllOrders("ADMIN");
        assertEquals(2, orders.size());
    }

    @Test
    void testGetAllOrders_NonAdmin_ThrowsAccessDenied() {
        AccessDeniedException ex = assertThrows(AccessDeniedException.class,
                () -> orderService.getAllOrders("USER"));
        assertEquals("Access denied: Administrator privileges required", ex.getMessage());
    }

    @Test
    void testUpdateOrderStatus_Admin_Success() {
        Order order = new Order();
        order.setId(1L);
        order.setOrderStatus(OrderStatus.PENDING.name());
        order.setPaymentMethod("COD");
        order.setPaymentStatus(PaymentStatus.PENDING.name());

        when(orderRepository.findById(1L)).thenReturn(Optional.of(order));
        when(orderRepository.save(any(Order.class))).thenAnswer(invocation -> invocation.getArgument(0));

        Order updated = orderService.updateOrderStatus(1L, "PROCESSING", "ADMIN");
        assertEquals("PROCESSING", updated.getOrderStatus());

        // Update to DELIVERED transitions COD payment to PAID
        Order delivered = orderService.updateOrderStatus(1L, "DELIVERED", "ADMIN");
        assertEquals("DELIVERED", delivered.getOrderStatus());
        assertEquals("PAID", delivered.getPaymentStatus());
    }

    @Test
    void testUpdateOrderStatus_NonAdmin_ThrowsAccessDenied() {
        AccessDeniedException ex = assertThrows(AccessDeniedException.class,
                () -> orderService.updateOrderStatus(1L, "PROCESSING", "USER"));
        assertEquals("Access denied: Only administrators can update order status", ex.getMessage());
    }

    @Test
    void testUpdateOrderStatus_InvalidStatus_ThrowsBadRequest() {
        Order order = new Order();
        order.setId(1L);

        when(orderRepository.findById(1L)).thenReturn(Optional.of(order));

        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> orderService.updateOrderStatus(1L, "FLYING", "ADMIN"));
        assertTrue(ex.getMessage().contains("Invalid order status"));
    }

    @Test
    void testUpdateOrderStatus_NotFound_ThrowsNotFound() {
        when(orderRepository.findById(99999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class,
                () -> orderService.updateOrderStatus(99999L, "PROCESSING", "ADMIN"));
    }
}
