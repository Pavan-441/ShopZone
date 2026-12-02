package com.example.ShopZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.example.ShopZone.Exceptions.AccessDeniedException;
import com.example.ShopZone.Exceptions.BadRequestException;
import com.example.ShopZone.Exceptions.ResourceNotFoundException;
import com.example.ShopZone.controller.OrderController;
import com.example.ShopZone.model.Order;
import com.example.ShopZone.model.OrderStatus;
import com.example.ShopZone.model.PaymentStatus;
import com.example.ShopZone.model.User;
import com.example.ShopZone.service.OrderService;
import com.example.ShopZone.service.PaymentGatewayService;
import com.example.dto.OrderRequestDTO;
import com.example.dto.OrderStatusUpdateDTO;
import com.example.dto.PaymentOrderDTO;
import com.example.dto.PaymentVerificationDTO;

@ExtendWith(MockitoExtension.class)
public class OrderControllerTest {

    @Mock
    private OrderService orderService;

    @Mock
    private PaymentGatewayService paymentGatewayService;

    @InjectMocks
    private OrderController orderController;

    private User testUser;
    private Order testOrder;

    @BeforeEach
    void setUp() {
        testUser = new User();
        testUser.setId(1L);
        testUser.setName("John Doe");

        testOrder = new Order();
        testOrder.setId(10L);
        testOrder.setUser(testUser);
        testOrder.setOrderDate(LocalDateTime.now());
        testOrder.setTotalAmount(500.0);
        testOrder.setOrderStatus(OrderStatus.PENDING.name());
        testOrder.setShippingAddress("123 MG Road");
        testOrder.setContactPhone("9876543210");
        testOrder.setPaymentMethod("COD");
        testOrder.setPaymentStatus(PaymentStatus.PENDING.name());
    }

    @Test
    void testPlaceOrder_Success_Returns201() {
        OrderRequestDTO dto = new OrderRequestDTO();
        dto.setUserId(1L);
        dto.setShippingAddress("123 MG Road");
        dto.setContactPhone("9876543210");
        dto.setPaymentMethod("COD");

        when(orderService.createOrder(any(OrderRequestDTO.class))).thenReturn(testOrder);

        ResponseEntity<?> response = orderController.placeOrder(1L, "USER", dto);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody() instanceof Order);
        assertEquals(10L, ((Order) response.getBody()).getId());
    }

    @Test
    void testPlaceOrder_CrossUserForbidden_Returns403() {
        OrderRequestDTO dto = new OrderRequestDTO();
        dto.setUserId(4L); // User 4 in body
        dto.setShippingAddress("123 MG Road");
        dto.setContactPhone("9876543210");
        dto.setPaymentMethod("COD");

        // Caller header is User 1 (not ADMIN)
        ResponseEntity<?> response = orderController.placeOrder(1L, "USER", dto);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody() instanceof Map);
        Map<?, ?> map = (Map<?, ?>) response.getBody();
        assertTrue(map.get("message").toString().contains("Access denied"));
    }

    @Test
    void testPlaceOrder_EmptyCart_Returns400() {
        OrderRequestDTO dto = new OrderRequestDTO();
        dto.setUserId(1L);
        dto.setShippingAddress("123 MG Road");
        dto.setContactPhone("9876543210");
        dto.setPaymentMethod("COD");

        when(orderService.createOrder(any(OrderRequestDTO.class)))
                .thenThrow(new BadRequestException("Cannot place order: Cart is empty"));

        ResponseEntity<?> response = orderController.placeOrder(1L, "USER", dto);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> map = (Map<?, ?>) response.getBody();
        assertEquals("Cannot place order: Cart is empty", map.get("message"));
    }

    @Test
    void testGetOrdersByUser_Success_200Ok() {
        when(orderService.getOrdersByUser(1L, 1L, "USER")).thenReturn(Arrays.asList(testOrder));

        ResponseEntity<?> response = orderController.getOrdersByUser(1L, 1L, "USER");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody() instanceof List);
        assertEquals(1, ((List<?>) response.getBody()).size());
    }

    @Test
    void testGetOrdersByUser_Forbidden_403() {
        when(orderService.getOrdersByUser(4L, 1L, "USER"))
                .thenThrow(new AccessDeniedException("Access denied: Cannot view another user's orders"));

        ResponseEntity<?> response = orderController.getOrdersByUser(4L, 1L, "USER");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        Map<?, ?> map = (Map<?, ?>) response.getBody();
        assertEquals("Access denied: Cannot view another user's orders", map.get("message"));
    }

    @Test
    void testGetOrderById_Success_200Ok() {
        when(orderService.getOrderById(10L, 1L, "USER")).thenReturn(testOrder);

        ResponseEntity<?> response = orderController.getOrderById(10L, 1L, "USER");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(testOrder, response.getBody());
    }

    @Test
    void testGetOrderById_NotFound_404() {
        when(orderService.getOrderById(99999L, 1L, "USER"))
                .thenThrow(new ResourceNotFoundException("Order not found with id: 99999"));

        ResponseEntity<?> response = orderController.getOrderById(99999L, 1L, "USER");

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        Map<?, ?> map = (Map<?, ?>) response.getBody();
        assertEquals("Order not found with id: 99999", map.get("message"));
    }

    @Test
    void testGetOrderById_Forbidden_403() {
        when(orderService.getOrderById(20L, 1L, "USER"))
                .thenThrow(new AccessDeniedException("Access denied: You do not have permission to view this order"));

        ResponseEntity<?> response = orderController.getOrderById(20L, 1L, "USER");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        Map<?, ?> map = (Map<?, ?>) response.getBody();
        assertEquals("Access denied: You do not have permission to view this order", map.get("message"));
    }

    @Test
    void testGetAllOrders_Admin_200Ok() {
        when(orderService.getAllOrders("ADMIN")).thenReturn(Arrays.asList(testOrder));

        ResponseEntity<?> response = orderController.getAllOrders("ADMIN");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody() instanceof List);
    }

    @Test
    void testGetAllOrders_NonAdmin_403Forbidden() {
        when(orderService.getAllOrders("USER"))
                .thenThrow(new AccessDeniedException("Access denied: Administrator privileges required"));

        ResponseEntity<?> response = orderController.getAllOrders("USER");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
    }

    @Test
    void testUpdateOrderStatus_Admin_200Ok() {
        OrderStatusUpdateDTO dto = new OrderStatusUpdateDTO("SHIPPED");
        testOrder.setOrderStatus("SHIPPED");

        when(orderService.updateOrderStatus(10L, "SHIPPED", "ADMIN")).thenReturn(testOrder);

        ResponseEntity<?> response = orderController.updateOrderStatus(10L, dto, "ADMIN");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody() instanceof Order);
        assertEquals("SHIPPED", ((Order) response.getBody()).getOrderStatus());
    }

    @Test
    void testUpdateOrderStatus_NonAdmin_403Forbidden() {
        OrderStatusUpdateDTO dto = new OrderStatusUpdateDTO("DELIVERED");

        when(orderService.updateOrderStatus(10L, "DELIVERED", "USER"))
                .thenThrow(new AccessDeniedException("Access denied: Only administrators can update order status"));

        ResponseEntity<?> response = orderController.updateOrderStatus(10L, dto, "USER");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
    }

    @Test
    void testUpdateOrderStatus_NotFound_404() {
        OrderStatusUpdateDTO dto = new OrderStatusUpdateDTO("PROCESSING");

        when(orderService.updateOrderStatus(99999L, "PROCESSING", "ADMIN"))
                .thenThrow(new ResourceNotFoundException("Order not found with id: 99999"));

        ResponseEntity<?> response = orderController.updateOrderStatus(99999L, dto, "ADMIN");

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
    }

    @Test
    void testCreatePaymentOrder_Success() {
        Map<String, Object> payload = new HashMap<>();
        payload.put("userId", 1L);
        payload.put("amount", 27.0);
        payload.put("currency", "INR");

        PaymentOrderDTO pDto = new PaymentOrderDTO();
        pDto.setGateway("RAZORPAY");
        pDto.setRazorpayOrderId("order_test_sim_1001");
        pDto.setAmount(2700L);
        pDto.setCurrency("INR");

        when(paymentGatewayService.createPaymentOrder(eq(1L), eq(27.0), eq("INR"))).thenReturn(pDto);

        ResponseEntity<?> response = orderController.createPaymentOrder(1L, payload);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody() instanceof PaymentOrderDTO);
        PaymentOrderDTO result = (PaymentOrderDTO) response.getBody();
        assertEquals("RAZORPAY", result.getGateway());
        assertEquals(2700L, result.getAmount());
    }

    @Test
    void testVerifyPayment_Success() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_123", "pay_test_success_1001", "sig_123");

        when(paymentGatewayService.verifyPayment(dto)).thenReturn(true);

        ResponseEntity<Map<String, Object>> response = orderController.verifyPayment(dto);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(true, response.getBody().get("verified"));
        assertEquals("PAID", response.getBody().get("status"));
    }

    @Test
    void testVerifyPayment_Failure() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_123", "pay_test_fail_1001", "sig_123");

        when(paymentGatewayService.verifyPayment(dto)).thenReturn(false);

        ResponseEntity<Map<String, Object>> response = orderController.verifyPayment(dto);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(false, response.getBody().get("verified"));
        assertEquals("FAILED", response.getBody().get("status"));
    }
}
